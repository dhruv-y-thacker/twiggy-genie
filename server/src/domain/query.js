// Turns free text such as "something spicy, paneer" into words and filters.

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
export function matchByText(entries, words) {
  if (words.length === 0) return entries;
  const byDish = entries.filter(({ dish, restaurant }) => hasAllWords(`${dish.name} ${restaurant.cuisine}`, words));
  if (byDish.length > 0) return byDish;
  return entries.filter(({ dish, restaurant }) =>
    hasAllWords(`${dish.name} ${restaurant.cuisine} ${restaurant.name}`, words),
  );
}
