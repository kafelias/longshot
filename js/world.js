// The game world: a tall pixel-art tower the character climbs. 700 points is the top.
// Purely visual. It reads no answers and never affects scoring.
import { drawSprite, drawText, drawLabel, textWidth } from './pixel.js';

const PX_PER_POINT = 2.4;
const TOP = 700;
const LEAP = { invalid: 0, obvious: 0.55, common: 0.75, niche: 1, deep: 1.25, king: 1.6 }; // seconds in the air

const THEMES = {
  basic: {
    hero: 'king', heroJump: 'kingJump', prize: 'crown',
    sky: [[0, '#3a1d5c', '#ff8a5c'], [140, '#2b1a5a', '#d4527a'], [290, '#1c1650', '#6f3f9e'], [450, '#100d38', '#33307e'], [600, '#080720', '#1d1850'], [760, '#04030f', '#120b30']],
    zones: [['#7a4a35', '#5f3628', '#96603f'], ['#767089', '#5a5470', '#938da8'], ['#5a6ba8', '#435189', '#7a8cc9'], ['#7d4fa8', '#5f3888', '#a074cc'], ['#d99a2b', '#b3741b', '#ffd34d']],
    hills: ['#5e2a63', '#43204f'], ground: ['#3f7a4a', '#2f5e3c', '#23482f'], cloud: ['#ffd9c7', '#e2a3b5'],
  },
  football: {
    hero: 'player', heroJump: 'playerJump', prize: 'trophy',
    sky: [[0, '#0b2347', '#2f8f8a'], [140, '#0a1c40', '#246a86'], [290, '#0b1738', '#2f4f8c'], [450, '#080f2a', '#22306b'], [600, '#050918', '#151c48'], [760, '#02040c', '#0a1130']],
    zones: [['#5b6f86', '#43566b', '#7c90a8'], ['#8d97a8', '#667083', '#b3bccb'], ['#4f86b8', '#386491', '#78aedc'], ['#3fa27a', '#2b7a5a', '#67cfa2'], ['#d99a2b', '#b3741b', '#ffd34d']],
    hills: ['#17405a', '#102f45'], ground: ['#3da655', '#2f8c46', '#1f6431'], cloud: ['#d5e6f2', '#93b3cc'],
  },
};

const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16));
const mix = (a, b, t) => { const x = rgb(a); const y = rgb(b); return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], t))).join(',')})`; };
const hex = (a, b, t) => { const x = rgb(a); const y = rgb(b); return `#${x.map((v, i) => Math.round(lerp(v, y[i], t)).toString(16).padStart(2, '0')).join('')}`; };

export function createWorld(canvas) {
  const ctx = canvas.getContext && canvas.getContext('2d');
  let S = 4; let W = 0; let H = 0;
  let mode = 'basic';
  let still = false; // reduced motion: same scene, no movement
  let slot = null; // DOM element whose lower edge is where the character stands
  let marks = [];
  let t = 0; let last = 0; let raf = 0;
  let cam = 0; let foot = 0; let shake = 0;
  let parts = []; let pops = [];
  const hero = { pts: 0, from: 0, to: 0, at: 0, dur: 0, tier: null, wobble: 0, hop: 0, dizzy: 0, cheer: false };

  const alt = (pts) => pts * PX_PER_POINT;
  const yOf = (a) => Math.round(foot - (a - cam));

  function resize() {
    S = Math.min(window.innerWidth, window.innerHeight) < 560 ? 3 : 4;
    W = Math.ceil(window.innerWidth / S); H = Math.ceil(window.innerHeight / S);
    canvas.width = W; canvas.height = H;
    canvas.style.width = `${W * S}px`; canvas.style.height = `${H * S}px`;
    foot = footTarget();
  }

  function footTarget() {
    if (slot && slot.isConnected) {
      const r = slot.getBoundingClientRect();
      if (r.width) return Math.round((r.bottom - 14) / S);
    }
    return Math.round(H * 0.82);
  }

  function burst(n, colors, { x = W / 2, y = foot - 8, speed = 60, up = 40, life = 1, size = 2 } = {}) {
    if (still) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2; const v = speed * (0.3 + Math.random() * 0.7);
      parts.push({ x, a: cam + (foot - y), vx: Math.cos(a) * v, va: Math.sin(a) * v + up, g: 90, life: life * (0.6 + Math.random() * 0.6), age: 0, size, c: colors[i % colors.length] });
    }
    if (parts.length > 260) parts = parts.slice(-260);
  }

  // ---------------------------------------------------------------- scenery
  function sky(th) {
    const p = cam / PX_PER_POINT;
    let i = 0;
    while (i < th.sky.length - 2 && p > th.sky[i + 1][0]) i++;
    const [p0, t0, b0] = th.sky[i]; const [p1, t1, b1] = th.sky[i + 1];
    const k = clamp((p - p0) / (p1 - p0), 0, 1);
    const top = hex(t0, t1, k); const bottom = hex(b0, b1, k);
    const bands = 24; const bh = Math.ceil(H / bands);
    for (let b = 0; b < bands; b++) {
      ctx.fillStyle = mix(top, bottom, b / (bands - 1));
      ctx.fillRect(0, b * bh, W, bh);
    }
    const starry = clamp((p - 60) / 300, 0.12, 1);
    for (let s = 0; s < 40; s++) {
      if (hash(s) > starry) continue;
      const y = ((hash(s + 500) * H * 1.3 + cam * 0.06) % (H * 1.1)) | 0;
      const tw = Math.sin(t * 0.8 + s) > 0.9;
      ctx.fillStyle = tw ? '#ffffff' : s % 5 ? '#b9b3e6' : '#ffe08a';
      const x = (hash(s + 900) * W) | 0;
      ctx.fillRect(x, y, 1, 1);
      if (tw && s % 7 === 0) { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
    }
  }

  function disc(cx, cy, r, color) {
    ctx.fillStyle = color;
    for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.6)); ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1); }
  }

  function heavens(th) {
    // Planets drift past near the top.
    const far = (pts, drift) => Math.round(foot - (alt(pts) - cam) * drift);
    const x1 = Math.round(W * 0.2); const y1 = far(600, 0.5);
    if (y1 > -40 && y1 < H + 40) { disc(x1, y1, 15, '#e8dff5'); disc(x1 - 5, y1 - 4, 3, '#c7b9e0'); disc(x1 + 6, y1 + 5, 4, '#c7b9e0'); disc(x1 + 3, y1 - 8, 2, '#c7b9e0'); }
    const x2 = Math.round(W * 0.83); const y2 = far(690, 0.55);
    if (y2 > -40 && y2 < H + 40) { disc(x2, y2, 10, mode === 'football' ? '#5ec9a8' : '#ff8a6b'); ctx.fillStyle = '#ffd98a'; ctx.fillRect(x2 - 17, y2, 35, 2); ctx.fillRect(x2 - 14, y2 - 1, 5, 1); ctx.fillRect(x2 + 10, y2 + 2, 5, 1); }
    // The prize above the last floor.
    const py = yOf(alt(TOP) + 46) + (still ? 0 : Math.round(Math.sin(t * 1.5) * 2));
    if (py > -50 && py < H + 30) {
      const cx = Math.round(W / 2);
      ctx.fillStyle = 'rgba(255,211,77,0.08)';
      for (let r = 0; r < 10; r++) {
        const a = (r / 10) * Math.PI * 2 + (still ? 0 : t * 0.25);
        for (let d = 24; d < 64; d += 3) ctx.fillRect(Math.round(cx + Math.cos(a) * d) - 1, Math.round(py + 8 + Math.sin(a) * d) - 1, 4, 4);
      }
      drawSprite(ctx, th.prize, cx - 19, py - 6, 3);
    }
  }

  function hills(th) {
    for (const [layer, par, base, amp] of [[0, 0.35, 34, 20], [1, 0.6, 15, 12]]) {
      const y0 = foot + cam * par;
      if (y0 - 70 > H) continue;
      ctx.fillStyle = th.hills[layer];
      for (let x = 0; x < W; x += 2) {
        const h = base + Math.sin(x * 0.021 + layer * 2.4) * amp + Math.sin(x * 0.057 + layer) * amp * 0.35;
        ctx.fillRect(x, Math.round(y0 - h), 2, H);
      }
      if (layer === 0) {
        if (mode === 'basic') { // distant castles
          for (const fx of [0.12, 0.86]) {
            const x = Math.round(W * fx); const y = Math.round(y0 - 58);
            for (const [dx, w, up] of [[-12, 7, 6], [-5, 11, 0], [6, 7, 10]]) { ctx.fillStyle = th.hills[0]; ctx.fillRect(x + dx, y - up, w, 60); for (let i = 0; i < w; i += 3) ctx.fillRect(x + dx + i, y - up - 2, 2, 2); ctx.fillStyle = '#ffd98a'; ctx.fillRect(x + dx + (w >> 1), y - up + 5, 1, 2); }
          }
        } else { // stands packed with fans
          for (const side of [0, 1]) {
            const sw = Math.min(110, Math.round(W * 0.34)); const x = side ? W - sw : 0; const y = Math.round(y0 - 62);
            ctx.fillStyle = '#0c2336'; ctx.fillRect(x, y - 6, sw, 90);
            ctx.fillStyle = '#3f6d8c'; ctx.fillRect(x, y - 9, sw, 3);
            for (let r = 0; r < 9; r++) for (let c = 0; c < sw / 4; c++) {
              const id = r * 71 + c + side * 999; if (hash(id + 5) > 0.55) continue;
              ctx.fillStyle = ['#2f5673', '#3f6d8c', '#27506b'][(hash(id) * 3) | 0];
              ctx.fillRect(x + c * 4 + (r % 2) * 2, y + r * 5, 2, 3);
            }
          }
        }
      }
    }
  }

  function clouds(th, front) {
    const n = front ? 0 : 8;
    for (let i = 0; i < n; i++) {
      const id = i + (front ? 70 : 20);
      const a = alt(lerp(110, 520, hash(id))); const par = front ? 1.25 : 0.7 + hash(id + 3) * 0.2;
      const y = Math.round(foot - (a - cam) * par);
      if (y < -20 || y > H + 20) continue;
      const w = 22 + Math.floor(hash(id + 5) * 34); const span = W + w * 2;
      const x = Math.round(((hash(id + 7) * span + t * (front ? 7 : 2 + hash(id) * 3)) % span) - w);
      if (front && Math.abs(x + w / 2 - W / 2) < 44) continue; // never in front of the character
      ctx.fillStyle = th.cloud[1]; ctx.fillRect(x + 2, y + 3, w - 4, 4); ctx.fillRect(x, y + 1, w, 4);
      ctx.fillStyle = th.cloud[0]; ctx.fillRect(x + 2, y, w - 4, 3);
      ctx.fillRect(x + Math.round(w * 0.2), y - 4, Math.round(w * 0.35), 5); ctx.fillRect(x + Math.round(w * 0.45), y - 7, Math.round(w * 0.3), 8);
    }
  }

  /** Things that fly past: bats, balloons, a dragon, a blimp, satellites. */
  function flyers() {
    const cross = (speed, seed, w) => { const span = W + w * 2; return Math.round(((seed * span + t * speed) % span) - w); };
    const flap = Math.sin(t * 12) > 0;
    for (let i = 0; i < 2; i++) {
      const y = yOf(alt(60 + i * 90)) + Math.round(Math.sin(t * 2 + i) * 3); const x = cross(9 + i * 2, hash(i + 40), 10);
      if (y < -10 || y > H + 10) continue;
      ctx.fillStyle = mode === 'basic' ? '#1f1233' : '#e8efff';
      ctx.fillRect(x, y, 3, 2); ctx.fillRect(x - 3, y + (flap ? -2 : 1), 3, 1); ctx.fillRect(x + 3, y + (flap ? -2 : 1), 3, 1);
    }
    for (let i = 0; i < 2; i++) { // hot-air balloons
      const y = yOf(alt(185 + i * 55)) + Math.round(Math.sin(t + i * 2) * 2); const x = Math.round(W * [0.16, 0.85, 0.24][i]);
      if (y < -20 || y > H + 20) continue;
      disc(x, y, 7, ['#ff6b6b', '#4ad0b0', '#ffc93c'][i]); ctx.fillStyle = '#fff6e6'; ctx.fillRect(x - 1, y - 7, 3, 15); ctx.fillStyle = '#6b3f26'; ctx.fillRect(x - 2, y + 12, 5, 4); ctx.fillStyle = '#1a1026'; ctx.fillRect(x - 3, y + 8, 1, 4); ctx.fillRect(x + 3, y + 8, 1, 4);
    }
    const by = yOf(alt(385)) + Math.round(Math.sin(t) * 3);
    if (by > -25 && by < H + 25) {
      if (mode === 'football') { // blimp
        const x = cross(6, 0.7, 60);
        ctx.fillStyle = '#e8efff'; ctx.fillRect(x + 3, by - 7, 46, 14); ctx.fillRect(x, by - 4, 53, 8); ctx.fillStyle = '#9aa7c7'; ctx.fillRect(x + 3, by + 5, 46, 2); ctx.fillStyle = '#ff5d6c'; ctx.fillRect(x - 5, by - 7, 6, 5); ctx.fillRect(x - 5, by + 2, 6, 5); ctx.fillStyle = '#23306e'; ctx.fillRect(x + 18, by + 7, 16, 4); drawText(ctx, 'GOOOAL', x + 9, by - 4, '#23306e');
      } else { // dragon
        const x = cross(16, 0.7, 40); ctx.fillStyle = '#3fae6a';
        ctx.fillRect(x, by, 26, 5); ctx.fillRect(x - 8, by + 2, 9, 2); ctx.fillRect(x - 12, by + 3, 5, 1); ctx.fillRect(x + 25, by - 4, 5, 6); ctx.fillRect(x + 28, by - 5, 8, 5); ctx.fillStyle = '#ffd34d'; ctx.fillRect(x + 32, by - 4, 1, 1);
        ctx.fillStyle = '#2b7f4c'; for (let i = 0; i < 7; i++) ctx.fillRect(x + 8 + i, flap ? by - 2 - i * 2 : by + 4, 7, flap ? 2 + i * 2 : 1 + i);
        if (Math.sin(t * 1.3) > 0.4) { ctx.fillStyle = '#ff8a3c'; ctx.fillRect(x + 37, by - 3, 6, 2); ctx.fillStyle = '#ffd34d'; ctx.fillRect(x + 40, by - 4, 5, 3); }
      }
    }
    const sy = yOf(alt(545));
    if (sy > -15 && sy < H + 15) { const x = cross(5, 0.3, 24); ctx.fillStyle = '#c9d2e8'; ctx.fillRect(x, sy, 6, 6); ctx.fillStyle = '#4a7fd6'; ctx.fillRect(x - 10, sy + 1, 9, 4); ctx.fillRect(x + 7, sy + 1, 9, 4); ctx.fillStyle = Math.sin(t * 6) > 0 ? '#ff4f6d' : '#5a2030'; ctx.fillRect(x + 2, sy - 2, 2, 2); }
  }

  const zoneOf = (pts) => (pts < 150 ? 0 : pts < 300 ? 1 : pts < 450 ? 2 : pts < 600 ? 3 : 4);

  function tower(th) {
    const cx = Math.round(W / 2); const half = 27; const step = 8;
    const from = Math.max(0, Math.floor((cam - (H - foot)) / step) - 1); const to = Math.min(Math.ceil(alt(TOP) / step), Math.ceil((cam + foot) / step) + 1);
    for (let i = from; i <= to; i++) {
      const y = yOf((i + 1) * step); const [base, deep, bright] = th.zones[zoneOf((i * step) / PX_PER_POINT)]; const dark = mode === 'basic' ? mix(base, deep, 0.55) : deep; const light = mix(base, bright, 0.7);
      if (mode === 'basic') {
        ctx.fillStyle = base; ctx.fillRect(cx - half, y, half * 2, step);
        ctx.fillStyle = dark; ctx.fillRect(cx - half, y + step - 1, half * 2, 1); ctx.fillRect(cx + half - 6, y, 6, step);
        for (let x = (i % 2) * 6; x < half * 2; x += 12) ctx.fillRect(cx - half + x, y, 1, step);
        ctx.fillStyle = light; ctx.fillRect(cx - half, y, 2, step - 1);
        if (hash(i) > 0.92) ctx.fillRect(cx - half + 4 + Math.floor(hash(i + 9) * 38), y + 2, 5, 2);
        if (i % 18 === 9) for (const dx of [-18, 11]) { ctx.fillStyle = '#1a1026'; ctx.fillRect(cx + dx, y - 5, 7, 11); ctx.fillStyle = hash(i + dx) > 0.35 ? '#ffd98a' : '#3b2a55'; ctx.fillRect(cx + dx + 1, y - 4, 5, 9); ctx.fillStyle = '#1a1026'; ctx.fillRect(cx + dx + 3, y - 4, 1, 9); }
      } else { // floodlight pylon
        ctx.fillStyle = dark; const k = i % 4;
        for (let s = 0; s < step; s++) { const p = ((k * step + s) / (4 * step)) * (half * 2 - 8); ctx.fillRect(Math.round(cx - half + 3 + p), y + s, 3, 1); ctx.fillRect(Math.round(cx + half - 6 - p), y + s, 3, 1); }
        ctx.fillStyle = base; ctx.fillRect(cx - half, y, 5, step); ctx.fillRect(cx + half - 5, y, 5, step);
        ctx.fillStyle = light; ctx.fillRect(cx - half, y, 1, step); ctx.fillRect(cx + half - 5, y, 1, step);
        if (k === 0) { ctx.fillStyle = base; ctx.fillRect(cx - half, y, half * 2, 3); }
        if (i % 36 === 20) for (const dx of [-half - 15, half + 1]) { ctx.fillStyle = '#1a2440'; ctx.fillRect(cx + dx, y - 8, 14, 13); ctx.fillStyle = '#fff6c8'; for (const [a, b] of [[1, 1], [8, 1], [1, 7], [8, 7]]) ctx.fillRect(cx + dx + a, y - 8 + b, 5, 5); }
      }
    }
    const ty = yOf(alt(TOP));
    if (ty > -20 && ty < H + 20) { ctx.fillStyle = '#ffd34d'; ctx.fillRect(cx - half - 6, ty, half * 2 + 12, 5); ctx.fillStyle = '#b3741b'; ctx.fillRect(cx - half - 6, ty + 5, half * 2 + 12, 2); }
  }

  function ground(th) {
    const y = yOf(0);
    if (y > H + 40) return;
    const cx = Math.round(W / 2);
    if (mode === 'basic') {
      for (const [fx, c] of [[0.1, '#a85a48'], [0.27, '#6d5a9c'], [0.74, '#a07a3c'], [0.92, '#7a4a78']]) { // village
        const x = Math.round(W * fx); if (Math.abs(x - cx) < 46) continue;
        ctx.fillStyle = '#e8c9a0'; ctx.fillRect(x - 10, y - 13, 20, 13); ctx.fillStyle = c; for (let i = 0; i < 8; i++) ctx.fillRect(x - 13 + i * 1.6, y - 13 - i, 26 - Math.round(i * 3.2), 1);
        ctx.fillStyle = '#5f3628'; ctx.fillRect(x - 2, y - 8, 5, 8); ctx.fillStyle = '#ffd34d'; ctx.fillRect(x - 8, y - 9, 4, 4); ctx.fillRect(x + 5, y - 9, 4, 4);
      }
      for (const fx of [0.02, 0.19, 0.82, 0.985]) { const x = Math.round(W * fx); if (Math.abs(x - cx) < 40) continue; ctx.fillStyle = '#5f3628'; ctx.fillRect(x - 1, y - 7, 3, 7); disc(x, y - 13, 6, '#2f6b45'); disc(x - 2, y - 15, 3, '#4a9460'); }
    } else {
      for (const side of [-1, 1]) { // goals
        const x = side < 0 ? Math.round(W * 0.13) : Math.round(W * 0.87); if (Math.abs(x - cx) < 48) continue;
        ctx.fillStyle = 'rgba(232,239,255,0.35)'; for (let i = 0; i < 26; i += 4) ctx.fillRect(x - 13 + i, y - 17, 1, 17); for (let i = 0; i < 17; i += 4) ctx.fillRect(x - 13, y - 17 + i, 26, 1);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 14, y - 19, 28, 2); ctx.fillRect(x - 14, y - 19, 2, 19); ctx.fillRect(x + 12, y - 19, 2, 19);
      }
    }
    ctx.fillStyle = th.ground[1]; ctx.fillRect(0, y, W, H - y + 2);
    if (mode === 'football') { ctx.fillStyle = th.ground[0]; for (let x = 0; x < W; x += 36) ctx.fillRect(x, y, 18, H); ctx.fillStyle = '#e8ffe8'; ctx.fillRect(0, y + 5, W, 1); }
    ctx.fillStyle = th.ground[0]; ctx.fillRect(0, y, W, 2);
    ctx.fillStyle = th.ground[2]; for (let i = 0; i < W / 14; i++) ctx.fillRect(Math.round(hash(i + 60) * W), y + 4 + Math.round(hash(i + 90) * Math.max(8, H - y)), 3, 1);
    if (mode === 'basic') { // gate and torches
      ctx.fillStyle = '#1a1026'; ctx.fillRect(cx - 10, y - 20, 20, 20); ctx.fillStyle = '#7a4a35'; for (let i = 0; i < 4; i++) ctx.fillRect(cx - 9 + i * 5, y - 18, 4, 18);
      for (const dx of [-22, 21]) { ctx.fillStyle = '#5f3628'; ctx.fillRect(cx + dx, y - 14, 2, 6); ctx.fillStyle = '#ff8a3c'; ctx.fillRect(cx + dx - 1, y - 18, 4, 4); ctx.fillStyle = '#ffd34d'; ctx.fillRect(cx + dx, y - 19 - (Math.sin(t * 11 + dx) > 0 ? 1 : 0), 2, 4); }
    }
  }

  function flags() {
    const cx = Math.round(W / 2);
    for (const m of marks) {
      const y = yOf(alt(m.pts));
      if (y < -12 || y > H + 12 || !m.pts) continue;
      ctx.fillStyle = m.color; for (let x = 0; x < W; x += 6) ctx.fillRect(x, y, 3, 1);
      const w = textWidth(m.label) + 8;
const side = W * S >= 900 && cx + Math.ceil(372 / S) + w < W ? Math.ceil(372 / S) : 34; // clear of the panel on wide screens
      const right = cx + side + w < W; const x = m.left && cx - side - w > 0 ? cx - side - w : right ? cx + side : W - w - 1;
      const wave = still ? 0 : Math.round(Math.sin(t * 3 + m.pts));
      ctx.fillStyle = '#160b2b'; ctx.fillRect(x - 1, y - 13 + wave, w + 2, 13); ctx.fillStyle = m.color; ctx.fillRect(x, y - 12 + wave, w, 11);
      drawText(ctx, m.label, x + 4, y - 10 + wave, '#160b2b');
    }
  }

  function character(th) {
    const cx = Math.round(W / 2); const flying = hero.dur > 0 && hero.pts < hero.to;
    const a = alt(hero.pts); let y = yOf(a); let x = cx - 6;
    if (hero.wobble > 0) x += Math.round(Math.sin(hero.wobble * 45) * 3);
    const bob = still || flying ? 0 : hero.cheer ? Math.round(Math.abs(Math.sin(t * 6)) * 7) : Math.sin(t * 3) > 0.6 ? 1 : 0;
    if (!flying && hero.pts > 0) { // the ledge he is standing on
      const [base, dark, light] = th.zones[zoneOf(hero.pts)];
      ctx.fillStyle = '#160b2b'; ctx.fillRect(cx - 17, y, 34, 7); ctx.fillStyle = base; ctx.fillRect(cx - 16, y, 32, 5); ctx.fillStyle = light; ctx.fillRect(cx - 16, y, 32, 2); ctx.fillStyle = dark; ctx.fillRect(cx - 12, y + 6, 24, 2);
    }
    y -= Math.round(hero.hop * 4);
    drawSprite(ctx, flying || hero.cheer ? th.heroJump : th.hero, x, y - 17 - bob);
    if (mode === 'football' && !flying) { const k = still ? 0.5 : Math.abs(Math.sin(t * 3.2)); drawSprite(ctx, 'ball', x + 14, y - 8 - Math.round(k * 17)); }
    if (mode === 'football' && flying) drawSprite(ctx, 'ball', x + 3, y - 27);
    if (hero.dizzy > 0) for (let i = 0; i < 4; i++) { const g = t * 5 + (i * Math.PI) / 2; ctx.fillStyle = '#ffe08a'; ctx.fillRect(Math.round(x + 6 + Math.cos(g) * 10), Math.round(y - 20 + Math.sin(g) * 3), 2, 2); }
  }

  function update(dt) {
    const wasPts = hero.pts;
    if (hero.dur > 0) {
      hero.at = Math.min(1, hero.at + dt / hero.dur);
      const k = 1 - (1 - hero.at) ** 3;
      hero.pts = lerp(hero.from, hero.to, k);
      if (!still && hero.at < 0.8 && parts.length < 220) {
        const hot = hero.tier === 'king' ? ['#ffd34d', '#ff8a3c', '#ff4f6d', '#fff6e6'] : hero.tier === 'deep' ? ['#7fe3ff', '#fff6e6', '#8a9bff'] : ['#fff6e6', '#d9c9ff'];
        for (let i = 0; i < (hero.tier === 'king' ? 2 : 1); i++) parts.push({ x: W / 2 + (Math.random() - 0.5) * 9, a: alt(hero.pts) - 2, vx: (Math.random() - 0.5) * 24, va: -30 - Math.random() * 40, g: 0, life: 0.5, age: 0, size: hero.tier === 'king' ? 3 : 2, c: hot[(Math.random() * hot.length) | 0] });
      }
      for (const m of marks) {
        if (m.rank && wasPts < m.pts && hero.pts >= m.pts) { // flying past a rank flag
          burst(14, ['#ffd34d', '#ff5d6c', '#4ad0b0', '#fff6e6'], { speed: 95, life: 1.3 });
          pops.push({ text: m.label, age: 0, life: 1.8, scale: textWidth(m.label, 2) < W - 8 ? 2 : 1, color: '#ffd34d', a: alt(hero.to) + 46 });
          if (world.onRank) world.onRank(m.label);
        }
      }
      if (hero.at >= 1) { hero.pts = hero.to; hero.dur = 0; burst(8, ['#fff6e6', '#b8a8d8'], { y: foot, speed: 30, up: 10, life: 0.4 }); }
    }
    cam = still ? alt(hero.pts) : lerp(cam, alt(hero.pts), 1 - Math.exp(-dt * 9));
    foot = still ? footTarget() : lerp(foot, footTarget(), 1 - Math.exp(-dt * 10));
    hero.wobble = Math.max(0, hero.wobble - dt); hero.hop = Math.max(0, hero.hop - dt * 7); hero.dizzy = Math.max(0, hero.dizzy - dt); shake = Math.max(0, shake - dt);
    for (const p of parts) { p.age += dt; p.x += p.vx * dt; p.a += p.va * dt; p.va -= p.g * dt; }
    parts = parts.filter((p) => p.age < p.life);
    for (const p of pops) p.age += dt;
    pops = pops.filter((p) => p.age < p.life);
  }

  function draw() {
    const th = THEMES[mode];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (shake > 0 && !still) ctx.translate(Math.round((Math.random() - 0.5) * 2), Math.round((Math.random() - 0.5) * 2));
    sky(th); heavens(th); hills(th); clouds(th, false); flyers(); tower(th); ground(th); flags();
    for (const p of parts) { ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), yOf(p.a), p.size, p.size); }
    character(th); clouds(th, true);
    for (const p of pops) {
      const y = yOf(p.a) - Math.round(p.age * 12);
      if (p.age > p.life - 0.3 && Math.floor(p.age * 20) % 2) continue;
      drawLabel(ctx, p.text, Math.round((W - textWidth(p.text, p.scale)) / 2), clamp(y, Math.ceil(78 / S), H), p.color, '#160b2b', p.scale);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (!still) t += dt;
    update(dt); draw();
  }

  const world = {
    onRank: null,
    setMode(m) { mode = THEMES[m] ? m : 'basic'; },
    setStill(on) { still = !!on; if (on) { parts = []; pops = []; shake = 0; } },
    setSlot(node) { slot = node; foot = footTarget(); },
    /** Flags in the world: [{ pts, label, color, rank, left }] */
    setMarks(list) { marks = list; },
    /** Put the character straight at a height, without a leap. */
    place(pts) { Object.assign(hero, { pts, from: pts, to: pts, dur: 0, cheer: false, dizzy: 0 }); if (still || pts === 0) cam = alt(pts); },
    /** Launch to a new total. Rarer tiers fly faster, longer and louder. Returns the flight time in seconds. */
    climb(total, tier, gained) {
      hero.cheer = false;
      if (total <= hero.to) { hero.dizzy = still ? 0 : 1; return 0; }
      Object.assign(hero, { from: hero.pts, to: Math.min(TOP, total), at: still ? 1 : 0, dur: still ? 0 : LEAP[tier] || 0.7, tier });
      if (still) { hero.pts = hero.to; return 0; }
      const color = { king: '#ffd34d', deep: '#7fe3ff', niche: '#ff9a5c', common: '#fff6e6', obvious: '#d9c9ff' }[tier] || '#fff6e6';
      pops.push({ text: `+${gained}`, age: 0, life: LEAP[tier] + 0.8, scale: 2, color, a: alt(hero.to) + 62 });
      if (tier === 'king' || tier === 'deep') shake = tier === 'king' ? 0.12 : 0;
      if (tier === 'king') burst(20, ['#ffd34d', '#ff8a3c', '#fff6e6', '#ff4f6d'], { speed: 110, life: 1.2 });
      return hero.dur;
    },
    stumble() { hero.wobble = still ? 0 : 0.35; },
    nudge() { if (!still) hero.hop = 1; },
    cheer(on) { hero.cheer = !!on && !still; if (on) burst(24, ['#ffd34d', '#ff5d6c', '#4ad0b0', '#fff6e6'], { speed: 120, life: 1.6 }); },
  };

  if (ctx) {
    window.addEventListener('resize', resize);
    resize();
    raf = requestAnimationFrame(frame);
  }
  return world;
}
