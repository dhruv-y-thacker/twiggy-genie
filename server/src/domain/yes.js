// Decides whether a message is a clear yes. Every word must be on a list, so
// "yes but make it two" and "yes?" are not a yes and lead to a new preview.
const YES = new Set([
  'yes', 'yeah', 'yep', 'yup', 'y', 'ok', 'okay', 'sure', 'confirm', 'confirmed', 'proceed', 'place', 'ahead',
  'haan', 'han', 'haa', 'haanji', 'kardo', 'theek', 'thik', 'हाँ', 'हां', 'जी',
]);
const FILLER = new Set([
  'please', 'pls', 'plz', 'go', 'it', 'the', 'my', 'this', 'that', 'order', 'now', 'do', 'and', 'thanks', 'thank', 'you',
  'bhai', 'bro', 'ji', 'hai', 'kar', 'karo', 'de', 'dijiye', 'sounds', 'looks', 'good', 'great', 'perfect', 'correct', 'i',
]);

export function isClearYes(text) {
  if (text.includes('?')) return false;
  const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const agrees = words.some((word) => YES.has(word)) || /\b(do|order) it\b/.test(words.join(' '));
  return agrees && words.every((word) => YES.has(word) || FILLER.has(word));
}
