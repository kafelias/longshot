// LONGSHOT answer matcher.
// Pure functions, no DOM. Works in the browser and in Node (tests, validator).
//
// Matching levels, in order (an earlier level always wins):
//   (creative questions also ask "Did you mean X?" when a listed answer sits inside a longer phrase)
//   0. shared   – the prompt's explicit "shared" table (e.g. "Ronaldo")
//   1. exact    – normalised key equals a canonical answer, alias or wrong entry
//   2. plural   – simple singular/plural forms (s, es, ies→y) on both sides
//   2b. phrase  – creative prompts only: same words, ignoring "my/your/some…" and verb endings
//   3. fuzzy    – optimal string alignment distance, tightly limited
// If a level hits more than one distinct answer, or a valid answer AND a
// known-wrong answer, we never guess: the result is "ambiguous" with
// "Did you mean" suggestions (valid answers only).

// Letters that Unicode NFD does not decompose into base + accent.
const CHAR_MAP = {
  'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'ß': 'ss', 'đ': 'd', 'ð': 'd',
  'þ': 'th', 'ł': 'l', 'ı': 'i', 'ħ': 'h', 'ŀ': 'l',
};
const CHAR_RE = /[øæœßđðþłıħŀ]/g;

// Alternative transliterations people type for these letters
// (Müller → Mueller, Ødegaard → Oedegaard, Åland → Aaland).
const ALT_MAP = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ø': 'oe', 'å': 'aa' };
const ALT_RE = /[äöüøå]/g;

/** Lowercase, strip accents/punctuation, "&"→"and", collapse spaces, drop a leading article. */
export function normalise(str) {
  if (typeof str !== 'string') return '';
  let s = str.toLowerCase();
  s = s.replace(CHAR_RE, (c) => CHAR_MAP[c]);
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/&/g, ' and ');
  s = s.replace(/[-_/\\\u2010-\u2015+]/g, ' ');
  s = s.replace(/[^\p{L}\p{N}\s]/gu, '');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:the|an|a) (?=\S)/, '');
  return s;
}

/** Comparison key: normalised with all spaces removed ("t-rex" = "t rex" = "trex"). */
export function toKey(str) {
  return normalise(str).replace(/ /g, '');
}

/** Keys for a data string, including alternative transliterations (ü→ue etc.). */
export function dataKeys(str) {
  const keys = new Set([toKey(str)]);
  if (typeof str === 'string') {
    const lower = str.toLowerCase();
    if (ALT_RE.test(lower)) keys.add(toKey(lower.replace(ALT_RE, (c) => ALT_MAP[c])));
    ALT_RE.lastIndex = 0;
  }
  keys.delete('');
  return [...keys];
}

/** Simple singular/plural forms of a key, including the key itself. */
export function pluralForms(key) {
  const out = new Set([key]);
  if (key.length >= 4) {
    if (key.endsWith('ies')) out.add(key.slice(0, -3) + 'y');
    if (key.endsWith('es')) out.add(key.slice(0, -2));
    if (key.endsWith('s') && !key.endsWith('ss')) out.add(key.slice(0, -1));
  }
  return [...out];
}

const FILLERS = new Set(['a', 'an', 'the', 'my', 'your', 'his', 'her', 'their', 'our', 'someones', 'some', 'any', 'ones', 'i', 'im', 'we', 'lol', 'haha', 'tbh', 'pls']);

function stem(w) {
  let s = w;
  if (s.length > 4 && s.endsWith('ies')) s = s.slice(0, -3) + 'y';
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  if (s.length > 5 && s.endsWith('ing')) {
    s = s.slice(0, -3);
    if (/([bdgklmnprt])\1$/.test(s)) s = s.slice(0, -1); // running → run
  }
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1); // take = taking
  return s;
}

/**
 * Phrase key for creative prompts ("taking a shower" = "take my shower"). Whole words must still be
 * the same words in the same order, so this is not a looser typo limit.
 */
export function phraseKey(str) {
  const words = normalise(str).split(' ').filter((w) => w && !FILLERS.has(w));
  return words.map(stem).join(' ');
}

/** Optimal string alignment distance (Levenshtein + adjacent transposition = 1). */
export function editDistance(a, b, max = Infinity) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[lb];
}

/**
 * Edits allowed between two keys. Uses the SHORTER key, so a short real word
 * ("austria", 7) can never stretch to a longer answer ("australia", 9).
 *   under 5 chars: exact only · 5–8: 1 edit · 9+: 2 edits
 */
export function allowedEdits(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 5) return 0;
  if (n <= 8) return 1;
  return 2;
}

/** True if two keys are within fuzzy range of each other (used by the validator too). */
export function withinFuzzyRange(a, b) {
  if (a === b) return true;
  const max = allowedEdits(a, b);
  if (max === 0) return false;
  if (a[0] !== b[0]) return false; // first-letter typos are rare; real different words often differ there
  return editDistance(a, b, max) <= max;
}

const indexCache = new WeakMap();

function addTo(map, key, entry) {
  if (!key) return;
  let list = map.get(key);
  if (!list) map.set(key, (list = []));
  if (!list.includes(entry)) list.push(entry);
}

/** Build (and cache) lookup tables for one prompt. */
export function getIndex(prompt) {
  let idx = indexCache.get(prompt);
  if (idx) return idx;
  const entries = [];
  for (const ans of prompt.answers || []) {
    entries.push({ kind: 'valid', name: ans.a, tier: ans.tier, data: ans,
      canonKeys: dataKeys(ans.a), keys: [ans.a, ...(ans.alias || [])].flatMap(dataKeys) });
  }
  for (const w of prompt.wrong || []) {
    entries.push({ kind: 'wrong', name: w.a, why: w.why || '', data: w,
      canonKeys: dataKeys(w.a), keys: [w.a, ...(w.alias || [])].flatMap(dataKeys) });
  }
  const exact = new Map();
  const plural = new Map();
  const phrase = new Map();
  const fuzzyKeys = [];
  for (const e of entries) {
    if (prompt.creative) {
      for (const n of [e.data.a, ...(e.data.alias || [])]) addTo(phrase, phraseKey(n), e);
    }
    for (const k of new Set(e.keys)) {
      addTo(exact, k, e);
      for (const f of (prompt.noPlural ? [k] : pluralForms(k))) addTo(plural, f, e);
      fuzzyKeys.push([k, e]);
    }
  }
  const byName = new Map(entries.filter((e) => e.kind === 'valid').map((e) => [e.name, e]));
  const shared = new Map();
  for (const s of prompt.shared || []) {
    for (const k of dataKeys(s.input)) shared.set(k, s);
  }
  idx = { entries, exact, plural, phrase, fuzzyKeys, byName, shared };
  indexCache.set(prompt, idx);
  return idx;
}

function validResult(entry, via, input, extra = {}) {
  return { status: 'valid', input, answer: entry.name, tier: entry.tier, via, ...extra };
}

function decide(hits, level, input, key) {
  const valids = hits.filter((e) => e.kind === 'valid');
  const wrongs = hits.filter((e) => e.kind === 'wrong');
  if (valids.length === 1 && wrongs.length === 0) {
    const e = valids[0];
    let via = level;
    if (level === 'exact') via = e.canonKeys.includes(key) ? 'exact' : 'alias';
    return validResult(e, via, input);
  }
  if (valids.length === 0 && wrongs.length > 0) {
    const w = wrongs[0];
    return { status: 'invalid', input, via: level, wrong: { a: w.name, why: w.why } };
  }
  return {
    status: 'ambiguous', input, via: level,
    suggestions: valids.map((e) => e.name),
    wrong: wrongs.length ? { a: wrongs[0].name, why: wrongs[0].why } : undefined,
  };
}

/**
 * Match a player's input against a prompt.
 * Returns { status: 'valid'|'invalid'|'ambiguous'|'empty', input, answer?, tier?, via?,
 *           wrong?: {a, why}, suggestions?: string[], note?: string }
 */
export function match(prompt, input) {
  const raw = typeof input === 'string' ? input : '';
  const key = toKey(raw);
  if (!key) return { status: 'empty', input: raw };
  const idx = getIndex(prompt);

  // 0. explicit shared names
  const sh = idx.shared.get(key);
  if (sh) {
    if (sh.resolve && idx.byName.has(sh.resolve)) {
      return validResult(idx.byName.get(sh.resolve), 'shared', raw, { note: sh.note || '' });
    }
    const sugg = (sh.ask || []).filter((n) => idx.byName.has(n));
    return { status: 'ambiguous', input: raw, via: 'shared', suggestions: sugg, note: sh.note || '' };
  }

  // 1. exact / alias
  const exactHits = idx.exact.get(key);
  if (exactHits && exactHits.length) return decide(exactHits, 'exact', raw, key);

  // 2. plural forms on both sides
  const pluralHits = [];
  for (const f of (prompt.noPlural ? [key] : pluralForms(key))) {
    for (const e of idx.plural.get(f) || []) if (!pluralHits.includes(e)) pluralHits.push(e);
  }
  if (pluralHits.length) return decide(pluralHits, 'plural', raw, key);

  // 2b. same phrase, different small words or verb endings
  if (prompt.creative) {
    const hits = idx.phrase.get(phraseKey(raw));
    if (hits && hits.length) return decide(hits, 'phrase', raw, key);
  }

  // 3. fuzzy
  if (key.length >= 4) {
    const forms = prompt.noPlural ? [key] : pluralForms(key); // noPlural: e.g. palindromes ("kayaks" isn't one)
    const fuzzyHits = [];
    for (const [k, e] of idx.fuzzyKeys) {
      if (fuzzyHits.includes(e)) continue;
      if (prompt.noPlural && pluralForms(key).includes(k)) continue; // a plural is not a typo here
      if (forms.some((f) => withinFuzzyRange(f, k))) fuzzyHits.push(e);
    }
    // Typos of shared names ("Patroits") follow the same limits. Score only if one answer is possible, else ask.
    const sharedHits = new Set();
    for (const [k, s] of idx.shared) if (forms.some((f) => withinFuzzyRange(f, k))) sharedHits.add(s);
    if (sharedHits.size) {
      const valids = new Set(fuzzyHits.filter((e) => e.kind === 'valid'));
      const hasWrong = fuzzyHits.some((e) => e.kind === 'wrong');
      let mustAsk = hasWrong || sharedHits.size > 1;
      for (const s of sharedHits) {
        if (s.resolve && idx.byName.has(s.resolve)) valids.add(idx.byName.get(s.resolve));
        else {
          mustAsk = true;
          for (const n of s.ask || []) if (idx.byName.has(n)) valids.add(idx.byName.get(n));
        }
      }
      const note = sharedHits.size === 1 ? [...sharedHits][0].note || '' : '';
      if (!mustAsk && valids.size === 1) return validResult([...valids][0], 'fuzzy', raw, { note });
      if (valids.size) return { status: 'ambiguous', input: raw, via: 'fuzzy', suggestions: [...valids].map((e) => e.name), note };
    }
    if (prompt.spell && fuzzyHits.some((e) => e.kind === 'valid')) { // spelling question: a typo is the whole point
      return { status: 'ambiguous', input: raw, via: 'fuzzy', suggestions: fuzzyHits.filter((e) => e.kind === 'valid').map((e) => e.name) };
    }
    if (fuzzyHits.length) return decide(fuzzyHits, 'fuzzy', raw, key);
  }

  // 4. creative questions: a listed answer with extra words around it ("snail at night"). Never scored
  //    straight away: the player is asked, because the extra words can change the meaning.
  if (prompt.creative) {
    const found = contained(idx, raw);
    if (found.length) return { status: 'ambiguous', input: raw, via: 'contains', suggestions: found };
  }

  return { status: 'invalid', input: raw, via: 'none' };
}

const FILLER = new Set('a an the my your his her our their some any it its this that i me you he she we they of in on at to for with from by and or is are was be not no so very really too when up out off lol haha one two thing stuff something someone get got go have has had do doing make'.split(' '));

/** Longest listed answers found as whole words inside the input; for single words the last one (the head noun) comes first. */
function contained(idx, raw) {
  const words = phraseKey(raw).split(' ').filter(Boolean);
  if (words.length < 2 || words.length > 10) return [];
  for (let len = words.length - 1; len >= 1; len--) {
    const names = [];
    for (let i = words.length - len; i >= 0; i--) {
      const part = words.slice(i, i + len);
      if (part.every((w) => FILLER.has(w) || w.length < 3)) continue;
      const hits = idx.phrase.get(part.join(' ')) || [];
      if (hits.some((e) => e.kind === 'wrong')) return [];
      for (const e of hits) if (!names.includes(e.name)) names.push(e.name);
    }
    if (names.length) return names.slice(0, 3);
  }
  return [];
}

/** Re-score after the player taps "Yes" on a "Did you mean X?" suggestion. */
export function confirmSuggestion(prompt, input, answerName) {
  const idx = getIndex(prompt);
  const e = idx.byName.get(answerName);
  if (!e) return { status: 'invalid', input, via: 'none' };
  return validResult(e, 'confirmed', input);
}
