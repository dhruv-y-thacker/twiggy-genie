// Pure catalogue search: plain data in, plain data out.
import { travelMinutes } from './eta.js';
import { dishProblems, tightenProfile } from './guardrails.js';
import { presentDish, presentRestaurant } from './present.js';
import { matchByText, parseQuery } from './query.js';

const DISHES_PER_RESTAURANT = 5;

// To support a new filter, add one line here and its type in schemas.js.
const FILTERS = {
  cuisine: (value, { restaurant }) => restaurant.cuisine.toLowerCase() === value.trim().toLowerCase(),
  max_price: (value, { dish }) => dish.price <= value,
  min_rating: (value, { restaurant }) => restaurant.rating >= value,
  max_eta_minutes: (value, { eta }) => eta <= value,
  min_spice: (value, { dish }) => dish.spice_level >= value,
  max_spice: (value, { dish }) => dish.spice_level <= value,
};

const SORTS = {
  rating: (a, b) => b.dish.rating - a.dish.rating || a.eta - b.eta,
  price: (a, b) => a.dish.price - b.dish.price || b.dish.rating - a.dish.rating,
  eta: (a, b) => a.eta - b.eta || b.dish.rating - a.dish.rating,
};

function passesFilters(entry, filters) {
  return Object.entries(FILTERS).every(([name, passes]) => filters[name] === undefined || passes(filters[name], entry));
}

/** Pairs each dish with its restaurant and delivery time. */
function buildEntries({ restaurants, dishes, address }) {
  const byId = new Map(restaurants.map((r) => [r._id, { restaurant: r, travel: travelMinutes(r, address) }]));
  return dishes.map((dish) => {
    const { restaurant, travel } = byId.get(dish.restaurant_id);
    return { dish, restaurant, eta: dish.prep_minutes + travel };
  });
}

/** Drops what this person cannot order, and counts why. */
function keepOrderable(entries, person) {
  const excluded = { allergen: 0, diet: 0, closed: 0 };
  const orderable = entries.filter(({ dish, restaurant }) => {
    const codes = dishProblems(dish, person).map((problem) => problem.code);
    if (codes.includes('ALLERGEN_BLOCKED')) excluded.allergen += 1;
    if (codes.includes('DIET_BLOCKED')) excluded.diet += 1;
    if (!restaurant.is_open) excluded.closed += 1;
    return codes.length === 0 && restaurant.is_open;
  });
  return { orderable, excluded };
}

/** Entries are already sorted, so each restaurant ranks by its best matching dish. */
function groupByRestaurant(entries, address) {
  const groups = new Map();
  for (const { dish, restaurant, eta } of entries) {
    if (!groups.has(restaurant._id)) {
      groups.set(restaurant._id, { ...presentRestaurant(restaurant, address), matching_dish_count: 0, dishes: [] });
    }
    const group = groups.get(restaurant._id);
    group.matching_dish_count += 1;
    if (group.dishes.length < DISHES_PER_RESTAURANT) group.dishes.push(presentDish(dish, eta));
  }
  return [...groups.values()];
}

/**
 * `restaurants` and `dishes` are those of the user's city. Unsafe dishes and closed restaurants
 * are never returned, only counted, so an assistant can explain an empty result honestly.
 */
export function searchCatalogue({ restaurants, dishes, profile, address, filters = {} }) {
  const { words, hints } = parseQuery(filters.query);
  const person = [
    { diet: filters.diet, allergens: filters.exclude_allergens },
    { diet: hints.diet },
    { diet: filters.veg_only ? 'veg' : undefined },
  ].reduce(tightenProfile, profile);

  const matches = matchByText(buildEntries({ restaurants, dishes, address }), words).filter((entry) =>
    passesFilters(entry, { ...hints, ...filters }),
  );
  const { orderable, excluded } = keepOrderable(matches, person);
  orderable.sort(SORTS[filters.sort ?? 'rating']);
  const groups = groupByRestaurant(orderable, address);

  return {
    total_restaurants: groups.length,
    total_dishes: orderable.length,
    excluded,
    restaurants: groups.slice(0, filters.limit ?? 5),
  };
}
