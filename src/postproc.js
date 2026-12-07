// 骨格推定結果の後処理（推定精度の向上と 3D 表示の自然な動き）
//  1. 外れ値の除去（急に跳んだ点）
//  2. 下肢の左右取り違えの自動修正
//  3. 短い欠損の補間
//  4. ゼロ位相ローパスフィルタ（2 次 Butterworth・前後 2 回 = 4 次相当）による平滑化
//  5. 3D の骨の長さを一定に（フレームごとに伸び縮みしないように）
//  6. 3D 表示用の移動軌跡（骨盤の位置）を画像上の位置と体の大きさから推定

const LEG_L = [25, 27, 29, 31], LEG_R = [26, 28, 30, 32];
const BONES = [
  [23, 25], [25, 27], [27, 29], [27, 31], [24, 26], [26, 28], [28, 30], [28, 32],
  [11, 13], [13, 15], [12, 14], [14, 16],
];
const FOLLOW = { 15: [17, 19, 21], 16: [18, 20, 22] }; // 手の点は手関節と一緒に動かす

function butter2(fc, fs) {
  const w = Math.tan((Math.PI * fc) / fs), k1 = Math.SQRT2 * w, k2 = w * w, a0 = 1 + k1 + k2;
  const b0 = k2 / a0;
  return { b0, b1: 2 * b0, b2: b0, a1: (2 * (k2 - 1)) / a0, a2: (1 - k1 + k2) / a0 };
}
function lfilter(x, c) {
  const y = new Array(x.length);
  y[0] = x[0]; y[1] = x.length > 1 ? x[1] : x[0];
  for (let i = 2; i < x.length; i++) y[i] = c.b0 * x[i] + c.b1 * x[i - 1] + c.b2 * x[i - 2] - c.a1 * y[i - 1] - c.a2 * y[i - 2];
  return y;
}
/** ゼロ位相フィルタ（端は折り返しで延長） */
export function filtfilt(x, fc, fs) {
  const n = x.length; if (n < 6 || fc >= fs / 2.2) return x.slice();
  const c = butter2(fc, fs);
  const p = Math.min(n - 1, Math.round(fs / fc));
  const ext = [];
  for (let i = p; i >= 1; i--) ext.push(2 * x[0] - x[i]);
  ext.push(...x);
  for (let i = n - 2; i >= n - 1 - p; i--) ext.push(2 * x[n - 1] - x[i]);
  let y = lfilter(ext, c).reverse();
  y = lfilter(y, c).reverse();
  return y.slice(p, p + n);
}
/** 有効値（数値）の連続区間ごとにフィルタ */
function smoothSeries(v, fc, fs) {
  const out = v.slice(); let i = 0;
  while (i < v.length) {
    if (!Number.isFinite(v[i])) { i++; continue; }
    let j = i; while (j < v.length && Number.isFinite(v[j])) j++;
    const seg = filtfilt(v.slice(i, j), fc, fs);
    for (let k = i; k < j; k++) out[k] = seg[k - i];
    i = j;
  }
  return out;
}

const clonePts = (pts) => pts && pts.map((p) => ({ ...p }));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function bodySize(lm) {
  const ys = [0, 11, 12, 23, 24, 27, 28].map((i) => lm[i].y), xs = [11, 12, 23, 24].map((i) => lm[i].x);
  return Math.max(0.05, Math.max(...ys) - Math.min(...ys), Math.max(...xs) - Math.min(...xs));
}

export function postprocess(frames, { fps, W, H, smooth = true }) {
  const n = frames.length;
  const F = frames.map((f) => ({ ...f, lm: clonePts(f.lm), world: clonePts(f.world) }));
  const aspect = W / H;
  const sz = (lm) => bodySize(lm);
  const dist = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

  // ── 1. 下肢の左右取り違え（前フレームとの対応で判定）
  let prev = null;
  for (const f of F) {
    if (!f.lm) { prev = null; continue; }
    if (prev) {
      let same = 0, swap = 0;
      for (let k = 0; k < 4; k++) { same += dist(f.lm[LEG_L[k]], prev[LEG_L[k]]) + dist(f.lm[LEG_R[k]], prev[LEG_R[k]]); swap += dist(f.lm[LEG_L[k]], prev[LEG_R[k]]) + dist(f.lm[LEG_R[k]], prev[LEG_L[k]]); }
      if (swap < same * 0.5 && same > 0.35 * sz(f.lm)) {
        for (let k = 0; k < 4; k++) for (const arr of [f.lm, f.world]) if (arr) { const a = LEG_L[k], b = LEG_R[k]; [arr[a], arr[b]] = [arr[b], arr[a]]; }
      }
    }
    prev = f.lm;
  }

  // ── 2. 外れ値（前後 2 フレームの中央値から大きく外れた点）→ 欠損扱い
  const bad = F.map(() => new Set());
  for (let i = 0; i < n; i++) {
    const f = F[i]; if (!f.lm) continue;
    const s = sz(f.lm);
    for (let k = 0; k < 33; k++) {
      const nb = [];
      for (let j = i - 2; j <= i + 2; j++) if (j !== i && F[j]?.lm) nb.push(F[j].lm[k]);
      if (nb.length < 3) continue;
      const mx = nb.map((p) => p.x).sort((a, b) => a - b)[nb.length >> 1], my = nb.map((p) => p.y).sort((a, b) => a - b)[nb.length >> 1];
      if (Math.hypot((f.lm[k].x - mx) * aspect, f.lm[k].y - my) > 0.22 * s) bad[i].add(k);
    }
  }

  // ── 3. 欠損の補間（人物ごと抜けたフレーム・外れ値の点。最大 0.5 秒）
  const maxGap = Math.max(2, Math.round(fps * 0.5));
  const valid = (i, k) => F[i].lm && !bad[i].has(k);
  for (let k = 0; k < 33; k++) {
    let i = 0;
    while (i < n) {
      if (valid(i, k)) { i++; continue; }
      let j = i; while (j < n && !valid(j, k)) j++;
      const a = i - 1, b = j;
      if (a >= 0 && b < n && b - a - 1 <= maxGap) {
        for (let t = i; t < j; t++) {
          const u = (t - a) / (b - a);
          if (!F[t].lm) { F[t].lm = F[a].lm.map((p) => ({ ...p, visibility: 0 })); F[t].world = F[a].world ? clonePts(F[a].world) : null; F[t].interp = true; }
          const P = F[a].lm[k], Q = F[b].lm[k];
          F[t].lm[k] = { x: P.x + (Q.x - P.x) * u, y: P.y + (Q.y - P.y) * u, z: P.z + (Q.z - P.z) * u, visibility: Math.min(P.visibility, Q.visibility) * 0.8 };
          if (F[t].world && F[a].world && F[b].world) { const A = F[a].world[k], B = F[b].world[k]; F[t].world[k] = { x: A.x + (B.x - A.x) * u, y: A.y + (B.y - A.y) * u, z: A.z + (B.z - A.z) * u }; }
        }
      }
      i = j;
    }
  }

  // ── 4. 平滑化（歩行など一般的な動作の解析で用いられる 6 Hz）
  if (smooth) {
    const fc = Math.min(6, fps * 0.3);
    for (const key of ['lm', 'world']) {
      for (let k = 0; k < 33; k++) for (const ax of ['x', 'y', 'z']) {
        const s = smoothSeries(F.map((f) => (f[key] ? f[key][k][ax] : NaN)), fc, fps);
        F.forEach((f, i) => { if (f[key] && Number.isFinite(s[i])) f[key][k][ax] = s[i]; });
      }
    }
  }

  // ── 5. 3D の骨の長さを一定に
  const lens = BONES.map(([a, b]) => {
    const L = F.filter((f) => f.world).map((f) => Math.hypot(f.world[a].x - f.world[b].x, f.world[a].y - f.world[b].y, f.world[a].z - f.world[b].z)).sort((p, q) => p - q);
    return L.length ? L[L.length >> 1] : 0;
  });
  for (const f of F) {
    if (!f.world) continue;
    const w = f.world, orig = clonePts(w);
    BONES.forEach(([a, b], bi) => {
      const L = lens[bi]; if (!L) return;
      const dx = orig[b].x - orig[a].x, dy = orig[b].y - orig[a].y, dz = orig[b].z - orig[a].z, l = Math.hypot(dx, dy, dz) || 1;
      const nb = { x: w[a].x + (dx / l) * L, y: w[a].y + (dy / l) * L, z: w[a].z + (dz / l) * L };
      const mv = { x: nb.x - w[b].x, y: nb.y - w[b].y, z: nb.z - w[b].z };
      w[b] = nb;
      for (const c of FOLLOW[b] || []) w[c] = { x: w[c].x + mv.x, y: w[c].y + mv.y, z: w[c].z + mv.z };
    });
  }

  // ── 6. 移動軌跡（3D 表示で実際に歩いて進むように）
  const Fpx = Math.max(W, H) * 0.714; // スマートフォンの画角（約 70°）を仮定した焦点距離（画素）
  const sc = F.map((f) => {
    if (!f.lm || !f.world) return NaN;
    let px = 0, m = 0;
    for (const [a, b] of [[11, 23], [12, 24], [23, 25], [25, 27], [24, 26], [26, 28]]) {
      if (Math.min(f.lm[a].visibility, f.lm[b].visibility) < 0.3) continue;
      px += Math.hypot((f.lm[a].x - f.lm[b].x) * W, (f.lm[a].y - f.lm[b].y) * H);
      m += Math.hypot(f.world[a].x - f.world[b].x, f.world[a].y - f.world[b].y, f.world[a].z - f.world[b].z);
    }
    return m > 0.2 ? px / m : NaN; // 画素 / m
  });
  // 体の大きさの推定は1フレームごとにばらつくので、約 1 秒の移動中央値で外れ値を除いてから平滑化
  const half = Math.max(2, Math.round(fps * 0.5));
  const scM = sc.map((v, i) => {
    const w = sc.slice(Math.max(0, i - half), i + half + 1).filter(Number.isFinite).sort((a, b) => a - b);
    if (!Number.isFinite(v) || w.length < half) return NaN;
    const m = w[w.length >> 1];
    return Math.abs(v - m) > 0.25 * m ? m : v;
  });
  const scS = smoothSeries(scM, Math.min(1, fps * 0.2), fps);
  const hx = smoothSeries(F.map((f) => (f.lm ? ((f.lm[23].x + f.lm[24].x) / 2) * W : NaN)), Math.min(2, fps * 0.2), fps);
  const pos = F.map((_, i) => (Number.isFinite(scS[i]) && Number.isFinite(hx[i]) && scS[i] > 0 ? { x: (hx[i] - W / 2) / scS[i], z: Fpx / scS[i] } : null));
  const ok = pos.filter(Boolean);
  if (ok.length >= 3) {
    const med = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
    const first = ok.slice(0, Math.max(3, Math.round(fps * 0.3)));
    const x0 = med(first.map((p) => p.x)), z0 = med(first.map((p) => p.z));
    let last = null;
    F.forEach((f, i) => {
      const p = pos[i]; if (!p) return;
      let r = { x: p.x - x0, z: p.z - z0 };
      // 1 フレームで 0.15 m 以上は動かない（推定の乱れで骨格が飛ばないように）
      if (last) { const dx = r.x - last.x, dz = r.z - last.z, d = Math.hypot(dx, dz), lim = 0.15; if (d > lim) r = { x: last.x + (dx / d) * lim, z: last.z + (dz / d) * lim }; }
      f.root = r; last = r;
    });
  }
  // 床の高さ（骨盤基準で最も低い足部）。3D 表示で床を固定し、骨盤の上下動を見せるために使う
  const fl = smoothSeries(F.map((f) => (f.world ? Math.max(...[27, 28, 29, 30, 31, 32].map((k) => f.world[k].y)) : NaN)), Math.min(3, fps * 0.2), fps);
  const okF = fl.filter(Number.isFinite).sort((a, b) => a - b);
  const floor0 = okF.length ? okF[okF.length >> 1] : 0;
  F.forEach((f, i) => { if (f.world && Number.isFinite(fl[i])) { f.lift = floor0 - fl[i]; f.floorY = floor0; } });
  return F;
}
