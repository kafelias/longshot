// LONGSHOT – screens, UI and game loop.
import { scoreAnswer, scoreConfirmed, rankFor, shareText, tierInfo, TIER_ORDER, RANKS, PROMPTS_PER_ROUND, MAX_ROUND_SCORE } from './scoring.js';
import * as store from './storage.js';
import * as sfx from './audio.js';
import { pickRound, mixFor, typeOf, TYPE_LABELS } from './round.js';
import { getMode, reactionFor, retryLine, shortWhy } from './modes.js';
import { parseDictionary } from './words.js';
import { deriveAll } from './derive.js';
import { createWorld } from './world.js';
import { paintIcon, paintLogo } from './pixel.js';
import { encodeChallenge, decodeChallenge, standings } from './challenge.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val == null || val === false) continue;
    if (key === 'class') node.className = val;
    else if (key === 'text') node.textContent = val;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), val);
    else node.setAttribute(key, val === true ? '' : val);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// ---------------------------------------------------------------- state
const app = {
  mode: 'basic',
  screen: 'home',
  settings: store.loadSettings(),
  manifest: null,
  packCache: new Map(),
  dict: null,
  dictPromise: null,
  round: null,
  duel: null, // { mode, ids, players: [{ name, total }], next, remote }
};

// ---------------------------------------------------------------- world
const LOGO = {
  basic: [['#fff3b8', '#ffd34d', '#ff9a3c'], '#a83a5c'],
  football: [['#ffffff', '#d9ffe4', '#7be39a'], '#1f7a4a'],
};
const world = createWorld($('#world'));
world.onRank = () => sfx.rankUp();
paintLogo($('[data-logo="basic"]'), ['LONG', 'SHOT'], ...LOGO.basic);
$$('[data-icon]').forEach((c) => paintIcon(c, c.dataset.icon));

/** Rank flags, your best score and a duel target, as things to fly past. */
function plantFlags(mode, duel) {
  const marks = RANKS[mode].filter((r) => r.min).map((r) => ({ pts: r.min, label: r.title, color: '#ffd34d', rank: true }));
  const best = store.loadStats(mode).best;
  if (duel) for (const p of duel.players) marks.push({ pts: p.total, label: `${p.name} ${p.total}`, color: '#ff7d8e', left: true });
  else if (best) marks.push({ pts: best, label: `Your best ${best}`, color: '#7fe3ff', left: true });
  world.setMarks(marks);
}

function renderPips() {
  const r = app.round;
  $('#pips').replaceChildren(...r.prompts.map((_, i) => el('i', { 'data-tier': r.results[i] ? r.results[i].result.tier : null, class: i === r.i && !r.results[i] ? 'on' : '' })));
}

// ---------------------------------------------------------------- data
/** Fetch JSON with a few retries (flaky mobile networks, busy dev servers). */
async function fetchJSON(url, tries = 3) {
  let lastError;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
      return await res.json();
    } catch (e) {
      lastError = e;
      if (attempt < tries - 1) await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function loadManifest() {
  if (app.manifest) return app.manifest;
  app.manifest = await fetchJSON('data/manifest.json');
  return app.manifest;
}

function packsForMode(mode) {
  return (app.manifest && app.manifest[mode]) || [];
}

async function loadPackFile(pack) {
  if (!app.packCache.has(pack.file)) {
    const p = fetchJSON(pack.file)
      .catch((e) => { app.packCache.delete(pack.file); throw e; });
    app.packCache.set(pack.file, p);
  }
  return app.packCache.get(pack.file);
}

async function loadDictionary() {
  if (app.dict) return app.dict;
  if (!app.dictPromise) {
    app.dictPromise = (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await fetch('data/words/dictionary.txt', { cache: 'no-cache' });
          if (!res.ok) throw new Error(`dictionary ${res.status}`);
          app.dict = parseDictionary(await res.text());
          return app.dict;
        } catch (e) {
          if (attempt >= 2) { app.dictPromise = null; throw e; }
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        }
      }
    })();
  }
  return app.dictPromise;
}

const promptCache = new Map(); // pack file → prompts incl. derived variants (stable objects for the matcher cache)
async function loadPrompts(mode, selection) {
  await loadManifest();
  const hard = selection === 'hard';
  const wanted = (p) => (selection === 'every' ? true : hard ? p.hard : p.count && (selection === 'all' || p.id === selection));
  const out = [];
  for (const pack of packsForMode(mode).filter(wanted)) {
    if (!promptCache.has(pack.file)) {
      const f = await loadPackFile(pack);
      const base = f.prompts.map((p) => ({ ...p, packName: f.name }));
      promptCache.set(pack.file, base.concat(deriveAll(base)));
    }
    out.push(...promptCache.get(pack.file).filter((p) => selection === 'every' || !!p.hard === hard));
  }
  return out;
}

function packName(mode, id) {
  if (id === 'all') return getMode(mode).allLabel;
  if (id === 'hard') return 'Hard mode';
  const p = packsForMode(mode).find((x) => x.id === id);
  return p ? p.name : id;
}

// ---------------------------------------------------------------- screens
function show(screen, { focus = true } = {}) {
  app.screen = screen;
  for (const s of $$('.screen')) s.hidden = s.id !== `screen-${screen}`;
  document.body.dataset.screen = screen;
  world.setSlot($(`#screen-${screen} .world-slot`));
  if (!['game', 'results', 'handover'].includes(screen)) { world.place(0); world.setMarks([]); }
  window.scrollTo(0, 0);
  if (focus) {
    const h = $(`#screen-${screen} h1, #screen-${screen} h2`);
    if (h) h.focus({ preventScroll: true });
  }
}

const MIN_PACK = 14; // two rounds; smaller packs only appear in the mix
const playable = (p) => p.count >= Math.min(MIN_PACK, p.minCount ?? MIN_PACK);

/** The saved pack, or "all" if that pack has no regular questions any more. */
function selectedPack(mode) {
  const id = store.loadPack(mode);
  const packs = packsForMode(mode);
  if (!packs.length || id === 'all') return id;
  const ok = id === 'hard' ? packs.some((p) => p.hard) : packs.some((p) => p.id === id && playable(p));
  return ok ? id : 'all';
}

function setMode(mode) {
  app.mode = getMode(mode).id;
  const m = getMode(app.mode);
  document.body.dataset.mode = app.mode;
  document.title = m.title;
  $$('[data-mode-title]').forEach((n) => { n.textContent = m.title; });
  $$('[data-mode-tagline]').forEach((n) => { n.textContent = m.tagline; });
  paintLogo($('#hub-logo'), app.mode === 'football' ? ['LONGSHOT', 'FOOTBALL'] : ['LONGSHOT'], ...LOGO[app.mode]);
  $$('[data-mode-meter]').forEach((n) => { n.textContent = m.meterIcon; });
  $$('[data-mode-howto]').forEach((n) => { n.textContent = m.howTo; });
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = app.mode === 'football' ? '#0b2347' : '#3a1d5c';
  world.setMode(app.mode);
}

function showHub() {
  setMode(app.mode);
  $('#hub-pack').textContent = packName(app.mode, selectedPack(app.mode));
  $('#crown-count').textContent = String(store.loadCrowns(app.mode).length);
  show('hub');
}

// ---------------------------------------------------------------- packs screen
async function showPacks() {
  try { await loadManifest(); } catch (e) { toast(e.message); return; }
  const list = $('#pack-list');
  list.replaceChildren();
  const current = selectedPack(app.mode);
  const packs = packsForMode(app.mode).filter(playable);
  const hardTotal = packsForMode(app.mode).reduce((n, p) => n + (p.hard || 0), 0);
  const total = packsForMode(app.mode).reduce((n, p) => n + (p.count || 0), 0);
  const options = [{ id: 'all', name: getMode(app.mode).allLabel, count: total }, ...packs];
  if (hardTotal) options.push({ id: 'hard', name: 'Hard mode 🧠', count: hardTotal });
  for (const p of options) {
    const btn = el('button', {
      class: 'pack-option', role: 'radio', 'aria-checked': String(p.id === current), 'data-pack': p.id,
      tabindex: p.id === current ? '0' : '-1',
      onclick: () => choosePack(p.id),
      onkeydown: (e) => {
        if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
        e.preventDefault();
        const all = $$('.pack-option', list);
        const i = all.indexOf(e.currentTarget);
        const next = all[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
        next.focus();
        choosePack(next.dataset.pack);
      },
    }, el('span', { text: p.name }), el('span', { class: 'count', text: p.id === 'hard' ? `${p.count} exam-style, never in the mix` : `${p.count || 0} questions` }));
    list.append(btn);
  }
  show('packs');
}

function choosePack(id) {
  store.savePack(app.mode, id);
  for (const b of $$('.pack-option')) {
    const on = b.dataset.pack === id;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  $('#hub-pack').textContent = packName(app.mode, id);
}

// ---------------------------------------------------------------- timer
const timer = {
  duration: 0, remaining: 0, deadline: 0, raf: 0, running: false, lastWhole: null, onEnd: null,
  start(seconds, onEnd) {
    this.stop();
    this.duration = seconds * 1000;
    this.remaining = this.duration;
    this.onEnd = onEnd;
    this.lastWhole = null;
    const box = $('#timer');
    box.hidden = !seconds;
    box.classList.remove('low');
    $('#timer-live').textContent = '';
    if (!seconds) return;
    this.resume();
  },
  resume() {
    if (!this.duration || this.running || this.remaining <= 0) return;
    this.running = true;
    this.deadline = performance.now() + this.remaining;
    const loop = () => {
      if (!this.running) return;
      this.remaining = Math.max(0, this.deadline - performance.now());
      this.render();
      if (this.remaining <= 0) {
        this.running = false;
        const cb = this.onEnd;
        this.onEnd = null;
        if (cb) cb();
        return;
      }
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  },
  pause() {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.remaining = Math.max(0, this.deadline - performance.now());
  },
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.onEnd = null;
  },
  render() {
    const secs = Math.ceil(this.remaining / 1000);
    $('#timer-bar').style.transform = `scaleX(${this.remaining / this.duration})`;
    $('#timer-secs').textContent = String(secs);
    const low = this.remaining <= 5000;
    $('#timer').classList.toggle('low', low);
    if (secs !== this.lastWhole) {
      if (this.lastWhole != null && low && secs > 0) sfx.tick();
      if (secs === 10 || secs === 5) $('#timer-live').textContent = `${secs} seconds left`;
      this.lastWhole = secs;
    }
  },
};

// ---------------------------------------------------------------- game
async function startRound(duel = null) {
  sfx.unlockAudio();
  app.duel = duel;
  await loadManifest().catch(() => {});
  const selection = duel ? 'every' : selectedPack(app.mode);
  let prompts;
  try {
    prompts = await loadPrompts(app.mode, selection);
  } catch (e) {
    toast('Could not load prompts. Are you running from a local server?');
    console.warn(e);
    return;
  }
  if (!prompts.length) { toast('No prompts in this pack yet.'); return; }
  const history = store.loadHistory(app.mode);
  const chosen = duel
    ? duel.ids.map((id) => prompts.find((p) => p.id === id)).filter(Boolean)
    : pickRound(prompts, history, { n: PROMPTS_PER_ROUND, mix: selection === 'all' ? mixFor(app.mode) : null });
  if (duel && chosen.length !== duel.ids.length) {
    app.duel = null;
    toast('These questions have changed since the challenge was made. Start a new one!');
    showHub();
    return;
  }
  if (chosen.some((p) => p.kind === 'dict')) {
    try { await loadDictionary(); } catch (e) {
      toast('Could not load the dictionary. Check your connection.');
      console.warn(e);
      return;
    }
  }
  store.pushHistory(app.mode, chosen.map((p) => p.id));
  const stats = store.loadStats(app.mode);
  app.round = {
    mode: app.mode, selection: duel ? 'all' : selection, prompts: chosen, i: 0, results: [], total: 0,
    phase: 'answer', roundNumber: stats.played + 1, revealAt: 0, tries: [],
  };
  const target = duel ? Math.max(...duel.players.map((p) => p.total)) : null;
  $('#game-target').hidden = target == null;
  $('#game-target').textContent = target == null ? '' : `Beat ${target}`;
  updateMeter(0, false);
  world.place(0);
  plantFlags(app.mode, duel);
  renderPips();
  show('game', { focus: false });
  countdown();
}

function setPhase(phase) {
  app.round.phase = phase;
  $('#screen-game').dataset.phase = phase;
}

/** "3-2-1" before question 1 only. Enter or a tap skips it. */
function countdown() {
  const r = app.round;
  setPhase('count');
  $('#reveal').hidden = true;
  // The input stays focused, so the phone keyboard is already open when question 1 appears.
  $('.prompt-area').hidden = false;
  $('#prompt-text').textContent = 'Get ready…';
  $('#timer').hidden = true;
  $('#answer-form').hidden = false;
  for (const id of ['#answer-hint', '#try-feedback', '#try-dym', '#tries']) $(id).hidden = true;
  $('#progress').textContent = `1 / ${r.prompts.length}`;
  $('#game-pack').textContent = '';
  const input = $('#answer-input');
  input.disabled = false;
  input.value = '';
  $('#submit-btn').hidden = false;
  input.focus({ preventScroll: true });
  const box = $('#countdown');
  box.hidden = false;
  let n = 3;
  const step = () => {
    if (app.round !== r || r.phase !== 'count') return;
    if (n === 0) { beginQuestions(); return; }
    box.textContent = String(n);
    box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
    sfx.tick();
    n -= 1;
    r.countTimer = setTimeout(step, 550);
  };
  step();
}

function beginQuestions() {
  const r = app.round;
  if (!r || r.phase !== 'count') return;
  clearTimeout(r.countTimer);
  $('#countdown').hidden = true;
  showPrompt();
}

function showPrompt() {
  const r = app.round;
  const p = r.prompts[r.i];
  setPhase('answer');
  r.tries = [];
  r.pending = null;
  $('#try-feedback').hidden = true;
  $('#try-dym').hidden = true;
  $('#tries').hidden = true;
  $('#skip-btn').hidden = false;
  $('#progress').textContent = `${r.i + 1} / ${r.prompts.length}`;
  $('#prompt-text').textContent = p.text;
  $('#game-pack').textContent = r.selection === 'all' ? TYPE_LABELS[typeOf(p)] : packName(r.mode, r.selection);
  $('#reveal').hidden = true;
  renderPips();
  const input = $('#answer-input');
  input.value = '';
  input.disabled = false;
  $('#submit-btn').disabled = false;
  $('#submit-btn').hidden = false;
  $('#answer-form').hidden = false;
  $('#answer-hint').hidden = false;
  $('.prompt-area').hidden = false;
  input.focus({ preventScroll: true });
  timer.start(app.settings.timer, () => submit(true));
}

function shakeForm() {
  const f = $('#answer-form');
  f.classList.remove('shake');
  void f.offsetWidth;
  f.classList.add('shake');
  world.stumble();
  $('#answer-input').focus({ preventScroll: true });
}

/** Submit the typed answer. Wrong answers are free retries; only valid answers, timeouts and skips end the prompt. */
function submit(timedOut = false, skipped = false) {
  const r = app.round;
  if (!r || r.phase !== 'answer') return;
  const input = $('#answer-input');
  const prompt = r.prompts[r.i];
  if (timedOut || skipped) {
    endPrompt({ status: 'timeout', input: '', tier: 'invalid', points: 0 }, '', { timedOut: true, skipped });
    return;
  }
  const value = input.value;
  if (!value.trim() && r.pending) { r.pending(); return; } // Enter accepts "Did you mean X?"
  if (!value.trim()) { shakeForm(); return; }
  const result = scoreAnswer(prompt, value, app.dict);
  if (result.status === 'valid') { endPrompt(result, value); return; }
  const key = value.trim().toLowerCase();
  if (r.tries.some((t) => t.toLowerCase() === key)) { shakeForm(); input.select(); return; }
  r.tries.push(value.trim());
  showTryFeedback(prompt, result, value);
  input.value = '';
  shakeForm();
}

function whyLines(result) {
  const out = [];
  if (result.wrong && result.status === 'invalid') {
    if (result.via === 'fuzzy') out.push(`Looks like “${result.wrong.a}”.`);
    if (result.wrong.why) out.push(result.wrong.why);
  }
  if (result.note) out.push(result.note);
  return out;
}

function showTryFeedback(prompt, result, value) {
  const r = app.round;
  const fb = $('#try-feedback');
  const ambiguous = result.status === 'ambiguous';
  fb.replaceChildren(ambiguous ? 'Did you mean…' : retryLine(r.mode));
  let why = '';
  if (ambiguous) why = result.note || '';
  else if (result.wrong && result.status === 'invalid') why = shortWhy(result.wrong.why);
  else if (result.note) why = result.note;
  if (why) fb.append(el('span', { class: 'why', text: why }));
  fb.hidden = false;
  fb.classList.remove('pop'); void fb.offsetWidth; fb.classList.add('pop');

  const dym = $('#try-dym');
  dym.replaceChildren();
  r.pending = null;
  if (ambiguous && result.suggestions && result.suggestions.length) {
    const accept = (name) => { if (r.phase === 'answer') endPrompt(scoreConfirmed(prompt, value, name), value, { confirmed: true }); };
    r.pending = () => accept(result.suggestions[0]);
    for (const name of result.suggestions.slice(0, 4)) {
      dym.append(el('button', { type: 'button', class: 'btn btn-small', onclick: () => accept(name) },
        `Yes, ${name}`, name === result.suggestions[0] ? el('kbd', { text: '↵' }) : null));
    }
    dym.hidden = false;
  } else {
    dym.hidden = true;
  }
  const tries = $('#tries');
  tries.replaceChildren('Tried: ', ...r.tries.flatMap((t, i) => [i ? ' · ' : '', el('s', { text: t })]));
  tries.hidden = false;
  sfx.tick();
}

function endPrompt(result, value, { timedOut = false, skipped = false, confirmed = false } = {}) {
  const r = app.round;
  timer.stop();
  setPhase('reveal');
  r.pending = null;
  const input = $('#answer-input');
  input.disabled = true;
  $('#submit-btn').disabled = true;
  $('#submit-btn').hidden = true;
  $('#skip-btn').hidden = true;
  $('#try-feedback').hidden = true;
  $('#try-dym').hidden = true;
  $('#tries').hidden = true;
  const prompt = r.prompts[r.i];
  const tries = r.tries.slice();
  const entry = { prompt, input: value || '', result, timedOut, skipped, tries, confirmed, reported: false };
  r.results.push(entry);
  r.total += result.points;
  const guest = app.duel && !app.duel.remote;
  if (result.tier === 'king' && !guest) {
    entry.newCrown = store.addCrown(r.mode, { id: prompt.id, q: prompt.text, a: result.answer });
  }
  if (!timedOut) sfx.submitChime();
  renderReveal(entry, true);
}

function renderReveal(entry, first) {
  const r = app.round;
  const { prompt, result, timedOut } = entry;
  const tier = result.tier;
  const info = tierInfo(tier);

  $('.prompt-area').hidden = false;
  $('#answer-form').hidden = true;
  $('#answer-hint').hidden = true;
  $('#reveal').hidden = false;
  const loot = $('#loot');
  loot.dataset.tier = tier;
  renderPips();
  $('#tier-emoji').textContent = info.emoji;
  $('#tier-name').textContent = entry.skipped ? 'Skipped' : timedOut ? "Time's up" : info.name;
  $('#tier-points').textContent = `+${info.points}`;
  loot.classList.remove('pop'); void loot.offsetWidth; loot.classList.add('pop');
  if (first) {
    // The flight plays first, then the details slide in. Next works the whole time.
    const flight = world.climb(r.total, tier, info.points);
    const panel = $('#reveal');
    clearTimeout(r.flightTimer);
    panel.classList.toggle('flying', flight > 0);
    if (flight) r.flightTimer = setTimeout(() => panel.classList.remove('flying'), flight * 1000);
  }

  const reaction = $('#reaction');
  reaction.textContent = reactionFor(r.mode, tier, timedOut, Math.random, result.status === 'ambiguous', entry.skipped);
  reaction.classList.remove('pop');
  void reaction.offsetWidth;
  reaction.classList.add('pop');

  // verdict line
  const verdict = $('#verdict');
  verdict.replaceChildren();
  const typed = el('q', { text: entry.input.trim() });
  if (timedOut) {
    const how = entry.skipped ? 'Skipped' : 'Out of time';
    if (entry.tries.length) verdict.append(`${how}. You tried: `, ...entry.tries.flatMap((t, i) => [i ? ', ' : '', el('q', { text: t })]));
    else verdict.append(entry.skipped ? 'Skipped. No points, no shame.' : 'No answer in time.');
  } else if (result.status === 'valid') {
    const sameAsTyped = result.via === 'exact';
    if (sameAsTyped) verdict.append(el('strong', { text: result.answer }));
    else verdict.append('You typed ', typed, ' → ', el('strong', { text: result.answer }));
  } else if (result.status === 'ambiguous') {
    verdict.append(typed, ' is too close to call.');
  } else {
    verdict.append(typed, " doesn't count.");
  }

  const why = $('#why');
  const whyText = whyLines(result);
  if (entry.confirmed && result.note) whyText.splice(0, whyText.length, result.note);
  why.textContent = whyText.join(' ');
  why.hidden = !whyText.length;

  // did you mean
  const dym = $('#dym');
  dym.replaceChildren();
  if (result.status === 'ambiguous' && result.suggestions && result.suggestions.length && !entry.confirmed) {
    dym.append(el('p', { text: 'Did you mean…' }));
    for (const s of result.suggestions) {
      dym.append(el('button', { class: 'btn btn-small', onclick: () => confirmSuggestion(entry, s) }, `Yes, ${s}`));
    }
    dym.hidden = false;
  } else {
    dym.hidden = true;
  }

  // Better answers stay secret, so they can still be found in a later round.
  // Only a player who finds the crown jewel gets to read its line.
  const jewel = $('#jewel');
  const found = !!prompt.jewel && result.answer === prompt.jewel.a;
  jewel.replaceChildren();
  jewel.hidden = !found;
  if (found) {
    jewel.append(el('span', { class: 'jewel-tag', text: '👑 You found the crown jewel' }),
      el('span', { class: 'jewel-line', text: prompt.jewel.line }));
  }
  $('#new-crown').hidden = !entry.newCrown;

  // rules
  const rules = $('#rules');
  rules.hidden = !prompt.notes;
  $('#rules-text').textContent = prompt.notes || '';

  // report button
  const rep = $('#report-btn');
  if (timedOut && !entry.tries.length) {
    rep.hidden = true;
  } else {
    rep.hidden = false;
    rep.disabled = entry.reported;
    rep.textContent = entry.reported ? 'Saved for review ✓' : result.status === 'valid' ? 'This tier is wrong' : (entry.tries.length > 1 ? 'One of my answers should count' : 'My answer should count');
  }

  $('#next-btn').textContent = r.i + 1 >= r.prompts.length ? 'See results' : 'Next';
  updateMeter(r.total, true);
  if (first || entry.confirmed) { sfx.launch(tier); sfx.tierChime(tier); }
  r.revealAt = performance.now();
  $('#next-btn').focus({ preventScroll: true });
  $('#console').scrollTop = 0;
}

function confirmSuggestion(entry, name) {
  if (entry.confirmed) return;
  const r = app.round;
  const rescored = scoreConfirmed(entry.prompt, entry.input, name);
  r.total += rescored.points - entry.result.points;
  entry.result = rescored;
  entry.confirmed = true;
  renderReveal(entry, false);
  world.climb(r.total, rescored.tier, rescored.points);
}

function report() {
  const r = app.round;
  const entry = r && r.results[r.results.length - 1];
  if (!entry || entry.reported) return;
  const valid = entry.result.status === 'valid';
  const answers = valid ? [entry.input.trim()] : entry.tries;
  for (const answer of answers) {
    store.addReport(r.mode, {
      kind: valid ? 'tier-wrong' : 'should-count', promptId: entry.prompt.id, prompt: entry.prompt.text, answer,
      matched: valid ? entry.result.answer : null, tier: entry.result.tier,
    });
  }
  entry.reported = true;
  const rep = $('#report-btn');
  rep.textContent = 'Saved for review ✓';
  rep.disabled = true;
  toast('Saved. Find it in Settings.');
  $('#next-btn').focus();
}

function next() {
  const r = app.round;
  if (!r || r.phase !== 'reveal') return;
  r.i += 1;
  if (r.i >= r.prompts.length) finishRound();
  else showPrompt();
}

function updateMeter(total, animate) {
  const fill = $('#meter-fill');
  if (!animate) { fill.style.transition = 'none'; void fill.offsetWidth; }
  fill.style.height = `${Math.min(100, (total / MAX_ROUND_SCORE) * 100)}%`;
  if (!animate) requestAnimationFrame(() => { fill.style.transition = ''; });
  $('#meter-points').textContent = String(total);
  $('.meter').classList.toggle('full', total >= RANKS[app.mode][RANKS[app.mode].length - 1].min);
}

// ---------------------------------------------------------------- results
function finishRound() {
  const r = app.round;
  setPhase('done');
  timer.stop();
  const tiers = r.results.map((x) => x.result.tier);
  const rank = rankFor(r.total, r.mode);
  const duel = app.duel;
  // On a passed phone the next player isn't the owner, so their round stays out of the owner's stats.
  const guest = !!duel && !duel.remote;
  const { previousBest } = guest ? { previousBest: null } : store.recordRound(r.mode, { total: r.total, rank, tiers, pack: r.selection });
  const me = { name: duel ? duel.next : 'Player 1', total: r.total };
  r.players = [...(duel ? duel.players : []), me];
  r.tiers = tiers;
  r.share = shareText({ header: getMode(r.mode).shareHeader, roundNumber: r.roundNumber, tiers, total: r.total, rank });

  $('#results-round').textContent = `${getMode(r.mode).title} · ${guest ? me.name : `Round ${r.roundNumber}`}`;
  $('#results-total').textContent = String(r.total);
  $('#results-rank').textContent = rank;
  $('#results-emoji').textContent = tiers.map((t) => tierInfo(t).emoji).join('');
  const top = r.results.filter((x) => x.result.status === 'valid').sort((a, b) => b.result.points - a.result.points)[0];
  $('#results-best').hidden = !top;
  if (top) $('#results-best').replaceChildren('Best answer: ', el('strong', { text: top.result.answer }), ` ${tierInfo(top.result.tier).emoji}`);
  const nextRank = RANKS[r.mode].find((x) => x.min > r.total);
  $('#results-nudge').hidden = !nextRank || nextRank.min - r.total > 60;
  if (nextRank) $('#results-nudge').textContent = `${nextRank.min - r.total} ${nextRank.min - r.total === 1 ? 'point' : 'points'} from ${nextRank.title}`;
  const pb = $('#results-pb');
  pb.classList.remove('new');
  if (guest) pb.textContent = '';
  else if (previousBest == null) pb.textContent = r.total ? 'Your first round. That score is your personal best!' : 'Your first round. It can only go up from here!';
  else if (r.total > previousBest) { pb.textContent = `New personal best! Previous: ${previousBest}`; pb.classList.add('new'); }
  else if (r.total === previousBest) pb.textContent = `Matched your personal best of ${previousBest}.`;
  else pb.textContent = `Personal best: ${previousBest} (${previousBest - r.total} more to beat it)`;

  renderStandings(r, me);

  const list = $('#breakdown');
  list.replaceChildren();
  for (const x of r.results) {
    const info = tierInfo(x.result.tier);
    const ans = x.result.status === 'valid' ? x.result.answer : x.skipped ? '(skipped)' : x.tries.length ? `(out of time · tried ${x.tries.length})` : '(no answer)';
    list.append(el('li', {},
      el('span', { class: 'b-emoji', 'aria-hidden': 'true', text: info.emoji }),
      el('div', {}, el('div', { class: 'b-prompt', text: x.prompt.text }), el('div', { class: 'b-answer', text: ans })),
      el('span', { class: 'b-points', text: `${info.points}` }, el('span', { class: 'sr-only', text: ` points, ${info.name}` })),
    ));
  }
  show('results');
  world.cheer(r.total >= 150);
  if (r.total >= 600) sfx.fanfare();
}

// ---------------------------------------------------------------- duels
function renderStandings(r, me) {
  const box = $('#standings');
  const line = $('#duel-line');
  box.replaceChildren();
  box.hidden = line.hidden = r.players.length < 2;
  if (box.hidden) return;
  const ranked = standings(r.players);
  const best = ranked[0].total;
  const winners = ranked.filter((p) => p.total === best);
  const you = !!app.duel.remote;
  if (winners.length > 1) line.textContent = "It's a draw! Somebody call for a rematch.";
  else if (winners[0].name === me.name) line.textContent = you ? `You won by ${best - ranked[1].total}! Tell them immediately.` : `${me.name} takes it by ${best - ranked[1].total}!`;
  else line.textContent = you ? `You lost by ${best - me.total}. Delete the evidence.` : `${winners[0].name} stays on top, ${best - me.total} ahead of ${me.name}.`;
  for (const p of ranked) {
    box.append(el('li', { class: p.name === me.name ? 'me' : '' },
      el('span', { class: 's-place', text: ['🥇', '🥈', '🥉'][p.place - 1] || `${p.place}.` }),
      el('span', { class: 's-name', text: p.name }), el('strong', { text: `${p.total} pts` })));
  }
}

/** Hand-over screen: hides the previous answers and shows the score to beat. */
function showHandover(duel) {
  app.duel = duel;
  const best = Math.max(...duel.players.map((p) => p.total));
  const count = duel.ids.length;
  $('#handover-title').textContent = duel.remote ? "You've been challenged!" : `Pass the phone to ${duel.next}`;
  $('#handover-text').textContent = `${count === 1 ? 'The same question' : `The same ${count} questions`}. Score to beat:`;
  $('#handover-score').textContent = String(best);
  show('handover');
}

function passPhone() {
  const r = app.round;
  if (!r || r.phase !== 'done') return;
  const players = r.players.map((p) => ({ ...p, name: p.name === 'You' ? 'Player 1' : p.name }));
  const next = `Player ${players.filter((p) => p.name.startsWith('Player ')).length + 1}`;
  showHandover({ mode: r.mode, ids: r.prompts.map((p) => p.id), players, next, remote: false });
}

async function copyChallenge() {
  const r = app.round;
  if (!r || r.phase !== 'done') return;
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const url = `${location.origin}${location.pathname}${encodeChallenge({ mode: r.mode, ids: r.prompts.map((p) => p.id), tiers: r.tiers })}`;
  const ok = await copyText(`${getMode(r.mode).shareHeader}\nI got ${r.total} pts. Same questions, your turn:\n${url}`);
  if (!ok) toast('Could not copy the link.');
  else toast(local ? 'Link copied, but it only opens on this computer until the game is online.' : 'Challenge link copied. Send it!');
}

function openChallengeFromUrl() {
  const c = decodeChallenge(location.hash);
  if (!c) return false;
  history.replaceState(null, '', location.pathname + location.search); // reloading shouldn't restart the challenge
  setMode(c.mode);
  showHandover({ mode: c.mode, ids: c.ids, players: [{ name: 'Your friend', total: c.total }], next: 'You', remote: true });
  return true;
}

async function copyResult() {
  const text = app.round && app.round.share;
  if (!text) return;
  const ok = await copyText(text);
  toast(ok ? 'Result copied!' : 'Could not copy. Select and copy manually.');
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall back */ }
  try {
    const ta = el('textarea', { readonly: true, style: 'position:fixed;opacity:0;top:0;left:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- pause
function openPause() {
  if (app.screen !== 'game' || !app.round || ['done', 'count'].includes(app.round.phase)) return;
  timer.pause();
  $('#pause').hidden = false;
  $('#pause [data-action="resume"]').focus();
}

function closePause() {
  $('#pause').hidden = true;
  if (app.round && app.round.phase === 'answer') {
    timer.resume();
    $('#answer-input').focus({ preventScroll: true });
  } else {
    $('#next-btn').focus();
  }
}

function quitRound() {
  $('#pause').hidden = true;
  timer.stop();
  app.round = null;
  showHub();
}

// ---------------------------------------------------------------- confirm dialog
function confirmDialog(text) {
  return new Promise((resolve) => {
    const box = $('#confirm');
    $('#confirm-text').textContent = text;
    box.hidden = false;
    const yes = $('#confirm-yes');
    const no = $('#confirm-no');
    const prev = document.activeElement;
    const done = (v) => {
      box.hidden = true;
      yes.onclick = null; no.onclick = null; box.onkeydown = null;
      if (prev && prev.focus) prev.focus();
      resolve(v);
    };
    yes.onclick = () => done(true);
    no.onclick = () => done(false);
    box.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    no.focus();
  });
}

// ---------------------------------------------------------------- stats
async function showStats() {
  try { await loadManifest(); } catch { /* names fall back to ids */ }
  const s = store.loadStats(app.mode);
  const body = $('#stats-body');
  body.replaceChildren();
  if (!s.played) {
    body.append(el('p', { class: 'muted', text: 'No rounds yet. Play one and your stats show up here.' }));
    show('stats');
    return;
  }
  const avg = Math.round(s.totalPoints / s.played);
  const topPack = Object.entries(s.packCounts).sort((a, b) => b[1] - a[1])[0];
  body.append(el('div', { class: 'stat-grid' },
    statBox(s.played, 'Rounds played'),
    statBox(avg, 'Average score'),
    statBox(s.best ?? 0, 'Best score'),
    statBox(topPack ? packName(app.mode, topPack[0]) : '–', 'Most played pack'),
  ));
  const ranks = RANKS[app.mode].map((x) => [x.title, s.rankCounts[x.title] || 0]);
  body.append(el('h2', { class: 'section-title', text: 'Rank distribution' }), bars(ranks));
  const tiers = [...TIER_ORDER, 'invalid'].map((t) => [`${tierInfo(t).emoji} ${tierInfo(t).name}`, s.tierCounts[t] || 0]);
  body.append(el('h2', { class: 'section-title', text: 'Answer tiers' }), bars(tiers));
  show('stats');
}

function statBox(value, label) {
  return el('div', { class: 'stat' }, el('b', { text: String(value) }), el('span', { text: label }));
}

function bars(rows) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return el('div', { class: 'bars' }, rows.map(([label, n]) => el('div', { class: 'bar-row' },
    el('span', { text: label }),
    el('div', { class: 'bar-track', 'aria-hidden': 'true' }, el('div', { class: 'bar-fill', style: `width:${(n / max) * 100}%` })),
    el('span', { class: 'n', text: String(n) }),
  )));
}

// ---------------------------------------------------------------- crown collection
function showCrowns() {
  const crowns = store.loadCrowns(app.mode);
  $('#crowns-total').textContent = crowns.length === 1 ? '1 crown found' : `${crowns.length} crowns found`;
  const list = $('#crowns-list');
  list.replaceChildren();
  if (!crowns.length) list.append(el('p', { class: 'muted', text: 'Empty. Find a 100-point answer and it hangs here forever.' }));
  for (const c of crowns.slice().reverse()) {
    list.append(el('div', { class: 'crown-item' }, el('strong', { text: `👑 ${c.a}` }), el('small', { text: c.q })));
  }
  show('crowns');
}

// ---------------------------------------------------------------- settings
function showSettings() {
  const s = app.settings;
  $$('input[name="timer"]').forEach((i) => { i.checked = Number(i.value) === s.timer; });
  $('#set-sound').checked = s.sound;
  $('#set-motion').checked = s.reduceMotion;
  $('#reports-mode').textContent = `(${getMode(app.mode).title})`;
  renderReports();
  show('settings');
}

function renderReports() {
  const list = $('#reports-list');
  list.replaceChildren();
  const items = store.loadReports(app.mode);
  if (!items.length) {
    list.append(el('p', { class: 'muted', text: 'Nothing flagged yet.' }));
    return;
  }
  for (const it of items.slice().reverse()) {
    const label = it.kind === 'tier-wrong' ? 'Tier is wrong' : 'Should count';
    list.append(el('div', { class: 'report-item' },
      el('strong', { text: it.answer }), ` · ${label}${it.matched ? ` (matched ${it.matched}, ${tierInfo(it.tier).name})` : ''}`,
      el('small', { text: `${it.promptId} · ${it.prompt || ''}` })));
  }
}

function applySettings() {
  sfx.setSoundEnabled(app.settings.sound);
  const reduce = app.settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.body.classList.toggle('reduce-motion', reduce);
  world.setStill(reduce);
}

function updateSetting(patch) {
  app.settings = { ...app.settings, ...patch };
  store.saveSettings(app.settings);
  app.settings = store.loadSettings();
  applySettings();
}

function exportReports() {
  const items = store.loadReports(app.mode);
  const blob = new Blob([JSON.stringify({ mode: app.mode, exported: new Date().toISOString(), items }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `longshot-${app.mode}-review.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- how to
function showHowto() {
  const ranks = RANKS[app.mode];
  const parts = ranks.map((r, i) => `${r.title} ${r.min}–${i + 1 < ranks.length ? ranks[i + 1].min - 1 : MAX_ROUND_SCORE}`);
  $('#howto-ranks').textContent = `Round ranks (max ${MAX_ROUND_SCORE}): ${parts.join(' · ')}`;
  show('howto');
}

// ---------------------------------------------------------------- misc UI
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/** The game screen fills exactly the area above the on-screen keyboard. */
function fitViewport() {
  const vv = window.visualViewport;
  const root = document.documentElement.style;
  const height = vv ? vv.height : window.innerHeight;
  root.setProperty('--vh', `${Math.round(height)}px`);
  root.setProperty('--vt', `${Math.round(vv ? vv.offsetTop : 0)}px`);
  document.body.classList.toggle('short', height < 460);
}

// ---------------------------------------------------------------- events
const actions = {
  mode: (btn) => { setMode(btn.dataset.mode); sfx.unlockAudio(); showHub(); },
  home: () => { setMode('basic'); show('home'); },
  hub: () => showHub(),
  play: () => startRound(),
  duel: () => { if (app.duel) startRound(app.duel); },
  pass: () => passPhone(),
  challenge: () => copyChallenge(),
  packs: () => showPacks(),
  stats: () => showStats(),
  crowns: () => showCrowns(),
  settings: () => showSettings(),
  howto: () => showHowto(),
  next: () => next(),
  report: () => report(),
  pause: () => openPause(),
  resume: () => closePause(),
  quit: () => quitRound(),
  copy: () => copyResult(),
  'export-reports': () => exportReports(),
  'copy-reports': async () => {
    const ok = await copyText(JSON.stringify(store.loadReports(app.mode), null, 2));
    toast(ok ? 'Review list copied' : 'Could not copy');
  },
  'clear-reports': async () => {
    if (await confirmDialog('Clear your answer review list for this mode?')) { store.clearReports(app.mode); renderReports(); }
  },
  'reset-stats': async () => {
    if (await confirmDialog(`Reset all ${getMode(app.mode).title} stats and question history? This cannot be undone. Your crowns stay.`)) {
      store.resetStats(app.mode);
      toast('Stats reset');
    }
  },
};

actions.skip = () => submit(false, true);

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const fn = actions[btn.dataset.action];
  if (fn) fn(btn);
});

$('#countdown').addEventListener('click', () => beginQuestions());

$('#answer-form').addEventListener('submit', (e) => {
  e.preventDefault();
  sfx.unlockAudio();
  submit(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#confirm').hidden) return;
    if (!$('#pause').hidden) { e.preventDefault(); closePause(); return; }
    if (app.screen === 'game') { e.preventDefault(); openPause(); }
    return;
  }
  if (e.key === 'Enter' && app.screen === 'game' && app.round && app.round.phase === 'count') {
    e.preventDefault();
    if (!e.repeat) beginQuestions();
    return;
  }
  if (e.key === 'Enter' && app.screen === 'results') {
    const a = document.activeElement;
    if (a && a.tagName === 'BUTTON') return;
    e.preventDefault();
    if (!e.repeat) startRound();
    return;
  }
  if (e.key === 'Enter' && app.screen === 'game' && app.round && app.round.phase === 'reveal' && $('#pause').hidden) {
    const a = document.activeElement;
    const onOtherControl = a && a !== $('#next-btn') && (a.tagName === 'BUTTON' || a.tagName === 'SUMMARY');
    if (onOtherControl) return; // let Enter activate the focused control ("Yes", report, rules)
    e.preventDefault();
    if (!e.repeat) next(); // a held key doesn't race through the round
  }
});

$$('input[name="timer"]').forEach((i) => i.addEventListener('change', () => updateSetting({ timer: Number(i.value) })));
$('#set-sound').addEventListener('change', (e) => { updateSetting({ sound: e.target.checked }); if (e.target.checked) { sfx.unlockAudio(); sfx.submitChime(); } });
$('#set-motion').addEventListener('change', (e) => updateSetting({ reduceMotion: e.target.checked }));
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', applySettings);
fitViewport();
for (const type of ['resize', 'scroll']) if (window.visualViewport) window.visualViewport.addEventListener(type, fitViewport);
window.addEventListener('resize', fitViewport);
$('#answer-input').addEventListener('input', () => { world.nudge(); sfx.key(); });

// Pause automatically when the tab is hidden mid-answer.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && app.screen === 'game' && app.round && app.round.phase === 'answer' && $('#pause').hidden) openPause();
});

// ---------------------------------------------------------------- boot
applySettings();
setMode('basic');
if (!openChallengeFromUrl()) show('home', { focus: false });
window.addEventListener('hashchange', () => { if (app.screen !== 'game') openChallengeFromUrl(); });
loadManifest().catch((e) => { console.warn(e); });
document.removeEventListener('click', window.__early);
if (window.__earlyTap && app.screen === 'home') window.__earlyTap.click(); // tapped before this file had loaded

// Exposed for end-to-end tests only (read-only helpers, no cheating API).
window.__nk = { get state() { return { screen: app.screen, mode: app.mode, round: app.round && { i: app.round.i, phase: app.round.phase, total: app.round.total, ids: app.round.prompts.map((p) => p.id) } }; } };
