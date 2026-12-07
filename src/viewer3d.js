// 3D 骨格ビューア（Canvas 2D による 3D 投影。ドラッグで回転、ホイールで拡大）
// 表示スタイル: line（線）/ bone（骨格模型）/ body（人体モデル）
import { CONNECTIONS, HAND_CONNECTIONS, COLOR_L, COLOR_R, LEFT, RIGHT, MARKER_POINTS } from './pose.js';
import { drawBoneModel, drawCheckerBackground, longBone, bonePalette } from './bones3d.js';


// ベクトル演算（world 座標: m）
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const mid = (a, b) => mul(add(a, b), 0.5);
const len = (a) => Math.hypot(a.x, a.y, a.z);
const unit = (a) => { const n = len(a) || 1; return mul(a, 1 / n); };
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));

// 人体モデルの各部の半径（m）: [始点, 終点, 始点半径, 終点半径]
const BODY_SEGMENTS = [
  [11, 13, 0.048, 0.040], [13, 15, 0.038, 0.030], [12, 14, 0.048, 0.040], [14, 16, 0.038, 0.030],
  [23, 25, 0.075, 0.052], [25, 27, 0.050, 0.036], [24, 26, 0.075, 0.052], [26, 28, 0.050, 0.036],
  [29, 31, 0.032, 0.026], [30, 32, 0.032, 0.026],
];

export const VIEW_STYLES = { line: '線', bone: '骨格', body: '人体' };

export class Viewer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.yaw = -0.6; this.pitch = 0.2; this.zoom = 1; this.centerX = 0.5;
    this.style = 'line';
    this.skeletons = []; // [{ world, hands, color, alpha, label }]
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.yaw = drag.yaw + (e.clientX - drag.x) * 0.01;
      this.pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + (e.clientY - drag.y) * 0.01));
      this.draw();
    });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.4, Math.min(5, this.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); this.draw(); }, { passive: false });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  setView(name) {
    const v = { front: [0, 0.16], side: [-Math.PI / 2, 0.16], top: [0, 1.45], back: [Math.PI, 0.16], iso: [-0.6, 0.2] }[name];
    if (v) { [this.yaw, this.pitch] = v; this.draw(); }
  }
  setStyle(s) { this.style = s; this.draw(); }
  /** skeletons: [{ world, hands, color, alpha, label, lift, root, trail }]
   *  lift: 骨盤の上下動（床を固定して骨格を上下させる）, root: 移動量 {x,z}（床を逆向きに流す）, trail: 骨盤の軌跡 */
  set(skeletons) {
    this.skeletons = skeletons.map((sk) => (sk.world && sk.lift ? { ...sk, world: sk.world.map((p) => ({ ...p, y: p.y + sk.lift })), hands: sk.hands } : sk));
    this.draw();
  }

  project(p) {
    // world: x 右, y 下, z カメラ側が負 → 表示座標（Z が大きいほど手前）
    const x = p.x, y = -p.y, z = -p.z;
    const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw);
    const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    return { X: this.cx + x1 * this.s, Y: this.cy - y2 * this.s, Z: z2 };
  }

  draw() {
    const c = this.canvas; const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.s = (Math.min(w, h) / 2.3) * this.zoom; this.cx = w * this.centerX; this.cy = h * 0.5;
    const first = this.skeletons.find((k) => k.world);
    const handsOnly = !first && this.skeletons.find((k) => k.hands?.some((hd) => hd.world));
    const floorY = first ? (Number.isFinite(first.floorY) ? first.floorY : Math.max(...[27, 28, 29, 30, 31, 32].map((i) => first.world[i].y))) + 0.02 : 0.9;
    this.off = first?.root || { x: 0, z: 0 };
    this.drawBackground(ctx, w, h, floorY);
    if (first?.trail?.length > 1) this.drawTrail(ctx, first, floorY);
    if (handsOnly) { this.drawHandsOnly(ctx, handsOnly); return; }
    if (!first) {
      ctx.fillStyle = this.style === 'body' ? '#475569' : '#64748b'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('解析後に 3D 骨格が表示されます（ドラッグで回転）', w * this.centerX, h * 0.42); ctx.textAlign = 'start';
      return;
    }
    for (const sk of this.skeletons) {
      if (!sk.world) continue;
      ctx.globalAlpha = sk.alpha ?? 1;
      if (this.style === 'body') this.drawBody(ctx, sk, floorY);
      else if (this.style === 'bone') drawBoneModel(this, ctx, { ...sk, handPts: this.handPoints(sk) });
      else this.drawLines(ctx, sk);
      ctx.globalAlpha = 1;
    }
    let ly = 16;
    for (const sk of this.skeletons) if (sk.label) {
      ctx.fillStyle = sk.color || '#e2e8f0'; ctx.fillRect(10, ly - 7, 12, 4);
      ctx.fillStyle = this.style === 'body' ? '#e2e8f0' : '#cbd5e1'; ctx.font = '11px sans-serif'; ctx.fillText(sk.label, 28, ly - 2); ly += 16;
    }
  }

  drawBackground(ctx, w, h, floorY) {
    if (this.style === 'body') {
      ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, w, h);
      // 床面（明るいグレー、中央が明るい）
      const R = 3.2;
      const corners = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, z]) => this.project({ x, y: floorY, z }));
      const ctr = this.project({ x: 0, y: floorY, z: 0 });
      const g = ctx.createRadialGradient(ctr.X, ctr.Y, 10, ctr.X, ctr.Y, Math.max(w, h) * 0.9);
      g.addColorStop(0, '#e9e9e9'); g.addColorStop(0.45, '#c9c9c9'); g.addColorStop(1, '#8d8d8d');
      ctx.fillStyle = g; ctx.beginPath(); corners.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y))); ctx.closePath(); ctx.fill();
      // 真横・正面から見たとき（床が線になる）は地平線から下を床として塗る
      const ys = corners.map((p) => p.Y);
      if (Math.max(...ys) - Math.min(...ys) < h * 0.25) {
        const top = Math.min(...ys, ctr.Y, h * 0.85);
        const lg = ctx.createLinearGradient(0, top, 0, h);
        lg.addColorStop(0, '#d6d6d6'); lg.addColorStop(0.5, '#bdbdbd'); lg.addColorStop(1, '#9a9a9a');
        ctx.fillStyle = lg; ctx.fillRect(0, top, w, h - top);
      }
      this.drawGrid(ctx, floorY, 0.5, 6, 'rgba(0,0,0,0.10)');
      return;
    }
    if (this.style === 'bone') { drawCheckerBackground(this, ctx, w, h, floorY, this.off); return; }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (this.style === 'bone') { g.addColorStop(0, '#1e293b'); g.addColorStop(1, '#0f172a'); } else { g.addColorStop(0, '#111a2e'); g.addColorStop(1, '#0b1220'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    this.drawGrid(ctx, floorY, 0.2, 6, 'rgba(148,163,184,0.18)');
    const o = this.project({ x: 0, y: floorY, z: -0.9 }), o2 = this.project({ x: 0, y: floorY, z: -1.25 });
    ctx.strokeStyle = 'rgba(148,163,184,.6)'; ctx.beginPath(); ctx.moveTo(o.X, o.Y); ctx.lineTo(o2.X, o2.Y); ctx.stroke();
    ctx.fillStyle = 'rgba(148,163,184,.8)'; ctx.font = '10px sans-serif'; ctx.fillText('カメラ', o2.X + 4, o2.Y);
  }

  /** 床の格子（移動量に合わせて流れる） */
  drawGrid(ctx, floorY, T, N, color) {
    const off = this.off || { x: 0, z: 0 };
    const fx = off.x - Math.floor(off.x / T) * T, fz = off.z - Math.floor(off.z / T) * T, R = N * T;
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
    for (let k = -N; k <= N + 1; k++) {
      const x = k * T - fx, z = k * T - fz;
      if (Math.abs(x) <= R) { const a = this.project({ x, y: floorY, z: -R }), b = this.project({ x, y: floorY, z: R }); ctx.moveTo(a.X, a.Y); ctx.lineTo(b.X, b.Y); }
      if (Math.abs(z) <= R) { const a = this.project({ x: -R, y: floorY, z }), b = this.project({ x: R, y: floorY, z }); ctx.moveTo(a.X, a.Y); ctx.lineTo(b.X, b.Y); }
    }
    ctx.stroke();
  }

  /** 骨盤の軌跡（床の上に表示） */
  drawTrail(ctx, sk, floorY) {
    const r = sk.root;
    const pts = sk.trail.map((t) => this.project({ x: t.x - r.x, y: floorY, z: t.z - r.z }));
    ctx.save(); ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      ctx.strokeStyle = `rgba(251,146,60,${(0.15 + 0.6 * (i / pts.length)).toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(pts[i - 1].X, pts[i - 1].Y); ctx.lineTo(pts[i].X, pts[i].Y); ctx.stroke();
    }
    ctx.restore();
  }

  /** 手の 3D 座標を前腕の手関節位置に合わせる */
  handPoints(sk) {
    const out = [];
    for (const hd of sk.hands || []) {
      if (!hd.world) continue;
      const wrist = sk.world[hd.side === 'L' ? 15 : 16];
      const o = hd.world[0];
      out.push({ side: hd.side, pts: hd.world.map((p) => ({ x: wrist.x + (p.x - o.x), y: wrist.y + (p.y - o.y), z: wrist.z + (p.z - o.z) })) });
    }
    return out;
  }

  /** 手のみ（手指のクローズアップ動画）: 両手を拡大して表示 */
  drawHandsOnly(ctx, sk) {
    const k = 5; // 拡大率
    const items = [];
    for (const hd of sk.hands) {
      if (!hd.world) continue;
      const o = hd.world[9];
      const off = hd.side === 'L' ? 0.09 : -0.09;
      const pts = hd.world.map((p) => ({ x: (p.x - o.x) * k + off * k * (sk.hands.length > 1 ? 1 : 0), y: (p.y - o.y) * k, z: (p.z - o.z) * k }));
      const col = hd.side === 'L' ? '#60a5fa' : '#fb923c';
      for (const [a, b] of HAND_CONNECTIONS) {
        const z = (this.project(pts[a]).Z + this.project(pts[b]).Z) / 2;
        if (this.style === 'body') items.push({ z, fn: () => this.capsule(ctx, pts[a], pts[b], 0.045, 0.04, null) });
        else if (this.style === 'bone') items.push({ z, fn: () => longBone(this, ctx, pts[a], pts[b], 0.02, bonePalette(null), 0.6, 0.6) });
        else items.push({ z, fn: () => { const P = this.project(pts[a]), Q = this.project(pts[b]); ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(P.X, P.Y); ctx.lineTo(Q.X, Q.Y); ctx.stroke(); } });
      }
      if (this.style === 'line') pts.forEach((p) => items.push({ z: this.project(p).Z, fn: () => { const q = this.project(p); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q.X, q.Y, 3.5, 0, Math.PI * 2); ctx.fill(); } }));
    }
    items.sort((a, b) => a.z - b.z).forEach((it) => it.fn());
    ctx.fillStyle = this.style === 'body' ? '#e2e8f0' : '#94a3b8'; ctx.font = '11px sans-serif';
    ctx.fillText('手指 3D（拡大表示）', 10, 16);
  }

  // ───── 線
  drawLines(ctx, sk) {
    const pts = sk.world.map((p) => this.project(p));
    const segs = CONNECTIONS.map(([a, b]) => ({ a, b, z: (pts[a].Z + pts[b].Z) / 2 })).sort((p, q) => p.z - q.z);
    ctx.lineCap = 'round';
    for (const { a, b } of segs) {
      ctx.strokeStyle = sk.color || (LEFT.has(a) && LEFT.has(b) ? COLOR_L : RIGHT.has(a) && RIGHT.has(b) ? COLOR_R : '#e2e8f0');
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(pts[a].X, pts[a].Y); ctx.lineTo(pts[b].X, pts[b].Y); ctx.stroke();
    }
    pts.forEach((p, i) => {
      if (!MARKER_POINTS.has(i)) return;
      ctx.fillStyle = sk.color || (LEFT.has(i) ? COLOR_L : RIGHT.has(i) ? COLOR_R : '#e2e8f0');
      ctx.beginPath(); ctx.arc(p.X, p.Y, i <= 10 ? 2.6 : 3.5, 0, Math.PI * 2); ctx.fill();
    });
    for (const hd of this.handPoints(sk)) {
      const hp = hd.pts.map((p) => this.project(p));
      ctx.strokeStyle = sk.color || (hd.side === 'L' ? '#93c5fd' : '#fdba74'); ctx.lineWidth = 2;
      for (const [a, b] of HAND_CONNECTIONS) { ctx.beginPath(); ctx.moveTo(hp[a].X, hp[a].Y); ctx.lineTo(hp[b].X, hp[b].Y); ctx.stroke(); }
    }
  }

  // ───── 人体モデル（白いマネキン）
  drawBody(ctx, sk, floorY) {
    const W = sk.world;
    const base = sk.color || null;
    const items = [];
    const capsule = (a, b, ra, rb) => items.push({ z: (this.project(a).Z + this.project(b).Z) / 2, fn: () => this.capsule(ctx, a, b, ra, rb, base) });
    // 影
    const hipM = mid(W[23], W[24]), shM = mid(W[11], W[12]);
    const sh = this.project({ x: hipM.x, y: floorY, z: hipM.z });
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(sh.X, sh.Y, 0.32 * this.s, 0.09 * this.s * Math.max(0.3, Math.abs(Math.sin(this.pitch)) + 0.3), 0, 0, Math.PI * 2); ctx.fill();
    for (const [a, b, ra, rb] of BODY_SEGMENTS) capsule(W[a], W[b], ra, rb);
    capsule(W[27], W[29], 0.035, 0.03); capsule(W[28], W[30], 0.035, 0.03);
    const up = unit(sub(shM, hipM));
    const head = add(mid(W[7], W[8]), mul(up, 0.015));
    const neck = add(shM, mul(up, 0.05));
    capsule(neck, lerp(neck, head, 0.6), 0.045, 0.045);
    // 体幹（胸郭〜骨盤を数個のカプセルで構成）
    const chest = lerp(hipM, shM, 0.72), waist = lerp(hipM, shM, 0.4);
    capsule(W[11], W[12], 0.06, 0.06);
    capsule(lerp(W[11], W[23], 0.15), lerp(W[12], W[24], 0.15), 0.075, 0.075);
    capsule(chest, waist, 0.13, 0.11);
    capsule(waist, add(hipM, mul(up, 0.04)), 0.11, 0.125);
    capsule(W[23], W[24], 0.085, 0.085);
    capsule(lerp(W[11], W[23], 0.1), lerp(W[23], W[11], 0.15), 0.06, 0.07);
    capsule(lerp(W[12], W[24], 0.1), lerp(W[24], W[12], 0.15), 0.06, 0.07);
    // 頭部
    items.push({ z: this.project(head).Z, fn: () => {
      const q = this.project(head); const r = 0.105 * this.s;
      const g = ctx.createRadialGradient(q.X - r * 0.35, q.Y - r * 0.4, r * 0.1, q.X, q.Y, r * 1.1);
      g.addColorStop(0, base || '#f4f4f4'); g.addColorStop(0.7, base || '#bdbdbd'); g.addColorStop(1, '#7c7c7c');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(q.X, q.Y, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill();
    } });
    // 手
    for (const hd of this.handPoints(sk)) for (const [a, b] of HAND_CONNECTIONS) capsule(hd.pts[a], hd.pts[b], 0.009, 0.008);
    if (!(sk.hands || []).length) {
      for (const [wr, idx] of [[15, 19], [16, 20]]) capsule(W[wr], lerp(W[wr], W[idx], 1.1), 0.03, 0.022);
    }
    items.sort((a, b) => a.z - b.z).forEach((it) => it.fn());
  }

  capsule(ctx, a, b, ra, rb, base) {
    const P = this.project(a), Q = this.project(b);
    const dx = Q.X - P.X, dy = Q.Y - P.Y, L = Math.hypot(dx, dy);
    const r1 = Math.max(1, ra * this.s), r2 = Math.max(1, rb * this.s);
    const nx = L ? -dy / L : 1, ny = L ? dx / L : 0;
    // 光源は左上: 法線方向の明るさ
    const light = nx * -0.6 + ny * -0.8 >= 0 ? 1 : -1;
    const mx = (P.X + Q.X) / 2, my = (P.Y + Q.Y) / 2, rm = (r1 + r2) / 2;
    const g = ctx.createLinearGradient(mx + nx * rm * light, my + ny * rm * light, mx - nx * rm * light, my - ny * rm * light);
    if (base) { g.addColorStop(0, base); g.addColorStop(1, base); }
    else { g.addColorStop(0, '#f6f6f6'); g.addColorStop(0.35, '#d8d8d8'); g.addColorStop(0.8, '#a3a3a3'); g.addColorStop(1, '#7a7a7a'); }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(P.X + nx * r1, P.Y + ny * r1); ctx.lineTo(Q.X + nx * r2, Q.Y + ny * r2);
    ctx.lineTo(Q.X - nx * r2, Q.Y - ny * r2); ctx.lineTo(P.X - nx * r1, P.Y - ny * r1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(P.X, P.Y, r1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(Q.X, Q.Y, r2, 0, Math.PI * 2); ctx.fill();
  }
}
