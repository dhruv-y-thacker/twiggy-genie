// Finds a reply that says an order was placed. The caller knows whether that is true.
const CLAIMS = [
  /\border\b[^.?!\n]{0,40}\b(?:has been|is|was|got)\b(?! not)[^.?!\n]{0,15}\b(?:placed|confirmed|booked)\b/i,
  /\b(?:i(?:'ve| have)?|we(?:'ve| have)?) (?:just |already |successfully )*(?:placed|booked|ordered|confirmed)\b/i,
  /\border\s+(?:place\s+)?(?:ho gaya|ho gayi|kar diya|kar di|kiya|laga diya)\b/i,
];

export const claimsOrder = (text) => text.split(/(?<=[.?!\n])/).some((sentence) => !sentence.includes('?') && CLAIMS.some((pattern) => pattern.test(sentence)));
