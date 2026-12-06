// 3D 関節角度（MediaPipe worldLandmarks: メートル単位・骨盤中心原点・y 下向き）
import { smooth, interpolate, mean, min, max, percentile } from './signal.js';

const RAD = 180 / Math.PI;
const v = (p) => [p.x, p.y, p.z];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const n = norm(a); return n ? mul(a, 1 / n) : [0, 0, 0]; };
const midp = (a, b) => mul(add(a, b), 0.5);
const ang = (a, b) => { const d = norm(a) * norm(b); return d ? Math.acos(Math.max(-1, Math.min(1, dot(a, b) / d))) * RAD : NaN; };
const orth = (a, n) => sub(a, mul(n, dot(a, n))); // n に直交する成分

/** 定義: key, 表示名, 左右の有無, 目安範囲 */
export const ANGLE_DEFS = [
  { key: 'trunkFlex', label: '体幹 前傾(+)/後傾(−)', sided: false, band: [-5, 10] },
  { key: 'trunkLat', label: '体幹 側屈（+ = 左）', sided: false, band: [-5, 5] },
  { key: 'trunkRot', label: '体幹 回旋（肩−骨盤間, + = 左回旋）', sided: false },
  { key: 'pelvisObl', label: '骨盤 側方傾斜（+ = 左が高い）', sided: false, band: [-5, 5] },
  { key: 'shoulderFlex', label: '肩関節 屈曲(+)/伸展(−)', sided: true },
  { key: 'shoulderAbd', label: '肩関節 外転', sided: true },
  { key: 'elbowFlex', label: '肘関節 屈曲', sided: true },
  { key: 'hipFlex', label: '股関節 屈曲(+)/伸展(−)', sided: true },
  { key: 'hipAbd', label: '股関節 外転(+)/内転(−)', sided: true },
  { key: 'kneeFlex', label: '膝関節 屈曲', sided: true },
  { key: 'ankleDF', label: '足関節 背屈(+)/底屈(−)', sided: true },
];

const IDX = {
  L: { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27, he: 29, to: 31 },
  R: { sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28, he: 30, to: 32 },
};

/** 全フレームの 3D 関節角度系列を計算 */
export function computeAngles3D(frames, fps) {
  const n = frames.length;
  // 前方向の符号を全体で決める（鼻が耳より前）
  const out = {};
  for (const d of ANGLE_DEFS) {
    if (d.sided) { out[d.key + '_L'] = new Array(n).fill(NaN); out[d.key + '_R'] = new Array(n).fill(NaN); }
    else out[d.key] = new Array(n).fill(NaN);
  }
  for (let i = 0; i < n; i++) {
    const w = frames[i]?.world; const lm = frames[i]?.lm;
    if (!w || !lm) continue;
    const P = (k) => v(w[k]);
    const vis = (k) => (lm[k]?.visibility ?? 1) >= 0.3;
    const lh = P(23), rh = P(24), ls = P(11), rs = P(12);
    const hipM = midp(lh, rh), shM = midp(ls, rs);
    const up = unit(sub(shM, hipM));
    const vert = [0, -1, 0];
    let lat = unit(orth(sub(lh, rh), up)); // 被験者の左
    let fwd = unit(cross(up, lat));
    const earM = midp(P(7), P(8));
    if (dot(sub(P(0), earM), fwd) < 0) fwd = mul(fwd, -1);
    // 体幹（鉛直基準）
    const latG = unit(orth(sub(lh, rh), vert));
    const fwdG = unit(orth(fwd, vert));
    out.trunkFlex[i] = Math.atan2(dot(up, fwdG), dot(up, vert)) * RAD;
    out.trunkLat[i] = Math.atan2(dot(up, latG), dot(up, vert)) * RAD;
    // 骨盤傾斜（左が高いと正: y 下向きなので符号反転）
    const pel = sub(lh, rh);
    out.pelvisObl[i] = Math.atan2(-(pel[1]), Math.hypot(pel[0], pel[2])) * RAD;
    // 回旋: 水平面での肩線と骨盤線の角度
    // 回旋: 水平面での肩線の向き（骨盤基準）。左肩が後方 = 左回旋で正
    const shl = orth(sub(ls, rs), vert);
    out.trunkRot[i] = -Math.atan2(dot(shl, fwdG), dot(shl, latG)) * RAD;
    for (const s of ['L', 'R']) {
      const I = IDX[s];
      const sgnLat = s === 'L' ? 1 : -1;
      // 上肢（体幹座標系）
      if (vis(I.sh) && vis(I.el)) {
        const hum = unit(sub(P(I.el), P(I.sh)));
        const down = mul(up, -1);
        out['shoulderFlex_' + s][i] = Math.atan2(dot(hum, fwd), dot(hum, down)) * RAD;
        out['shoulderAbd_' + s][i] = Math.atan2(dot(hum, lat) * sgnLat, dot(hum, down)) * RAD;
        if (vis(I.wr)) out['elbowFlex_' + s][i] = 180 - ang(sub(P(I.sh), P(I.el)), sub(P(I.wr), P(I.el)));
      }
      if (vis(I.hip) && vis(I.kn)) {
        const th = unit(sub(P(I.kn), P(I.hip)));
        const down = mul(up, -1);
        out['hipFlex_' + s][i] = Math.atan2(dot(th, fwd), dot(th, down)) * RAD;
        out['hipAbd_' + s][i] = Math.atan2(dot(th, lat) * sgnLat, dot(th, down)) * RAD;
        if (vis(I.an)) {
          out['kneeFlex_' + s][i] = 180 - ang(sub(P(I.hip), P(I.kn)), sub(P(I.an), P(I.kn)));
          if (vis(I.he) && vis(I.to)) out['ankleDF_' + s][i] = 90 - ang(sub(P(I.kn), P(I.an)), sub(P(I.to), P(I.he)));
        }
      }
    }
  }
  const win = Math.max(3, Math.round(fps / 10) | 1);
  for (const k of Object.keys(out)) out[k] = smooth(interpolate(out[k], Math.round(fps * 0.4)), win);
  return out;
}

/** 各角度の要約（最大・最小・可動範囲・平均） */
export function summarizeAngles(angles) {
  const rows = [];
  for (const d of ANGLE_DEFS) {
    const keys = d.sided ? [['左', d.key + '_L'], ['右', d.key + '_R']] : [['', d.key]];
    for (const [side, k] of keys) {
      const a = angles[k]; if (!a) continue;
      const lo = percentile(a, 0.02), hi = percentile(a, 0.98);
      rows.push({ key: k, label: d.label + (side ? `（${side}）` : ''), max: hi, min: lo, rom: hi - lo, mean: mean(a) });
    }
  }
  return rows;
}

export { min, max };
