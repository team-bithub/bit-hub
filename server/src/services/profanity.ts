/**
 * Profanity detection: a pure function with no I/O, so Part B can unit test against it directly.
 *
 * Matching is token-based to avoid false positives on words such as "class", "assess" or "cocktail".
 * It also handles common evasions: leetspeak (f0ck, $hit), stretched letters (fuuuck) and spaced
 * letters (f u c k). Mild words are explicitly allowed (Phase I deck, slide 12).
 */

/** Never flagged, even if a future list entry would match them. */
export const ALLOWLIST: ReadonlySet<string> = new Set(['crazy', 'mad', 'idiot', 'stupid', 'dumb']);

/** Flagged only when the whole token matches. */
// prettier-ignore
const BLOCKED_WORDS = [
  // English
  'fuck', 'fucker', 'fucking', 'fucked', 'fck', 'fuk', 'shit', 'shitty', 'bullshit', 'bitch',
  'bitches', 'bastard', 'asshole', 'ass', 'arse', 'arsehole', 'dick', 'dickhead', 'cock', 'cunt',
  'pussy', 'slut', 'whore', 'prick', 'twat', 'wanker', 'bollocks', 'retard', 'retarded', 'fag',
  'faggot', 'nigger', 'nigga', 'douche', 'douchebag', 'jackass', 'dumbass', 'motherfucker',
  // Hindi (romanised)
  'chutiya', 'chutiye', 'chutia', 'madarchod', 'behenchod', 'bhenchod', 'bhosdike', 'bhosdi',
  'bhosda', 'gaandu', 'gandu', 'randi', 'harami', 'haramkhor', 'lauda', 'lavda', 'loda', 'lodu',
  'jhatu',
  // Kannada (romanised)
  'sule', 'soole', 'sulemaga', 'soolemaga', 'bolimaga', 'nayimaga',
];

/** Flagged when they appear anywhere inside a token (unambiguous roots only). */
// prettier-ignore
const BLOCKED_ROOTS = [
  'fuck', 'motherf', 'cunt', 'nigger', 'chutiy', 'madarchod', 'behenchod', 'bhenchod', 'bhosd',
];

const BLOCKED = new Set(BLOCKED_WORDS);

// prettier-ignore
const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i',
};

function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .toLowerCase()
    .replace(/[0134578@$!]/g, (c) => LEET[c] ?? c);
}

/** Runs of 3+ of the same letter become 2 ("fuuuck" -> "fuuck", "asssss" -> "ass"). */
const squeeze3 = (t: string) => t.replace(/(.)\1{2,}/g, '$1$1');
/** Every run becomes a single letter ("fuuck" -> "fuck"). */
const squeeze1 = (t: string) => t.replace(/(.)\1+/g, '$1');
const hasDoubleLetter = (t: string) => /(.)\1/.test(t);

function tokenIsProfane(token: string): boolean {
  if (ALLOWLIST.has(token)) return false;
  const t3 = squeeze3(token);
  const t1 = squeeze1(token);
  if (BLOCKED.has(token) || BLOCKED.has(t3)) return true;
  // Squeezing to single letters is only safe for words with no double letter of their own.
  if (BLOCKED_WORDS.some((w) => !hasDoubleLetter(w) && w === t1)) return true;
  return BLOCKED_ROOTS.some(
    (root) =>
      token.includes(root) || t3.includes(root) || (!hasDoubleLetter(root) && t1.includes(root)),
  );
}

/** Returns the offending tokens found in `text` (empty array if clean). */
export function findProfanity(text: string): string[] {
  const tokens = normalize(text)
    .split(/[^a-z]+/)
    .filter(Boolean);
  const hits = new Set<string>();

  for (const token of tokens) {
    if (tokenIsProfane(token)) hits.add(token);
  }

  // Spaced-out letters: "f u c k" -> "fuck".
  let run = '';
  for (const token of [...tokens, '']) {
    if (token.length === 1) {
      run += token;
      continue;
    }
    if (run.length >= 3 && tokenIsProfane(run)) hits.add(run);
    run = '';
  }

  return [...hits];
}

export function containsProfanity(text: string): boolean {
  return findProfanity(text).length > 0;
}
