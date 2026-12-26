// Challenge links: the same questions plus the score to beat, packed into the URL hash.
// Nothing is sent to a server. Format: #c=1.<b|f>.<tier letters>.<id>~<id>…
import { TIERS, PROMPTS_PER_ROUND } from './scoring.js';

const LETTERS = { o: 'obvious', c: 'common', n: 'niche', d: 'deep', k: 'king', x: 'invalid' };
const LETTER_OF = Object.fromEntries(Object.entries(LETTERS).map(([l, t]) => [t, l]));
const ID_RE = /^[a-z0-9-]{1,80}$/;

export function totalOf(tiers) {
  return tiers.reduce((sum, t) => sum + TIERS[t].points, 0);
}

export function encodeChallenge({ mode, ids, tiers }) {
  return `#c=1.${mode === 'football' ? 'f' : 'b'}.${tiers.map((t) => LETTER_OF[t] || 'x').join('')}.${ids.join('~')}`;
}

/** Returns { mode, ids, tiers, total } or null if the hash is not a valid challenge. */
export function decodeChallenge(hash) {
  const m = /^#c=1\.([bf])\.([ocndkx]+)\.(.+)$/.exec(String(hash || ''));
  if (!m) return null;
  let list;
  try { list = decodeURIComponent(m[3]).split('~'); } catch { return null; }
  if (list.length !== m[2].length || list.length > PROMPTS_PER_ROUND) return null;
  if (!list.every((id) => ID_RE.test(id)) || new Set(list).size !== list.length) return null;
  const tiers = [...m[2]].map((l) => LETTERS[l]);
  return { mode: m[1] === 'f' ? 'football' : 'basic', ids: list, tiers, total: totalOf(tiers) };
}

/** Players ranked best first; equal scores share a place. */
export function standings(players) {
  const sorted = [...players].sort((a, b) => b.total - a.total);
  return sorted.map((p) => ({ ...p, place: sorted.findIndex((q) => q.total === p.total) + 1 }));
}
