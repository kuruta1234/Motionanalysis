// 3D 骨格ビューア（Canvas 2D による 3D 投影。ドラッグで回転、ホイールで拡大）
// 表示スタイル: line（線）/ bone（骨格模型）/ body（人体モデル）
import { CONNECTIONS, HAND_CONNECTIONS, COLOR_L, COLOR_R } from './pose.js';

const LEFT = new Set([7, 11, 13, 15, 23, 25, 27, 29, 31]);
const RIGHT = new Set([8, 12, 14, 16, 24, 26, 28, 30, 32]);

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
    const v = { front: [0, 0], side: [-Math.PI / 2, 0], top: [0, 1.45], back: [Math.PI, 0], iso: [-0.6, 0.2] }[name];
    if (v) { [this.yaw, this.pitch] = v; this.draw(); }
  }
  setStyle(s) { this.style = s; this.draw(); }
  set(skeletons) { this.skeletons = skeletons; this.draw(); }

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
    const floorY = first ? Math.max(...[27, 28, 29, 30, 31, 32].map((i) => first.world[i].y)) + 0.02 : 0.9;
    this.drawBackground(ctx, w, h, floorY);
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
      else if (this.style === 'bone') this.drawBones(ctx, sk);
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
      return;
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (this.style === 'bone') { g.addColorStop(0, '#1e293b'); g.addColorStop(1, '#0f172a'); } else { g.addColorStop(0, '#111a2e'); g.addColorStop(1, '#0b1220'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.18)'; ctx.lineWidth = 1;
    for (let k = -5; k <= 5; k++) {
      const a = this.project({ x: k * 0.2, y: floorY, z: -1 }), b = this.project({ x: k * 0.2, y: floorY, z: 1 });
      const a2 = this.project({ x: -1, y: floorY, z: k * 0.2 }), b2 = this.project({ x: 1, y: floorY, z: k * 0.2 });
      ctx.beginPath(); ctx.moveTo(a.X, a.Y); ctx.lineTo(b.X, b.Y); ctx.moveTo(a2.X, a2.Y); ctx.lineTo(b2.X, b2.Y); ctx.stroke();
    }
    const o = this.project({ x: 0, y: floorY, z: -0.9 }), o2 = this.project({ x: 0, y: floorY, z: -1.25 });
    ctx.strokeStyle = 'rgba(148,163,184,.6)'; ctx.beginPath(); ctx.moveTo(o.X, o.Y); ctx.lineTo(o2.X, o2.Y); ctx.stroke();
    ctx.fillStyle = 'rgba(148,163,184,.8)'; ctx.font = '10px sans-serif'; ctx.fillText('カメラ', o2.X + 4, o2.Y);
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
        else if (this.style === 'bone') items.push({ z, fn: () => this.boneGlyph(ctx, pts[a], pts[b], 0.018, '#efe7d4', '#8a7b5f') });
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
      if ((i > 0 && i < 7) || (i > 8 && i < 11) || (i >= 15 && i <= 22)) return;
      ctx.fillStyle = sk.color || (LEFT.has(i) ? COLOR_L : RIGHT.has(i) ? COLOR_R : '#e2e8f0');
      ctx.beginPath(); ctx.arc(p.X, p.Y, 3.5, 0, Math.PI * 2); ctx.fill();
    });
    for (const hd of this.handPoints(sk)) {
      const hp = hd.pts.map((p) => this.project(p));
      ctx.strokeStyle = sk.color || (hd.side === 'L' ? '#93c5fd' : '#fdba74'); ctx.lineWidth = 2;
      for (const [a, b] of HAND_CONNECTIONS) { ctx.beginPath(); ctx.moveTo(hp[a].X, hp[a].Y); ctx.lineTo(hp[b].X, hp[b].Y); ctx.stroke(); }
    }
  }

  // ───── 骨格模型
  drawBones(ctx, sk) {
    const W = sk.world;
    const items = [];
    const ivory = sk.color ? sk.color : '#efe7d4';
    const edge = sk.color ? 'rgba(0,0,0,.35)' : '#8a7b5f';
    const bone = (a, b, r) => items.push({ z: (this.project(a).Z + this.project(b).Z) / 2, fn: () => this.boneGlyph(ctx, a, b, r, ivory, edge) });
    // 体幹の座標系
    const hipM = mid(W[23], W[24]), shM = mid(W[11], W[12]);
    const up = unit(sub(shM, hipM));
    const lat = unit(sub(W[23], W[24]));
    let fwd = unit(cross(up, lat));
    if ((W[0].x - mid(W[7], W[8]).x) * fwd.x + (W[0].z - mid(W[7], W[8]).z) * fwd.z < 0) fwd = mul(fwd, -1);
    const trunkLen = len(sub(shM, hipM));
    // 四肢の骨
    for (const [a, b, r] of [[11, 13, 0.016], [13, 15, 0.013], [12, 14, 0.016], [14, 16, 0.013], [23, 25, 0.022], [25, 27, 0.018], [24, 26, 0.022], [26, 28, 0.018], [29, 31, 0.012], [30, 32, 0.012], [27, 29, 0.012], [28, 30, 0.012]]) bone(W[a], W[b], r);
    // 鎖骨
    const neck = add(shM, mul(up, 0.03));
    bone(W[11], neck, 0.01); bone(W[12], neck, 0.01);
    // 脊柱（椎骨）
    const head = mid(W[7], W[8]);
    for (let k = 0; k <= 16; k++) {
      const t = k / 16; const p = lerp(add(hipM, mul(up, 0.04)), lerp(neck, head, 0.35), t);
      const sp = add(p, mul(fwd, -0.03));
      items.push({ z: this.project(sp).Z, fn: () => { const q = this.project(sp); ctx.fillStyle = ivory; ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(q.X, q.Y, 0.016 * this.s, 0.011 * this.s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); } });
    }
    // 肋骨（各レベルで楕円弧）
    for (let k = 0; k < 7; k++) {
      const t = 0.42 + k * 0.075;
      const c = add(lerp(hipM, shM, t), mul(fwd, -0.01));
      const rx = 0.13 - Math.abs(k - 3.5) * 0.007, rz = 0.09;
      const ring = [];
      for (let a = 0; a <= 24; a++) { const th = (a / 24) * Math.PI * 2; ring.push(add(add(c, mul(lat, Math.cos(th) * rx)), add(mul(fwd, Math.sin(th) * rz), mul(up, -Math.abs(Math.sin(th)) * 0.02)))); }
      items.push({ z: this.project(c).Z, fn: () => { ctx.strokeStyle = ivory; ctx.lineWidth = Math.max(1.5, 0.012 * this.s); ctx.beginPath(); ring.forEach((p, i) => { const q = this.project(p); i ? ctx.lineTo(q.X, q.Y) : ctx.moveTo(q.X, q.Y); }); ctx.stroke(); } });
    }
    // 骨盤（腸骨翼）
    for (const [hipIdx, sgn] of [[23, 1], [24, -1]]) {
      const c = add(add(W[hipIdx], mul(up, 0.07)), mul(lat, sgn * 0.02));
      const ring = [];
      for (let a = 0; a <= 20; a++) { const th = (a / 20) * Math.PI * 2; ring.push(add(c, add(mul(lat, Math.cos(th) * 0.075), add(mul(fwd, Math.sin(th) * 0.04), mul(up, Math.sin(th) * 0.03))))); }
      items.push({ z: this.project(c).Z, fn: () => { ctx.fillStyle = ivory; ctx.strokeStyle = edge; ctx.lineWidth = 1.2; ctx.beginPath(); ring.forEach((p, i) => { const q = this.project(p); i ? ctx.lineTo(q.X, q.Y) : ctx.moveTo(q.X, q.Y); }); ctx.closePath(); ctx.fill(); ctx.stroke(); } });
    }
    // 頭蓋骨
    const skull = add(head, mul(up, 0.02));
    items.push({ z: this.project(skull).Z, fn: () => {
      const q = this.project(skull); const r = 0.1 * this.s;
      ctx.fillStyle = ivory; ctx.strokeStyle = edge; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(q.X, q.Y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const jaw = this.project(add(add(skull, mul(up, -0.085)), mul(fwd, 0.035)));
      ctx.beginPath(); ctx.ellipse(jaw.X, jaw.Y, r * 0.55, r * 0.35, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // 眼窩
      for (const sgn of [1, -1]) {
        const e = this.project(add(add(skull, mul(fwd, 0.085)), add(mul(lat, sgn * 0.035), mul(up, -0.01))));
        if (e.Z > q.Z) { ctx.fillStyle = '#3f3a30'; ctx.beginPath(); ctx.arc(e.X, e.Y, r * 0.18, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = ivory; }
      }
    } });
    // 手（指骨）
    for (const hd of this.handPoints(sk)) for (const [a, b] of HAND_CONNECTIONS) bone(hd.pts[a], hd.pts[b], 0.004);
    void trunkLen;
    items.sort((a, b) => a.z - b.z).forEach((it) => it.fn());
  }

  boneGlyph(ctx, a, b, r, fill, edge) {
    const P = this.project(a), Q = this.project(b);
    const dx = Q.X - P.X, dy = Q.Y - P.Y, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L; const rs = Math.max(1.5, r * this.s);
    ctx.fillStyle = fill; ctx.strokeStyle = edge; ctx.lineWidth = 1;
    // 骨幹
    ctx.beginPath();
    ctx.moveTo(P.X + nx * rs, P.Y + ny * rs); ctx.lineTo(Q.X + nx * rs, Q.Y + ny * rs);
    ctx.lineTo(Q.X - nx * rs, Q.Y - ny * rs); ctx.lineTo(P.X - nx * rs, P.Y - ny * rs); ctx.closePath(); ctx.fill(); ctx.stroke();
    // 骨端（二つのこぶ）
    for (const [E, dir] of [[P, 1], [Q, -1]]) {
      for (const s of [1, -1]) {
        ctx.beginPath(); ctx.arc(E.X + nx * rs * 0.9 * s + (dx / L) * rs * 0.4 * dir, E.Y + ny * rs * 0.9 * s + (dy / L) * rs * 0.4 * dir, rs * 1.05, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    // 継ぎ目を隠す
    ctx.beginPath(); ctx.moveTo(P.X + (dx / L) * rs, P.Y + (dy / L) * rs); ctx.lineTo(Q.X - (dx / L) * rs, Q.Y - (dy / L) * rs);
    ctx.strokeStyle = fill; ctx.lineWidth = rs * 1.6; ctx.stroke();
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
