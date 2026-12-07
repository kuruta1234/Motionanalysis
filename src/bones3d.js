// 骨格模型（人骨）の 3D 描画
// MediaPipe の world 座標（m, y 下向き）から、頭蓋骨・脊柱・胸郭・骨盤・四肢骨・手足の骨を組み立てて投影描画する。

const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const mid = (a, b) => mul(add(a, b), 0.5);
const len = (a) => Math.hypot(a.x, a.y, a.z);
const unit = (a) => { const n = len(a) || 1; return mul(a, 1 / n); };
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ortho = (v, n) => unit(sub(v, mul(n, dot(v, n))));
const bump = (x, w = 0.1) => Math.exp(-((x / w) ** 2));

function hexMix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

export function bonePalette(color) {
  if (!color) return { hi: '#ffffff', base: '#e6eaed', shade: '#a9b4bc', dark: '#66737d', line: 'rgba(35,48,58,.55)', cart: '#a9bcc6', hole: '#14232b' };
  return { hi: hexMix(color, '#ffffff', 0.7), base: hexMix(color, '#ffffff', 0.35), shade: color, dark: hexMix(color, '#000000', 0.45), line: 'rgba(0,0,0,.45)', cart: hexMix(color, '#ffffff', 0.15), hole: hexMix(color, '#000000', 0.75) };
}

// ───────── 2D 描画の部品
function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a.X - b.X || a.Y - b.Y);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a.X - o.X) * (b.Y - o.Y) - (a.Y - o.Y) * (b.X - o.X);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

function shadedFill(ctx, pts, pal, bright = 1) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.X); y0 = Math.min(y0, p.Y); x1 = Math.max(x1, p.X); y1 = Math.max(y1, p.Y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = Math.max(4, Math.hypot(x1 - x0, y1 - y0) / 2);
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r * 1.05);
  g.addColorStop(0, pal.hi); g.addColorStop(0.45 * bright, pal.base); g.addColorStop(0.85, pal.shade); g.addColorStop(1, pal.dark);
  return g;
}

function pathOf(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y))); ctx.closePath(); }

/** 長骨（骨幹＋骨端のふくらみ）。prof(t) は幅の倍率 */
export function longBone(view, ctx, a, b, r, pal, prox = 0.8, dist = 0.8, prof = null) {
  const P = view.project(a), Q = view.project(b);
  const dx = Q.X - P.X, dy = Q.Y - P.Y, L = Math.hypot(dx, dy);
  const base = Math.max(1, r * view.s);
  const width = (t) => base * (prof ? prof(t) : (1 - 0.15 * Math.sin(Math.PI * t)) + prox * bump(t, 0.1) + dist * bump(1 - t, 0.1));
  if (L < 1.5) { ctx.fillStyle = pal.base; ctx.beginPath(); ctx.arc(P.X, P.Y, width(0), 0, Math.PI * 2); ctx.fill(); return; }
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const N = 16, left = [], right = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, w = width(t), x = P.X + dx * t, y = P.Y + dy * t;
    left.push({ X: x + nx * w, Y: y + ny * w }); right.push({ X: x - nx * w, Y: y - ny * w });
  }
  const cap = (C, w, dir) => { const o = []; for (let k = 1; k < 8; k++) { const ph = (k / 8) * Math.PI; o.push({ X: C.X + nx * w * Math.cos(ph) * dir + ux * w * 0.75 * Math.sin(ph) * dir, Y: C.Y + ny * w * Math.cos(ph) * dir + uy * w * 0.75 * Math.sin(ph) * dir }); } return o; };
  const pts = [...left, ...cap(Q, width(1), 1), ...right.reverse(), ...cap(P, width(0), -1)];
  const wm = Math.max(width(0), width(0.5), width(1));
  const s = nx * -0.5 + ny * -0.85 >= 0 ? 1 : -1;
  const mx = (P.X + Q.X) / 2, my = (P.Y + Q.Y) / 2;
  const g = ctx.createLinearGradient(mx + nx * wm * s, my + ny * wm * s, mx - nx * wm * s, my - ny * wm * s);
  g.addColorStop(0, pal.hi); g.addColorStop(0.3, pal.base); g.addColorStop(0.8, pal.shade); g.addColorStop(1, pal.dark);
  ctx.fillStyle = g; ctx.strokeStyle = pal.line; ctx.lineWidth = 0.8;
  pathOf(ctx, pts); ctx.fill(); ctx.stroke();
}

/** 楕円体（3 軸ベクトル）を投影したシルエット */
function ellipsoidPts(view, c, ax, ay, az, nu = 14, nv = 9) {
  const out = [];
  for (let i = 0; i < nu; i++) {
    const u = (i / nu) * Math.PI * 2;
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * Math.PI - Math.PI / 2;
      const p = add(c, add(mul(ax, Math.cos(v) * Math.cos(u)), add(mul(ay, Math.sin(v)), mul(az, Math.cos(v) * Math.sin(u)))));
      out.push(view.project(p));
    }
  }
  return out;
}
function smoothPath(ctx, pts) {
  const n = pts.length;
  ctx.beginPath(); ctx.moveTo((pts[0].X + pts[1].X) / 2, (pts[0].Y + pts[1].Y) / 2);
  for (let i = 1; i <= n; i++) { const a = pts[i % n], b = pts[(i + 1) % n]; ctx.quadraticCurveTo(a.X, a.Y, (a.X + b.X) / 2, (a.Y + b.Y) / 2); }
  ctx.closePath();
}
/** 複数の凸形状を継ぎ目なく 1 つの骨として塗る */
function unionBlob(view, ctx, ptSets, pal) {
  const hulls = ptSets.map((p) => convexHull(p)).filter((h) => h.length >= 3);
  const all = hulls.flat(); if (!all.length) return;
  ctx.strokeStyle = pal.line; ctx.lineWidth = 1.6;
  for (const h of hulls) { smoothPath(ctx, h); ctx.stroke(); }
  ctx.fillStyle = shadedFill(ctx, all, pal);
  ctx.beginPath();
  for (const h of hulls) {
    const n = h.length;
    ctx.moveTo((h[0].X + h[1].X) / 2, (h[0].Y + h[1].Y) / 2);
    for (let i = 1; i <= n; i++) { const a = h[i % n], b = h[(i + 1) % n]; ctx.quadraticCurveTo(a.X, a.Y, (a.X + b.X) / 2, (a.Y + b.Y) / 2); }
    ctx.closePath();
  }
  ctx.fill('nonzero');
}
function blob(view, ctx, pts, pal) {
  const h = convexHull(pts); if (h.length < 3) return;
  ctx.fillStyle = shadedFill(ctx, h, pal); ctx.strokeStyle = pal.line; ctx.lineWidth = 0.8;
  smoothPath(ctx, h); ctx.fill(); ctx.stroke();
}
/** 平面の板（多角形、穴あり可） */
function plate(view, ctx, outline, pal, holes = []) {
  const o = outline.map((p) => view.project(p));
  ctx.fillStyle = shadedFill(ctx, o, pal, 0.9); ctx.strokeStyle = pal.line; ctx.lineWidth = 0.9;
  ctx.beginPath();
  const smooth = (pts) => {
    const n = pts.length;
    ctx.moveTo((pts[0].X + pts[1].X) / 2, (pts[0].Y + pts[1].Y) / 2);
    for (let i = 1; i <= n; i++) { const a = pts[i % n], b = pts[(i + 1) % n]; ctx.quadraticCurveTo(a.X, a.Y, (a.X + b.X) / 2, (a.Y + b.Y) / 2); }
    ctx.closePath();
  };
  smooth(o);
  for (const hole of holes) smooth(hole.map((p) => view.project(p)).reverse());
  ctx.fill('evenodd'); ctx.stroke();
}
function strokeCurve(view, ctx, pts3, w, color, outline) {
  const p = pts3.map((q) => view.project(q));
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = () => { ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q.X, q.Y) : ctx.moveTo(q.X, q.Y))); ctx.stroke(); };
  if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = w + 1.6; line(); }
  ctx.strokeStyle = color; ctx.lineWidth = w; line();
}

// ───────── 本体
export function drawBoneModel(view, ctx, sk) {
  const W = sk.world;
  const pal = bonePalette(sk.color);
  const items = [];
  const Z = (p) => view.project(p).Z;
  const push = (z, fn) => items.push({ z, fn });
  const LB = (a, b, r, prox, dist, prof, zb = 0) => push((Z(a) + Z(b)) / 2 + zb, () => longBone(view, ctx, a, b, r, pal, prox, dist, prof));

  // 体の座標系
  const hipL = W[23], hipR = W[24], shL = W[11], shR = W[12];
  const hipM = mid(hipL, hipR), shM = mid(shL, shR);
  const trunkLen = len(sub(shM, hipM));
  const q = clamp(trunkLen / 0.48, 0.6, 1.6);
  const up = unit(sub(shM, hipM));
  const lat = ortho(sub(hipL, hipR), up); // 対象者の左
  let F = unit(cross(up, lat));
  const earM = mid(W[7], W[8]);
  const vote = dot(sub(W[0], earM), F) + dot(sub(mid(W[31], W[32]), mid(W[29], W[30])), F);
  if (vote < 0) F = mul(F, -1);
  const L = (o, a, b, c, s = q) => add(o, add(mul(lat, a * s), add(mul(up, b * s), mul(F, c * s))));
  const hw = clamp(len(sub(hipL, hipR)) / 2, 0.06 * q, 0.13 * q);
  const sw = clamp(len(sub(shL, shR)) / 2, 0.11 * q, 0.24 * q);

  // 頭部の座標系
  const latH0 = sub(W[7], W[8]);
  const hq = clamp(len(latH0) / 0.14, 0.7, 1.4) * 0.5 + q * 0.5;
  const latH = len(latH0) > 1e-4 ? unit(latH0) : lat;
  let fH = ortho(sub(W[0], earM), latH);
  if (!Number.isFinite(fH.x) || dot(fH, F) < -0.2) fH = F;
  let upH = unit(cross(fH, latH)); if (dot(upH, up) < 0) upH = mul(upH, -1);
  const H = (a, b, c) => add(earM, add(mul(latH, a * hq), add(mul(upH, b * hq), mul(fH, c * hq))));

  // ── 脊柱（腰椎5・胸椎12・頸椎7）
  const spBase = L(hipM, 0, 0.05, -0.055);
  const spTop = H(0, -0.03, -0.012);
  const segs = [...Array(5).fill(['L', 1.15]), ...Array(12).fill(['T', 1]), ...Array(7).fill(['C', 0.95])];
  const tot = segs.reduce((s, [, h]) => s + h, 0);
  const spineLen = len(sub(spTop, spBase));
  const curve = (u) => (0.03 * bump(u - 0.13, 0.14) - 0.04 * bump(u - 0.52, 0.22) + 0.018 * bump(u - 0.88, 0.1)) * q;
  const spineAt = (u) => add(lerp(spBase, spTop, u), mul(F, curve(u)));
  const verts = [];
  let acc = 0;
  for (const [kind, h] of segs) {
    const u = (acc + h / 2) / tot; acc += h;
    verts.push({ kind, c: spineAt(u), h: (h / tot) * spineLen, u });
  }
  const spUp = unit(sub(spTop, spBase));
  for (const v of verts) {
    const sz = v.kind === 'L' ? 1.25 : v.kind === 'T' ? 0.95 : 0.7;
    const bodyC = add(v.c, mul(F, 0.012 * q));
    push(Z(bodyC), () => {
      blob(view, ctx, ellipsoidPts(view, bodyC, mul(lat, 0.022 * sz * q), mul(spUp, v.h * 0.36), mul(F, 0.018 * sz * q), 10, 5), pal);
    });
    // 棘突起・横突起
    const spl = v.kind === 'C' ? 0.016 : v.kind === 'T' ? 0.026 : 0.028;
    const sp0 = add(v.c, mul(F, -0.006 * q)), sp1 = add(add(v.c, mul(F, -spl * q)), mul(spUp, -v.h * (v.kind === 'T' ? 0.8 : 0.3)));
    LB(sp0, sp1, 0.0045 * sz, 0.2, 0.5, null, -0.0001);
    if (v.kind !== 'C') for (const sg of [1, -1]) { const t0 = add(v.c, mul(F, -0.01 * q)); LB(t0, add(t0, add(mul(lat, sg * 0.03 * sz * q), mul(F, -0.008 * q))), 0.0035 * sz, 0.2, 0.6); }
  }
  const T = (k) => verts[5 + (12 - k)].c; // 胸椎 Tk（下から L5…L1, T12…T1, C7…C1 の順）

  // ── 胸郭（肋骨 12 対・肋軟骨・胸骨）
  const ribW = [0.42, 0.6, 0.72, 0.8, 0.87, 0.92, 0.95, 0.96, 0.94, 0.89, 0.78, 0.66];
  const ribD = [0.055, 0.075, 0.088, 0.096, 0.1, 0.102, 0.102, 0.1, 0.096, 0.09, 0.06, 0.045];
  const ribDrop = [0.05, 0.09, 0.12, 0.14, 0.16, 0.175, 0.19, 0.2, 0.2, 0.19, 0.1, 0.07];
  // 胸骨（胸骨柄〜剣状突起）: 肋骨 1〜7 の前端がここに付く
  const stTop = add(lerp(T(2), T(3), 0.3), mul(F, 0.1 * q));
  const stBot = add(T(9), mul(F, 0.17 * q));
  const smooth = (x) => x * x * (3 - 2 * x);
  for (let k = 0; k < 12; k++) {
    const S = T(k + 1);
    const a = ribW[k] * sw * 0.82, b = ribD[k] * q, dr = ribDrop[k] * q;
    const thMax = k < 7 ? Math.PI * 0.97 : k < 10 ? Math.PI * 0.86 : Math.PI * 0.5;
    const cartFrom = k < 7 ? Math.PI * 0.8 : k < 10 ? Math.PI * 0.68 : 9;
    for (const sg of [1, -1]) {
      const raw = (th) => add(S, add(mul(lat, sg * a * Math.sin(th)), add(mul(F, b * (1 - Math.cos(th)) - 0.32 * b * Math.sin(th) * (1 - th / Math.PI)), mul(up, -dr * 1.2 * Math.sin(th / 2) ** 1.3))));
      // 前端を胸骨（1〜7）または上位の肋軟骨（8〜10）へつなぐ補正
      const target = k < 7 ? add(lerp(stTop, stBot, (k + 0.4) / 7.4), mul(lat, sg * 0.012 * q)) : k < 10 ? add(lerp(stTop, stBot, 1.02 + (k - 7) * 0.08), mul(lat, sg * (0.05 + (k - 7) * 0.035) * q)) : null;
      const endRaw = raw(thMax);
      const pt = (th) => { const r = raw(th); if (!target) return r; return add(r, mul(sub(target, endRaw), smooth(clamp(th / thMax, 0, 1)) ** 1.5)); };
      const w = Math.max(1.1, (k < 2 ? 0.0075 : 0.0088) * q * view.s);
      const half = (from, to, cart) => {
        const pts = []; const n = 8;
        for (let i = 0; i <= n; i++) pts.push(pt(from + ((to - from) * i) / n));
        const zz = Z(pts[n >> 1]);
        const col = cart ? pal.cart : zz < Z(S) - 0.01 ? pal.shade : pal.base;
        push(zz, () => strokeCurve(view, ctx, pts, cart ? w * 0.8 : w, col, pal.line));
      };
      const bEnd = Math.min(thMax, cartFrom);
      half(0.12, Math.min(bEnd, Math.PI / 2), false);
      if (bEnd > Math.PI / 2) half(Math.PI / 2, bEnd, false);
      if (thMax > cartFrom) half(cartFrom, thMax, true);
    }
  }
  // 胸骨
  LB(stTop, stBot, 0.011 * q, 0.9, 0.1, (t) => (t < 0.28 ? 1.7 - t * 1.2 : 1.1 - 0.2 * t), 0.0002);
  LB(stBot, add(stBot, add(mul(up, -0.035 * q), mul(F, 0.004 * q))), 0.006 * q, 0, 0, (t) => 1 - 0.7 * t);

  // ── 鎖骨・肩甲骨・上肢
  const manub = add(stTop, mul(up, 0.004 * q));
  for (const [s, e, wr, side] of [[11, 13, 15, 1], [12, 14, 16, -1]]) {
    const sh = W[s], el = W[e], wrist = W[wr];
    const latS = mul(lat, side);
    const acrom = add(add(sh, mul(up, 0.028 * q)), add(mul(latS, 0.008 * q), mul(F, -0.004 * q)));
    const clavM = add(lerp(add(manub, mul(latS, 0.018 * q)), acrom, 0.45), mul(F, 0.016 * q));
    LB(add(manub, mul(latS, 0.018 * q)), clavM, 0.0068 * q, 0.6, 0, null);
    LB(clavM, acrom, 0.0068 * q, 0, 0.5, null);
    // 肩甲骨（背面の三角形の板）
    const back = (lvl) => add(T(lvl), mul(F, -0.035 * q));
    const supA = add(back(2), mul(latS, 0.055 * q)), infA = add(back(7), mul(latS, 0.075 * q));
    const glen = add(add(sh, mul(latS, -0.018 * q)), mul(F, -0.012 * q));
    const medMid = add(back(4), mul(latS, 0.05 * q));
    push(Z(lerp(supA, infA, 0.5)) - 0.02, () => {
      const front = Z(add(T(4), F)) > Z(T(4));
      const pp = front ? { ...pal, hi: pal.shade, base: pal.shade, shade: pal.dark } : pal;
      if (front) ctx.globalAlpha *= 0.3;
      plate(view, ctx, [supA, add(glen, mul(up, 0.015 * q)), add(glen, mul(up, -0.025 * q)), infA, medMid], pp);
      strokeCurve(view, ctx, [lerp(supA, medMid, 0.6), lerp(medMid, acrom, 0.5), acrom], Math.max(1.2, 0.007 * q * view.s), pp.base, pal.line);
      if (front) ctx.globalAlpha /= 0.3;
    });
    // 上腕骨
    push(Z(sh), () => blob(view, ctx, ellipsoidPts(view, sh, mul(lat, 0.024 * q), mul(up, 0.025 * q), mul(F, 0.024 * q), 10, 6), pal));
    LB(sh, el, 0.0105 * q, 0.7, 1.0);
    // 橈骨・尺骨
    const fa = unit(sub(wrist, el));
    let n = cross(fa, F); if (len(n) < 0.2) n = cross(fa, up); n = mul(unit(n), 0.008 * q);
    LB(add(el, mul(n, 1)), add(wrist, mul(n, 0.7)), 0.0062 * q, 0.9, 0.35, null);
    LB(add(el, mul(n, -0.6)), add(wrist, mul(n, -1)), 0.0062 * q, 0.45, 1.0, null);
    // 手
    const hd = (sk.handPts || []).find((h) => h.side === (side === 1 ? 'L' : 'R'));
    if (hd) { for (const [a, b] of HAND_BONES) LB(hd.pts[a], hd.pts[b], 0.0042 * q, 0.6, 0.6); continue; }
    const k1 = W[side === 1 ? 19 : 20], k5 = W[side === 1 ? 17 : 18], th = W[side === 1 ? 21 : 22];
    const carp = lerp(wrist, mid(k1, k5), 0.28);
    push(Z(carp), () => blob(view, ctx, ellipsoidPts(view, carp, mul(unit(sub(k1, k5)), 0.022 * q), mul(unit(sub(carp, wrist)), 0.014 * q), mul(F, 0.01 * q), 8, 5), pal));
    for (let f = 0; f < 4; f++) {
      const kn = lerp(k1, k5, f / 3), base = lerp(carp, kn, 0.12);
      const dir = unit(sub(kn, base)); const fl = len(sub(kn, base)) * (f === 0 || f === 3 ? 0.95 : 1.1);
      const p1 = add(kn, mul(dir, fl * 0.55)), p2 = add(p1, mul(dir, fl * 0.33)), p3 = add(p2, mul(dir, fl * 0.24));
      LB(base, kn, 0.0042 * q, 0.5, 0.7); LB(kn, p1, 0.0036 * q, 0.5, 0.5); LB(p1, p2, 0.0032 * q, 0.4, 0.4); LB(p2, p3, 0.0028 * q, 0.4, 0.2);
    }
    const tb = lerp(carp, th, 0.1), tdir = unit(sub(th, tb)), tl = len(sub(th, tb));
    LB(tb, add(tb, mul(tdir, tl * 0.55)), 0.0046 * q, 0.5, 0.6); LB(add(tb, mul(tdir, tl * 0.55)), add(tb, mul(tdir, tl * 0.95)), 0.0038 * q, 0.4, 0.4); LB(add(tb, mul(tdir, tl * 0.95)), add(tb, mul(tdir, tl * 1.25)), 0.0032 * q, 0.4, 0.2);
  }

  // ── 骨盤（腸骨翼・仙骨・恥骨／坐骨）
  const PL = (side, a, b, c) => add(hipM, add(mul(lat, side * a * hw), add(mul(up, b * hw), mul(F, c * hw))));
  const WING = [[0.45, 0.7, -0.7], [0.6, 1.35, -0.8], [1.0, 1.65, -0.5], [1.45, 1.55, -0.05], [1.6, 1.15, 0.42], [1.32, 0.78, 0.5], [1.22, 0.3, 0.32], [1.12, 0.02, 0.15], [0.82, 0.0, -0.22], [0.48, 0.25, -0.72]];
  const PUBIS = [[1.05, 0.12, 0.22], [0.62, -0.12, 0.6], [0.1, -0.22, 0.66], [0.1, -0.55, 0.5], [0.55, -0.9, 0.12], [0.95, -0.6, -0.12], [1.12, -0.15, -0.05]];
  const OBT = [[0.82, -0.18, 0.22], [0.42, -0.32, 0.42], [0.42, -0.62, 0.25], [0.78, -0.58, 0.02]];
  for (const side of [1, -1]) {
    const wing = WING.map(([a, b, c]) => PL(side, a, b, c));
    const fossa = [[0.75, 0.75, -0.3], [1.05, 1.3, -0.25], [1.35, 1.2, 0.15], [1.15, 0.6, 0.2]].map(([a, b, c]) => PL(side, a, b, c));
    push(Z(PL(side, 1.0, 0.9, -0.1)), () => {
      plate(view, ctx, wing, pal);
      const f = fossa.map((p) => view.project(p));
      const cx = f.reduce((a, p) => a + p.X, 0) / f.length, cy = f.reduce((a, p) => a + p.Y, 0) / f.length;
      const rr = Math.max(4, Math.max(...f.map((p) => Math.hypot(p.X - cx, p.Y - cy))));
      const gg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr); gg.addColorStop(0, 'rgba(70,85,95,.22)'); gg.addColorStop(1, 'rgba(70,85,95,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fill();
    });
    const acet = PL(side, 1.0, 0.0, 0.0);
    push(Z(acet) - 0.002, () => blob(view, ctx, ellipsoidPts(view, acet, mul(lat, 0.026 * q), mul(up, 0.034 * q), mul(F, 0.034 * q), 10, 6), pal));
    push(Z(PL(side, 0.6, -0.4, 0.3)), () => plate(view, ctx, PUBIS.map(([a, b, c]) => PL(side, a, b, c)), pal, [OBT.map(([a, b, c]) => PL(side, a, b, c))]));
  }
  const sac = [[0.5, 0.75, -0.75], [0.42, 0.25, -0.92], [0.18, -0.2, -0.98], [0, -0.42, -0.9], [-0.18, -0.2, -0.98], [-0.42, 0.25, -0.92], [-0.5, 0.75, -0.75]].map(([a, b, c]) => PL(1, a, b, c));
  push(Z(PL(1, 0, 0.3, -0.9)), () => {
    plate(view, ctx, sac, pal);
    ctx.fillStyle = pal.hole;
    for (let i = 0; i < 4; i++) for (const sg of [1, -1]) { const p = view.project(PL(1, sg * (0.25 - i * 0.03), 0.55 - i * 0.22, -0.95)); ctx.beginPath(); ctx.arc(p.X, p.Y, Math.max(1, 0.004 * view.s), 0, Math.PI * 2); ctx.fill(); }
  });

  // ── 下肢
  for (const [hp, kn, an, he, to, side] of [[23, 25, 27, 29, 31, 1], [24, 26, 28, 30, 32, -1]]) {
    const hip = W[hp], knee = W[kn], ank = W[an], heel = W[he], toe = W[to];
    const latS = mul(lat, side);
    const thigh = unit(sub(knee, hip)), shank = unit(sub(ank, knee));
    // 大腿骨（骨頭・頸部・骨幹・顆部）
    const troch = add(add(hip, mul(latS, 0.05 * q)), mul(up, -0.012 * q));
    const shaftTop = add(troch, mul(thigh, 0.045 * q));
    push(Z(hip), () => blob(view, ctx, ellipsoidPts(view, hip, mul(lat, 0.023 * q), mul(up, 0.023 * q), mul(F, 0.023 * q), 10, 6), pal));
    LB(hip, troch, 0.011 * q, 0.2, 0.9);
    LB(add(troch, mul(thigh, -0.01 * q)), add(knee, mul(thigh, -0.01 * q)), 0.0125 * q, 0.5, 1.15);
    void shaftTop;
    const kF = ortho(F, shank);
    for (const sg of [1, -1]) { const c = add(add(knee, mul(latS, sg * 0.02 * q)), mul(kF, -0.008 * q)); push(Z(c), () => blob(view, ctx, ellipsoidPts(view, c, mul(lat, 0.017 * q), mul(thigh, 0.02 * q), mul(kF, 0.024 * q), 8, 5), pal)); }
    // 膝蓋骨
    const pat = add(add(knee, mul(kF, 0.033 * q)), mul(thigh, -0.012 * q));
    push(Z(pat) + 0.001, () => blob(view, ctx, ellipsoidPts(view, pat, mul(lat, 0.019 * q), mul(thigh, 0.023 * q), mul(kF, 0.009 * q), 8, 5), pal));
    // 脛骨・腓骨
    const tibTop = add(knee, mul(shank, 0.03 * q));
    LB(tibTop, add(ank, mul(latS, -0.006 * q)), 0.0115 * q, 1.35, 0.55);
    LB(add(add(knee, mul(shank, 0.05 * q)), add(mul(latS, 0.03 * q), mul(kF, -0.012 * q))), add(add(ank, mul(latS, 0.026 * q)), mul(shank, 0.012 * q)), 0.005 * q, 0.6, 0.8);
    // 足部（距骨・踵骨・中足骨・趾骨）
    const fdir = unit(sub(toe, heel)), flen = len(sub(toe, heel));
    const fl = ortho(lat, fdir);
    const fUp = unit(cross(fdir, fl)); const fU = dot(fUp, up) < 0 ? mul(fUp, -1) : fUp;
    const talus = add(ank, mul(fU, -0.012 * q));
    push(Z(talus), () => blob(view, ctx, ellipsoidPts(view, talus, mul(fl, 0.018 * q), mul(fU, 0.014 * q), mul(fdir, 0.026 * q), 8, 5), pal));
    LB(add(heel, mul(fU, 0.012 * q)), add(talus, mul(fdir, 0.02 * q)), 0.014 * q, 0.6, 0.2);
    const mtBase = add(heel, add(mul(fdir, flen * 0.42), mul(fU, 0.018 * q)));
    for (let tI = 0; tI < 5; tI++) {
      const medial = tI === 0; const off = (tI - 2) * 0.012 * q * -side * Math.sign(dot(fl, lat) || 1);
      const b0 = add(mtBase, mul(fl, off * 0.6));
      const h0 = add(add(heel, mul(fdir, flen * (0.8 - Math.abs(tI - 1) * 0.025))), add(mul(fl, off), mul(fU, 0.004 * q)));
      const tip = add(h0, mul(fdir, flen * (medial ? 0.2 : 0.17 - tI * 0.015)));
      LB(b0, h0, (medial ? 0.0062 : 0.0042) * q, 0.4, 0.7);
      LB(h0, tip, (medial ? 0.0055 : 0.0035) * q, 0.5, 0.3);
    }
    push(Z(lerp(talus, mtBase, 0.5)), () => blob(view, ctx, ellipsoidPts(view, lerp(talus, mtBase, 0.55), mul(fl, 0.026 * q), mul(fU, 0.012 * q), mul(fdir, 0.028 * q), 8, 5), pal));
  }

  // ── 頭蓋骨
  const cran = H(0, 0.032, -0.008);
  push(Z(cran), () => {
    // 下顎骨
    const jawPts = [];
    for (const [a, b, c] of [[0.048, -0.02, 0.0], [0.05, -0.045, 0.01], [0.047, -0.075, 0.018], [0.036, -0.09, 0.05], [0.014, -0.1, 0.078], [-0.014, -0.1, 0.078], [-0.036, -0.09, 0.05], [-0.047, -0.075, 0.018], [-0.05, -0.045, 0.01], [-0.048, -0.02, 0.0], [0.03, -0.055, 0.07], [-0.03, -0.055, 0.07], [0, -0.06, 0.084]]) jawPts.push(view.project(H(a, b, c)));
    const cranPts = ellipsoidPts(view, cran, mul(latH, 0.074 * hq), mul(upH, 0.075 * hq), mul(fH, 0.094 * hq), 18, 10);
    const pts = [
      ...ellipsoidPts(view, H(0, 0.02, 0.06), mul(latH, 0.06 * hq), mul(upH, 0.03 * hq), mul(fH, 0.03 * hq), 12, 6),
      ...ellipsoidPts(view, H(0, -0.03, 0.07), mul(latH, 0.056 * hq), mul(upH, 0.042 * hq), mul(fH, 0.03 * hq), 12, 6),
      ...ellipsoidPts(view, H(0, -0.014, 0.05), mul(latH, 0.07 * hq), mul(upH, 0.022 * hq), mul(fH, 0.032 * hq), 12, 6),
    ];
    unionBlob(view, ctx, [jawPts, cranPts, pts], pal);
    const facing = view.project(add(cran, fH)).Z - view.project(cran).Z;
    const ring = (c, a, b, n = 14) => { const o = []; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; o.push(view.project(add(c, add(mul(latH, Math.cos(t) * a), mul(upH, Math.sin(t) * b))))); } return o; };
    const fillRing = (pts2, col, alpha) => { ctx.globalAlpha = alpha; ctx.fillStyle = col; ctx.beginPath(); pts2.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y))); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; };
    const sideSign = view.project(add(cran, latH)).Z - view.project(cran).Z;
    void sideSign;
    if (facing > -0.05) {
      const a = clamp(facing * 1.6 + 0.35, 0, 1);
      for (const sg of [1, -1]) { const rg = ring(H(sg * 0.033, 0.004, 0.086), 0.021 * hq, 0.018 * hq, 16); fillRing(rg, pal.hole, 0.8 * a); }
      // 鼻腔
      const nose = [H(0, -0.012, 0.096), H(0.012, -0.036, 0.094), H(0, -0.042, 0.096), H(-0.012, -0.036, 0.094)].map((p) => view.project(p));
      ctx.globalAlpha = 0.85 * a; ctx.fillStyle = pal.hole; ctx.beginPath(); nose.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y))); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    }
    // 下顎角〜オトガイの稜線
    if (facing > -0.3) strokeCurve(view, ctx, [H(0.049, -0.07, 0.016), H(0.035, -0.088, 0.055), H(0, -0.097, 0.086), H(-0.035, -0.088, 0.055), H(-0.049, -0.07, 0.016)], Math.max(1, 0.004 * hq * view.s), pal.shade, null);
    // 歯列
    if (facing > -0.05) {
      for (const [b, c0] of [[-0.05, 0.088], [-0.06, 0.086]]) {
        const row = []; for (let i = -4; i <= 4; i++) { const t = i / 4; row.push(view.project(H(t * 0.026, b, c0 - Math.abs(t) * 0.012))); }
        ctx.strokeStyle = pal.hi; ctx.lineWidth = Math.max(1.5, 0.008 * hq * view.s); ctx.lineCap = 'butt';
        ctx.beginPath(); row.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y))); ctx.stroke();
        ctx.strokeStyle = 'rgba(40,50,60,.45)'; ctx.lineWidth = 0.7;
        for (let i = 1; i < row.length - 1; i++) { const p = row[i]; const d = Math.max(1, 0.004 * hq * view.s); ctx.beginPath(); ctx.moveTo(p.X, p.Y - d); ctx.lineTo(p.X, p.Y + d); ctx.stroke(); }
      }
    }
  });

  items.sort((a, b) => a.z - b.z).forEach((it) => it.fn());
}

const HAND_BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [0, 9], [9, 10], [10, 11], [11, 12], [0, 13], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20]];

/** 床（市松模様）と背景 */
export function drawCheckerBackground(view, ctx, w, h, floorY, off = { x: 0, z: 0 }) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0b2530'); g.addColorStop(0.6, '#0a1d26'); g.addColorStop(1, '#06141a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const T = 0.3, N = 10;
  // 床は人物の移動と逆向きに流す（人物は画面中央のまま、実際に進んでいるように見える）
  const gx = Math.floor(off.x / T), gz = Math.floor(off.z / T), fx = off.x / T - gx, fz = off.z / T - gz;
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => view.project({ x: (a - fx) * T, y: floorY, z: (b - fz) * T }));
    const d = Math.hypot(i + 0.5 - fx, j + 0.5 - fz) / N;
    const fade = clamp(1 - d, 0, 1);
    ctx.fillStyle = (i + j + gx + gz) & 1 ? `rgba(54,122,140,${0.75 * fade})` : `rgba(22,62,76,${0.75 * fade})`;
    ctx.beginPath(); c.forEach((p, k) => (k ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y))); ctx.closePath(); ctx.fill();
  }
}
