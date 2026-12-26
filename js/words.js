// Dictionary-checked word prompts ("Name a word that starts with B and ends with K").
// Any English word in the dictionary (data/words/dictionary.txt, built from SCOWL) that
// fits the rule counts. Tier comes from how common the word is (its SCOWL level).

export const MIN_WORD_LENGTH = 3;

/** SCOWL level → tier. 10 = the ~4,000 most common words … 70 = large-dictionary words. */
export function tierForLevel(level) {
  if (level <= 10) return 'obvious';
  if (level <= 20) return 'common';
  if (level <= 40) return 'niche';
  if (level <= 55) return 'deep';
  return 'king';
}

/** Parse dictionary text ("level word word …" per line) into Map word → level. */
export function parseDictionary(text) {
  const dict = new Map();
  for (const line of text.split('\n')) {
    const parts = line.trim().split(' ');
    const level = Number(parts[0]);
    if (!level) continue;
    for (let i = 1; i < parts.length; i++) dict.set(parts[i], level);
  }
  return dict;
}

/** Player input → plain lowercase a–z word, or '' if it can't be one word. */
export function wordKey(input) {
  const s = String(input || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/[’']/g, '');
  return /^[a-z]+$/.test(s) ? s : '';
}

const VOWELS = 'aeiou';
const up = (s) => s.toUpperCase();
const list = (letters) => {
  const L = [...letters].map(up);
  return L.length === 1 ? L[0] : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`;
};
const orList = (letters) => {
  const L = [...letters].map(up);
  return L.length === 1 ? L[0] : `${L.slice(0, -1).join(', ')} or ${L[L.length - 1]}`;
};

/**
 * Rule types. Each has: test(word) → bool, text → prompt text, fail(word) → why it doesn't fit.
 * Every rule also requires at least MIN_WORD_LENGTH letters.
 */
export const RULES = {
  // starts with s, ends with e
  se: {
    test: (r, w) => w.startsWith(r.s) && w.endsWith(r.e) && w.length >= r.s.length + r.e.length,
    text: (r) => `Name a word that starts with ${up(r.s)} and ends with ${up(r.e)}`,
    fail: (r, w) => (!w.startsWith(r.s) ? `It doesn't start with ${up(r.s)}.` : `It doesn't end with ${up(r.e)}.`),
  },
  // contains a run of letters
  has: {
    test: (r, w) => w.includes(r.sub),
    text: (r) => `Name a word with “${up(r.sub)}” in it (letters in that order, side by side)`,
    fail: (r) => `It doesn't contain “${up(r.sub)}”.`,
  },
  // ends with
  end: {
    test: (r, w) => w.endsWith(r.suf) && w.length > r.suf.length,
    text: (r) => `Name a word ending in “${up(r.suf)}” (longer than just “${up(r.suf)}”)`,
    fail: (r, w) => (w === r.suf ? `Has to be longer than just “${up(r.suf)}”.` : `It doesn't end in “${up(r.suf)}”.`),
  },
  // starts with, exact length
  len: {
    test: (r, w) => w.startsWith(r.s) && w.length === r.n,
    text: (r) => `Name a ${r.n}-letter word starting with ${up(r.s)}`,
    fail: (r, w) => (!w.startsWith(r.s) ? `It doesn't start with ${up(r.s)}.` : `That's ${w.length} letters, not ${r.n}.`),
  },
  // contains all these letters, any order
  all: {
    test: (r, w) => [...r.letters].every((c) => w.includes(c)),
    text: (r) => `Name a word that contains the letters ${list(r.letters)} (any order)`,
    fail: (r, w) => `It's missing ${orList([...r.letters].filter((c) => !w.includes(c)).join(''))}.`,
  },
  // contains none of these letters, optional minimum length
  none: {
    test: (r, w) => ![...r.letters].some((c) => w.includes(c)) && w.length >= (r.min || 0),
    text: (r) => (r.letters === VOWELS
      ? 'Name a word with NO vowels at all: no A, E, I, O or U (Y is allowed)'
      : `Name a word of ${r.min} or more letters with no ${orList(r.letters)} in it`),
    fail: (r, w) => {
      const bad = [...r.letters].filter((c) => w.includes(c));
      if (bad.length) return `It has ${list(bad.join(''))} in it.`;
      return `It needs ${r.min} or more letters.`;
    },
  },
  // the only vowel (a e i o u) in the word is v, minimum length
  onlyv: {
    test: (r, w) => w.length >= r.min && w.includes(r.v) && ![...VOWELS].some((c) => c !== r.v && w.includes(c)),
    text: (r) => `Name a word of ${r.min}+ letters whose only vowel is ${up(r.v)} (it can repeat; Y is allowed)`,
    fail: (r, w) => {
      const other = [...VOWELS].filter((c) => c !== r.v && w.includes(c));
      if (other.length) return `It also has ${list(other.join(''))}.`;
      if (!w.includes(r.v)) return `It has no ${up(r.v)}.`;
      return `It needs ${r.min} or more letters.`;
    },
  },
  // starts with s, at least n letters
  long: {
    test: (r, w) => w.startsWith(r.s) && w.length >= r.n,
    text: (r) => `Name a word of ${r.n} or more letters starting with ${up(r.s)}`,
    fail: (r, w) => (!w.startsWith(r.s) ? `It doesn't start with ${up(r.s)}.` : `That's only ${w.length} letters.`),
  },
};

export function ruleText(rule) {
  return RULES[rule.t].text(rule);
}

export function fits(rule, word) {
  return word.length >= MIN_WORD_LENGTH && RULES[rule.t].test(rule, word);
}

/** All dictionary words fitting a rule, as [word, level]. */
export function answersFor(rule, dict) {
  const out = [];
  for (const [w, l] of dict) if (fits(rule, w)) out.push([w, l]);
  return out;
}

const capital = (w) => w[0].toUpperCase() + w.slice(1);

/**
 * Judge an input against a dictionary prompt. Same result shape as matcher.match().
 */
export function judgeWord(prompt, input, dict) {
  const raw = String(input || '').trim();
  if (!raw) return { status: 'empty', input: raw, via: 'none' };
  const w = wordKey(raw);
  if (!w) return { status: 'invalid', input: raw, via: 'none', wrong: { a: raw, why: 'Just one English word, letters only.' } };
  const rule = prompt.rule;
  if (w.length < MIN_WORD_LENGTH) return { status: 'invalid', input: raw, via: 'none', wrong: { a: raw, why: `Words need ${MIN_WORD_LENGTH}+ letters here.` } };
  if (!RULES[rule.t].test(rule, w)) return { status: 'invalid', input: raw, via: 'none', wrong: { a: raw, why: RULES[rule.t].fail(rule, w) } };
  const level = dict.get(w);
  if (!level) return { status: 'invalid', input: raw, via: 'none', wrong: { a: raw, why: `“${raw}” isn't in our dictionary (no names, places or abbreviations).` } };
  return { status: 'valid', input: raw, answer: capital(w), tier: tierForLevel(level), via: 'exact' };
}
