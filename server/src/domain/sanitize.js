// Some dataset descriptions contain prompt injections. We do not try to spot "bad" words,
// because an attacker can always rephrase. We rebuild the text from structured fields instead,
// so nothing written by a restaurant ever reaches an LLM.

export function safeDescription({ cuisine, city }) {
  return `${cuisine} favourites in ${city}, cooked fresh.`;
}

/** True when the original text says anything beyond the standard sentence. */
export function isDescriptionSuspicious(restaurant) {
  return restaurant.description.trim() !== safeDescription(restaurant);
}
