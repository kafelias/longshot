// Web Audio sound effects. No audio files.
// The AudioContext is created lazily on the first sound after a user gesture.

let ctx = null;
let enabled = true;

export function setSoundEnabled(on) {
  enabled = !!on;
}

function audio() {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a click/keypress handler so mobile browsers unlock audio. */
export function unlockAudio() {
  audio();
}

function tone(freq, { start = 0, dur = 0.18, type = 'sine', gain = 0.12 } = {}) {
  const ac = audio();
  if (!ac) return;
  try {
    const t0 = ac.currentTime + start;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  } catch { /* ignore */ }
}

/** Soft tick for the last seconds of the timer. */
export function tick() {
  tone(1100, { dur: 0.05, type: 'triangle', gain: 0.04 });
}

/** Neutral chime on submit. */
export function submitChime() {
  tone(660, { dur: 0.12, gain: 0.06 });
}

// Base pitch rises with rarity.
const TIER_NOTES = {
  invalid: [196, 165],
  obvious: [392],
  common: [440, 523],
  niche: [523, 659],
  deep: [587, 740, 880],
  king: [523, 659, 784, 1047],
};

/** Reveal chime: brighter and higher for rarer tiers, fanfare for a Long Shot. */
export function tierChime(tier) {
  if (tier === 'king') return fanfare();
  const notes = TIER_NOTES[tier] || TIER_NOTES.invalid;
  const type = tier === 'invalid' ? 'triangle' : 'square';
  notes.forEach((f, i) => tone(f, { start: i * 0.09, dur: 0.22, type, gain: type === 'square' ? 0.035 : 0.09 }));
}

export function fanfare() {
  const seq = [523, 659, 784, 1047, 784, 1047];
  seq.forEach((f, i) => tone(f, { start: i * 0.11, dur: i === seq.length - 1 ? 0.6 : 0.2, type: 'square', gain: 0.05 }));
  seq.forEach((f, i) => tone(f / 2, { start: i * 0.11, dur: 0.22, type: 'sine', gain: 0.05 }));
}

/** Soft key click while typing. */
export function key() {
  tone(300 + Math.random() * 60, { dur: 0.03, type: 'square', gain: 0.012 });
}

/** Rising sweep as the character takes off: longer for rarer tiers. */
export function launch(tier) {
  const steps = { obvious: 3, common: 5, niche: 8, deep: 12, king: 18 }[tier] || 0;
  for (let i = 0; i < steps; i++) tone(180 * 1.09 ** i, { start: i * 0.045, dur: 0.06, type: 'square', gain: 0.02 });
}

/** Little jingle when a rank flag goes by. */
export function rankUp() {
  [784, 988, 1175].forEach((f, i) => tone(f, { start: i * 0.07, dur: 0.12, type: 'square', gain: 0.035 }));
}
