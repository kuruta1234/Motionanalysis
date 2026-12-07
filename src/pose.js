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

let initP = null, modelUsed = null;
/** quality: 'heavy'（高精度・推奨）| 'full'（標準・速い） */
export function initPose(quality = 'heavy') {
  const model = quality === 'full' ? 'pose_landmarker_full.task' : 'pose_landmarker_heavy.task';
  if (initP && modelUsed === model) return initP;
  modelUsed = model;
  initP = (initP || Promise.resolve()).catch(() => {}).then(async () => {
    if (landmarker) { landmarker.close(); landmarker = null; }
    const r = await create(PoseLandmarker, model, {
      numPoses: MAX_POSES, minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3, minTrackingConfidence: 0.4,
    });
    landmarker = r.inst; delegateUsed = r.delegate;
    return delegateUsed;
  });
  return initP;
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

// 範囲を切り出して拡大してから推定する（小さく映った人・介助者と近い人でも検出しやすくする）
const CROP = 512;
let cropCanvas = null;
/** box（正規化座標）の周辺を切り出して骨格を推定し、元の画像座標に戻す */
export function detectInRegion(source, tsMs, box, W, H, margin = 1.35, mask = null) {
  if (!cropCanvas) { cropCanvas = document.createElement('canvas'); cropCanvas.width = cropCanvas.height = CROP; }
  const cx = ((box.x0 + box.x1) / 2) * W, cy = ((box.y0 + box.y1) / 2) * H;
  const side = Math.max((box.x1 - box.x0) * W, (box.y1 - box.y0) * H, 48) * margin;
  const sx = cx - side / 2, sy = cy - side / 2;
  const ctx = cropCanvas.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, CROP, CROP);
  // 画面外にはみ出す部分は黒で埋める
  const ix0 = Math.max(0, sx), iy0 = Math.max(0, sy), ix1 = Math.min(W, sx + side), iy1 = Math.min(H, sy + side);
  if (ix1 - ix0 < 2 || iy1 - iy0 < 2) return [];
  const k = CROP / side;
  ctx.drawImage(source, ix0, iy0, ix1 - ix0, iy1 - iy0, (ix0 - sx) * k, (iy0 - sy) * k, (ix1 - ix0) * k, (iy1 - iy0) * k);
  // 指定範囲の外（隣にいる介助者など）を塗りつぶして、対象の人物だけが見えるようにする
  if (mask) {
    const mx0 = (mask.x0 * W - sx) * k, my0 = (mask.y0 * H - sy) * k, mx1 = (mask.x1 * W - sx) * k, my1 = (mask.y1 * H - sy) * k;
    ctx.fillStyle = '#7f7f7f';
    ctx.fillRect(0, 0, CROP, Math.max(0, my0)); ctx.fillRect(0, my1, CROP, CROP - my1);
    ctx.fillRect(0, my0, Math.max(0, mx0), my1 - my0); ctx.fillRect(mx1, my0, CROP - mx1, my1 - my0);
  }
  const r = landmarker.detectForVideo(cropCanvas, stamp('pose', tsMs));
  return (r?.landmarks || []).map((lm, j) => {
    const w = r.worldLandmarks?.[j];
    const p = {
      lm: lm.map((q) => ({ x: r4((sx + q.x * side) / W), y: r4((sy + q.y * side) / H), z: r4((q.z * side) / W), visibility: r4(q.visibility ?? 1) })),
      world: w ? w.map((q) => ({ x: r4(q.x), y: r4(q.y), z: r4(q.z) })) : null,
    };
    p.box = poseBox(p.lm);
    return p;
  }).filter((p) => p.box);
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
  // 頭部（鼻・目・耳・口）
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10],
];
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
export const LEFT = new Set([1, 2, 3, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31]);
export const RIGHT = new Set([4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]);
/** マーカーとして表示・修正できる点（頭部: 鼻・両目・両耳・口角、体幹・四肢） */
export const MARKER_POINTS = new Set([0, 2, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);
export const MARKER_NAMES = { 0: '鼻', 2: '左目', 5: '右目', 7: '左耳', 8: '右耳', 9: '口角（左）', 10: '口角（右）', 11: '左肩', 12: '右肩', 13: '左肘', 14: '右肘', 15: '左手首', 16: '右手首', 23: '左股関節', 24: '右股関節', 25: '左膝', 26: '右膝', 27: '左足首', 28: '右足首', 29: '左踵', 30: '右踵', 31: '左つま先', 32: '右つま先' };
/** 左右の対応（左右入れ替え用） */
export const LR_PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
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
    ctx.lineWidth = (a <= 10 && b <= 10 ? 2 : 4) * scale;
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(q.x * w, q.y * h); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  lm.forEach((p, i) => {
    if (!MARKER_POINTS.has(i)) return;
    if (p.visibility < 0.3) return;
    ctx.fillStyle = color || (LEFT.has(i) ? COLOR_L : RIGHT.has(i) ? COLOR_R : '#f8fafc');
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath(); ctx.arc(p.x * w, p.y * h, (i <= 10 ? 3.2 : 4.5) * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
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
