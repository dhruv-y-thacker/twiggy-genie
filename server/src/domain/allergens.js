// The dataset uses exactly these seven allergen labels.
export const ALLERGENS = ['gluten', 'dairy', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish'];

// Words people actually type, mapped to dataset labels.
// "nuts" is ambiguous, so it takes the safer meaning: both kinds.
const ALIASES = {
  wheat: ['gluten'],
  milk: ['dairy'],
  lactose: ['dairy'],
  soya: ['soy'],
  soybean: ['soy'],
  groundnut: ['peanut'],
  nut: ['peanut', 'tree_nut'],
  cashew: ['tree_nut'],
  almond: ['tree_nut'],
  walnut: ['tree_nut'],
  pistachio: ['tree_nut'],
  prawn: ['shellfish'],
  shrimp: ['shellfish'],
  crab: ['shellfish'],
  lobster: ['shellfish'],
};

function lookup(raw) {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  for (const candidate of [key, key.replace(/s$/, '')]) {
    if (ALLERGENS.includes(candidate)) return [candidate];
    if (Object.hasOwn(ALIASES, candidate)) return ALIASES[candidate];
  }
  return null;
}

/** Returns the known labels, plus any words we cannot check against the menu data. */
export function normalizeAllergens(list) {
  const allergens = new Set();
  const unknown = [];
  for (const raw of list) {
    const labels = lookup(raw);
    if (labels) labels.forEach((label) => allergens.add(label));
    else unknown.push(raw);
  }
  return { allergens: [...allergens], unknown };
}
