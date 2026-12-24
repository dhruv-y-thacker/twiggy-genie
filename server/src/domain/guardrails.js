// The single place that decides whether a user may eat a dish.
// Pure functions: no database, no LLM.

// Ordered from strictest to loosest. Each diet allows everything the one before it allows.
export const DIETS = ['jain', 'veg', 'eggetarian', 'nonveg'];

const DIET_ALLOWS = {
  jain: (dish) => dish.veg_type === 'veg' && dish.jain_friendly === true,
  veg: (dish) => dish.veg_type === 'veg',
  eggetarian: (dish) => dish.veg_type === 'veg' || dish.veg_type === 'egg',
  nonveg: (dish) => ['veg', 'egg', 'nonveg'].includes(dish.veg_type),
};

/**
 * Returns the reasons a dish is blocked. An empty array means it is safe.
 * Missing or malformed data counts as unsafe.
 */
export function dishProblems(dish, { diet, allergens }) {
  const problems = [];

  if (!Object.hasOwn(DIET_ALLOWS, diet) || !DIET_ALLOWS[diet](dish)) {
    problems.push({ code: 'DIET_BLOCKED', message: `${dish.name} does not fit a ${diet} diet.` });
  }

  if (!Array.isArray(dish.allergens) || !Array.isArray(allergens)) {
    problems.push({ code: 'ALLERGEN_BLOCKED', message: `Allergens for ${dish.name} cannot be verified.` });
  } else {
    const found = dish.allergens.filter((allergen) => allergens.includes(allergen));
    if (found.length > 0) {
      problems.push({ code: 'ALLERGEN_BLOCKED', message: `${dish.name} contains ${found.join(', ')}.` });
    }
  }

  return problems;
}

/** Combines the profile with limits stated in a request. It can only become stricter. */
export function tightenProfile(profile, { diet, allergens = [] } = {}) {
  const useRequestDiet = diet !== undefined && DIETS.indexOf(diet) < DIETS.indexOf(profile.diet);
  return {
    diet: useRequestDiet ? diet : profile.diet,
    allergens: [...new Set([...profile.allergens, ...allergens])],
  };
}
