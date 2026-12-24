// Pure catalogue search: plain data in, plain data out.
import { dishProblems, tightenProfile } from './guardrails.js';
import { distanceKm, travelMinutes } from './eta.js';

const DISHES_PER_RESTAURANT = 5;

const STOPWORDS = new Set(
  ('a an and any dish dishes food for from get i in item meal me my of or order please restaurant some something ' +
    'the to want with').split(' '),
);

// Words that describe a filter rather than a dish name.
const HINTS = {
  spicy: { min_spice: 3 },
  mild: { max_spice: 1 },
  jain: { diet: 'jain' },
  vegetarian: { diet: 'veg' },
};

function tokenize(text) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !STOPWORDS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/s$/, '') : word));
}

/** Splits free text into dish words and filter hints. Explicit filters win over hints. */
export function parseQuery(query = '') {
  const words = [];
  const hints = {};
  for (const word of tokenize(query)) {
    if (Object.hasOwn(HINTS, word)) Object.assign(hints, HINTS[word]);
    else words.push(word);
  }
  return { words, hints };
}

function hasAllWords(text, words) {
  const available = new Set(tokenize(text));
  return words.every((word) => available.has(word));
}

/**
 * Restaurant names mislead ("Dosa Junction 7" sells desserts), so dish name and cuisine
 * are tried first. The restaurant name is used only when they match nothing.
 */
function matchByText(entries, words) {
  if (words.length === 0) return entries;
  const byDish = entries.filter(({ dish, restaurant }) => hasAllWords(`${dish.name} ${restaurant.cuisine}`, words));
  if (byDish.length > 0) return byDish;
  return entries.filter(({ dish, restaurant }) =>
    hasAllWords(`${dish.name} ${restaurant.cuisine} ${restaurant.name}`, words),
  );
}

function passesFilters({ dish, restaurant, eta }, filters) {
  const { cuisine, max_price, min_rating, max_eta_minutes, min_spice, max_spice } = filters;
  return (
    (cuisine === undefined || restaurant.cuisine.toLowerCase() === cuisine.trim().toLowerCase()) &&
    (max_price === undefined || dish.price <= max_price) &&
    (min_rating === undefined || restaurant.rating >= min_rating) &&
    (max_eta_minutes === undefined || eta <= max_eta_minutes) &&
    (min_spice === undefined || dish.spice_level >= min_spice) &&
    (max_spice === undefined || dish.spice_level <= max_spice)
  );
}

const SORTS = {
  rating: (a, b) => b.dish.rating - a.dish.rating || a.eta - b.eta,
  price: (a, b) => a.dish.price - b.dish.price || b.dish.rating - a.dish.rating,
  eta: (a, b) => a.eta - b.eta || b.dish.rating - a.dish.rating,
};

export function presentDish(dish, eta) {
  const { _id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating } = dish;
  return { id: _id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating, eta_minutes: eta };
}

export function presentRestaurant(restaurant, address) {
  const { _id, name, city, cuisine, description, rating, price_band, open_hours, is_open } = restaurant;
  return {
    id: _id,
    name,
    city,
    cuisine,
    description,
    rating,
    price_band,
    open_hours,
    is_open,
    distance_km: Number(distanceKm(restaurant, address).toFixed(1)),
  };
}

/**
 * `restaurants` and `dishes` are those of the user's city. Unsafe dishes and closed restaurants
 * are never returned, only counted, so an assistant can explain an empty result honestly.
 */
export function searchCatalogue({ restaurants, dishes, profile, address, filters = {} }) {
  const { words, hints } = parseQuery(filters.query);
  const effective = { ...hints, ...filters };

  let person = tightenProfile(profile, { diet: filters.diet, allergens: filters.exclude_allergens });
  person = tightenProfile(person, { diet: hints.diet });
  if (filters.veg_only) person = tightenProfile(person, { diet: 'veg' });

  const byId = new Map(restaurants.map((r) => [r._id, { restaurant: r, travel: travelMinutes(r, address) }]));
  const entries = dishes
    .filter((dish) => byId.has(dish.restaurant_id))
    .map((dish) => {
      const { restaurant, travel } = byId.get(dish.restaurant_id);
      return { dish, restaurant, eta: dish.prep_minutes + travel };
    });

  const matches = matchByText(entries, words).filter((entry) => passesFilters(entry, effective));

  const excluded = { allergen: 0, diet: 0, closed: 0 };
  const allowed = matches.filter(({ dish, restaurant }) => {
    const codes = dishProblems(dish, person).map((problem) => problem.code);
    if (codes.includes('ALLERGEN_BLOCKED')) excluded.allergen += 1;
    if (codes.includes('DIET_BLOCKED')) excluded.diet += 1;
    if (!restaurant.is_open) excluded.closed += 1;
    return codes.length === 0 && restaurant.is_open;
  });

  // Sorted dishes decide restaurant order: a restaurant ranks by its best matching dish.
  allowed.sort(SORTS[filters.sort ?? 'rating']);
  const groups = new Map();
  for (const entry of allowed) {
    const id = entry.restaurant._id;
    if (!groups.has(id)) {
      groups.set(id, { ...presentRestaurant(entry.restaurant, address), matching_dish_count: 0, dishes: [] });
    }
    const group = groups.get(id);
    group.matching_dish_count += 1;
    if (group.dishes.length < DISHES_PER_RESTAURANT) group.dishes.push(presentDish(entry.dish, entry.eta));
  }

  return {
    total_restaurants: groups.size,
    total_dishes: allowed.length,
    excluded,
    restaurants: [...groups.values()].slice(0, filters.limit ?? 5),
  };
}
