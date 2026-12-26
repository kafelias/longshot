// All localStorage access lives here, wrapped in try/catch.
// If storage is unavailable (private mode, blocked), an in-memory map is used
// so the game still works for the current session.
//
// Keys:  nk:settings            – shared by both modes
//        nk:<mode>:stats        – aggregate stats per mode
//        nk:<mode>:history      – prompt ids of the last rounds per mode
//        nk:<mode>:reports      – "should count" / "tier is wrong" lists per mode
//        nk:<mode>:crowns       – 100-point answers found per mode
//        nk:<mode>:packs        – selected pack per mode

const memory = new Map();
export const HISTORY_ROUNDS = 300; // ~2,100 prompts: no repeats for a very long time

function backend() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return null;
    const probe = '__nk_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return null;
  }
}

function readRaw(key) {
  const ls = backend();
  try {
    if (ls) return ls.getItem(key);
  } catch { /* fall through */ }
  return memory.has(key) ? memory.get(key) : null;
}

function writeRaw(key, value) {
  const ls = backend();
  try {
    if (ls) { ls.setItem(key, value); return true; }
  } catch { /* quota or blocked: fall through */ }
  memory.set(key, value);
  return false;
}

function removeRaw(key) {
  memory.delete(key);
  const ls = backend();
  try { if (ls) ls.removeItem(key); } catch { /* ignore */ }
}

export function readJSON(key, fallback) {
  try {
    const raw = readRaw(key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key, value) {
  try {
    return writeRaw(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

const k = (mode, name) => `nk:${mode}:${name}`;

// ---------- settings (shared) ----------
export const DEFAULT_SETTINGS = { timer: 25, sound: true, reduceMotion: false };

export function loadSettings() {
  const s = readJSON('nk:settings', {});
  const out = { ...DEFAULT_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
  if (![25, 40, 0].includes(out.timer)) out.timer = 25;
  out.sound = !!out.sound;
  out.reduceMotion = !!out.reduceMotion;
  return out;
}

export function saveSettings(settings) {
  return writeJSON('nk:settings', { ...loadSettings(), ...settings });
}

// ---------- stats (per mode) ----------
const OLD_RANKS = { 'Duke of Niche': 'Duke', NICHEKING: 'Majesty', "Ballon d'Niche": 'GOAT' };

export function emptyStats() {
  return { played: 0, totalPoints: 0, best: null, rankCounts: {}, tierCounts: {}, packCounts: {} };
}

export function loadStats(mode) {
  const s = readJSON(k(mode, 'stats'), null);
  if (!s || typeof s !== 'object') return emptyStats();
  const out = { ...emptyStats(), ...s };
  // Rank names used before the game was renamed keep counting under their new names.
  for (const [old, name] of Object.entries(OLD_RANKS)) {
    if (!out.rankCounts[old]) continue;
    out.rankCounts[name] = (out.rankCounts[name] || 0) + out.rankCounts[old];
    delete out.rankCounts[old];
  }
  return out;
}

/** Record a finished round. Returns { stats, previousBest }. */
export function recordRound(mode, { total, rank, tiers, pack }) {
  const s = loadStats(mode);
  const previousBest = s.best;
  s.played += 1;
  s.totalPoints += total;
  if (s.best == null || total > s.best) s.best = total;
  s.rankCounts[rank] = (s.rankCounts[rank] || 0) + 1;
  for (const t of tiers) s.tierCounts[t] = (s.tierCounts[t] || 0) + 1;
  s.packCounts[pack] = (s.packCounts[pack] || 0) + 1;
  writeJSON(k(mode, 'stats'), s);
  return { stats: s, previousBest };
}

export function resetStats(mode) {
  removeRaw(k(mode, 'stats'));
  removeRaw(k(mode, 'history'));
}

// ---------- prompt history (per mode) ----------
export function loadHistory(mode) {
  const h = readJSON(k(mode, 'history'), []);
  return Array.isArray(h) ? h.filter(Array.isArray) : [];
}

export function pushHistory(mode, promptIds) {
  const h = loadHistory(mode);
  h.push(promptIds);
  while (h.length > HISTORY_ROUNDS) h.shift();
  writeJSON(k(mode, 'history'), h);
  return h;
}

// ---------- review reports (per mode) ----------
export function loadReports(mode) {
  const r = readJSON(k(mode, 'reports'), []);
  return Array.isArray(r) ? r : [];
}

/** kind: 'should-count' | 'tier-wrong' */
export function addReport(mode, item) {
  const r = loadReports(mode);
  const dup = r.some((x) => x.kind === item.kind && x.promptId === item.promptId && x.answer === item.answer);
  if (!dup) r.push({ ...item, at: new Date().toISOString() });
  writeJSON(k(mode, 'reports'), r);
  return r;
}

export function clearReports(mode) {
  removeRaw(k(mode, 'reports'));
}

// ---------- crown collection (per mode): every 100-point answer found ----------
export function loadCrowns(mode) {
  const c = readJSON(k(mode, 'crowns'), []);
  return Array.isArray(c) ? c.filter((x) => x && x.id && x.a) : [];
}

/** Returns true if this crown is new. */
export function addCrown(mode, { id, q, a }) {
  const c = loadCrowns(mode);
  if (c.some((x) => x.id === id && x.a === a)) return false;
  c.push({ id, q, a, at: new Date().toISOString() });
  writeJSON(k(mode, 'crowns'), c);
  return true;
}

// ---------- pack selection (per mode) ----------
export function loadPack(mode) {
  const p = readJSON(k(mode, 'packs'), 'all');
  return typeof p === 'string' ? p : 'all';
}

export function savePack(mode, pack) {
  writeJSON(k(mode, 'packs'), pack);
}

/** For tests. */
export function _clearMemory() {
  memory.clear();
}
