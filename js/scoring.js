// LONGSHOT scoring: tiers, points and rank titles.
// Kept separate from matching so a real answer-frequency database can replace
// the tier lookup later without touching the UI or matcher.
import { match, confirmSuggestion } from './matcher.js';
import { judgeWord } from './words.js';

export const TIERS = {
  obvious: { key: 'obvious', name: 'Basic', points: 10, emoji: '🥔' },
  common: { key: 'common', name: 'Common', points: 30, emoji: '🧂' },
  niche: { key: 'niche', name: 'Niche', points: 60, emoji: '🌶️' },
  deep: { key: 'deep', name: 'Deep Niche', points: 85, emoji: '💎' },
  king: { key: 'king', name: 'Long Shot', points: 100, emoji: '👑' },
  invalid: { key: 'invalid', name: 'No score', points: 0, emoji: '⬛' },
};

/** Valid tiers from most obvious to rarest. */
export const TIER_ORDER = ['obvious', 'common', 'niche', 'deep', 'king'];

export const PROMPTS_PER_ROUND = 7;
export const MAX_ROUND_SCORE = PROMPTS_PER_ROUND * TIERS.king.points; // 700

export const RANKS = {
  basic: [
    { min: 0, title: 'Peasant' },
    { min: 150, title: 'Squire' },
    { min: 300, title: 'Knight' },
    { min: 450, title: 'Duke' },
    { min: 600, title: 'Majesty' },
  ],
  football: [
    { min: 0, title: 'Sunday League' },
    { min: 150, title: 'Academy Prospect' },
    { min: 300, title: 'First Team' },
    { min: 450, title: 'Captain' },
    { min: 600, title: 'GOAT' },
  ],
};

export function tierInfo(tier) {
  return TIERS[tier] || TIERS.invalid;
}

export function pointsFor(tier) {
  return tierInfo(tier).points;
}

/** Rank title for a round total in the given mode. */
export function rankFor(total, mode = 'basic') {
  const table = RANKS[mode] || RANKS.basic;
  let title = table[0].title;
  for (const r of table) if (total >= r.min) title = r.title;
  return title;
}

function withPoints(m) {
  const tier = m.status === 'valid' ? m.tier : 'invalid';
  return { ...m, tier, points: pointsFor(tier) };
}

/** Match and score one answer. */
export function scoreAnswer(prompt, input, dict = null) {
  if (prompt.kind === 'dict') {
    if (!dict) throw new Error('dictionary prompt scored without a dictionary');
    return withPoints(judgeWord(prompt, input, dict));
  }
  return withPoints(match(prompt, input));
}

/** Score after the player confirms a "Did you mean" suggestion. */
export function scoreConfirmed(prompt, input, answerName) {
  return withPoints(confirmSuggestion(prompt, input, answerName));
}

/**
 * Up to n example answers rarer than the player's tier, rarest-first mix.
 * Invalid → examples from any tier (preferring rarer ones). King → other kings.
 */
export function rarerExamples(prompt, tier, n = 3, rng = Math.random, exclude = '') {
  const rank = TIER_ORDER.indexOf(tier);
  let pool = (prompt.answers || []).filter((a) => a.a !== exclude && !a.quiet);
  if (tier === 'king') pool = pool.filter((a) => a.tier === 'king');
  else if (rank >= 0) pool = pool.filter((a) => TIER_ORDER.indexOf(a.tier) > rank);
  else pool = pool.filter((a) => TIER_ORDER.indexOf(a.tier) >= 2);
  const shuffled = pool.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  // One from each rarer tier first (rarest first), then fill up at random.
  const spread = [...TIER_ORDER].reverse().map((t) => shuffled.find((x) => x.tier === t)).filter(Boolean);
  const picked = [...spread, ...shuffled.filter((x) => !spread.includes(x))].slice(0, n);
  picked.sort((x, y) => TIER_ORDER.indexOf(x.tier) - TIER_ORDER.indexOf(y.tier));
  return picked.map((a) => ({ a: a.a, tier: a.tier }));
}

/** The copyable result text. */
export function shareText({ header, roundNumber, tiers, total, rank }) {
  const line = tiers.map((t) => tierInfo(t).emoji).join('');
  return `${header} Round ${roundNumber}\n${line}\n${total} pts · ${rank}`;
}
