// MediaPipe Pose Landmarker（端末内で推論。動画は外部へ送信しない）
import { FilesetResolver, PoseLandmarker } from '../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs';

let landmarker = null;
let lastTs = 0;
let seqOffset = 0;

/** 新しい動画の解析開始時に呼ぶ（タイムスタンプを単調増加に保つ） */
export function beginSequence(firstMs) {
  seqOffset = lastTs + 1000 - firstMs;
}
let delegateUsed = null;

export async function initPose() {
  if (landmarker) return delegateUsed;
  const wasmBase = new URL('../node_modules/@mediapipe/tasks-vision/wasm', import.meta.url).href;
  const modelUrl = new URL('../assets/models/pose_landmarker_full.task', import.meta.url).href;
  const fileset = await FilesetResolver.forVisionTasks(wasmBase);
  let lastErr;
  for (const delegate of ['GPU', 'CPU']) {
    try {
      landmarker = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: modelUrl, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      delegateUsed = delegate;
      return delegate;
    } catch (e) {
      lastErr = e;
      console.warn(`PoseLandmarker (${delegate}) init failed`, e);
    }
  }
  throw lastErr;
}

/** 動画の現在フレームから 33 点のランドマークを推定（lm: 画像正規化座標, world: 3D メートル座標） */
export function detect(source, tsMs) {
  const ts = Math.max(Math.round(tsMs + seqOffset), lastTs + 1);
  lastTs = ts;
  const r = landmarker.detectForVideo(source, ts);
  const lm = r?.landmarks?.[0];
  if (!lm) return null;
  const w = r.worldLandmarks?.[0];
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  return {
    lm: lm.map((p) => ({ x: r4(p.x), y: r4(p.y), z: r4(p.z), visibility: r4(p.visibility ?? 1) })),
    world: w ? w.map((p) => ({ x: r4(p.x), y: r4(p.y), z: r4(p.z) })) : null,
  };
}

export const CONNECTIONS = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
  [0, 7], [0, 8],
];
const LEFT = new Set([7, 11, 13, 15, 23, 25, 27, 29, 31]);
const RIGHT = new Set([8, 12, 14, 16, 24, 26, 28, 30, 32]);
export const COLOR_L = '#2563eb';
export const COLOR_R = '#e8590c';

/** 骨格の描画 */
export function drawSkeleton(ctx, lm, w, h, { scale = 1 } = {}) {
  if (!lm) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (const [a, b] of CONNECTIONS) {
    const p = lm[a], q = lm[b];
    if (!p || !q || p.visibility < 0.3 || q.visibility < 0.3) continue;
    ctx.strokeStyle = LEFT.has(a) && LEFT.has(b) ? COLOR_L : RIGHT.has(a) && RIGHT.has(b) ? COLOR_R : '#f8fafc';
    ctx.lineWidth = 4 * scale;
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(q.x * w, q.y * h); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  lm.forEach((p, i) => {
    if (i > 0 && i < 7) return;
    if (i > 8 && i < 11) return;
    if (i >= 17 && i <= 22) return;
    if (p.visibility < 0.3) return;
    ctx.fillStyle = LEFT.has(i) ? COLOR_L : RIGHT.has(i) ? COLOR_R : '#f8fafc';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 4.5 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
  ctx.restore();
}
