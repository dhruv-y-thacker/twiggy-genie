// Reads limits straight from the user's words, so safety does not depend on the LLM noticing them.
// Pure functions. They can only make a request stricter; wording we miss is still covered by the profile.
import { ALLERGENS, normalizeAllergens } from './allergens.js';
import { tightenProfile } from './guardrails.js';

const WORD = '[a-z]+(?:[ -]nuts?)?';
const ALLERGEN_PATTERNS = [
  new RegExp(`\\b(?:no|without|avoid|skip|exclude)\\s+(?:any\\s+)?(${WORD}(?:\\s*(?:,|and|or|&)\\s*(?:no\\s+)?${WORD})*)`, 'g'),
  new RegExp(`(?<!not )\\ballergic\\s+to\\s+(${WORD}(?:\\s*(?:,|and|or|&)\\s*${WORD})*)`, 'g'),
  new RegExp(`\\b(${WORD})[ -](?:free|allergy|allergies|intolerant|intolerance)\\b`, 'g'),
  /\b(egg)less\b/g,
];
// Real allergies that the dataset has no label for. We must say so, not stay silent.
const UNCHECKED = ['sesame', 'mustard', 'fish', 'seafood', 'celery', 'mushroom', 'corn', 'coconut', 'garlic', 'onion'];
const ALLERGY_WORDS = /\ballerg|\bintoleran/;

const MONEY_BEFORE = /\b(?:under|below|within|upto|up to|less than|at most|max(?:imum)?|not more than|budget(?: is| of)?)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)(?!\s*(?:min|hour|hr|km|people|person|star|item|piece|%)|[\d,])/;
const MONEY_AFTER = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*)\s*(?:rs|rupees|rupaye)?\s*(?:ke andar|se kam|tak)\b/;
const DROP_MONEY = /\b(?:no (?:price |budget )?limit|(?:ignore|forget|remove) (?:the |my )?(?:price|budget|limit)|any price|price (?:doesn'?t|does not) matter)\b/;

export function readStatedLimits(text) {
  const words = text.toLowerCase().replace(/’/g, "'");

  const candidates = ALLERGEN_PATTERNS.flatMap((pattern) =>
    [...words.matchAll(pattern)].flatMap((match) => match[1].split(/\s*(?:,|&|\band\b|\bor\b)\s*(?:no\s+)?/)),
  );
  const { allergens } = normalizeAllergens(candidates.filter(Boolean));
  const unchecked = ALLERGY_WORDS.test(words) ? UNCHECKED.filter((word) => new RegExp(`\\b${word}\\b`).test(words)) : [];
  if (unchecked.includes('seafood') && !allergens.includes('shellfish')) allergens.push('shellfish');

  let diet;
  if (/(?<!not |non[- ]?)\bjain\b/.test(words)) diet = 'jain';
  else if (/(?<!not |not a |non[- ]?)\bvegetarian\b|\b(?:pure|only) veg\b|(?<!non[- ]?)\bveg only\b|\b(?:i am|i'm|im|main|mai) (?:a )?(?:pure )?veg\b/.test(words)) diet = 'veg';

  const money = (words.match(MONEY_BEFORE) ?? words.match(MONEY_AFTER))?.[1];
  return {
    allergens: allergens.filter((name) => ALLERGENS.includes(name)),
    unchecked,
    diet,
    maxTotal: money ? Number(money.replaceAll(',', '')) || undefined : undefined,
    dropMaxTotal: DROP_MONEY.test(words),
  };
}

/** Adds newly stated limits to those already in the chat. Diet and allergens only tighten; price follows the latest words. */
export function mergeLimits(current, stated) {
  const { diet, allergens } = tightenProfile({ diet: current.diet ?? 'nonveg', allergens: current.allergens }, stated);
  return {
    diet: diet === 'nonveg' ? null : diet,
    allergens,
    maxTotal: stated.maxTotal ?? (stated.dropMaxTotal ? null : current.maxTotal),
  };
}
