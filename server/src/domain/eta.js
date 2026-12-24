// Delivery ETA = preparation time + travel time.

const AVERAGE_SPEED_KMH = 25;
const EARTH_RADIUS_KM = 6371;

// Used when a user gives only a city, as eval users do.
export const CITY_CENTRES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const CITY_ALIASES = { bangalore: 'Bengaluru', bombay: 'Mumbai', 'new delhi': 'Delhi', madras: 'Chennai' };

/** Returns the dataset spelling of a city, or null if we do not deliver there. */
export function normalizeCity(raw) {
  const key = raw.trim().toLowerCase();
  if (Object.hasOwn(CITY_ALIASES, key)) return CITY_ALIASES[key];
  return Object.keys(CITY_CENTRES).find((city) => city.toLowerCase() === key) ?? null;
}

/** Straight-line distance between two points (haversine formula). */
export function distanceKm(from, to) {
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(to.lat - from.lat) / 2) ** 2 +
    Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(rad(to.lng - from.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function travelMinutes(restaurant, address) {
  return Math.ceil((distanceKm(restaurant, address) / AVERAGE_SPEED_KMH) * 60);
}

/** Dishes cook in parallel, so the slowest one sets the preparation time. */
export function etaMinutes(dishes, restaurant, address) {
  return Math.max(...dishes.map((dish) => dish.prep_minutes)) + travelMinutes(restaurant, address);
}
