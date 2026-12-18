// Atlas v2 ("Atlas nocą"): an immersive merchant map on Canvas 2D. No libraries.
// Every number shown is computed here from data.js (integer grosze); nothing is typed in by hand.
'use strict';

// ===============================================================================================
// Formatting (pl-PL)
// ===============================================================================================
const moneyFmt = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
const intFmt = new Intl.NumberFormat('pl-PL', { useGrouping: 'always' });
const decFmt = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pctFmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 });
const money = (gr) => `${moneyFmt.format(gr / 100)}\u00a0zł`;
const moneyWhole = (gr) => `${intFmt.format(Math.round(gr / 100))}\u00a0zł`;
const plural = (n, one, few, many) => {
  if (n === 1) return one;
  const t = n % 10, h = n % 100;
  return t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
};
const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

// ===============================================================================================
// Data
// ===============================================================================================
const DATA = window.ATLAS_DATA;
const START = new Date(`${DATA.from}T12:00:00Z`);
const DAYS = DATA.days;
const dayDate = (d) => new Date(START.getTime() + Math.round(d) * 86400000);
const fmtDay = (d) => {
  const x = dayDate(d);
  return `${String(x.getUTCDate()).padStart(2, '0')}.${String(x.getUTCMonth() + 1).padStart(2, '0')}.${x.getUTCFullYear()}`;
};
const E5 = DATA.similarity.kind === 'e5';

// Category hues: the dark chart colours pushed brighter, plus warm extras so 14 categories
// each get their own. Never used to mean "good" or "bad".
const HUES = ['#e3bd74', '#b5c98a', '#e39a6f', '#8fb3c9', '#c99abf', '#d8c9a5', '#7fc4b2', '#a9a3d6',
  '#f0a85a', '#9fc7a0', '#7f9fd6', '#d4a373', '#c7b3e6', '#e8c97a'];

const M = DATA.merchants.map((m, i) => {
  let cum = 0;
  const cumTx = m.tx.map(([d, gr]) => { cum += gr; return cum; });
  return {
    ...m, i, cumTx, total: cum, first: m.tx[0][0], last: m.tx[m.tx.length - 1][0],
    x: 0, y: 0, vx: 0, vy: 0, r: 0, mass: 1, born: true, alpha: 1, fixed: false,
    fling: 0, heat: 0, echo: 0, captureAt: -1, spin: Math.random() * Math.PI * 2,
  };
});
const yearTotal = M.reduce((s, m) => s + m.total, 0);
const maxTotal = Math.max(...M.map((m) => m.total));

const catTotals = new Map();
for (const m of M) catTotals.set(m.category, (catTotals.get(m.category) || 0) + m.total);
for (const m of M) if (!catTotals.has(m.labelCategory)) catTotals.set(m.labelCategory, 0);
for (const name of DATA.anchorCategories) if (!catTotals.has(name)) catTotals.set(name, 0);
const C = [...catTotals.entries()].sort((a, b) => b[1] - a[1]).map(([name, gr], j) => ({
  name, j, hue: HUES[j % HUES.length], x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0,
  R: 80 + 90 * Math.sqrt(gr / Math.max(...catTotals.values())), held: false, flash: 0,
}));
const catBy = new Map(C.map((c) => [c.name, c]));
// Galaxy layout: golden-angle spiral, biggest categories nearest the centre.
C.forEach((c, j) => {
  // Stretched vertically: phones are tall, and the labels need room between rows.
  const rad = 205 * Math.sqrt(j + 0.35), ang = j * 2.39996 - Math.PI / 2;
  c.hx = c.x = Math.cos(ang) * rad;
  c.hy = c.y = Math.sin(ang) * rad * 1.6;
});

/** Cumulative spend and count of a merchant up to (and including) day t. */
function upTo(m, t) {
  let lo = 0, hi = m.tx.length - 1, k = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (m.tx[mid][0] <= t) { k = mid; lo = mid + 1; } else hi = mid - 1; }
  return k < 0 ? { gr: 0, n: 0, k } : { gr: m.cumTx[k], n: k + 1, k };
}

// ----- similarity -------------------------------------------------------------------------------
// e5: cosines from data.js. Otherwise pg_trgm-style trigrams on keys + "same category" (as in v1).
function trigrams(text) {
  const s = new Set();
  for (const w of text.split(/\s+/).filter(Boolean)) { const p = `  ${w} `; for (let i = 0; i + 3 <= p.length; i++) s.add(p.slice(i, i + 3)); }
  return s;
}
const grams = M.map((m) => trigrams(m.key));
function trgm(a, b) {
  let n = 0;
  for (const g of grams[a]) if (grams[b].has(g)) n++;
  return n / (grams[a].size + grams[b].size - n);
}
/** Similarity in 0..1 used by springs and the echo. */
function sim(a, b) {
  if (E5) {
    const hit = M[a].neighbours.find(([j]) => j === b);
    const cos = hit ? hit[1] : 0;
    return Math.max(0, Math.min(1, (cos - 0.72) / 0.22));
  }
  return 0.55 * trgm(a, b) + (M[a].category === M[b].category ? 0.45 : 0);
}
let springs = [];
function buildSprings() {
  const seen = new Map();
  for (const a of M) {
    const cands = E5 ? a.neighbours.map(([j]) => j) : M.map((b) => b.i).filter((j) => j !== a.i);
    const scored = cands.map((j) => ({ j, s: sim(a.i, j) })).filter((x) => x.s > 0.12).sort((x, y) => y.s - x.s).slice(0, 4);
    for (const { j, s } of scored) {
      const id = a.i < j ? `${a.i}-${j}` : `${j}-${a.i}`;
      if (!seen.has(id)) seen.set(id, { a, b: M[j], s });
    }
  }
  springs = [...seen.values()];
}

// ----- suspects: merchants whose similarity disagrees with their category -----------------------
let suspects = [];
function findSuspects() {
  suspects = [];
  for (const m of M) {
    if (E5 && m.anchors) {
      const ranked = Object.entries(m.anchors).sort((a, b) => b[1] - a[1]);
      const [best, bestScore] = ranked[0];
      const own = m.anchors[m.category];
      const margin = bestScore - (own ?? ranked[1][1]);
      if (best !== m.category && margin >= 0.03) suspects.push({ m, to: best, score: bestScore, own, simulated: false });
    } else if (!E5 && m.labelCategory !== m.category) {
      suspects.push({ m, to: m.labelCategory, simulated: true });
    }
  }
  const fixed = new Set(fixes.map((f) => f.m));
  suspects = suspects.filter((s) => !fixed.has(s.m) || s.m.category !== s.to);
  document.getElementById('suspect-count').textContent = suspects.length ? String(suspects.length) : '';
}

// ===============================================================================================
// State
// ===============================================================================================
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1, dprCap = 2;
const cam = { x: 0, y: 0, k: 0.5, vx: 0, vy: 0 };
let camAnim = null; // {from, to, t0, dur}
let T = DAYS - 1; // the scrubber's day
let playing = false, intro = null, reveal = false;
let selected = null, hoverWell = null, now = performance.now();
let lastInput = performance.now();
const sparks = [], comets = [], bursts = [], rings = [];
const fixes = [];

// ===============================================================================================
// Sprites (pre-rendered once: glow is drawImage + 'lighter', which is cheap everywhere)
// ===============================================================================================
function sprite(size, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const glow = new Map(), nebula = new Map();
for (const h of new Set([...HUES, '#e3bd74', '#fff1d6'])) {
  glow.set(h, sprite(128, [[0, rgba(h, 0.9)], [0.18, rgba(h, 0.45)], [0.45, rgba(h, 0.12)], [1, rgba(h, 0)]]));
  nebula.set(h, sprite(256, [[0, rgba(h, 0.20)], [0.45, rgba(h, 0.08)], [0.8, rgba(h, 0.02)], [1, rgba(h, 0)]]));
}
const sparkSprite = sprite(32, [[0, 'rgba(255,241,214,1)'], [0.3, 'rgba(227,189,116,0.6)'], [1, 'rgba(227,189,116,0)']]);

// Background: night paper with a warm lamp pool, rendered at screen size on resize.
let bg = null;
function renderBackground() {
  bg = document.createElement('canvas');
  bg.width = Math.round(W * DPR); bg.height = Math.round(H * DPR);
  const g = bg.getContext('2d');
  g.scale(DPR, DPR);
  g.fillStyle = '#120f0c';
  g.fillRect(0, 0, W, H);
  const lamp = g.createRadialGradient(W * 0.5, H * 0.12, 0, W * 0.5, H * 0.12, Math.max(W, H) * 0.9);
  lamp.addColorStop(0, 'rgba(90,64,34,0.55)');
  lamp.addColorStop(0.35, 'rgba(48,36,24,0.35)');
  lamp.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = lamp;
  g.fillRect(0, 0, W, H);
  // Paper fibres: faint long strokes, fixed, so the night still feels like paper.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.strokeStyle = 'rgba(237,229,216,0.025)';
  g.lineWidth = 1;
  for (let i = 0; i < 140; i++) {
    const x = rnd() * W, y = rnd() * H, a = rnd() * Math.PI, l = 20 + rnd() * 80;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 6, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const vig = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = vig;
  g.fillRect(0, 0, W, H);
}
// Dust: three parallax layers in screen space.
const dust = [];
for (let L = 0; L < 3; L++) for (let i = 0; i < 55; i++) {
  dust.push({ L, x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * (1.2 + L), a: 0.15 + Math.random() * 0.35, ph: Math.random() * 6.28 });
}
const PARALLAX = [0.08, 0.2, 0.42];

// ===============================================================================================
// Physics
// ===============================================================================================
const DT = 1 / 60;
const K_WELL = 9, REPEL = 900, RANGE = 120, FRICTION = 40;
function sizes() {
  for (const m of M) {
    const { gr, k } = upTo(m, T);
    m.born = k >= 0;
    m.r = m.born ? 4 + 40 * Math.sqrt(gr / maxTotal) : 0;
    m.mass = 1 + 3 * (gr / maxTotal);
    // Heat: spending in the 45 days before T (dormant merchants dim).
    const past = upTo(m, T - 45).gr;
    m.heat = maxTotal ? Math.min(1, (gr - past) / (m.total / 6 + 1)) : 0;
  }
}
const isSuspect = (m) => suspects.some((x) => x.m === m);
function wellOf(m) {
  if (reveal) {
    const s = suspects.find((x) => x.m === m);
    if (s) return { c: catBy.get(s.to), w: 0.85, home: catBy.get(m.category) };
  }
  return { c: catBy.get(m.category), w: 1, home: null };
}
function step(gravity = 1) {
  const n = M.length;
  const fx = new Float64Array(n), fy = new Float64Array(n);
  for (const s of springs) {
    const { a, b } = s;
    if (!a.born || !b.born) continue;
    let dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 0.01;
    const rest = a.r + b.r + 18 + (1 - s.s) * 90;
    // In the reveal, a suspect's ties to its (wrong) category go slack so the pull can show.
    const slack = reveal && (isSuspect(a) || isSuspect(b)) ? 0.12 : 1;
    const f = (1.5 + 9 * s.s) * (d - rest) * slack;
    dx /= d; dy /= d;
    fx[a.i] += f * dx; fy[a.i] += f * dy; fx[b.i] -= f * dx; fy[b.i] -= f * dy;
  }
  const grid = new Map();
  for (const m of M) if (m.born) {
    const key = `${Math.floor(m.x / RANGE)},${Math.floor(m.y / RANGE)}`;
    (grid.get(key) || grid.set(key, []).get(key)).push(m);
  }
  for (const m of M) {
    if (!m.born) continue;
    const gx = Math.floor(m.x / RANGE), gy = Math.floor(m.y / RANGE);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (const o of grid.get(`${gx + ox},${gy + oy}`) || []) {
      if (o.i <= m.i) continue;
      let dx = o.x - m.x, dy = o.y - m.y, d = Math.hypot(dx, dy);
      if (d >= RANGE) continue;
      if (d < 0.01) { dx = 0.01; dy = 0.01 * (m.i - o.i); d = Math.hypot(dx, dy); }
      const gap = d - m.r - o.r - 4;
      let f = REPEL * (1 / Math.max(d, 10) - 1 / RANGE) * 6;
      if (gap < 0) f += -gap * 300;
      dx /= d; dy /= d;
      fx[m.i] -= f * dx; fy[m.i] -= f * dy; fx[o.i] += f * dx; fy[o.i] += f * dy;
    }
  }
  let vmax = 0;
  for (const m of M) {
    if (!m.born || m.fixed) { m.vx = m.vy = 0; continue; }
    if (m.fling <= 0) {
      const { c, w, home } = wellOf(m);
      const pull = (wx, wy, weight) => {
        const dx = wx - m.x, dy = wy - m.y, d = Math.hypot(dx, dy);
        const g = K_WELL * gravity * weight * m.mass * Math.min(1, 380 / Math.max(d, 1));
        fx[m.i] += g * dx; fy[m.i] += g * dy;
      };
      pull(c.x, c.y, w);
      if (home) pull(home.x, home.y, 1 - w);
    }
    const damping = m.fling > 0 ? 0.992 : 0.88;
    m.vx = (m.vx + (fx[m.i] / m.mass) * DT * (m.fling > 0 ? 0.15 : 1)) * damping;
    m.vy = (m.vy + (fy[m.i] / m.mass) * DT * (m.fling > 0 ? 0.15 : 1)) * damping;
    const v = Math.hypot(m.vx, m.vy);
    const slowed = Math.min(v, 2600) - (m.fling > 0 ? 0 : FRICTION * DT);
    if (slowed <= 0) { m.vx = m.vy = 0; continue; }
    m.vx *= slowed / v; m.vy *= slowed / v;
    m.x += m.vx * DT; m.y += m.vy * DT;
    vmax = Math.max(vmax, slowed);
    if (m.fling > 0) { m.fling -= DT; checkCapture(m); }
  }
  // Wells: a held well follows the finger; the others keep a little distance from each other.
  for (const c of C) {
    if (c.held) continue;
    let ax = (c.hx - c.x) * 30, ay = (c.hy - c.y) * 30;
    for (const o of C) {
      if (o === c) continue;
      const dx = c.x - o.x, dy = c.y - o.y, d = Math.hypot(dx, dy) || 1, min = c.R + o.R + 50;
      if (d < min) { ax += (dx / d) * (min - d) * 40; ay += (dy / d) * (min - d) * 40; }
    }
    c.vx = (c.vx + ax * DT) * 0.8; c.vy = (c.vy + ay * DT) * 0.8;
    if (Math.hypot(c.vx, c.vy) < 1) { c.vx = c.vy = 0; }
    c.x += c.vx * DT; c.y += c.vy * DT;
    vmax = Math.max(vmax, Math.hypot(c.vx, c.vy));
  }
  return vmax;
}
function settle(maxSteps = 1500, gravity = 1) {
  for (let i = 0; i < maxSteps; i++) if (step(gravity) < 1 && i > 40) break;
  for (const m of M) { m.vx = m.vy = 0; m.fling = 0; }
}

// ===============================================================================================
// Camera
// ===============================================================================================
const toScreen = (x, y) => [(x - cam.x) * cam.k + W / 2, (y - cam.y) * cam.k + H / 2];
const toWorld = (sx, sy) => [(sx - W / 2) / cam.k + cam.x, (sy - H / 2) / cam.k + cam.y];
const K_MIN = 0.18, K_MAX = 9;
function fitK() {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of C) { minX = Math.min(minX, c.x - c.R); maxX = Math.max(maxX, c.x + c.R); minY = Math.min(minY, c.y - c.R); maxY = Math.max(maxY, c.y + c.R); }
  // Room for the readout on top, the button column on the right and the scrubber at the bottom.
  const k = Math.min((W - 90) / (maxX - minX + 60), (H - 260) / (maxY - minY + 80));
  return { x: (minX + maxX) / 2 + 22 / k, y: (minY + maxY) / 2 - 20 / k, k };
}
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
function flyTo(x, y, k, dur = 1100) {
  k = Math.max(K_MIN, Math.min(K_MAX, k));
  if (reduce.matches) {
    // Calm version: a short cross-fade instead of a flight.
    canvas.classList.add('fade');
    setTimeout(() => { Object.assign(cam, { x, y, k, vx: 0, vy: 0 }); camAnim = null; draw(); canvas.classList.remove('fade'); }, 160);
    return;
  }
  // Zoom out a little mid-flight when travelling far: it reads as a flight, not a slide.
  const dist = Math.hypot(x - cam.x, y - cam.y) * Math.min(cam.k, k);
  camAnim = { from: { ...cam }, to: { x, y, k }, t0: now, dur, hop: Math.min(0.45, dist / (W * 3)) };
  cam.vx = cam.vy = 0;
  wake();
}
function stepCamera(t) {
  if (camAnim) {
    const p = Math.min(1, (t - camAnim.t0) / camAnim.dur), e = ease(p);
    const { from, to, hop } = camAnim;
    cam.x = from.x + (to.x - from.x) * e;
    cam.y = from.y + (to.y - from.y) * e;
    cam.k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e) * (1 - hop * Math.sin(Math.PI * p));
    if (p >= 1) camAnim = null;
    return true;
  }
  if (Math.hypot(cam.vx, cam.vy) > 2) {
    cam.x -= (cam.vx * DT) / cam.k; cam.y -= (cam.vy * DT) / cam.k;
    cam.vx *= 0.93; cam.vy *= 0.93;
    return true;
  }
  cam.vx = cam.vy = 0;
  return false;
}

// ===============================================================================================
// Effects
// ===============================================================================================
let seedOuter = 1;
function spawnSpark(m, gr) {
  if (reduce.matches || sparks.length > 260) return;
  const ang = (seedOuter = (seedOuter * 9301 + 49297) % 233280) / 233280 * Math.PI * 2;
  const [sx, sy] = toWorld(W / 2 + Math.cos(ang) * Math.max(W, H), H / 2 + Math.sin(ang) * Math.max(W, H));
  sparks.push({ m, x0: sx, y0: sy, t0: now, dur: 650 + Math.random() * 400, size: 0.5 + Math.min(1.5, Math.sqrt(gr / 8000)) });
}
function spawnComet(m, gr) {
  if (reduce.matches) return;
  const ang = Math.random() * Math.PI * 2;
  const [sx, sy] = toWorld(W / 2 + Math.cos(ang) * W * 1.4, H / 2 + Math.sin(ang) * H * 1.4);
  comets.push({ m, x0: sx, y0: sy, t0: now, dur: 1400, trail: [], gr });
}
function burst(x, y, hue, n = 26, speed = 260) {
  rings.push({ x, y, t0: now, dur: 900, hue, max: 160 });
  if (reduce.matches) return;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.3, v = speed * (0.4 + Math.random() * 0.8);
    bursts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: now, dur: 700 + Math.random() * 500, hue });
  }
}
function haptic(p) { if (navigator.vibrate) navigator.vibrate(p); }

// ----- sound: off by default, WebAudio synthesis only ------------------------------------------
let audio = null, soundOn = false, drone = null;
function initAudio() {
  if (audio) return;
  audio = new (window.AudioContext || window.webkitAudioContext)();
}
function chime(freq = 660, vol = 0.08, dur = 1.4) {
  if (!soundOn || !audio) return;
  const t = audio.currentTime;
  for (const [mult, v] of [[1, vol], [2.01, vol * 0.35], [3.02, vol * 0.12]]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.value = freq * mult;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
  }
}
function setDrone(on) {
  if (on && !drone) {
    const g = audio.createGain(), f = audio.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0;
    const os = [110, 110.6, 164.8].map((fr) => { const o = audio.createOscillator(); o.type = 'triangle'; o.frequency.value = fr; o.connect(f); o.start(); return o; });
    f.connect(g).connect(audio.destination);
    g.gain.linearRampToValueAtTime(0.025, audio.currentTime + 1.5);
    drone = { g, os };
  } else if (!on && drone) {
    const d = drone; drone = null;
    d.g.gain.linearRampToValueAtTime(0, audio.currentTime + 0.4);
    setTimeout(() => d.os.forEach((o) => o.stop()), 500);
  }
}
const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

// ===============================================================================================
// Rendering
// ===============================================================================================
const FONT = getComputedStyle(document.body).fontFamily;
function drawLabel(text, x, y, size, color, weight = 500, align = 'center', track = 0) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  if (track && 'letterSpacing' in ctx) ctx.letterSpacing = `${track}px`;
  ctx.fillStyle = 'rgba(18,15,12,0.7)';
  ctx.fillText(text, x + 0.5, y + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  if (track && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
function draw(t = now) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.drawImage(bg, 0, 0, W, H);
  const still = reduce.matches;

  // Dust (parallax: deeper layers move less with the camera).
  ctx.globalCompositeOperation = 'lighter';
  for (const p of dust) {
    const f = PARALLAX[p.L];
    const drift = still ? 0 : t * 0.000004 * (p.L + 1);
    let x = (p.x + drift - (cam.x * cam.k * f) / W) % 1, y = (p.y - (cam.y * cam.k * f) / H + drift * 0.3) % 1;
    if (x < 0) x += 1; if (y < 0) y += 1;
    const tw = still ? 1 : 0.75 + 0.25 * Math.sin(t * 0.001 + p.ph);
    ctx.globalAlpha = p.a * tw;
    const s = p.s * 4;
    ctx.drawImage(sparkSprite, x * W - s / 2, y * H - s / 2, s, s);
  }

  // Wells: nebulae of the category hue, breathing slightly.
  for (const c of C) {
    const [sx, sy] = toScreen(c.x, c.y);
    const R = c.R * cam.k * 1.9 * (1 + 0.25 * c.flash);
    if (sx + R < 0 || sy + R < 0 || sx - R > W || sy - R > H) continue;
    const breathe = still ? 1 : 1 + 0.06 * Math.sin(t * 0.0008 + c.j);
    ctx.globalAlpha = (hoverWell === c ? 1 : 0.75) * breathe + c.flash * 0.6;
    ctx.drawImage(nebula.get(c.hue), sx - R, sy - R, R * 2, R * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  const placedLabels = [];
  for (const c of C) {
    const [sx, sy] = toScreen(c.x, c.y);
    const R = c.R * cam.k;
    if (sx + R < -60 || sy + R < -60 || sx - R > W + 60 || sy - R > H + 60) continue;
    ctx.globalAlpha = hoverWell === c ? 0.9 : 0.22;
    ctx.strokeStyle = c.hue;
    ctx.lineWidth = hoverWell === c ? 2 : 1;
    ctx.setLineDash(hoverWell === c ? [] : [2, 6]);
    ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = Math.max(0.25, Math.min(1, 1.6 - cam.k * 0.35));
    const label = c.name.toUpperCase();
    const size = Math.max(10, Math.min(13, 11 * Math.sqrt(cam.k * 2)));
    ctx.font = `600 ${size}px ${FONT}`;
    const half = (ctx.measureText(label).width + label.length * 1.5) / 2;
    // Nudge a label up when it would sit on one already drawn (C is sorted by spend).
    let ly = sy - R - 10;
    for (let tries = 0; tries < 3 && placedLabels.some((q) => Math.abs(q.x - sx) < q.half + half + 6 && Math.abs(q.y - ly) < size + 4); tries++) ly -= size + 6;
    placedLabels.push({ x: sx, y: ly, half });
    drawLabel(label, sx, ly, size, c.hue, 600, 'center', 1.5);
  }

  // Constellation lines between similar merchants.
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  for (const s of springs) {
    if (!s.a.born || !s.b.born) continue;
    const [ax, ay] = toScreen(s.a.x, s.a.y), [bx, by] = toScreen(s.b.x, s.b.y);
    ctx.strokeStyle = `rgba(227,189,116,${0.05 + 0.22 * s.s * Math.min(s.a.alpha, s.b.alpha)})`;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }

  // Reveal: tethers from suspects to the well they're filed under.
  if (reveal) {
    for (const s of suspects) {
      const m = s.m, home = catBy.get(m.category), to = catBy.get(s.to);
      const [mx, my] = toScreen(m.x, m.y), [hx, hy] = toScreen(home.x, home.y), [tx, ty] = toScreen(to.x, to.y);
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = rgba(home.hue, 0.7);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(mx, my); ctx.stroke();
      ctx.setLineDash([]);
      const pulse = still ? 0.6 : 0.4 + 0.4 * Math.sin(t * 0.004);
      ctx.strokeStyle = rgba(to.hue, pulse);
      ctx.lineWidth = 2;
      const ux = tx - mx, uy = ty - my, d = Math.hypot(ux, uy) || 1;
      const len = Math.min(d - to.R * cam.k * 0.6, 70);
      if (len > 10) {
        const ex = mx + (ux / d) * len, ey = my + (uy / d) * len;
        ctx.beginPath(); ctx.moveTo(mx + (ux / d) * (m.r * cam.k + 6), my + (uy / d) * (m.r * cam.k + 6)); ctx.lineTo(ex, ey); ctx.stroke();
        const a = Math.atan2(uy, ux);
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(a - 0.5) * 8, ey - Math.sin(a - 0.5) * 8);
        ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(a + 0.5) * 8, ey - Math.sin(a + 0.5) * 8); ctx.stroke();
      }
    }
  }

  // Merchants: glow (category hue, brighter when recently active), ink-gold core.
  const closeUp = cam.k > 2.2;
  for (const m of M) {
    if (!m.born) continue;
    const [sx, sy] = toScreen(m.x, m.y);
    const r = Math.max(2, m.r * cam.k);
    if (sx + r * 4 < 0 || sy + r * 4 < 0 || sx - r * 4 > W || sy - r * 4 > H) continue;
    const hue = catBy.get(m.category).hue;
    const echoBoost = m.echo > 0 ? m.echo : 0;
    const dim = 0.35 + 0.65 * Math.max(m.heat, echoBoost, m === selected ? 1 : 0);
    m.alpha = dim;
    ctx.globalCompositeOperation = 'lighter';
    const G = r * (3.2 + 2 * echoBoost);
    ctx.globalAlpha = 0.55 * dim + 0.4 * echoBoost;
    ctx.drawImage(glow.get(hue), sx - G, sy - G, G * 2, G * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.5 + 0.5 * dim;
    // Small bodies are bright points; big ones (close up) become lit globes, not white discs.
    const big = Math.min(1, Math.max(0, (r - 30) / 90));
    const core = ctx.createRadialGradient(sx - r * 0.4, sy - r * 0.4, r * 0.05, sx, sy, r);
    core.addColorStop(0, '#fff6e6');
    core.addColorStop(0.5 - 0.3 * big, big > 0 ? '#e9cf9c' : '#ede5d8');
    core.addColorStop(0.85, rgba(hue, 1 - 0.3 * big));
    core.addColorStop(1, big > 0 ? '#3a2c1c' : rgba(hue, 1));
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    // Recurring payments: an orbit with a moon at the phase of the current period.
    if (m.period) {
      const { k } = upTo(m, T);
      if (k >= 0) {
        const lastPaid = m.tx[k][0];
        const phase = (T - lastPaid) / m.period;
        const orbitR = r + 10 + 4 * Math.min(cam.k, 3);
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = '#e3bd74';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(sx, sy, orbitR, orbitR * 0.42, -0.35, 0, Math.PI * 2); ctx.stroke();
        const a = phase * Math.PI * 2 - Math.PI / 2;
        const ca = Math.cos(-0.35), sa = Math.sin(-0.35);
        const ox = Math.cos(a) * orbitR, oy = Math.sin(a) * orbitR * 0.42;
        const px = sx + ox * ca - oy * sa, py = sy + ox * sa + oy * ca;
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff1d6';
        ctx.beginPath(); ctx.arc(px, py, 2.5, 0, Math.PI * 2); ctx.fill();
        // Pulse when a payment has just landed or is due within two days.
        const sincePaid = T - lastPaid, untilDue = m.period - sincePaid;
        if (sincePaid < 2 || (untilDue >= 0 && untilDue < 2)) {
          const p = still ? 0.5 : (t % 1200) / 1200;
          ctx.globalAlpha = 0.7 * (1 - p);
          ctx.strokeStyle = '#e3bd74';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(sx, sy, r + 6 + p * 26, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
    if (m === selected) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#9ec2b0';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, r + 5, 0, Math.PI * 2); ctx.stroke();
    }
    // Close-up: this merchant's transactions orbit it, one mote each (size ∝ √amount).
    if ((closeUp && r > 14) || (m === selected && cam.k > 1.4)) drawMotes(m, sx, sy, r, t);
  }

  // Merchant labels: big enough, selected, echoed or suspects in reveal.
  ctx.globalAlpha = 1;
  for (const m of M) {
    if (!m.born) continue;
    const r = m.r * cam.k;
    const flagged = reveal && isSuspect(m);
    if (!(r > 11 || m === selected || m.echo > 0.2 || flagged || cam.k > 2)) continue;
    const [sx, sy] = toScreen(m.x, m.y);
    if (sx < -80 || sy < -40 || sx > W + 80 || sy > H + 40) continue;
    ctx.globalAlpha = Math.min(1, 0.45 + m.alpha);
    drawLabel(m.name, sx, sy + r + 16, 12, '#ede5d8', 500);
  }

  // Sparks, comets, bursts, rings.
  ctx.globalCompositeOperation = 'lighter';
  for (const s of sparks) {
    const p = Math.min(1, (t - s.t0) / s.dur), e = p * p;
    const [x0, y0] = toScreen(s.x0, s.y0), [x1, y1] = toScreen(s.m.x, s.m.y);
    const cx = (x0 + x1) / 2 + (y1 - y0) * 0.25, cy = (y0 + y1) / 2 - (x1 - x0) * 0.25;
    const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1, y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1;
    const sz = 10 * s.size;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(sparkSprite, x - sz / 2, y - sz / 2, sz, sz);
  }
  for (const c of comets) {
    const p = Math.min(1, (t - c.t0) / c.dur), e = 1 - Math.pow(1 - p, 3);
    const [x0, y0] = toScreen(c.x0, c.y0), [x1, y1] = toScreen(c.m.x, c.m.y);
    const x = x0 + (x1 - x0) * e, y = y0 + (y1 - y0) * e;
    c.trail.push([x, y]);
    if (c.trail.length > 22) c.trail.shift();
    for (let i = 0; i < c.trail.length; i++) {
      const q = i / c.trail.length, sz = 6 + 26 * q;
      ctx.globalAlpha = 0.5 * q;
      ctx.drawImage(glow.get('#fff1d6'), c.trail[i][0] - sz / 2, c.trail[i][1] - sz / 2, sz, sz);
    }
  }
  for (const b of bursts) {
    const age = (t - b.t0) / 1000, p = Math.min(1, (t - b.t0) / b.dur);
    const [x, y] = toScreen(b.x, b.y);
    const px = x + b.vx * age * (1 - age * 0.4) * cam.k * 0.6, py = y + b.vy * age * (1 - age * 0.4) * cam.k * 0.6;
    ctx.globalAlpha = 1 - p;
    ctx.drawImage(glow.get(b.hue), px - 6, py - 6, 12, 12);
  }
  ctx.globalCompositeOperation = 'source-over';
  for (const g of rings) {
    const p = Math.min(1, (t - g.t0) / g.dur);
    const [x, y] = toScreen(g.x, g.y);
    ctx.globalAlpha = 0.8 * (1 - p);
    ctx.strokeStyle = g.hue;
    ctx.lineWidth = 2 * (1 - p) + 0.5;
    ctx.beginPath(); ctx.arc(x, y, 8 + (g.max * (g.world ? cam.k : 1)) * (1 - Math.pow(1 - p, 2)), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawMotes(m, sx, sy, r, t) {
  const { k } = upTo(m, T);
  if (k < 0) return;
  const spin = reduce.matches ? 0 : t * 0.00012;
  const hue = catBy.get(m.category).hue;
  ctx.globalCompositeOperation = 'lighter';
  const labelled = [];
  for (let i = 0; i <= k; i++) {
    const [d, gr] = m.tx[i];
    const age = (T - d) / DAYS;                       // newer payments orbit closer
    const orbit = r + 14 + age * (40 + r * 1.2);
    const a = (d / DAYS) * Math.PI * 2 * 3 + spin * (60 / orbit) * 8 + i * 0.7;
    const x = sx + Math.cos(a) * orbit, y = sy + Math.sin(a) * orbit * 0.62;
    const s = 3 + 9 * Math.sqrt(gr / 40000);
    ctx.globalAlpha = 0.35 + 0.65 * (1 - age);
    ctx.drawImage(glow.get(hue), x - s, y - s, s * 2, s * 2);
    labelled.push({ x, y, gr, d });
  }
  ctx.globalCompositeOperation = 'source-over';
  if (cam.k > 2.2) {
    // The few largest payments get a date and amount.
    labelled.sort((a, b) => b.gr - a.gr);
    ctx.globalAlpha = 0.9;
    const placed = [];
    for (const l of labelled.slice(0, 8)) {
      if (placed.some((q) => Math.abs(q.x - l.x) < 120 && Math.abs(q.y - l.y) < 16)) continue;
      placed.push(l);
      drawLabel(`${fmtDay(l.d)} · ${money(l.gr)}`, l.x, l.y - 9, 10, '#d8c9a5', 500);
      if (placed.length === 5) break;
    }
  }
}

// ===============================================================================================
// Main loop: wakes on input, sleeps when nothing moves. Ambient (dust, breathing, orbiting
// motes) runs for a while after the last touch, then the page goes fully still.
// ===============================================================================================
const AMBIENT_MS = 12000;
let raf = 0, physicsAwake = true, lastT = 0, acc = 0;
const perf = { frames: 0, times: [], sleeping: false, lastSleepAt: 0 };
let inFrame = false;
function wake() {
  physicsAwake = true;
  lastInput = performance.now();
  // Inside a frame the loop reschedules itself; scheduling here too would start a second loop.
  if (!raf && !inFrame && !document.hidden) { lastT = 0; raf = requestAnimationFrame(frame); perf.sleeping = false; }
}
function frame(t) {
  raf = 0;
  inFrame = true;
  try { frameBody(t); } finally { inFrame = false; }
}
function frameBody(t) {
  now = t;
  const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : DT;
  if (lastT) perf.times.push(t - lastT);
  if (perf.times.length > 240) perf.times.shift();
  lastT = t;
  perf.frames++;

  if (intro) stepIntro(t);
  else if (playing) stepPlay(dt);

  let speed = 0;
  // Calm version: solve to rest at once instead of animating (unless a finger is moving something).
  if (reduce.matches && physicsAwake && !M.some((m) => m.fixed) && !C.some((c) => c.held)) { settle(); physicsAwake = false; }
  if (physicsAwake) {
    acc = Math.min(acc + dt, DT * 3);
    const gravity = intro ? intro.gravity : 1;
    while (acc >= DT) { speed = step(gravity); acc -= DT; }
    if (speed < 1.5 && !intro && !M.some((m) => m.fixed || m.fling > 0) && !C.some((c) => c.held)) { physicsAwake = false; for (const m of M) m.vx = m.vy = 0; }
  }
  const camMoving = stepCamera(t);
  for (const m of M) if (m.echo > 0) m.echo = Math.max(0, m.echo - dt * 0.35);
  for (const c of C) if (c.flash > 0) c.flash = Math.max(0, c.flash - dt * 1.2);
  expire(sparks, t, (s) => { if (s.m.born) s.m.heat = Math.min(1, s.m.heat + 0.05); });
  expire(comets, t, (c) => { burst(c.m.x, c.m.y, '#fff1d6', 18, 200); haptic(6); chime(392, 0.05, 1.8); });
  expire(bursts, t);
  expire(rings, t);
  adaptResolution();
  draw(t);

  const effects = sparks.length || comets.length || bursts.length || rings.length || M.some((m) => m.echo > 0);
  const ambient = !reduce.matches && t - lastInput < AMBIENT_MS;
  if (intro || playing || physicsAwake || camMoving || effects || ambient || pointers.size) {
    if (!document.hidden) raf = requestAnimationFrame(frame);
  } else {
    perf.sleeping = true;
    perf.lastSleepAt = performance.now();
  }
}
function expire(list, t, onEnd) {
  for (let i = list.length - 1; i >= 0; i--) if (t - list[i].t0 >= list[i].dur) { const [x] = list.splice(i, 1); if (onEnd) onEnd(x); }
}
// If frames are slow (mid-range phone), render at a lower resolution rather than stutter.
let slowFrames = 0;
function adaptResolution() {
  const last = perf.times[perf.times.length - 1];
  if (!last) return;
  slowFrames = last > 22 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
  if (slowFrames > 45 && dprCap > 1) { dprCap = Math.max(1, dprCap - 0.5); slowFrames = 0; resize(); }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; if (playing) setPlaying(false); setDrone(false); }
  else { if (soundOn) setDrone(true); wake(); }
});

// ===============================================================================================
// Intro: the year assembles. Payments fly in as sparks in date order; merchants are born at
// their first payment, spiralling into their category's well; the camera pulls back.
// ===============================================================================================
const INTRO_MS = 8000;
function startIntro() {
  T = -1;
  for (const m of M) {
    m.born = false;
    const c = catBy.get(m.category), a = Math.random() * Math.PI * 2, d = c.R * 2.6;
    m.x = c.x + Math.cos(a) * d; m.y = c.y + Math.sin(a) * d;
    m.vx = -Math.sin(a) * 160; m.vy = Math.cos(a) * 160;
  }
  const fit = fitK();
  Object.assign(cam, { x: C[0].x, y: C[0].y, k: fit.k * 3 });
  intro = { t0: performance.now(), lastDay: -1, gravity: 0.25, fit };
  document.getElementById('intro-range').textContent = `${fmtDay(0)} – ${fmtDay(DAYS - 1)}`;
  document.getElementById('b-skip').hidden = false;
  wake();
}
function stepIntro(t) {
  const p = Math.min(1, (t - intro.t0) / INTRO_MS);
  const day = Math.floor((DAYS - 1) * (p < 0.12 ? 0 : ease((p - 0.12) / 0.88)));
  if (day > intro.lastDay) {
    for (const m of M) for (const [d, gr] of m.tx) {
      if (d > intro.lastDay && d <= day) {
        if (!m.born) { m.born = true; }
        spawnSpark(m, gr);
        if (gr >= 40000 && !m.period) spawnComet(m, gr);
      }
    }
    if (soundOn && Math.random() < 0.3) chime(PENTA[Math.floor(Math.random() * PENTA.length)], 0.012, 0.6);
    intro.lastDay = day;
    T = day;
    sizes();
    updateReadout();
    scrub.value = String(Math.max(0, day));
  }
  intro.gravity = 0.25 + 0.75 * p;
  const k = Math.exp(Math.log(intro.fit.k * 3) + (Math.log(intro.fit.k) - Math.log(intro.fit.k * 3)) * ease(p));
  cam.k = k;
  cam.x = C[0].x + (intro.fit.x - C[0].x) * ease(p);
  cam.y = C[0].y + (intro.fit.y - C[0].y) * ease(p);
  if (p > 0.3) document.getElementById('intro').classList.add('gone');
  if (p >= 1) endIntro(false);
}
function endIntro(skipped) {
  if (!intro) return;
  const fit = intro.fit;
  intro = null;
  T = DAYS - 1;
  scrub.value = String(T);
  for (const m of M) m.born = true;
  sizes();
  if (skipped) {
    sparks.length = 0; comets.length = 0;
    settle(1500);
    Object.assign(cam, { x: fit.x, y: fit.y, k: fit.k });
  }
  document.getElementById('intro').classList.add('gone');
  document.getElementById('b-skip').hidden = true;
  updateReadout();
  physicsAwake = true;
  setTimeout(showSuspectCallout, skipped ? 300 : 1400);
  wake();
}

// ===============================================================================================
// Time scrubber
// ===============================================================================================
const scrub = document.getElementById('t');
scrub.max = String(DAYS - 1);
(() => {
  const months = document.getElementById('months');
  const first = dayDate(0);
  for (let i = 0; i < 12; i += 2) {
    const s = document.createElement('span');
    s.textContent = MONTHS[(first.getUTCMonth() + i + (first.getUTCDate() > 15 ? 1 : 0)) % 12];
    months.append(s);
  }
})();
function setDay(day, fromPlay = false) {
  const prev = T;
  T = Math.max(0, Math.min(DAYS - 1, day));
  if (fromPlay) {
    for (const m of M) for (const [d, gr] of m.tx) if (d > prev && d <= T) { spawnSpark(m, gr); if (gr >= 40000 && !m.period) spawnComet(m, gr); }
  }
  sizes();
  updateReadout();
  physicsAwake = true;
  if (selected) renderCard();
  wake();
}
scrub.addEventListener('input', () => { if (intro) endIntro(true); setPlaying(false); setDay(Number(scrub.value)); });
let playAcc = 0;
function stepPlay(dt) {
  playAcc += dt * 28; // ~28 days a second: a year in 13 s
  if (playAcc >= 1) {
    const step = Math.floor(playAcc);
    playAcc -= step;
    const next = T + step;
    setDay(next, true);
    scrub.value = String(T);
    if (T >= DAYS - 1) setPlaying(false);
  }
}
function setPlaying(on) {
  playing = on;
  document.getElementById('play-icon').setAttribute('d', on ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M7 5v14l12-7z');
  document.getElementById('b-play').setAttribute('aria-label', on ? 'Pauza' : 'Odtwórz rok');
  if (on) {
    if (T >= DAYS - 1) setDay(0);
    if (reduce.matches) { setDay(DAYS - 1); scrub.value = String(T); playing = false; return setPlaying(false); }
    wake();
  }
}
document.getElementById('b-play').addEventListener('click', () => { if (intro) endIntro(true); initAudio(); setPlaying(!playing); });

function updateReadout() {
  const day = Math.max(0, T);
  let gr = 0, n = 0, active = 0;
  for (const m of M) { const u = upTo(m, day); gr += u.gr; n += u.n; if (u.n && day - m.tx[u.k][0] <= 45) active++; }
  document.getElementById('r-date').textContent = T < 0 ? '' : `do ${fmtDay(day)}`;
  document.getElementById('r-total').textContent = money(gr);
  document.getElementById('r-sub').textContent = `${n} ${plural(n, 'płatność', 'płatności', 'płatności')} · ${active} ${plural(active, 'aktywny kupiec', 'aktywnych kupców', 'aktywnych kupców')}`;
}

// ===============================================================================================
// Gestures
// ===============================================================================================
const pointers = new Map();
let gesture = null; // {kind: 'press'|'pan'|'drag'|'well'|'pinch', ...}
const LONG_MS = 450;
const local = (e) => ({ x: e.clientX, y: e.clientY, t: performance.now() });
function hitMerchant(sx, sy) {
  let best = null, bd = Infinity;
  for (const m of M) {
    if (!m.born) continue;
    const [x, y] = toScreen(m.x, m.y);
    const d = Math.hypot(x - sx, y - sy), reach = Math.max(m.r * cam.k + 4, 22);
    if (d <= reach && d - m.r * cam.k < bd) { best = m; bd = d - m.r * cam.k; }
  }
  return best;
}
function wellAt(wx, wy, except) {
  let best = null, bd = Infinity;
  for (const c of C) {
    if (c === except) continue;
    const d = Math.hypot(c.x - wx, c.y - wy);
    if (d < c.R && d < bd) { best = c; bd = d; }
  }
  return best;
}
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  initAudio();
  hideCallout();
  const p = local(e);
  pointers.set(e.pointerId, p);
  wake();
  if (intro) { endIntro(true); gesture = null; return; }
  if (pointers.size === 2) {
    cancelGesture();
    const [a, b] = [...pointers.values()];
    const [wx, wy] = toWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
    gesture = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), k: cam.k, wx, wy };
    camAnim = null;
    return;
  }
  camAnim = null; cam.vx = cam.vy = 0;
  const m = hitMerchant(p.x, p.y);
  const [wx, wy] = toWorld(p.x, p.y);
  const well = m ? null : wellAt(wx, wy);
  gesture = { kind: 'press', id: e.pointerId, start: p, m, well, hist: [p] };
  gesture.timer = setTimeout(() => longPress(gesture), LONG_MS);
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const p = local(e);
  pointers.set(e.pointerId, p);
  lastInput = p.t;
  if (!gesture) return;
  if (gesture.kind === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const k = Math.max(K_MIN, Math.min(K_MAX, gesture.k * Math.hypot(a.x - b.x, a.y - b.y) / gesture.d));
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    cam.k = k; cam.x = gesture.wx - (mx - W / 2) / k; cam.y = gesture.wy - (my - H / 2) / k;
    return;
  }
  if (gesture.id !== e.pointerId) return;
  gesture.hist.push(p);
  if (gesture.hist.length > 6) gesture.hist.shift();
  const moved = Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y);
  if (gesture.kind === 'press' && moved > 8) {
    clearTimeout(gesture.timer);
    if (gesture.m) {
      gesture.kind = 'drag';
      gesture.m.fixed = true; gesture.m.fling = 0;
      selected = gesture.m;
      hideCard();
    } else {
      gesture.kind = 'pan';
      gesture.last = p;
    }
  }
  if (gesture.kind === 'drag') {
    const [wx, wy] = toWorld(p.x, p.y);
    gesture.m.x = wx; gesture.m.y = wy;
    const w = wellAt(wx, wy);
    hoverWell = w && w.name !== gesture.m.category ? w : null;
    physicsAwake = true;
  } else if (gesture.kind === 'pan') {
    cam.x -= (p.x - gesture.last.x) / cam.k; cam.y -= (p.y - gesture.last.y) / cam.k;
    gesture.last = p;
  } else if (gesture.kind === 'well') {
    const [wx, wy] = toWorld(p.x, p.y);
    gesture.c.x = gesture.c.hx = wx - gesture.ox; gesture.c.y = gesture.c.hy = wy - gesture.oy;
    physicsAwake = true;
  }
  if (reduce.matches) draw();
});
function velocity(hist) {
  const a = hist[0], b = hist[hist.length - 1];
  const dt = Math.max(16, b.t - a.t) / 1000;
  return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
}
function pointerEnd(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.kind === 'pinch') { if (pointers.size === 0) gesture = null; return; }
  if (gesture.id !== e.pointerId) return;
  clearTimeout(gesture.timer);
  const g = gesture;
  gesture = null;
  if (g.kind === 'drag') {
    const m = g.m;
    m.fixed = false;
    const target = hoverWell;
    hoverWell = null;
    const { vx, vy } = velocity(g.hist);
    const speed = Math.hypot(vx, vy);
    if (target) capture(m, target);
    else if (speed > 500 && !reduce.matches && e.type === 'pointerup') {
      // Fling: momentum carries it; a well it crosses captures it.
      m.vx = (vx / cam.k) * 1.1; m.vy = (vy / cam.k) * 1.1; m.fling = 1.4;
      haptic(5);
    }
    physicsAwake = true;
    if (reduce.matches) { settle(); draw(); }
    wake();
  } else if (g.kind === 'pan') {
    const { vx, vy } = velocity(g.hist);
    if (!reduce.matches) { cam.vx = vx; cam.vy = vy; }
    wake();
  } else if (g.kind === 'well') {
    g.c.held = false;
    physicsAwake = true;
    if (reduce.matches) { settle(); draw(); }
    wake();
  } else if (g.kind === 'press' && e.type === 'pointerup') {
    tap(g.start, g.m);
  }
}
canvas.addEventListener('pointerup', pointerEnd);
canvas.addEventListener('pointercancel', pointerEnd);
function cancelGesture() {
  if (!gesture) return;
  clearTimeout(gesture.timer);
  if (gesture.kind === 'drag') gesture.m.fixed = false;
  if (gesture.kind === 'well') gesture.c.held = false;
  hoverWell = null;
  gesture = null;
}
let lastTap = { t: 0, x: 0, y: 0 };
function tap(p, m) {
  if (m) { select(m, true); return; }
  if (p.t - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
    const [wx, wy] = toWorld(p.x, p.y);
    flyTo(wx, wy, cam.k * 2.2, 650);
    lastTap = { t: 0, x: 0, y: 0 };
    return;
  }
  lastTap = p;
  if (selected) { selected = null; hideCard(); wake(); }
}
function longPress(g) {
  if (!g || gesture !== g || g.kind !== 'press') return;
  if (g.m) { echo(g.m); g.kind = 'done'; return; }
  if (g.well) {
    const [wx, wy] = toWorld(g.start.x, g.start.y);
    g.kind = 'well'; g.c = g.well; g.c.held = true; g.ox = wx - g.c.x; g.oy = wy - g.c.y;
    g.c.flash = 1;
    haptic(12);
    wake();
  }
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  cam.k = Math.max(K_MIN, Math.min(K_MAX, cam.k * Math.exp(-e.deltaY * 0.0015)));
  cam.x = wx - (e.clientX - W / 2) / cam.k; cam.y = wy - (e.clientY - H / 2) / cam.k;
  camAnim = null;
  wake();
}, { passive: false });

// ----- echo: a shockwave that pulls similar merchants in and pushes the rest away ----------------
function echo(m) {
  haptic([8, 40, 8]);
  chime(330, 0.06, 2.2);
  rings.push({ x: m.x, y: m.y, t0: now, dur: 1100, hue: '#e3bd74', max: 520, world: true });
  m.echo = 1;
  for (const o of M) {
    if (o === m || !o.born) continue;
    const s = sim(m.i, o.i), dx = o.x - m.x, dy = o.y - m.y, d = Math.hypot(dx, dy) || 1;
    const delay = Math.min(900, d * 1.6);
    setTimeout(() => {
      if (s > 0.25) { o.echo = Math.min(1, 0.4 + s); if (!reduce.matches) { o.vx -= (dx / d) * 220 * s; o.vy -= (dy / d) * 220 * s; } }
      else if (d < 500 && !reduce.matches) { o.vx += (dx / d) * 260 * (1 - d / 500); o.vy += (dy / d) * 260 * (1 - d / 500); }
      physicsAwake = true;
      wake();
    }, reduce.matches ? 0 : delay);
  }
  selected = m;
  renderCard(true);
  wake();
}

// ----- capture and corrections ----------------------------------------------------------------
function checkCapture(m) {
  // Deep inside a well, or slowed down inside its rim: a fast fling passes through outer wells.
  const target = wellAt(m.x, m.y, catBy.get(m.category));
  if (!target) return;
  const d = Math.hypot(target.x - m.x, target.y - m.y), v = Math.hypot(m.vx, m.vy);
  if (d < target.R * 0.45 || (d < target.R * 0.85 && v < 420)) capture(m, target);
}
function capture(m, target) {
  m.fling = 0;
  moveTo(m, target.name, true);
}
function moveTo(m, name, fx) {
  if (m.category === name) return;
  const from = m.category;
  const existing = fixes.find((f) => f.m === m);
  if (existing) { existing.to = name; if (existing.from === name) fixes.splice(fixes.indexOf(existing), 1); }
  else fixes.push({ m, from, to: name });
  m.category = name;
  const c = catBy.get(name);
  if (fx) {
    c.flash = 1;
    burst(m.x, m.y, c.hue, 34, 320);
    // Swirl into the new well rather than snapping.
    const dx = c.x - m.x, dy = c.y - m.y, d = Math.hypot(dx, dy) || 1;
    if (!reduce.matches) { m.vx = (-dy / d) * 380 + (dx / d) * 120; m.vy = (dx / d) * 380 + (dy / d) * 120; }
    haptic([10, 30, 18]);
    chime(PENTA[(c.j * 2) % PENTA.length], 0.09, 1.8);
  }
  buildSprings();
  findSuspects();
  renderFixes();
  showToast(m, from, name);
  if (selected === m) renderCard();
  physicsAwake = true;
  if (reduce.matches) { settle(); draw(); }
  wake();
}

// ===============================================================================================
// HUD: card, suspects, toast, list, corrections, sound
// ===============================================================================================
const card = document.getElementById('card');
const moveSel = document.getElementById('c-move');
for (const c of [...C].sort((a, b) => a.name.localeCompare(b.name, 'pl'))) moveSel.add(new Option(c.name, c.name));
moveSel.addEventListener('change', () => { if (selected) moveTo(selected, moveSel.value, true); });
function select(m, fly) {
  selected = m;
  renderCard();
  card.hidden = false;
  if (fly) flyTo(m.x, m.y + 70 / Math.max(cam.k, 1.6), Math.max(cam.k, 1.8));
  wake();
}
function hideCard() { card.hidden = true; suspectTour = -1; document.getElementById('c-next-row').hidden = true; }
document.getElementById('c-close').addEventListener('click', () => { selected = null; hideCard(); wake(); });
document.getElementById('c-echo').addEventListener('click', () => { if (selected) echo(selected); });
function renderCard(withNeighbours = false) {
  const m = selected;
  if (!m) return;
  const c = catBy.get(m.category);
  const cat = document.getElementById('c-cat');
  cat.innerHTML = '';
  const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = c.hue; dot.style.color = c.hue;
  cat.append(dot, m.category);
  document.getElementById('c-name').textContent = m.name;
  const u = upTo(m, Math.max(0, T));
  const allUntil = M.reduce((s, o) => s + upTo(o, Math.max(0, T)).gr, 0);
  const rows = [
    [`Wydatki do ${fmtDay(Math.max(0, T))}`, money(u.gr)],
    ['Płatności', String(u.n)],
  ];
  if (u.n) {
    rows.push(['Średnio', money(Math.round(u.gr / u.n))]);
    const largest = m.tx.slice(0, u.k + 1).reduce((a, b) => (b[1] > a[1] ? b : a));
    rows.push(['Największa', `${money(largest[1])} · ${fmtDay(largest[0])}`]);
    const share = (u.gr * 100) / (allUntil || 1);
    rows.push(['Udział', `${share < 1 ? '<\u00a01' : pctFmt.format(share)}%`]);
    if (m.period) {
      const lastPaid = m.tx[u.k][0];
      rows.push(['Cyklicznie', `co ok. ${m.period} dni · następna ok. ${fmtDay(lastPaid + m.period)}`]);
    }
  }
  if (withNeighbours) {
    const near = M.filter((o) => o !== m).map((o) => ({ o, s: sim(m.i, o.i) })).sort((a, b) => b.s - a.s).slice(0, 3);
    rows.push(['Najbardziej podobni', near.map(({ o }) => o.name).join(', ')]);
  }
  const dl = document.getElementById('c-facts');
  dl.innerHTML = '';
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    dl.append(dt, dd);
  }
  moveSel.value = m.category;
  const v = document.getElementById('c-verdict');
  const s = suspects.find((x) => x.m === m);
  if (s) {
    v.hidden = false;
    v.innerHTML = '';
    v.append(`Wygląda raczej na: ${s.to}`);
    const small = document.createElement('small');
    small.textContent = s.simulated
      ? 'Symulacja: bez embeddingów e5 podpowiedź pochodzi z etykiet danych testowych.'
      : `Podobieństwo do „${s.to}” ${decFmt.format(s.score)}, do „${m.category}” ${s.own == null ? 'brak opisu' : decFmt.format(s.own)}.`;
    v.append(small);
    document.getElementById('c-accept').textContent = `Przenieś do: ${s.to}`;
  } else v.hidden = true;
  document.getElementById('c-next-row').hidden = !(s && suspectTour >= 0);
}

// Suspects ("Do sprawdzenia"): pull them towards where they seem to belong, then tour them.
let suspectTour = -1;
function setReveal(on) {
  reveal = on;
  document.getElementById('b-suspects').setAttribute('aria-pressed', String(on));
  physicsAwake = true;
  if (on) {
    for (const s of suspects) { const to = catBy.get(s.to); to.flash = 0.8; burst(s.m.x, s.m.y, to.hue, 14, 140); }
    haptic([6, 60, 6, 60, 6]);
    chime(294, 0.07, 2.4);
  }
  if (reduce.matches) { settle(); draw(); }
  wake();
}
function tour(i) {
  if (!suspects.length) { suspectTour = -1; return; }
  suspectTour = i % suspects.length;
  const s = suspects[suspectTour];
  const to = catBy.get(s.to), home = catBy.get(s.m.category);
  selected = s.m;
  renderCard();
  card.hidden = false;
  // Frame both wells so the pull is visible.
  const x = (to.x + home.x) / 2, y = (to.y + home.y) / 2;
  const span = Math.hypot(to.x - home.x, to.y - home.y) + to.R + home.R;
  flyTo(x, y + span * 0.18, Math.min(W / span, (H * 0.55) / span) * 0.95, 1400);
}
document.getElementById('b-suspects').addEventListener('click', () => {
  if (intro) endIntro(true);
  hideCallout();
  if (reveal) { setReveal(false); hideCard(); selected = null; return; }
  setReveal(true);
  if (suspects.length) setTimeout(() => tour(0), reduce.matches ? 0 : 900);
});
document.getElementById('c-next').addEventListener('click', () => tour(suspectTour + 1));
document.getElementById('c-accept').addEventListener('click', () => {
  const s = suspects[suspectTour];
  if (!s) return;
  moveTo(s.m, s.to, true);
  if (suspects.length) setTimeout(() => tour(suspectTour), 700);
  else { hideCard(); setReveal(false); }
});
const callout = document.getElementById('callout');
function showSuspectCallout() {
  if (!suspects.length || reveal) return;
  const n = suspects.length;
  document.getElementById('callout-text').textContent = `${n} ${plural(n, 'kupiec nie pasuje', 'kupców nie pasuje', 'kupców nie pasuje')} do swojej kategorii.`;
  callout.hidden = false;
}
function hideCallout() { callout.hidden = true; }
document.getElementById('callout-go').addEventListener('click', () => document.getElementById('b-suspects').click());

let toastTimer = 0, toastFix = null;
function showToast(m, from, to) {
  toastFix = { m, from };
  document.getElementById('toast-text').textContent = `${m.name}: ${from} → ${to}`;
  const t = document.getElementById('toast');
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}
document.getElementById('toast-undo').addEventListener('click', () => {
  if (toastFix) moveTo(toastFix.m, toastFix.from, false);
  document.getElementById('toast').hidden = true;
});

function renderFixes() {
  document.getElementById('fix-count').textContent = fixes.length ? String(fixes.length) : '';
  const ul = document.getElementById('fixes-body');
  ul.innerHTML = '';
  if (!fixes.length) {
    const li = document.createElement('li'); li.className = 'note';
    li.textContent = 'Brak poprawek. Rzuć kupca do innej kategorii albo wybierz ją w szczegółach.';
    ul.append(li);
  }
  for (const f of fixes) {
    const li = document.createElement('li');
    const who = document.createElement('div'); who.className = 'who'; who.textContent = f.m.name;
    const sm = document.createElement('small'); sm.textContent = `${f.from} → ${f.to}`; who.append(sm);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = 'Cofnij';
    b.addEventListener('click', () => moveTo(f.m, f.from, false));
    li.append(who, b); ul.append(li);
  }
}
function renderList() {
  const body = document.getElementById('list-body');
  body.innerHTML = '';
  const note = document.createElement('p'); note.className = 'note';
  note.textContent = `${fmtDay(0)} – ${fmtDay(DAYS - 1)} · ${money(yearTotal)} · ${M.length} kupców`;
  body.append(note);
  const groups = new Map();
  for (const m of M) (groups.get(m.category) || groups.set(m.category, []).get(m.category)).push(m);
  const sorted = [...groups.entries()].map(([name, ms]) => ({ name, ms, gr: ms.reduce((s, m) => s + m.total, 0) })).sort((a, b) => b.gr - a.gr);
  for (const g of sorted) {
    const sec = document.createElement('section');
    const h = document.createElement('h3');
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = catBy.get(g.name).hue; dot.style.color = catBy.get(g.name).hue;
    const n = document.createElement('span'); n.className = 'n'; n.textContent = g.name;
    const s = document.createElement('span'); s.className = 's numeric'; const pct = (g.gr * 100) / yearTotal; s.textContent = `${pct < 1 ? '<\u00a01' : pctFmt.format(pct)}%`;
    const a = document.createElement('span'); a.className = 'amt'; a.textContent = money(g.gr);
    h.append(dot, n, s, a);
    const ul = document.createElement('ul');
    for (const m of g.ms.sort((x, y) => y.total - x.total)) {
      const li = document.createElement('li');
      const who = document.createElement('div'); who.className = 'who'; who.textContent = m.name;
      const sm = document.createElement('small');
      const bits = [`${m.tx.length} ${plural(m.tx.length, 'płatność', 'płatności', 'płatności')}`];
      if (m.period) bits.push(`co ok. ${m.period} dni`);
      if (suspects.some((x) => x.m === m)) bits.push('do sprawdzenia');
      sm.textContent = bits.join(' · ');
      who.append(sm);
      const amt = document.createElement('span'); amt.className = 'amt'; amt.textContent = money(m.total);
      li.append(who, amt); ul.append(li);
    }
    sec.append(h, ul); body.append(sec);
  }
}
document.getElementById('b-list').addEventListener('click', () => { renderList(); document.getElementById('list').hidden = false; document.getElementById('list-close').focus(); });
document.getElementById('list-close').addEventListener('click', () => { document.getElementById('list').hidden = true; });
document.getElementById('b-fixes').addEventListener('click', () => { renderFixes(); document.getElementById('fixes').hidden = false; document.getElementById('fixes-close').focus(); });
document.getElementById('fixes-close').addEventListener('click', () => { document.getElementById('fixes').hidden = true; });
document.getElementById('b-skip').addEventListener('click', () => endIntro(true));
document.getElementById('b-sound').addEventListener('click', (e) => {
  initAudio();
  soundOn = !soundOn;
  if (audio.state === 'suspended') audio.resume();
  e.currentTarget.setAttribute('aria-pressed', String(soundOn));
  document.getElementById('wave').setAttribute('opacity', soundOn ? '1' : '0.35');
  setDrone(soundOn);
  if (soundOn) chime(523.25, 0.06, 1.2);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    for (const id of ['list', 'fixes']) document.getElementById(id).hidden = true;
    if (intro) endIntro(true);
    selected = null; hideCard(); wake();
  }
});
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn, .icon-btn');
  if (!b) return;
  b.setAttribute('data-pressed', '');
  const up = () => { b.removeAttribute('data-pressed'); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

// ===============================================================================================
// Start
// ===============================================================================================
function resize() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, dprCap);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  renderBackground();
  draw();
}
window.addEventListener('resize', () => { resize(); wake(); });
buildSprings();
findSuspects();
renderFixes();
resize();
// Settle the final layout once (it's also the skip target), then hide it behind the intro.
T = DAYS - 1; sizes();
for (const m of M) { const c = catBy.get(m.category), a = m.i * 2.4; m.x = c.x + Math.cos(a) * 20; m.y = c.y + Math.sin(a) * 20; }
settle(1500);
const params = new URLSearchParams(location.search);
if (reduce.matches || params.has('nointro')) {
  // Calm version: no intro, a still map; motion only where the user drags.
  const fit = fitK();
  Object.assign(cam, { x: fit.x, y: fit.y, k: fit.k });
  document.getElementById('intro').classList.add('gone');
  document.getElementById('b-skip').hidden = true;
  scrub.value = String(T);
  updateReadout();
  draw();
  setTimeout(showSuspectCallout, 200);
  if (!reduce.matches) wake();
} else {
  startIntro();
}
document.fonts.ready.then(() => draw());
window.atlas = { perf, M, C, cam, get raf() { return raf; }, get intro() { return intro; }, suspects: () => suspects, fixes, toScreen, setDay, flyTo };
