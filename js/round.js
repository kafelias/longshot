// Picking prompts for a round. Pure, so it can be unit tested.
//
// Goals: never repeat a recently seen prompt, and keep each round varied:
//  - packs are mixed like a pub quiz: a pack's chance grows with its size (so General, the biggest,
//    is the backbone), flattened by a square root so small packs still show up; Word Play is a
//    side dish; each extra use of a pack in the same round makes it less likely again,
//  - at most one prompt per parent list (no "dog breed starting with B" and "…with S" together),
//  - letter variants, and harder prompts marked "weight" (0–1), are picked less often.

const DERIVED_WEIGHT = 0.25;
const REPEAT_PACK_PENALTY = 2;
const PACK_SIZE_CAP = 250; // bigger packs (General) come up more often, up to this size
// Packs that are side dishes in a mixed round, whatever their size.
const SIDE_PACKS = { 'word-play': 0.4 };

const parentOf = (p) => p.parent || p.id;

function weightedPick(items, weight, rng) {
  const ws = items.map(weight);
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let x = rng() * total;
  for (let i = 0; i < items.length; i++) { x -= ws[i]; if (x < 0) return items[i]; }
  return items[items.length - 1];
}

/**
 * Choose n prompts. `history` is an array of rounds (oldest first), each an array of prompt ids.
 * Unseen prompts come first; if too few remain, the least recently seen fill the rest.
 */
export function pickPrompts(prompts, history = [], n = 7, rng = Math.random) {
  const lastSeen = new Map(); // id → index of the most recent round it appeared in
  history.forEach((round, i) => { for (const id of round) lastSeen.set(id, i); });

  const chosen = [];
  const usedParents = new Set();
  const packUses = new Map();
  const available = (p) => !chosen.includes(p) && !usedParents.has(parentOf(p));

  while (chosen.length < n) {
    let pool = prompts.filter((p) => available(p) && !lastSeen.has(p.id));
    let pick;
    if (pool.length) {
      const byPack = new Map();
      for (const p of pool) { if (!byPack.has(p.pack)) byPack.set(p.pack, []); byPack.get(p.pack).push(p); }
      const pack = weightedPick([...byPack.keys()],
        (k) => Math.sqrt(Math.min(byPack.get(k).length, PACK_SIZE_CAP)) * (SIDE_PACKS[k] ?? 1) / REPEAT_PACK_PENALTY ** (packUses.get(k) || 0), rng);
      pick = weightedPick(byPack.get(pack), (p) => (p.derived ? DERIVED_WEIGHT : 1) * (p.weight ?? 1), rng);
    } else {
      pool = prompts.filter(available);
      if (!pool.length) pool = prompts.filter((p) => !chosen.includes(p)); // tiny banks: allow same parent
      if (!pool.length) break;
      const oldest = Math.min(...pool.map((p) => lastSeen.get(p.id) ?? -1));
      const candidates = pool.filter((p) => (lastSeen.get(p.id) ?? -1) === oldest);
      pick = candidates[Math.floor(rng() * candidates.length)];
    }
    chosen.push(pick);
    usedParents.add(parentOf(pick));
    packUses.set(pick.pack, (packUses.get(pick.pack) || 0) + 1);
  }
  return chosen;
}

// ---------------------------------------------------------------- question types and round order
export const TYPES = {
  basic: ['everyday', 'category', 'twist', 'knowledge'],
  football: ['matchday', 'ball', 'nerd'],
};
export const TYPE_LABELS = {
  everyday: 'Everyday', category: 'Easy pickings', twist: 'Word twist', knowledge: 'Brainy',
  matchday: 'Matchday', ball: 'Ball knowledge', nerd: 'Proper nerd',
};
const WORD_PACKS = ['words-language', 'word-play'];

/** A prompt's type; older prompts without one get it from their pack. */
export function typeOf(p) {
  if (p.type && !p.derived) return p.type;
  if (p.derived || WORD_PACKS.includes(p.pack)) return p.asOf || p.id.startsWith('fb-') ? 'nerd' : 'twist';
  if (p.id.startsWith('fb-')) return p.hard ? 'nerd' : 'ball';
  return p.hard ? 'knowledge' : 'category';
}

/** How many of each type a mixed round of 7 gets. Over many rounds: 57/29/9/5 and 43/43/14 percent. */
export function mixFor(mode, rng = Math.random) {
  if (mode === 'football') return { matchday: 3, ball: 3, nerd: 1 };
  return rng() < 0.65 ? { everyday: 4, category: 2, twist: 1 } : { everyday: 4, category: 2, knowledge: 1 };
}

/** Order a round: funny opener first, the most fun prompt last, never the same type twice in a row if avoidable. */
export function arrangeRound(chosen, rng = Math.random) {
  if (chosen.length < 3) return chosen.slice();
  const left = chosen.map((p) => ({ p, t: typeOf(p), r: rng() }));
  const take = (x) => { left.splice(left.indexOf(x), 1); return x; };
  const fun = (x) => (x.p.fun || 0) + x.r * 0.5;
  const best = (list, score) => list.reduce((a, b) => (score(b) > score(a) ? b : a));
  const count = (t) => left.filter((x) => x.t === t).length;
  const commonest = (list) => { const m = Math.max(...list.map((x) => count(x.t))); return list.filter((x) => count(x.t) === m); };
  const openers = left.filter((x) => x.p.opener);
  const first = take(best(openers.length ? openers : commonest(left), fun));
  // The closer comes from a type that still has to be spread out, so the middle can alternate.
  const last = take(best(commonest(left), fun));
  const out = [first];
  while (left.length) {
    const prev = out[out.length - 1].t;
    let options = left.filter((x) => x.t !== prev);
    if (left.length === 1 || !options.length) options = options.length ? options : left;
    else if (left.length === 2) {
      const ok = options.filter((x) => left.find((y) => y !== x).t !== last.t);
      if (ok.length) options = ok;
    }
    out.push(take(best(commonest(options), (x) => x.r)));
  }
  return [...out, last].map((x) => x.p);
}

/** Pick and order one round. `mix` (type → count) applies to mixed rounds; single packs pass null. */
export function pickRound(prompts, history = [], { n = 7, mix = null, rng = Math.random } = {}) {
  if (!mix) return arrangeRound(pickPrompts(prompts, history, n, rng), rng);
  const seen = new Set(history.flat());
  const chosen = [];
  for (const [type, count] of Object.entries(mix)) {
    const pool = prompts.filter((p) => typeOf(p) === type && !seen.has(p.id));
    if (pool.length) chosen.push(...pickPrompts(pool, [], count, rng));
  }
  if (chosen.length < n) {
    const have = new Set(chosen);
    chosen.push(...pickPrompts(prompts.filter((p) => !have.has(p)), history, n - chosen.length, rng));
  }
  return arrangeRound(chosen.slice(0, n), rng);
}
