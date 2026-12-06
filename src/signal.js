// 信号処理・幾何計算ユーティリティ

export const LM = {
  NOSE: 0, L_EAR: 7, R_EAR: 8,
  L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30, L_TOE: 31, R_TOE: 32,
};

export const SIDE = {
  L: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31, ear: 7 },
  R: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32, ear: 8 },
};

export const RAD = 180 / Math.PI;

export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const len = (v) => Math.hypot(v.x, v.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** 2 ベクトル間の角度（度, 0〜180） */
export function angleBetween(u, v) {
  const d = len(u) * len(v);
  if (!d) return NaN;
  const c = Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / d));
  return Math.acos(c) * RAD;
}

/** 3 点 a-b-c の b における内角（度） */
export const jointAngle = (a, b, c) => angleBetween(sub(a, b), sub(c, b));

/** ベクトルの鉛直（上向き）からの傾き（度, 符号付き: +x 方向へ傾くと正）。画像座標は y が下向き。 */
export function tiltFromVertical(v) {
  return Math.atan2(v.x, -v.y) * RAD;
}

/** 線分 a→b の水平からの傾き（度, 符号付き）。画像座標系で b が a より上なら正。 */
export function tiltFromHorizontal(a, b) {
  const dx = b.x - a.x;
  const dy = -(b.y - a.y);
  let ang = Math.atan2(dy, Math.abs(dx)) * RAD;
  return dx >= 0 ? ang : -ang;
}

export const finite = (arr) => arr.filter((v) => Number.isFinite(v));
export const mean = (arr) => { const a = finite(arr); return a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN; };
export const max = (arr) => { const a = finite(arr); return a.length ? Math.max(...a) : NaN; };
export const min = (arr) => { const a = finite(arr); return a.length ? Math.min(...a) : NaN; };
export function std(arr) {
  const a = finite(arr); if (a.length < 2) return NaN;
  const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
}
export function median(arr) {
  const a = finite(arr).sort((x, y) => x - y); if (!a.length) return NaN;
  const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
export function percentile(arr, p) {
  const a = finite(arr).sort((x, y) => x - y); if (!a.length) return NaN;
  const idx = (a.length - 1) * p; const lo = Math.floor(idx); const hi = Math.ceil(idx);
  return a[lo] + (a[hi] - a[lo]) * (idx - lo);
}
export function argmax(arr) { let bi = -1, bv = -Infinity; arr.forEach((v, i) => { if (Number.isFinite(v) && v > bv) { bv = v; bi = i; } }); return bi; }
export function argmin(arr) { let bi = -1, bv = Infinity; arr.forEach((v, i) => { if (Number.isFinite(v) && v < bv) { bv = v; bi = i; } }); return bi; }

/** 対称性指数 (%) : |L-R| / ((L+R)/2) × 100 */
export function symmetryIndex(l, r) {
  if (!Number.isFinite(l) || !Number.isFinite(r)) return NaN;
  const m = (Math.abs(l) + Math.abs(r)) / 2;
  return m ? (Math.abs(l - r) / m) * 100 : 0;
}

/** NaN を線形補間で埋める（端は最近傍値）。maxGap フレーム以上の欠損は埋めない。 */
export function interpolate(arr, maxGap = 15) {
  const out = arr.slice();
  const n = out.length;
  let i = 0;
  while (i < n) {
    if (Number.isFinite(out[i])) { i++; continue; }
    let j = i; while (j < n && !Number.isFinite(out[j])) j++;
    const gap = j - i;
    const left = i > 0 ? out[i - 1] : NaN; const right = j < n ? out[j] : NaN;
    if (gap <= maxGap) {
      for (let k = i; k < j; k++) {
        if (Number.isFinite(left) && Number.isFinite(right)) out[k] = left + (right - left) * ((k - i + 1) / (gap + 1));
        else if (Number.isFinite(left)) out[k] = left;
        else if (Number.isFinite(right)) out[k] = right;
      }
    }
    i = j;
  }
  return out;
}

/** 中心移動平均による平滑化（NaN は無視） */
export function smooth(arr, win = 5) {
  const h = Math.floor(win / 2); const n = arr.length; const out = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - h); k <= Math.min(n - 1, i + h); k++) if (Number.isFinite(arr[k])) { s += arr[k]; c++; }
    out[i] = c && Number.isFinite(arr[i]) ? s / c : NaN;
  }
  return out;
}

export const clean = (arr, win = 5) => smooth(interpolate(arr), win);

/** 中央差分による微分（単位/秒） */
export function derivative(arr, fps) {
  const n = arr.length; const out = new Array(n).fill(NaN);
  for (let i = 1; i < n - 1; i++) {
    if (Number.isFinite(arr[i + 1]) && Number.isFinite(arr[i - 1])) out[i] = ((arr[i + 1] - arr[i - 1]) * fps) / 2;
  }
  return out;
}

/** 局所極大の検出。minDist: ピーク間の最小フレーム数, prominence: 周辺最小値からの高さ */
export function findPeaks(arr, { minDist = 5, prominence = 0, minHeight = -Infinity } = {}) {
  const n = arr.length; const cand = [];
  for (let i = 1; i < n - 1; i++) {
    const v = arr[i]; if (!Number.isFinite(v) || v < minHeight) continue;
    const l = arr[i - 1], r = arr[i + 1];
    if (Number.isFinite(l) && Number.isFinite(r) && v >= l && v > r) cand.push(i);
  }
  // プロミネンス計算（左右 minDist*3 の範囲の最小値との差）
  const w = Math.max(minDist * 3, 10);
  const withProm = cand.map((i) => {
    let lmin = Infinity, rmin = Infinity;
    for (let k = Math.max(0, i - w); k < i; k++) if (Number.isFinite(arr[k])) lmin = Math.min(lmin, arr[k]);
    for (let k = i + 1; k <= Math.min(n - 1, i + w); k++) if (Number.isFinite(arr[k])) rmin = Math.min(rmin, arr[k]);
    const base = Math.max(Number.isFinite(lmin) ? lmin : -Infinity, Number.isFinite(rmin) ? rmin : -Infinity);
    return { i, prom: arr[i] - base };
  }).filter((p) => p.prom >= prominence);
  // 高い順に採用し、近すぎるものを除外
  withProm.sort((a, b) => arr[b.i] - arr[a.i]);
  const taken = [];
  for (const p of withProm) if (taken.every((t) => Math.abs(t - p.i) >= minDist)) taken.push(p.i);
  return taken.sort((a, b) => a - b);
}

export const round = (v, d = 1) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : NaN);
export const fmt = (v, d = 1, unit = '') => (Number.isFinite(v) ? `${round(v, d).toFixed(d)}${unit}` : '—');
