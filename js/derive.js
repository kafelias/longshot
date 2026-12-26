// Letter variants of big curated lists: "Name a dog breed" → "Name a dog breed starting with B".
// "derive": "letter-hard" keeps the question itself but sends its letter variants to Hard mode.
// Only for prompts marked "derive": "letter" (lists of things, never people: first-name vs
// surname would make "starting with" unclear). Answers keep their checked tiers; the rest of the
// parent list becomes the wrong list ("right category, wrong letter"), so nothing new is invented.
import { normalise } from './matcher.js';

export const MIN_DERIVED_ANSWERS = 8;
export const MIN_EASY = 3;

/** First letter of the answer's display name, ignoring a leading article and accents. */
export function initialOf(name) {
  const n = normalise(name);
  return /^[a-z]/.test(n) ? n[0] : '';
}

export function deriveLetters(parent) {
  if (!/^letter(-hard)?$/.test(parent.derive || '') || parent.kind === 'dict' || !Array.isArray(parent.answers)) return [];
  const groups = new Map();
  for (const a of parent.answers) {
    const L = initialOf(a.a);
    if (!L) continue;
    if (!groups.has(L)) groups.set(L, []);
    groups.get(L).push(a);
  }
  const out = [];
  for (const [L, answers] of [...groups].sort()) {
    if (answers.length < MIN_DERIVED_ANSWERS) continue;
    // Must stay easy to get *something*: at least MIN_EASY Basic/Common answers, one of them Basic.
    const easy = answers.filter((a) => a.tier === 'obvious' || a.tier === 'common');
    if (easy.length < MIN_EASY || !answers.some((a) => a.tier === 'obvious')) continue;
    const U = L.toUpperCase();
    const keep = new Set(answers.map((a) => a.a));
    const others = parent.answers.filter((a) => !keep.has(a.a))
      .map((a) => ({ a: a.a, ...(a.alias ? { alias: a.alias } : {}), why: `Right category, but it doesn't start with ${U}.` }));
    const fitsLetter = (sh) => (sh.resolve ? keep.has(sh.resolve) : (sh.ask || []).every((x) => keep.has(x)));
    const shared = (parent.shared || []).filter(fitsLetter);
    for (const sh of (parent.shared || []).filter((x) => !fitsLetter(x))) {
      others.push({ a: sh.input, why: `Right category, but it doesn't start with ${U}.` });
    }
    out.push({
      ...parent,
      id: `${parent.id}--${L}`,
      parent: parent.id,
      derived: true,
      ...(parent.derive === 'letter-hard' ? { hard: true } : {}),
      text: `${parent.text} starting with ${U}`,
      jewel: undefined,
      opener: undefined,
      notes: `${parent.notes} Letter rule: the answer's usual English name (as shown when you answer) must start with ${U}; a leading "The" is ignored.`,
      answers,
      wrong: [...(parent.wrong || []), ...others],
      shared,
    });
  }
  return out;
}

export function deriveAll(prompts) {
  return prompts.flatMap(deriveLetters);
}
