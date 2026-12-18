// "Mobil" prototype: the month's spending as a Calder-style hanging mobile.
// Every amount on the page comes from MOBILE_DATA (integer grosze); the physics only moves shapes.
(() => {
  'use strict';

  // A month needs at least one category to hang (build_data.py already drops empty ones).
  const DATA = { ...window.MOBILE_DATA, months: window.MOBILE_DATA.months.filter((m) => m.categories.length > 0) };
  const NS = 'http://www.w3.org/2000/svg';

  // ---------------------------------------------------------------- formatting (pl-PL)

  const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];

  /** 123456 → "1 234,56 zł" (no-break spaces, U+2212 minus). */
  function money(grosze) {
    const abs = Math.abs(grosze);
    const zl = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
    return `${grosze < 0 ? '\u2212' : ''}${zl},${String(abs % 100).padStart(2, '0')}\u00a0zł`;
  }

  /** Whole percent of a part; "<1%" for a non-zero sliver. Integer maths only. */
  function percent(part, whole) {
    if (whole <= 0) return '0%';
    const p = Math.round((part * 100) / whole);
    return p === 0 && part > 0 ? '<1%' : `${p}%`;
  }

  /** "2026-10-28" → "28.10.2026". */
  const date = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  const monthName = (key) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

  function transactions(n) {
    if (n === 1) return '1 transakcja';
    const last = n % 10;
    const lastTwo = n % 100;
    return `${n} ${last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'transakcje' : 'transakcji'}`;
  }

  // ---------------------------------------------------------------- shapes (unit area)

  // Flat Calder-like paddles. Each is a polygon normalised to area 1, hanging from its top point
  // at (0, 0) with y pointing down. Shape and colour together tell categories apart.
  function circlePts(fx, fy, from = 0, to = Math.PI * 2, n = 56) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / (n - (to - from >= Math.PI * 2 ? 0 : 1));
      pts.push(fx(a), fy(a));
    }
    return pts;
  }
  const RAW_SHAPES = [
    () => circlePts(Math.cos, Math.sin), // disc
    () => circlePts((a) => 1.45 * Math.cos(a), (a) => 0.72 * Math.sin(a)), // oval
    () => {
      // teardrop, point up towards the wire
      const b = Math.acos(1 / 1.9);
      return [0, -1.9, ...circlePts(Math.cos, Math.sin, -Math.PI / 2 + b, (3 * Math.PI) / 2 - b, 48)];
    },
    () => circlePts((a) => 1.25 * Math.cos(a), (a) => 1.25 * Math.sin(a), 0, Math.PI, 40), // half-moon, flat side up
    () => {
      // rounded diamond (superellipse)
      const f = (v) => Math.sign(v) * Math.abs(v) ** 1.45;
      return circlePts((a) => f(Math.cos(a)), (a) => 1.2 * f(Math.sin(a)));
    },
  ];
  const SHAPES = RAW_SHAPES.map((make) => {
    const p = make();
    let area = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      const cross = p[i] * p[j + 1] - p[j] * p[i + 1];
      area += cross;
      cx += (p[i] + p[j]) * cross;
      cy += (p[i + 1] + p[j + 1]) * cross;
    }
    area /= 2;
    cx /= 6 * area;
    cy /= 6 * area;
    const k = 1 / Math.sqrt(Math.abs(area));
    let minY = Infinity;
    for (let i = 1; i < p.length; i += 2) minY = Math.min(minY, p[i]);
    const pts = [];
    let x0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const x = (p[i] - cx) * k;
      const y = (p[i + 1] - minY) * k;
      pts.push(x, y);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return { pts, x0, x1, h: y1, cy: (cy - minY) * k };
  });

  function shapePath(shape, s) {
    let d = '';
    for (let i = 0; i < shape.pts.length; i += 2) {
      d += `${i ? 'L' : 'M'}${(shape.pts[i] * s).toFixed(2)} ${(shape.pts[i + 1] * s).toFixed(2)}`;
    }
    return `${d}Z`;
  }

  /** A small glyph of a category's shape and colour for the list and the sheet. */
  function glyph(cat) {
    const shape = SHAPES[cat.shapeIndex];
    const s = 14 / Math.max(shape.x1 - shape.x0, shape.h);
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `${shape.x0 * s - 1} -1 ${(shape.x1 - shape.x0) * s + 2} ${shape.h * s + 2}`);
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', shapePath(shape, s));
    path.setAttribute('fill', `var(--chart-${cat.colorIndex})`);
    svg.append(path);
    return svg;
  }

  // ---------------------------------------------------------------- tree and layout

  const VW = 358; // stage in world units (= CSS px at 390 px wide)
  const VH = 440;
  const PAD = 14;
  const CEIL_Y = 10;
  const ROOT_WIRE = 26;
  const LEAF_WIRE = 14;
  const BEAM_WIRE = 20;
  const GAP = 8;
  const MIN_BEAM = 44;

  /** Categories (sorted by amount) → binary beams. Each split balances the two sides' weight as
   * closely as a prefix allows, so big pieces hang high and small ones cascade below (Calder). */
  function buildTree(items, depth = 0) {
    if (items.length === 1) return { type: 'leaf', cat: items[0], w: items[0].grosze };
    const total = items.reduce((t, c) => t + c.grosze, 0);
    let best = 1;
    let bestDiff = Infinity;
    let prefix = 0;
    for (let k = 1; k < items.length; k++) {
      prefix += items[k - 1].grosze;
      const diff = Math.abs(total - 2 * prefix);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = k;
      }
    }
    const heavy = buildTree(items.slice(0, best), depth + 1);
    const light = buildTree(items.slice(best), depth + 1);
    const [left, right] = depth % 2 === 0 ? [heavy, light] : [light, heavy];
    return { type: 'beam', left, right, w: total, wire: BEAM_WIRE };
  }

  const shift = (boxes, dx, dy) => boxes.map((b) => ({ x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy }));

  const RATIO = (VW - 2 * PAD) / (VH - CEIL_Y - PAD);
  const DROPS = [0, 0.25, 0.5, 0.75, 1];

  function bounds(boxes) {
    return boxes.reduce((b, x) => ({ x0: Math.min(b.x0, x.x0), x1: Math.max(b.x1, x.x1), y1: Math.max(b.y1, x.y1) }), { x0: Infinity, x1: -Infinity, y1: -Infinity });
  }

  /** Lengthens a child's thread by `drop`: its boxes move down and the thread grows. */
  const lower = (boxes, drop) => (drop ? [{ x0: -1, x1: 1, y0: 0, y1: drop }, ...shift(boxes, 0, drop)] : boxes);

  /** Sets sizes, threads and arm lengths; returns boxes relative to the top of the node's thread. */
  function layout(node, K) {
    if (node.type === 'leaf') {
      node.shape = SHAPES[node.cat.shapeIndex];
      node.s = Math.sqrt(K * node.cat.grosze);
      node.wire = LEAF_WIRE;
      node.rEq = Math.sqrt((node.s * node.s) / Math.PI);
      return [
        { x0: -1, x1: 1, y0: 0, y1: node.wire },
        { x0: node.shape.x0 * node.s, x1: node.shape.x1 * node.s, y0: node.wire, y1: node.wire + node.shape.h * node.s },
      ];
    }
    const bl = layout(node.left, K);
    const br = layout(node.right, K);
    const W = node.left.w + node.right.w;
    const y = node.wire;
    // Calder's trick: hang one side lower so it can tuck under the other instead of beside it.
    // Try a few drops and keep the one whose bounding box best matches the stage's proportions.
    let best = null;
    for (const side of ['left', 'right']) {
      const other = bounds(side === 'left' ? br : bl).y1;
      for (const f of DROPS) {
        if (side === 'right' && f === 0) continue;
        const drop = Math.round(f * other);
        const L = side === 'left' ? lower(bl, drop) : bl;
        const R = side === 'right' ? lower(br, drop) : br;
        let D = MIN_BEAM;
        for (const a of L) {
          for (const b of R) {
            if (a.y1 + GAP > b.y0 && b.y1 + GAP > a.y0) D = Math.max(D, a.x1 - b.x0 + GAP);
          }
        }
        const aL = (D * node.right.w) / W; // torque balance: aL·W_L = aR·W_R
        const aR = (D * node.left.w) / W;
        const boxes = [{ x0: -1, x1: 1, y0: 0, y1: y }, { x0: -aL, x1: aR, y0: y - 3, y1: y + 3 }, ...shift(L, -aL, y), ...shift(R, aR, y)];
        const bb = bounds(boxes);
        const cost = Math.max(bb.x1 - bb.x0, bb.y1 * RATIO);
        if (!best || cost < best.cost - 0.5) best = { cost, side, drop, D, aL, aR, boxes };
      }
    }
    node[best.side].wire += best.drop;
    node.D = best.D;
    node.aL = best.aL;
    node.aR = best.aR;
    node.h = 1.4 * best.D; // depth of the beam's virtual centre of mass: how far it tilts when unbalanced
    return best.boxes;
  }

  /** Lays out a month; `scale` > 1 means it has room to spare on the stage. */
  function fit(month, K) {
    const root = buildTree(month.categories);
    root.wire = ROOT_WIRE;
    const b = bounds(layout(root, K));
    const scale = Math.min((VW - 2 * PAD) / (b.x1 - b.x0), (VH - CEIL_Y - PAD) / b.y1);
    return { root, b, scale };
  }

  // One area scale for every month, so a heavier month really looks heavier.
  let K = 0.05;
  for (let i = 0; i < 8; i++) {
    const s = Math.min(...DATA.months.map((m) => fit(m, K).scale));
    K *= s ** 1.6;
  }
  const VIEW_SCALE = Math.min(1, ...DATA.months.map((m) => fit(m, K).scale));

  // ---------------------------------------------------------------- physics

  const G = 1800; // world units / s², tuned so a typical piece swings at ~1 Hz
  const ZETA = 0.9; // damping ratio: barely any overshoot
  const BEAM_OMEGA = 5.2;
  const BEAM_ZETA = 0.85;
  const STEP = 1 / 240;
  const REST = 0.005; // rad and rad/s: ~0.3 px at a typical thread length
  const FALL_G = 2400;

  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  let reduce = reduceMq.matches;
  reduceMq.addEventListener('change', (e) => {
    reduce = e.matches;
    if (reduce) settle();
  });

  const stats = (window.__mobile = { frames: 0, running: false, starts: 0, stops: 0, lastSettleMs: 0 });

  let scene = null; // { month, root, nodes, leaves, falling, ox }

  function nodes(root) {
    const out = [];
    (function walk(n) {
      out.push(n);
      if (n.type === 'beam') {
        walk(n.left);
        walk(n.right);
      }
    })(root);
    return out;
  }

  function weight(n) {
    if (n.type === 'leaf') return n.removed ? 0 : n.cat.grosze;
    return (n.wNow = weight(n.left) + weight(n.right));
  }

  /** Equilibrium tilt of every beam for the pieces still hanging: tan φ = net torque / (W·h). */
  function updateTargets() {
    weight(scene.root);
    for (const n of scene.nodes) {
      if (n.type !== 'beam') continue;
      const wl = n.left.type === 'leaf' ? (n.left.removed ? 0 : n.left.w) : n.left.wNow;
      const wr = n.right.type === 'leaf' ? (n.right.removed ? 0 : n.right.w) : n.right.wNow;
      const W = wl + wr;
      n.phiT = W > 0 ? Math.atan((wr * n.aR - wl * n.aL) / (W * n.h)) : 0;
    }
  }

  function initState() {
    for (const n of scene.nodes) {
      // Effective pendulum length: thread plus the piece's centre of mass (a rough one for beams).
      n.Le = n.type === 'leaf' ? n.wire + n.shape.cy * n.s : n.wire + 30;
      n.th = 0;
      n.om = 0;
      n.removed = false;
      n.falling = false;
      if (n.type === 'beam') {
        n.phi = 0;
        n.phiV = 0;
        n.phiT = 0;
      }
      n.A = { x: 0, y: 0 };
      n.H = { x: 0, y: 0 };
      n.prevA = null;
      n.vA = { x: 0, y: 0 };
    }
    updateTargets();
    kinematics(0);
  }

  /** Positions top-down; with dt > 0 also integrates (semi-implicit Euler). */
  function kinematics(dt) {
    (function walk(n, A) {
      n.A.x = A.x;
      n.A.y = A.y;
      if (dt > 0) {
        // Acceleration of the hanging point by finite differences (the parent moved first).
        let ax = 0;
        let ay = 0;
        if (n.prevA) {
          const vx = (A.x - n.prevA.x) / dt;
          const vy = (A.y - n.prevA.y) / dt;
          ax = Math.max(-2e4, Math.min(2e4, (vx - n.vA.x) / dt));
          ay = Math.max(-2e4, Math.min(2e4, (vy - n.vA.y) / dt));
          n.vA.x = vx;
          n.vA.y = vy;
        }
        n.prevA = { x: A.x, y: A.y };
        // Pendulum with a moving support: L·θ'' = −g·sin θ − a_x·cos θ + a_y·sin θ, plus damping.
        const w0 = Math.sqrt(G / n.Le);
        const acc = (-G * Math.sin(n.th) - ax * Math.cos(n.th) + ay * Math.sin(n.th)) / n.Le - 2 * ZETA * w0 * n.om;
        n.om += acc * dt;
        n.th = Math.max(-1.3, Math.min(1.3, n.th + n.om * dt));
        if (n.type === 'beam') {
          const pa = -BEAM_OMEGA * BEAM_OMEGA * (n.phi - n.phiT) - 2 * BEAM_ZETA * BEAM_OMEGA * n.phiV;
          n.phiV += pa * dt;
          n.phi += n.phiV * dt;
        }
      }
      n.H.x = A.x + n.wire * Math.sin(n.th);
      n.H.y = A.y + n.wire * Math.cos(n.th);
      if (n.type === 'beam') {
        const c = Math.cos(n.phi);
        const s = Math.sin(n.phi);
        n.Lp = { x: n.H.x - n.aL * c, y: n.H.y - n.aL * s };
        n.Rp = { x: n.H.x + n.aR * c, y: n.H.y + n.aR * s };
        walk(n.left, n.Lp);
        walk(n.right, n.Rp);
      }
    })(scene.root, { x: scene.ox, y: CEIL_Y });
  }

  function atRest() {
    for (const n of scene.nodes) {
      if (n.type === 'leaf' && n.removed) continue;
      if (Math.abs(n.th) > REST || Math.abs(n.om) > REST) return false;
      if (n.type === 'beam' && (Math.abs(n.phi - n.phiT) > REST || Math.abs(n.phiV) > REST)) return false;
    }
    return scene.falling.length === 0;
  }

  /** Snap to the exact equilibrium (also the whole of reduced motion). */
  function settle() {
    if (!scene) return;
    for (const n of scene.nodes) {
      n.th = 0;
      n.om = 0;
      n.prevA = null;
      n.vA = { x: 0, y: 0 };
      if (n.type === 'beam') {
        n.phi = n.phiT;
        n.phiV = 0;
      }
    }
    for (const f of scene.falling) f.node.el.style.display = 'none';
    scene.falling = [];
    kinematics(0);
    render();
  }

  let raf = 0;
  let lastT = null;
  let accum = 0;
  let startedAt = 0;

  function kick() {
    if (reduce || raf || document.hidden || listMode) return;
    lastT = null;
    accum = 0;
    if (!stats.running) {
      stats.running = true;
      stats.starts++;
      startedAt = performance.now();
    }
    raf = requestAnimationFrame(frame);
  }

  function frame(t) {
    raf = 0;
    const dt = lastT === null ? STEP : Math.min((t - lastT) / 1000, 1 / 30);
    lastT = t;
    accum += dt;
    while (accum >= STEP) {
      kinematics(STEP);
      stepFalling(STEP);
      accum -= STEP;
    }
    stats.frames++;
    if (atRest()) {
      settle();
      stats.running = false;
      stats.stops++;
      stats.lastSettleMs = Math.round(performance.now() - startedAt);
      return;
    }
    render();
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (stats.running) kick();
  });

  function stepFalling(dt) {
    const bottom = VH / VIEW_SCALE + 60;
    scene.falling = scene.falling.filter((f) => {
      f.vy += FALL_G * dt;
      f.vx *= 1 - 1.2 * dt; // paper: air drag
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vrot * dt;
      if (f.y > bottom) {
        f.node.el.style.display = 'none';
        f.node.falling = false;
        return false;
      }
      return true;
    });
  }

  // ---------------------------------------------------------------- rendering

  const svg = document.getElementById('svg');
  const deg = (r) => (r * 180) / Math.PI;
  const setLine = (el, a, b) => {
    el.setAttribute('x1', a.x.toFixed(2));
    el.setAttribute('y1', a.y.toFixed(2));
    el.setAttribute('x2', b.x.toFixed(2));
    el.setAttribute('y2', b.y.toFixed(2));
  };
  const el = (name, attrs, parent) => {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  };

  function buildSvg() {
    svg.replaceChildren();
    const w = VW / VIEW_SCALE;
    const h = VH / VIEW_SCALE;
    svg.setAttribute('viewBox', `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
    el('line', { class: 'ceiling', x1: scene.ox - 24, y1: CEIL_Y, x2: scene.ox + 24, y2: CEIL_Y }, svg);
    const wires = el('g', {}, svg);
    const beams = el('g', {}, svg);
    const pieces = el('g', {}, svg);
    for (const n of scene.nodes) {
      n.wireEl = el('line', { class: 'wire' }, wires);
      if (n.type === 'beam') {
        n.beamEl = el('line', { class: 'beam' }, beams);
        n.pivotEl = el('circle', { class: 'pivot', r: 2.4 }, beams);
      }
    }
    // Pieces in DOM (= tab) order from the largest category down.
    for (const n of [...scene.leaves].sort((a, b) => b.cat.grosze - a.cat.grosze)) {
      const g = el('g', { class: 'piece', tabindex: 0, role: 'button', 'aria-label': `${n.cat.name}: ${money(n.cat.grosze)}` }, pieces);
      el('line', { class: 'wire tail', x1: 0, y1: -LEAF_WIRE * 0.5, x2: 0, y2: 0, display: 'none' }, g);
      const d = shapePath(n.shape, n.s);
      el('path', { d, fill: `var(--chart-${n.cat.colorIndex})` }, g);
      el('circle', { class: 'ring', cx: 0, cy: (n.shape.cy * n.s).toFixed(2), r: (n.rEq + 5).toFixed(2) }, g);
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openSheet(n, true);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          snip(n);
        }
      });
      n.el = g;
      n.tail = g.firstChild;
    }
    pressRing = el('circle', { class: 'press-ring', r: 0, display: 'none' }, svg);
  }

  function render() {
    for (const n of scene.nodes) {
      if (n.type === 'leaf' && n.removed) {
        // The cut end left on the beam.
        setLine(n.wireEl, n.A, { x: n.A.x, y: n.A.y + LEAF_WIRE * 0.4 });
      } else {
        setLine(n.wireEl, n.A, n.H);
      }
      if (n.type === 'beam') {
        setLine(n.beamEl, n.Lp, n.Rp);
        n.pivotEl.setAttribute('cx', n.H.x.toFixed(2));
        n.pivotEl.setAttribute('cy', n.H.y.toFixed(2));
      } else if (!n.removed) {
        n.el.setAttribute('transform', `translate(${n.H.x.toFixed(2)} ${n.H.y.toFixed(2)}) rotate(${deg(-n.th).toFixed(2)})`);
      }
    }
    for (const f of scene.falling) {
      f.node.el.setAttribute('transform', `translate(${f.x.toFixed(2)} ${f.y.toFixed(2)}) rotate(${deg(f.rot).toFixed(2)})`);
    }
  }

  // ---------------------------------------------------------------- what-if

  const removedKeys = new Set();

  function centroid(n) {
    const d = n.shape.cy * n.s;
    return { x: n.H.x + d * Math.sin(n.th), y: n.H.y + d * Math.cos(n.th) };
  }

  function snip(n) {
    if (n.removed) return;
    n.removed = true;
    removedKeys.add(n.cat.key);
    n.el.setAttribute('tabindex', '-1');
    n.el.setAttribute('aria-hidden', 'true');
    n.el.removeAttribute('data-selected');
    if (sheetNode === n) closeSheet();
    updateTargets();
    if (reduce || listMode) {
      n.el.style.display = 'none';
      settle();
    } else {
      // The piece keeps the velocity it had when the thread was cut, then falls.
      const v = n.om * n.Le;
      n.falling = true;
      n.tail.setAttribute('display', 'inline');
      n.el.classList.add('falling');
      scene.falling.push({
        node: n,
        x: n.H.x,
        y: n.H.y,
        vx: n.vA.x + v * Math.cos(n.th),
        vy: n.vA.y - v * Math.sin(n.th) - 60,
        rot: -n.th,
        vrot: (n.om || 0.4) * -0.6,
      });
      render();
      kick();
    }
    haptic();
    updateSummary();
  }

  function restore(n) {
    if (!n.removed) return;
    n.removed = false;
    n.falling = false;
    scene.falling = scene.falling.filter((f) => f.node !== n);
    removedKeys.delete(n.cat.key);
    n.th = 0;
    n.om = 0;
    n.el.style.display = '';
    n.el.classList.remove('falling');
    n.tail.setAttribute('display', 'none');
    n.el.setAttribute('tabindex', '0');
    n.el.removeAttribute('aria-hidden');
    updateTargets();
    if (reduce || listMode) settle();
    else {
      kinematics(0);
      render();
      kick();
    }
    updateSummary();
  }

  function resetAll() {
    for (const n of scene.leaves) if (n.removed) restore(n);
  }

  const haptic = () => {
    if (navigator.vibrate) navigator.vibrate(8);
  };

  // ---------------------------------------------------------------- summary, list, sheet

  const $ = (id) => document.getElementById(id);

  function totals() {
    const total = scene.month.categories.reduce((t, c) => t + c.grosze, 0);
    const removed = scene.month.categories.filter((c) => removedKeys.has(c.key));
    const cut = removed.reduce((t, c) => t + c.grosze, 0);
    return { total, removed, cut, rest: total - cut };
  }

  function updateSummary() {
    const { total, removed, cut, rest } = totals();
    const names = removed.map((c) => c.name).join(', ');
    // The what-if replaces the headline in place, so nothing below moves while a piece falls.
    $('total-label').textContent = removed.length ? `Wydatki bez: ${names}` : 'Wydatki';
    $('total').textContent = money(rest);
    $('compare').textContent = removed.length
      ? `o ${money(cut)} mniej (${percent(cut, total)}) niż wszystkie ${money(total)}`
      : `${scene.month.categories.length} kategorii · ${transactions(scene.month.categories.reduce((t, c) => t + c.count, 0))}`;
    $('reset').hidden = removed.length === 0;
    for (const row of $('rows').children) {
      const off = removedKeys.has(row.dataset.key);
      row.toggleAttribute('data-removed', off);
      row.querySelector('input').checked = !off;
    }
    $('foot-label').textContent = removed.length ? 'Razem bez odznaczonych' : 'Razem';
    $('foot-total').textContent = money(rest);
    $('foot-share').textContent = percent(rest, total);
  }

  function buildList() {
    const { total } = totals();
    const rows = scene.month.categories.map((c) => {
      const tr = document.createElement('tr');
      tr.dataset.key = c.key;
      const id = `inc-${scene.month.month}-${c.key.replace(/\W+/g, '-')}`;
      tr.innerHTML = `<td><label class="check"><input type="checkbox" checked id="${id}" /><span class="visually-hidden">Uwzględnij</span></label></td><td><span class="cat"></span></td><td class="num"></td><td class="num"></td>`;
      tr.querySelector('.visually-hidden').textContent = `Uwzględnij: ${c.name}`;
      const cat = tr.querySelector('.cat');
      cat.append(glyph(c));
      const name = document.createElement('span');
      name.textContent = c.name;
      cat.append(name);
      tr.children[2].textContent = money(c.grosze);
      tr.children[3].textContent = percent(c.grosze, total);
      tr.querySelector('input').addEventListener('change', (e) => {
        const n = scene.leaves.find((l) => l.cat.key === c.key);
        if (e.target.checked) restore(n);
        else snip(n);
      });
      return tr;
    });
    $('rows').replaceChildren(...rows);
  }

  let sheetNode = null;
  function openSheet(n, fromKeyboard) {
    if (sheetNode && sheetNode !== n) sheetNode.el.removeAttribute('data-selected');
    sheetNode = n;
    n.el.setAttribute('data-selected', '');
    const { total } = totals();
    const title = $('sheet-title');
    title.replaceChildren(glyph(n.cat), document.createTextNode(n.cat.name));
    $('sheet-amount').textContent = money(n.cat.grosze);
    $('sheet-meta').textContent = `${percent(n.cat.grosze, total)} wydatków miesiąca · ${transactions(n.cat.count)}`;
    $('sheet-snip').textContent = 'Odetnij: policz miesiąc bez niej';
    $('sheet').removeAttribute('data-closed');
    if (fromKeyboard) $('sheet-snip').focus();
  }
  function closeSheet() {
    if (sheetNode) {
      sheetNode.el.removeAttribute('data-selected');
      if (document.activeElement && $('sheet').contains(document.activeElement) && !sheetNode.removed) sheetNode.el.focus();
    }
    sheetNode = null;
    $('sheet').setAttribute('data-closed', '');
  }
  $('sheet-close').addEventListener('click', closeSheet);
  $('sheet-snip').addEventListener('click', () => sheetNode && snip(sheetNode));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });

  // ---------------------------------------------------------------- input

  let pressRing = null;
  const LONG_PRESS = 550;
  const TAP_SLOP = 8; // CSS px
  const PUSH_R = 16;
  const SWIPE_CUT = 1100; // world units / s

  function toWorld(e) {
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const q = p.matrixTransform(svg.getScreenCTM().inverse());
    return { x: q.x, y: q.y };
  }
  const pxToWorld = () => svg.viewBox.baseVal.width / svg.getBoundingClientRect().width;

  /** The piece under (or nearest to) a point, with a 22 px minimum target. */
  function pieceAt(p) {
    let best = null;
    let bestScore = 22 * pxToWorld();
    for (const n of scene.leaves) {
      if (n.removed) continue;
      const c = centroid(n);
      const score = Math.hypot(p.x - c.x, p.y - c.y) - n.rEq;
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }
    return best;
  }

  function distToSegment(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }

  function segmentsCross(p, q, a, b) {
    const o = (u, v, w) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x);
    return o(p, q, a) * o(p, q, b) < 0 && o(a, b, p) * o(a, b, q) < 0;
  }

  /** A finger moving through pieces drags them along; heavier pieces give way less. */
  function push(p, v) {
    const maxW = scene.leaves.reduce((m, n) => Math.max(m, n.cat.grosze), 1);
    for (const n of scene.nodes) {
      const tx = Math.cos(n.th);
      const ty = -Math.sin(n.th);
      const vt = v.x * tx + v.y * ty;
      if (n.type === 'leaf') {
        if (n.removed) continue;
        const c = centroid(n);
        if (Math.hypot(p.x - c.x, p.y - c.y) > n.rEq + PUSH_R) continue;
        const a = 0.45 * (1 - 0.6 * Math.sqrt(n.cat.grosze / maxW));
        n.om += (vt / n.Le - n.om) * a;
      } else {
        if (distToSegment(p, n.Lp, n.Rp) > PUSH_R) continue;
        const rx = p.x - n.H.x;
        const ry = p.y - n.H.y;
        const r2 = rx * rx + ry * ry;
        if (r2 > 36) n.phiV += ((rx * v.y - ry * v.x) / r2 - n.phiV) * 0.3;
        n.om += (vt / n.Le - n.om) * 0.15;
      }
      n.om = Math.max(-7, Math.min(7, n.om));
      if (n.type === 'beam') n.phiV = Math.max(-5, Math.min(5, n.phiV));
    }
  }

  let ptr = null; // { id, start, last, t0, lastT, piece, moved, timer, fired }

  function showPressRing(n) {
    const c = centroid(n);
    const r = n.rEq + 8;
    const len = 2 * Math.PI * r;
    pressRing.setAttribute('cx', c.x.toFixed(2));
    pressRing.setAttribute('cy', c.y.toFixed(2));
    pressRing.setAttribute('r', r.toFixed(2));
    pressRing.setAttribute('transform', `rotate(-90 ${c.x.toFixed(2)} ${c.y.toFixed(2)})`);
    pressRing.style.transition = 'none';
    pressRing.style.strokeDasharray = `${len}`;
    pressRing.style.strokeDashoffset = `${len}`;
    pressRing.setAttribute('display', 'inline');
    pressRing.getBoundingClientRect(); // commit the start state before transitioning
    pressRing.style.transition = reduce ? 'none' : `stroke-dashoffset ${LONG_PRESS}ms linear`;
    pressRing.style.strokeDashoffset = reduce ? `${len * 0.25}` : '0';
  }
  const hidePressRing = () => pressRing && pressRing.setAttribute('display', 'none');

  function endPointer() {
    if (!ptr) return;
    clearTimeout(ptr.timer);
    hidePressRing();
    ptr = null;
  }

  svg.addEventListener('pointerdown', (e) => {
    if (ptr || e.button > 0) return;
    svg.setPointerCapture(e.pointerId);
    const p = toWorld(e);
    const piece = pieceAt(p);
    ptr = { id: e.pointerId, start: { x: e.clientX, y: e.clientY }, last: p, lastT: e.timeStamp, t0: e.timeStamp, piece, moved: false, fired: false };
    if (piece) {
      showPressRing(piece);
      ptr.timer = setTimeout(() => {
        if (!ptr || ptr.moved) return;
        ptr.fired = true;
        hidePressRing();
        snip(piece);
      }, LONG_PRESS);
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    const p = toWorld(e);
    const dt = Math.max((e.timeStamp - ptr.lastT) / 1000, 1 / 240);
    if (!ptr.moved && Math.hypot(e.clientX - ptr.start.x, e.clientY - ptr.start.y) > TAP_SLOP) {
      ptr.moved = true;
      clearTimeout(ptr.timer);
      hidePressRing();
    }
    if (ptr.moved && !reduce) {
      const v = { x: (p.x - ptr.last.x) / dt, y: (p.y - ptr.last.y) / dt };
      // A quick stroke across a thread cuts it.
      if (Math.hypot(v.x, v.y) > SWIPE_CUT) {
        for (const n of scene.leaves) {
          if (!n.removed && segmentsCross(ptr.last, p, n.A, n.H)) snip(n);
        }
      }
      push(p, v);
      kick();
    }
    ptr.last = p;
    ptr.lastT = e.timeStamp;
  });

  svg.addEventListener('pointerup', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    if (!ptr.moved && !ptr.fired) {
      if (ptr.piece) openSheet(ptr.piece, false);
      else closeSheet();
    }
    endPointer();
  });
  svg.addEventListener('pointercancel', endPointer);
  svg.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------------------------------------------------------------- month, view, theme

  let monthIndex = DATA.months.length - 1;
  let listMode = false;

  function loadMonth(i) {
    stop();
    stats.running = false;
    closeSheet();
    removedKeys.clear();
    monthIndex = i;
    const month = DATA.months[i];
    const { root, b } = fit(month, K);
    const all = nodes(root);
    scene = { month, root, nodes: all, leaves: all.filter((n) => n.type === 'leaf'), falling: [], ox: VW / VIEW_SCALE / 2 - (b.x0 + b.x1) / 2 };
    initState();
    buildSvg();
    render();
    buildList();
    $('month-title').textContent = monthName(month.month);
    const notes = [];
    if (month.from) notes.push(`od ${date(month.from)}`);
    if (month.to) notes.push(`do ${date(month.to)}`);
    $('period').textContent = notes.length ? `Dane ${notes.join(' ')} · niepełny miesiąc` : '';
    $('prev').disabled = i === 0;
    $('next').disabled = i === DATA.months.length - 1;
    updateSummary();
  }

  $('prev').addEventListener('click', () => monthIndex > 0 && loadMonth(monthIndex - 1));
  $('next').addEventListener('click', () => monthIndex < DATA.months.length - 1 && loadMonth(monthIndex + 1));
  $('reset').addEventListener('click', resetAll);

  function setView(list) {
    listMode = list;
    $('view-mobile').setAttribute('aria-pressed', String(!list));
    $('view-list').setAttribute('aria-pressed', String(list));
    $('mobile-view').hidden = list;
    $('list-view').hidden = !list;
    if (list) {
      stop();
      stats.running = false;
      closeSheet();
      settle();
    }
  }
  $('view-mobile').addEventListener('click', () => setView(false));
  $('view-list').addEventListener('click', () => setView(true));

  const THEMES = [
    ['system', 'systemowy'],
    ['light', 'jasny'],
    ['dark', 'ciemny'],
  ];
  let theme = 'system';
  try {
    theme = localStorage.getItem('mobile-theme') || 'system';
  } catch {
    /* storage blocked: follow the system */
  }
  function applyTheme() {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    $('theme').setAttribute('aria-label', `Motyw: ${THEMES.find((t) => t[0] === theme)[1]}. Zmień`);
  }
  $('theme').addEventListener('click', () => {
    theme = THEMES[(THEMES.findIndex((t) => t[0] === theme) + 1) % THEMES.length][0];
    try {
      localStorage.setItem('mobile-theme', theme);
    } catch {
      /* not persisted */
    }
    applyTheme();
  });
  applyTheme();

  $('source').textContent = DATA.source;
  loadMonth(monthIndex);
})();
