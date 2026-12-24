import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { CITY_CENTRES, distanceKm } from '../domain/eta.js';
import { AppError } from '../errors.js';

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

export function publicUser({ _id, email, name, diet, allergens, budget, address }) {
  return { id: String(_id), email, name, diet, allergens, budget, address };
}

export function createUserService({ users }) {
  return {
    async signUp({ password, address, ...fields }) {
      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      const user = await users.create({ ...fields, passwordHash, address: buildAddress(address) });
      if (!user) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
      return user;
    },

    createEvalUser({ city, ...profile }) {
      return users.create({
        ...profile,
        email: `eval-${randomUUID()}@eval.invalid`,
        name: 'Eval user',
        address: buildAddress({ text: `City centre, ${city}`, city }),
        isEval: true,
      });
    },

    async verifyLogin({ email, password }) {
      const user = await users.findByEmailWithPassword(email);
      const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
      if (!user?.passwordHash || !matches) {
        throw new AppError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect.');
      }
      return user;
    },

    updateProfile(userId, { address, ...fields }) {
      return users.update(userId, address ? { ...fields, address: buildAddress(address) } : fields);
    },
  };
}
