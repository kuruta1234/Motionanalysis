// MediaPipe Pose / Hand Landmarker（端末内で推論。動画は外部へ送信しない）
import { FilesetResolver, PoseLandmarker, HandLandmarker } from '../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs';

const MAX_POSES = 4;
let fileset = null;
let landmarker = null;
let hands = null;
let delegateUsed = null;
// 各推論器のタイムスタンプ（単調増加が必要）
const clock = { pose: { last: 0, offset: 0 }, hand: { last: 0, offset: 0 } };

/** 新しい動画（または区間）の解析開始時に呼ぶ */
export function beginSequence(firstMs) {
  for (const c of Object.values(clock)) c.offset = c.last + 1000 - firstMs;
}
function stamp(kind, tsMs) {
  const c = clock[kind];
  const ts = Math.max(Math.round(tsMs + c.offset), c.last + 1);
  c.last = ts;
  return ts;
}

async function getFileset() {
  if (!fileset) fileset = await FilesetResolver.forVisionTasks(new URL('../node_modules/@mediapipe/tasks-vision/wasm', import.meta.url).href);
  return fileset;
}

async function create(factory, model, opts) {
  const fs = await getFileset();
  let lastErr;
  for (const delegate of ['GPU', 'CPU']) {
    try {
      const inst = await factory.createFromOptions(fs, {
        baseOptions: { modelAssetPath: new URL(`../assets/models/${model}`, import.meta.url).href, delegate },
        runningMode: 'VIDEO',
        ...opts,
      });
      return { inst, delegate };
    } catch (e) { lastErr = e; console.warn(`${model} (${delegate}) init failed`, e); }
  }
  throw lastErr;
}

export async function initPose() {
  if (landmarker) return delegateUsed;
  const r = await create(PoseLandmarker, 'pose_landmarker_full.task', {
    numPoses: MAX_POSES, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  landmarker = r.inst; delegateUsed = r.delegate;
  return delegateUsed;
}

export async function initHands() {
  if (hands) return;
  const r = await create(HandLandmarker, 'hand_landmarker.task', {
    numHands: 2, minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  hands = r.inst;
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** フレーム内の全人物の骨格（最大 4 人）。[{ lm, world, box }] */
export function detectAll(source, tsMs) {
  const r = landmarker.detectForVideo(source, stamp('pose', tsMs));
  return (r?.landmarks || []).map((lm, k) => {
    const w = r.worldLandmarks?.[k];
    const p = {
      lm: lm.map((q) => ({ x: r4(q.x), y: r4(q.y), z: r4(q.z), visibility: r4(q.visibility ?? 1) })),
      world: w ? w.map((q) => ({ x: r4(q.x), y: r4(q.y), z: r4(q.z) })) : null,
    };
    p.box = poseBox(p.lm);
    return p;
  });
}

/** 両手の 21 点（画像正規化座標・3D）。[{ lm, world, label('L'|'R'), score }] */
export function detectHands(source, tsMs) {
  if (!hands) return [];
  const r = hands.detectForVideo(source, stamp('hand', tsMs));
  return (r?.landmarks || []).map((lm, k) => {
    const cat = (r.handedness || r.handednesses)?.[k]?.[0];
    return {
      lm: lm.map((q) => ({ x: r4(q.x), y: r4(q.y), z: r4(q.z) })),
      world: r.worldLandmarks?.[k]?.map((q) => ({ x: r4(q.x), y: r4(q.y), z: r4(q.z) })) || null,
      label: cat?.categoryName === 'Left' ? 'L' : 'R',
      score: cat?.score ?? 0,
    };
  });
}

/** 可視ランドマークの外接矩形（正規化座標） */
export function poseBox(lm) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0, n = 0;
  for (const p of lm) {
    if ((p.visibility ?? 1) < 0.4) continue;
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); n++;
  }
  if (!n) return null;
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

export const CONNECTIONS = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
  [0, 7], [0, 8],
];
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
const LEFT = new Set([7, 11, 13, 15, 23, 25, 27, 29, 31]);
const RIGHT = new Set([8, 12, 14, 16, 24, 26, 28, 30, 32]);
export const COLOR_L = '#2563eb';
export const COLOR_R = '#e8590c';

/** 骨格の描画 */
export function drawSkeleton(ctx, lm, w, h, { scale = 1, color = null, alpha = 0.9 } = {}) {
  if (!lm) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (const [a, b] of CONNECTIONS) {
    const p = lm[a], q = lm[b];
    if (!p || !q || p.visibility < 0.3 || q.visibility < 0.3) continue;
    ctx.strokeStyle = color || (LEFT.has(a) && LEFT.has(b) ? COLOR_L : RIGHT.has(a) && RIGHT.has(b) ? COLOR_R : '#f8fafc');
    ctx.lineWidth = 4 * scale;
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(q.x * w, q.y * h); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  lm.forEach((p, i) => {
    if ((i > 0 && i < 7) || (i > 8 && i < 11) || (i >= 17 && i <= 22)) return;
    if (p.visibility < 0.3) return;
    ctx.fillStyle = color || (LEFT.has(i) ? COLOR_L : RIGHT.has(i) ? COLOR_R : '#f8fafc');
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 4.5 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
  ctx.restore();
}

/** 手指の描画 */
export function drawHand(ctx, hand, w, h, { scale = 1 } = {}) {
  if (!hand?.lm) return;
  const col = hand.side === 'L' || (!hand.side && hand.label === 'L') ? '#60a5fa' : '#fb923c';
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = col; ctx.lineWidth = 2.2 * scale;
  for (const [a, b] of HAND_CONNECTIONS) {
    const p = hand.lm[a], q = hand.lm[b];
    ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(q.x * w, q.y * h); ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (const p of hand.lm) { ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 2.3 * scale, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
