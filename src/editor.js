// マーカー（骨格の推定点）の手動修正
// 修正はキーフレームとして保持し、元の推定結果（rawFrames）に重ねて適用する。
// 指定した反映範囲の中では前後のフレームにもなめらかに補間して反映する。
import { LR_PAIRS } from './pose.js';

/** 左右の点を入れ替えた配列 */
export function swapLR(pts) {
  if (!pts) return pts;
  const out = pts.slice();
  for (const [a, b] of LR_PAIRS) { out[a] = pts[b]; out[b] = pts[a]; }
  return out;
}

/** フレーム j におけるある点の補正量 */
export function deltaAt(keys, j) {
  if (!keys || !keys.length) return null;
  let prev = null, next = null;
  for (const k of keys) {
    if (k.i === j) return { dx: k.dx, dy: k.dy, exact: true };
    if (k.i < j && (!prev || k.i > prev.i)) prev = k;
    if (k.i > j && (!next || k.i < next.i)) next = k;
  }
  if (prev && next && next.i - prev.i <= prev.span + next.span) {
    const t = (j - prev.i) / (next.i - prev.i);
    return { dx: prev.dx + (next.dx - prev.dx) * t, dy: prev.dy + (next.dy - prev.dy) * t };
  }
  let best = null, bw = 0;
  for (const k of [prev, next]) {
    if (!k) continue;
    const w = 1 - Math.abs(j - k.i) / (k.span + 1);
    if (w > bw) { bw = w; best = k; }
  }
  return best ? { dx: best.dx * bw, dy: best.dy * bw } : null;
}

/** 画像上の 1 画素が world 座標で何 m か（体幹長の比から推定） */
function worldPerPx(lm, world, W, H) {
  const m2 = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });
  const s2 = m2(lm[11], lm[12]), h2 = m2(lm[23], lm[24]);
  const s3 = m2(world[11], world[12]), h3 = m2(world[23], world[24]);
  const px = Math.hypot((s2.x - h2.x) * W, (s2.y - h2.y) * H);
  const m = Math.hypot(s3.x - h3.x, s3.y - h3.y, s3.z - h3.z);
  return px > 1 ? m / px : 0;
}

/** 元のフレーム j（左右入れ替えのみ反映、手動修正前） */
export function baseFrame(c, j) {
  const f = c.rawFrames[j];
  if (!f?.lm || !c.swaps?.includes(j)) return f;
  return { ...f, lm: swapLR(f.lm), world: swapLR(f.world) };
}

/** 修正を適用して c.frames を作り直す */
export function applyEdits(c) {
  const keysOf = Object.entries(c.edits || {}).filter(([, v]) => v.length).map(([k, v]) => [+k, v]);
  c.frames = c.rawFrames.map((f, j) => {
    const b = baseFrame(c, j);
    if (!b?.lm || !keysOf.length) return b;
    let lm = null, world = null, ratio = null;
    for (const [k, keys] of keysOf) {
      const d = deltaAt(keys, j); if (!d) continue;
      if (!lm) { lm = b.lm.map((p) => ({ ...p })); world = b.world ? b.world.map((p) => ({ ...p })) : null; ratio = world ? worldPerPx(b.lm, b.world, c.W, c.H) : 0; }
      lm[k].x += d.dx; lm[k].y += d.dy;
      if (d.exact) lm[k].visibility = Math.max(lm[k].visibility ?? 0, 0.95);
      if (world && ratio) { world[k].x += d.dx * c.W * ratio; world[k].y += d.dy * c.H * ratio; }
    }
    return lm ? { ...b, lm, world } : b;
  });
}

/** 修正（キーフレーム）を追加・更新 */
export function setKey(c, k, i, pos, span) {
  const b = baseFrame(c, i); if (!b?.lm) return;
  const keys = (c.edits[k] = c.edits[k] || []);
  const key = { i, dx: pos.x - b.lm[k].x, dy: pos.y - b.lm[k].y, span };
  const at = keys.findIndex((x) => x.i === i);
  if (at >= 0) keys[at] = key; else keys.push(key);
}

/** 修正件数 */
export function editStats(c) {
  const keys = Object.values(c.edits || {}).flat();
  return { points: keys.length, frames: new Set(keys.map((k) => k.i)).size, swaps: (c.swaps || []).length };
}

/** 範囲内のフレームの左右を入れ替え（もう一度押すと元に戻る） */
export function toggleSwap(c, i, span) {
  const s = new Set(c.swaps || []);
  for (let j = Math.max(0, i - span); j <= Math.min(c.rawFrames.length - 1, i + span); j++) if (c.rawFrames[j]?.lm) (s.has(j) ? s.delete(j) : s.add(j));
  c.swaps = [...s].sort((a, b) => a - b);
}
