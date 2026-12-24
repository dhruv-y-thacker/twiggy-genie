import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { CITY_CENTRES, distanceKm } from '../domain/eta.js';
import { AppError } from '../errors.js';
import { User } from '../models/User.js';

const BCRYPT_ROUNDS = 10;
const MAX_KM_FROM_CENTRE = 40;

// Compared when the email is unknown, so response time does not reveal who has an account.
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), BCRYPT_ROUNDS);

/** Exact coordinates are optional. Without them we use the city centre. */
function buildAddress({ text, city, lat, lng }) {
  const centre = CITY_CENTRES[city];
  if (lat === undefined) return { text, city, ...centre };
  if (distanceKm(centre, { lat, lng }) > MAX_KM_FROM_CENTRE) {
    throw new AppError(400, 'INVALID_INPUT', `That location is not in ${city}.`);
  }
  return { text, city, lat, lng };
}

export function publicUser(user) {
  const { _id, email, name, diet, allergens, budget, address } = user;
  return { id: String(_id), email, name, diet, allergens, budget, address };
}

export async function createUser({ password, address, ...fields }) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    return await User.create({ ...fields, passwordHash, address: buildAddress(address) });
  } catch (error) {
    // The unique index decides, so two sign-ups at the same moment cannot both succeed.
    if (error.code === 11000) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    throw error;
  }
}

export async function createEvalUser({ diet, allergens, city, budget }) {
  return User.create({
    email: `eval-${randomUUID()}@eval.invalid`,
    name: 'Eval user',
    diet,
    allergens,
    budget,
    address: buildAddress({ text: `City centre, ${city}`, city }),
    isEval: true,
  });
}

export async function verifyLogin({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash').lean();
  const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user?.passwordHash || !matches) throw new AppError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect.');
  return user;
}

export async function updateProfile(userId, { address, ...fields }) {
  const changes = address ? { ...fields, address: buildAddress(address) } : fields;
  return User.findByIdAndUpdate(userId, { $set: changes }, { returnDocument: 'after', runValidators: true }).lean();
}
