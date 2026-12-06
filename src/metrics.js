// 動作課題ごとの計測・問題点抽出
import { analyzeDesk, analyzeHand } from './handmetrics.js';
import {
  LM, SIDE, RAD, sub, mid, dist, angleBetween, jointAngle, mean, max, min, std, median, percentile,
  argmax, argmin, symmetryIndex, interpolate, smooth, derivative, findPeaks, fmt,
} from './signal.js';

export const MODES = {
  gait_sagittal: { label: '歩行（側方から撮影）', hint: '患者の真横（矢状面）から、全身と足部が映るように撮影。数歩以上（できれば3〜4周期）歩行してください。' },
  gait_frontal: { label: '歩行（正面/後方から撮影）', hint: '進行方向の正面または真後ろから全身を撮影。カメラに向かって（または離れて）まっすぐ歩行してください。' },
  sts: { label: '起立・着座（側方から撮影）', hint: '椅子に座った状態から開始し、真横から撮影。5回立ち上がりテスト（腕組み）を推奨。' },
  balance: { label: '片脚立位（正面から撮影）', hint: '正面から全身を撮影。片脚立位を保持してください（左右とも行うと左右比較ができます）。' },
  squat: { label: 'スクワット（正面から撮影）', hint: '正面から全身を撮影。足を肩幅に開き、3〜5回スクワットを行ってください。' },
  upper: { label: '上肢挙上（正面/側方から撮影）', hint: '正面（外転）または側方（屈曲）から上半身全体を撮影。両上肢をゆっくり最大挙上してください。' },
  desk: { label: '机上での物品操作・リーチ', hint: '机・上半身・両手が映るよう、正面または斜め前方から撮影。物品の移動（ブロック・コップ・ペグ等）やリーチ動作を数回行ってください。身長を入力すると cm 単位で表示します。' },
  hand: { label: '手指の細かい動き', hint: '手全体が画面いっぱいに映るよう近くから撮影（手のひらをカメラへ）。グー・パーの反復、母指と示指のタッピング（速く大きく10回以上）、母指と各指の対立を行ってください。' },
};

const VIS = 0.3; // 可視性の閾値
const SIDE_JA = { L: '左', R: '右' };

/** 姿勢推定結果を画素座標の平滑化済み系列に変換 */
export function prepare(frames, W, H, fps) {
  const n = frames.length;
  const win = Math.max(3, Math.round(fps / 10) | 1);
  const pts = [];
  for (let k = 0; k < 33; k++) {
    const xs = new Array(n).fill(NaN); const ys = new Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      const l = frames[i]?.lm?.[k];
      if (l && (l.visibility ?? 1) >= VIS) { xs[i] = l.x * W; ys[i] = l.y * H; }
    }
    const sx = smooth(interpolate(xs, Math.round(fps * 0.5)), win);
    const sy = smooth(interpolate(ys, Math.round(fps * 0.5)), win);
    pts.push(sx.map((x, i) => (Number.isFinite(x) && Number.isFinite(sy[i]) ? { x, y: sy[i] } : null)));
  }
  const t = frames.map((f) => f.t);
  const detected = frames.filter((f) => f?.lm).length;
  const P = (k, i) => pts[k][i];
  const ok = (...ps) => ps.every(Boolean);
  // 脚長（股関節〜足関節）: 正規化に使用
  const legLens = [];
  for (let i = 0; i < n; i++) for (const s of ['L', 'R']) {
    const h = P(SIDE[s].hip, i), kn = P(SIDE[s].knee, i), a = P(SIDE[s].ankle, i);
    if (ok(h, kn, a)) legLens.push(dist(h, kn) + dist(kn, a));
  }
  const legLen = percentile(legLens, 0.75) || H * 0.4;
  return { n, t, fps, W, H, pts, P, ok, legLen, detectedRatio: n ? detected / n : 0 };
}

/** 撮影方向（正面/側方）の推定 */
export function detectView(D) {
  const ratios = [];
  for (let i = 0; i < D.n; i++) {
    const ls = D.P(LM.L_SHOULDER, i), rs = D.P(LM.R_SHOULDER, i), lh = D.P(LM.L_HIP, i), rh = D.P(LM.R_HIP, i);
    if (D.ok(ls, rs, lh, rh)) ratios.push(Math.abs(ls.x - rs.x) / (dist(mid(ls, rs), mid(lh, rh)) || 1));
  }
  const r = median(ratios);
  return { view: r > 0.42 ? 'frontal' : 'sagittal', ratio: r };
}

/** 顔の向き（進行方向）: +1 = 画像右向き, -1 = 画像左向き */
function facingSeries(D) {
  const raw = new Array(D.n).fill(NaN);
  for (let i = 0; i < D.n; i++) {
    const nose = D.P(LM.NOSE, i), le = D.P(LM.L_EAR, i), re = D.P(LM.R_EAR, i);
    if (nose && (le || re)) {
      const ear = le && re ? mid(le, re) : le || re;
      raw[i] = Math.sign(nose.x - ear.x) || NaN;
    }
  }
  const sm = smooth(interpolate(raw, D.n), Math.max(5, Math.round(D.fps) | 1));
  return sm.map((v) => (v >= 0 ? 1 : -1));
}

const sev = (v, thresholds, higherIsWorse = true) => {
  // thresholds: [mild, moderate, severe]
  let s = 0;
  thresholds.forEach((th, i) => { if (higherIsWorse ? v >= th : v <= th) s = i + 1; });
  return s;
};

function metric(label, value, unit, normal, status, digits = 1, extra = {}) {
  return { label, value, display: fmt(value, digits, unit), unit, normal, status, ...extra };
}

const statusOf = (s) => (s >= 2 ? 'bad' : s === 1 ? 'warn' : 'ok');

// ─────────────────────────────────────────────── 歩行（矢状面）
function analyzeGaitSagittal(D, ctx) {
  const { n, fps, P, ok, legLen, t } = D;
  const facing = facingSeries(D);
  const hipMid = [], shMid = [];
  for (let i = 0; i < n; i++) {
    const lh = P(LM.L_HIP, i), rh = P(LM.R_HIP, i), ls = P(LM.L_SHOULDER, i), rs = P(LM.R_SHOULDER, i);
    hipMid.push(ok(lh, rh) ? mid(lh, rh) : lh || rh || null);
    shMid.push(ok(ls, rs) ? mid(ls, rs) : ls || rs || null);
  }
  const hx = hipMid.map((p) => (p ? p.x : NaN));
  const vx = smooth(derivative(hx, fps), Math.max(5, Math.round(fps / 2) | 1));
  const travel = max(hx) - min(hx);
  const overground = travel > legLen * 1.2;
  // 進行方向: 移動している場合は骨盤の移動方向、トレッドミル等は顔の向き
  const dir = vx.map((v, i) => (overground && Number.isFinite(v) && Math.abs(v) > legLen * 0.15 ? Math.sign(v) : facing[i]));
  const valid = vx.map((v) => !overground || (Number.isFinite(v) && Math.abs(v) > legLen * 0.3));

  // 体幹前傾角
  const trunk = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) if (hipMid[i] && shMid[i]) {
    const v = sub(shMid[i], hipMid[i]);
    trunk[i] = Math.atan2(dir[i] * v.x, -v.y) * RAD;
  }

  const sides = {};
  for (const s of ['L', 'R']) {
    const S = SIDE[s];
    const hip = new Array(n).fill(NaN), knee = new Array(n).fill(NaN), ankle = new Array(n).fill(NaN), arm = new Array(n).fill(NaN);
    const relHeel = new Array(n).fill(NaN), relToe = new Array(n).fill(NaN), heelMinusToeY = new Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      const h = P(S.hip, i), k = P(S.knee, i), a = P(S.ankle, i), he = P(S.heel, i), to = P(S.toe, i), sh = P(S.shoulder, i), el = P(S.elbow, i);
      const d = dir[i];
      if (ok(h, k)) {
        const thigh = Math.atan2(d * (k.x - h.x), k.y - h.y) * RAD; // 前方が正
        if (Number.isFinite(trunk[i])) hip[i] = thigh + trunk[i];
        if (a) {
          const shank = Math.atan2(d * (a.x - k.x), a.y - k.y) * RAD;
          knee[i] = thigh - shank; // 屈曲が正、過伸展が負
        }
      }
      if (ok(k, a, he, to)) ankle[i] = 90 - angleBetween(sub(k, a), sub(to, he)); // 背屈が正
      if (ok(sh, el) && hipMid[i] && shMid[i]) {
        const up = sub(shMid[i], hipMid[i]);
        const ua = sub(el, sh);
        const down = { x: -up.x, y: -up.y };
        arm[i] = angleBetween(ua, down) * (d * (el.x - sh.x) >= 0 ? 1 : -1); // 前方が正
      }
      if (hipMid[i]) {
        if (he) relHeel[i] = d * (he.x - hipMid[i].x);
        if (to) relToe[i] = d * (to.x - hipMid[i].x);
      }
      if (ok(he, to)) heelMinusToeY[i] = (he.y - to.y) / legLen; // 正: 踵が低い
    }
    const minDist = Math.round(fps * 0.45);
    const prom = legLen * 0.15;
    const hsRaw = findPeaks(relHeel, { minDist, prominence: prom });
    const toRaw = findPeaks(relToe.map((v) => -v), { minDist, prominence: prom });
    const hs = hsRaw.filter((i) => valid[i]);
    const to = toRaw.filter((i) => valid[i]);
    sides[s] = { hip, knee, ankle, arm, relHeel, hs, to, heelMinusToeY };
  }

  // 歩行周期の構成
  const cycles = { L: [], R: [] };
  for (const s of ['L', 'R']) {
    const { hs, to } = sides[s];
    for (let c = 0; c < hs.length - 1; c++) {
      const a = hs[c], b = hs[c + 1];
      const dur = (b - a) / fps;
      if (dur < 0.6 || dur > 2.5) continue;
      let ok2 = true; for (let i = a; i <= b; i++) if (!valid[i]) { ok2 = false; break; }
      if (!ok2) continue;
      const toe = to.find((i) => i > a && i < b);
      if (toe === undefined) continue;
      cycles[s].push({ hs: a, to: toe, next: b, stride: dur, stancePct: ((toe - a) / (b - a)) * 100 });
    }
  }

  // 各周期の関節角度ピーク
  const perSide = {};
  for (const s of ['L', 'R']) {
    const sd = sides[s]; const cs = cycles[s];
    const take = (fn) => cs.map(fn).filter(Number.isFinite);
    const swingKneeMax = take((c) => max(sd.knee.slice(c.to, c.next + 1)));
    const stanceKneeMin = take((c) => min(sd.knee.slice(c.hs, c.to + 1)));
    const midStanceKnee = take((c) => { const a = c.hs + Math.round((c.to - c.hs) * 0.3), b = c.hs + Math.round((c.to - c.hs) * 0.7); return mean(sd.knee.slice(a, b + 1)); });
    const hipExtMax = take((c) => -min(sd.hip.slice(c.hs, c.next + 1)));
    const hipFlexMax = take((c) => max(sd.hip.slice(c.hs, c.next + 1)));
    const swingDF = take((c) => { const a = c.to + Math.round((c.next - c.to) * 0.4), b = c.next - 1; return b > a ? mean(sd.ankle.slice(a, b + 1)) : NaN; });
    const hsDF = take((c) => sd.ankle[c.hs]);
    const heelFirst = take((c) => sd.heelMinusToeY[c.hs]);
    const armROM = take((c) => max(sd.arm.slice(c.hs, c.next + 1)) - min(sd.arm.slice(c.hs, c.next + 1)));
    // 歩幅（踵間距離 / 脚長）
    const other = s === 'L' ? 'R' : 'L';
    const stepLen = sd.hs.filter((i) => valid[i]).map((i) => {
      const he = P(SIDE[s].heel, i), ho = P(SIDE[other].heel, i);
      return he && ho ? (dir[i] * (he.x - ho.x)) / legLen : NaN;
    }).filter((v) => Number.isFinite(v) && v > 0.1);
    perSide[s] = {
      nCycles: cs.length,
      stride: median(cs.map((c) => c.stride)),
      stancePct: median(cs.map((c) => c.stancePct)),
      swingKneeMax: median(swingKneeMax), stanceKneeMin: median(stanceKneeMin), midStanceKnee: median(midStanceKnee),
      hipExtMax: median(hipExtMax), hipFlexMax: median(hipFlexMax),
      swingDF: median(swingDF), hsDF: median(hsDF), heelFirst: median(heelFirst),
      armROM: median(armROM), stepLen: median(stepLen),
      worstFrame: {},
    };
    // 代表フレーム（スナップショット用）
    const c0 = cs[Math.floor(cs.length / 2)];
    if (c0) {
      perSide[s].worstFrame.swing = c0.to + argmax(sd.knee.slice(c0.to, c0.next + 1));
      perSide[s].worstFrame.stance = c0.hs + argmin(sd.hip.slice(c0.hs, c0.next + 1));
      perSide[s].worstFrame.hs = c0.hs;
      perSide[s].worstFrame.midSwing = c0.to + Math.round((c0.next - c0.to) * 0.6);
      perSide[s].worstFrame.midStance = c0.hs + Math.round((c0.to - c0.hs) * 0.5);
    }
  }

  // ケイデンス（両側の踵接地の時系列から）
  const allHsEvents = [...sides.L.hs.map((i) => ({ i, s: 'L' })), ...sides.R.hs.map((i) => ({ i, s: 'R' }))].filter((e) => valid[e.i]).sort((a, b) => a.i - b.i);
  const stepTimes = [];
  for (let k = 1; k < allHsEvents.length; k++) {
    const a = allHsEvents[k - 1], b = allHsEvents[k];
    const dt = (b.i - a.i) / fps;
    if (a.s !== b.s && dt > 0.25 && dt < 1.3) stepTimes.push({ dt, side: b.s });
  }
  const stepTime = median(stepTimes.map((x) => x.dt));
  const cadence = Number.isFinite(stepTime) ? 60 / stepTime : (Number.isFinite(perSide.L.stride) ? 120 / perSide.L.stride : NaN);
  const stepTimeL = median(stepTimes.filter((x) => x.side === 'L').map((x) => x.dt));
  const stepTimeR = median(stepTimes.filter((x) => x.side === 'R').map((x) => x.dt));

  // 歩行速度（身長入力時のみ推定）
  let speed = NaN;
  if (overground && ctx.heightCm > 0) {
    const mPerPx = (ctx.heightCm / 100) * 0.49 / legLen;
    speed = median(vx.filter((v, i) => valid[i]).map(Math.abs)) * mPerPx;
  }

  const findings = [];
  const metrics = [];
  const L = perSide.L, R = perSide.R;
  const nCyc = L.nCycles + R.nCycles;

  const notes = [];
  if (nCyc < 2) notes.push('検出できた歩行周期が少ないため、時間・距離因子の信頼性は低くなります。3周期以上映るよう撮影してください。');
  if (!overground) notes.push('身体の水平移動が少ないため、トレッドミル歩行または足踏みとして解析しました。');

  // 歩行速度
  if (Number.isFinite(speed)) {
    const s = sev(speed, [1.0, 0.8, 0.4], false);
    metrics.push(metric('歩行速度（推定）', speed, ' m/s', '≥1.0 m/s', statusOf(s), 2));
    if (s) findings.push({ id: 'slow_speed', severity: s, value: `${fmt(speed, 2)} m/s`, evidence: `推定歩行速度 ${fmt(speed, 2)} m/s（基準 1.0 m/s 以上）` });
  }
  // ケイデンス
  if (Number.isFinite(cadence)) {
    const s = sev(cadence, [95, 85, 70], false);
    metrics.push(metric('ケイデンス', cadence, ' 歩/分', '100〜120 歩/分', statusOf(s), 0));
    if (s) findings.push({ id: 'low_cadence', severity: s, value: `${fmt(cadence, 0)} 歩/分`, evidence: `ケイデンス ${fmt(cadence, 0)} 歩/分（基準 100〜120）` });
  }
  // 歩幅
  const stepMin = min([L.stepLen, R.stepLen]);
  if (Number.isFinite(stepMin)) {
    metrics.push(metric('歩幅/脚長 左', L.stepLen, '', '0.75 以上', statusOf(sev(L.stepLen, [0.7, 0.55, 0.4], false)), 2));
    metrics.push(metric('歩幅/脚長 右', R.stepLen, '', '0.75 以上', statusOf(sev(R.stepLen, [0.7, 0.55, 0.4], false)), 2));
    const s = sev(stepMin, [0.7, 0.55, 0.4], false);
    if (s) findings.push({ id: 'short_step', severity: s, value: `左 ${fmt(L.stepLen, 2)} / 右 ${fmt(R.stepLen, 2)}`, evidence: `歩幅（脚長比）左 ${fmt(L.stepLen, 2)}・右 ${fmt(R.stepLen, 2)}（基準 0.75 以上）`, side: L.stepLen < R.stepLen ? 'L' : 'R', frame: (L.stepLen < R.stepLen ? L : R).worstFrame.hs });
    const si = symmetryIndex(L.stepLen, R.stepLen);
    metrics.push(metric('歩幅 対称性指数', si, ' %', '<10 %', statusOf(sev(si, [10, 20, 35])), 0));
    if (si >= 10) findings.push({ id: 'step_asym', severity: sev(si, [10, 20, 35]), value: `SI ${fmt(si, 0)}%`, evidence: `歩幅の左右差 SI=${fmt(si, 0)}%（左 ${fmt(L.stepLen, 2)}・右 ${fmt(R.stepLen, 2)}）。短い側: ${L.stepLen < R.stepLen ? '左' : '右'}`, side: L.stepLen < R.stepLen ? 'L' : 'R' });
  }
  // 立脚期割合
  if (Number.isFinite(L.stancePct) && Number.isFinite(R.stancePct)) {
    metrics.push(metric('立脚期 左', L.stancePct, ' %', '約60 %', statusOf(Math.abs(L.stancePct - 61) > 8 ? 1 : 0), 0));
    metrics.push(metric('立脚期 右', R.stancePct, ' %', '約60 %', statusOf(Math.abs(R.stancePct - 61) > 8 ? 1 : 0), 0));
    const diff = Math.abs(L.stancePct - R.stancePct);
    if (diff >= 4) {
      const shorter = L.stancePct < R.stancePct ? 'L' : 'R';
      findings.push({ id: 'stance_asym', severity: sev(diff, [4, 8, 12]), side: shorter, value: `左 ${fmt(L.stancePct, 0)}% / 右 ${fmt(R.stancePct, 0)}%`, evidence: `立脚期割合 左 ${fmt(L.stancePct, 0)}%・右 ${fmt(R.stancePct, 0)}%。${SIDE_JA[shorter]}の立脚期が短縮（荷重回避の可能性）` });
    }
  } else if (Number.isFinite(stepTimeL) && Number.isFinite(stepTimeR)) {
    const si = symmetryIndex(stepTimeL, stepTimeR);
    metrics.push(metric('ステップ時間 対称性', si, ' %', '<10 %', statusOf(sev(si, [10, 20, 35])), 0));
  }

  for (const s of ['L', 'R']) {
    const X = perSide[s]; const J = SIDE_JA[s];
    if (Number.isFinite(X.swingKneeMax)) {
      const sv = sev(X.swingKneeMax, [50, 40, 30], false);
      metrics.push(metric(`遊脚期 最大膝屈曲 ${J}`, X.swingKneeMax, '°', '55〜65°', statusOf(sv), 0));
      if (sv) findings.push({ id: 'stiff_knee', side: s, severity: sv, value: `${fmt(X.swingKneeMax, 0)}°`, evidence: `${J}遊脚期の最大膝屈曲 ${fmt(X.swingKneeMax, 0)}°（基準 55〜65°）`, frame: X.worstFrame.swing });
    }
    if (Number.isFinite(X.stanceKneeMin)) {
      if (X.stanceKneeMin <= -5) {
        const sv = sev(-X.stanceKneeMin, [5, 10, 15]);
        findings.push({ id: 'knee_hyperext', side: s, severity: sv, value: `${fmt(X.stanceKneeMin, 0)}°`, evidence: `${J}立脚期に膝過伸展 ${fmt(-X.stanceKneeMin, 0)}°`, frame: X.worstFrame.midStance });
      }
      metrics.push(metric(`立脚期 最小膝屈曲 ${J}`, X.stanceKneeMin, '°', '0〜5°', statusOf(X.stanceKneeMin <= -5 ? 2 : X.stanceKneeMin >= 15 ? 1 : 0), 0));
      if (X.stanceKneeMin >= 12) {
        findings.push({ id: 'knee_flexed_stance', side: s, severity: sev(X.stanceKneeMin, [12, 20, 30]), value: `${fmt(X.stanceKneeMin, 0)}°`, evidence: `${J}立脚期を通して膝が伸展しきらない（最小屈曲 ${fmt(X.stanceKneeMin, 0)}°）`, frame: X.worstFrame.midStance });
      }
    }
    if (Number.isFinite(X.hipExtMax)) {
      const sv = sev(X.hipExtMax, [5, 0, -5], false);
      metrics.push(metric(`立脚後期 股関節伸展 ${J}`, X.hipExtMax, '°', '10〜20°', statusOf(sv), 0));
      if (sv) findings.push({ id: 'hip_ext_deficit', side: s, severity: sv, value: `${fmt(X.hipExtMax, 0)}°`, evidence: `${J}立脚後期の股関節最大伸展 ${fmt(X.hipExtMax, 0)}°（基準 10〜20°）`, frame: X.worstFrame.stance });
    }
    if (Number.isFinite(X.swingDF)) {
      const sv = sev(X.swingDF, [-8, -13, -20], false);
      metrics.push(metric(`遊脚後半 足関節背屈 ${J}`, X.swingDF, '°', '0°前後', statusOf(sv), 0));
      if (sv) findings.push({ id: 'drop_foot', side: s, severity: sv, value: `${fmt(X.swingDF, 0)}°`, evidence: `${J}遊脚後半の足関節角度 ${fmt(X.swingDF, 0)}°（底屈位。基準 0°前後）`, frame: X.worstFrame.midSwing });
    }
    if (Number.isFinite(X.heelFirst)) {
      const heelContact = X.heelFirst > -0.01;
      metrics.push(metric(`初期接地 ${J}`, X.heelFirst * 100, '', '踵から接地', heelContact ? 'ok' : 'warn', 0, { display: heelContact ? '踵接地' : '前足部/足底接地' }));
      if (!heelContact) findings.push({ id: 'forefoot_contact', side: s, severity: X.heelFirst < -0.05 ? 2 : 1, value: '前足部/足底接地', evidence: `${J}初期接地時に踵が足尖より高い（ヒールロッカー消失）`, frame: X.worstFrame.hs });
    }
    if (Number.isFinite(X.armROM)) metrics.push(metric(`腕振り幅 ${J}`, X.armROM, '°', '20〜40°', statusOf(X.armROM < 12 ? 1 : 0), 0));
  }
  const armSI = symmetryIndex(L.armROM, R.armROM);
  if (Number.isFinite(L.armROM) && Number.isFinite(R.armROM)) {
    if (L.armROM < 12 && R.armROM < 12) findings.push({ id: 'reduced_arm_swing', severity: 1, value: `左 ${fmt(L.armROM, 0)}° / 右 ${fmt(R.armROM, 0)}°`, evidence: `両側の腕振りが小さい（左 ${fmt(L.armROM, 0)}°・右 ${fmt(R.armROM, 0)}°）` });
    else if (armSI > 50) { const sm = L.armROM < R.armROM ? 'L' : 'R'; findings.push({ id: 'arm_swing_asym', side: sm, severity: 1, value: `SI ${fmt(armSI, 0)}%`, evidence: `腕振りの左右差（左 ${fmt(L.armROM, 0)}°・右 ${fmt(R.armROM, 0)}°）。${SIDE_JA[sm]}が小さい` }); }
  }
  const trunkMean = mean(trunk.filter((v, i) => valid[i]));
  if (Number.isFinite(trunkMean)) {
    const sv = sev(trunkMean, [10, 15, 25]);
    metrics.push(metric('体幹前傾（平均）', trunkMean, '°', '0〜8°', statusOf(sv), 0));
    if (sv) findings.push({ id: 'trunk_forward_lean', severity: sv, value: `${fmt(trunkMean, 0)}°`, evidence: `歩行中の体幹前傾 平均 ${fmt(trunkMean, 0)}°（基準 8°以内）`, frame: argmax(trunk) });
    if (trunkMean <= -6) findings.push({ id: 'trunk_backward_lean', severity: trunkMean <= -10 ? 2 : 1, value: `${fmt(-trunkMean, 0)}°`, evidence: `体幹が後傾 平均 ${fmt(-trunkMean, 0)}°`, frame: argmin(trunk) });
  }
  if (Number.isFinite(cadence)) metrics.unshift(metric('解析できた歩行周期', nCyc, ' 周期', '3周期以上', nCyc >= 3 ? 'ok' : 'warn', 0));

  const series = [
    { title: '膝関節屈曲角度', unit: '°', lines: [{ label: '左', data: sides.L.knee }, { label: '右', data: sides.R.knee }], events: { L: sides.L.hs, R: sides.R.hs } },
    { title: '股関節屈曲(+)/伸展(−)角度', unit: '°', lines: [{ label: '左', data: sides.L.hip }, { label: '右', data: sides.R.hip }], events: { L: sides.L.hs, R: sides.R.hs } },
    { title: '足関節背屈(+)/底屈(−)角度', unit: '°', lines: [{ label: '左', data: sides.L.ankle }, { label: '右', data: sides.R.ankle }] },
    { title: '体幹前傾角度', unit: '°', lines: [{ label: '体幹', data: trunk }], band: [0, 8] },
  ];
  return { metrics, findings, series, notes, extras: { perSide, cadence, speed, overground } };
}

// ─────────────────────────────────────────────── 前額面共通
function frontalBasics(D) {
  const { n, P, ok } = D;
  const r = { obliq: [], trunkLean: [], fppa: { L: [], R: [] }, ankleSep: [], hipW: [], hipMid: [], ankleY: { L: [], R: [] }, shMid: [], lateralSign: [] };
  for (let i = 0; i < n; i++) {
    const lh = P(LM.L_HIP, i), rh = P(LM.R_HIP, i), ls = P(LM.L_SHOULDER, i), rs = P(LM.R_SHOULDER, i);
    const la = P(LM.L_ANKLE, i), ra = P(LM.R_ANKLE, i), lk = P(LM.L_KNEE, i), rk = P(LM.R_KNEE, i);
    let lat = NaN; // 被験者の左方向が画像 +x なら +1
    if (ok(lh, rh)) {
      lat = Math.sign(lh.x - rh.x) || 1;
      // 骨盤傾斜: 正 = 左側が高い（右骨盤の下制）
      r.obliq.push(Math.atan2(rh.y - lh.y, Math.abs(lh.x - rh.x)) * RAD);
      r.hipW.push(Math.abs(lh.x - rh.x));
      r.hipMid.push(mid(lh, rh));
    } else { r.obliq.push(NaN); r.hipW.push(NaN); r.hipMid.push(null); }
    r.lateralSign.push(lat);
    if (ok(lh, rh, ls, rs)) {
      const v = sub(mid(ls, rs), mid(lh, rh));
      // 体幹側屈: 正 = 被験者の左へ傾斜
      r.trunkLean.push(Math.atan2(lat * v.x, -v.y) * RAD);
      r.shMid.push(mid(ls, rs));
    } else { r.trunkLean.push(NaN); r.shMid.push(null); }
    for (const [s, h, k, a, oh] of [['L', lh, lk, la, rh], ['R', rh, rk, ra, lh]]) {
      if (ok(h, k, a, oh)) {
        const ang = 180 - jointAngle(h, k, a);
        // 膝が股関節-足関節線より内側（対側股関節方向）にあれば外反(+)
        const m = mid(h, a);
        const medial = Math.sign(oh.x - h.x);
        const sign = Math.sign((k.x - m.x) * medial) || 1;
        r.fppa[s].push(ang * sign);
      } else r.fppa[s].push(NaN);
      r.ankleY[s].push(a ? a.y : NaN);
    }
    r.ankleSep.push(ok(la, ra) ? Math.abs(la.x - ra.x) : NaN);
  }
  return r;
}

// ─────────────────────────────────────────────── 歩行（前額面）
function analyzeGaitFrontal(D) {
  const { n, fps, legLen } = D;
  const F = frontalBasics(D);
  const metrics = [], findings = [], notes = [];
  // 立脚側の推定: 足関節が低い（画像 y が大きい）側。差が小さい時は両脚支持
  const stance = new Array(n).fill(null);
  const dy = F.ankleY.L.map((v, i) => v - F.ankleY.R[i]);
  const dyS = smooth(dy, Math.max(3, Math.round(fps / 6) | 1));
  for (let i = 0; i < n; i++) {
    const th = legLen * 0.03;
    if (dyS[i] > th) stance[i] = 'L'; else if (dyS[i] < -th) stance[i] = 'R';
  }
  const res = {};
  for (const s of ['L', 'R']) {
    const idx = []; for (let i = 0; i < n; i++) if (stance[i] === s) idx.push(i);
    const sign = s === 'L' ? 1 : -1; // L 立脚時は右骨盤下制 = obliq 正
    const drop = idx.map((i) => F.obliq[i] * sign);
    const lean = idx.map((i) => F.trunkLean[i] * sign); // 立脚側への傾斜が正
    const fppa = idx.map((i) => F.fppa[s][i]);
    res[s] = {
      frames: idx.length,
      pelvicDrop: percentile(drop, 0.9), trunkLean: percentile(lean, 0.9),
      fppa: median(fppa), fppaMax: percentile(fppa, 0.9), fppaMin: percentile(fppa, 0.1),
      dropFrame: idx[argmax(drop)], leanFrame: idx[argmax(lean)], fppaFrame: idx[argmax(fppa.map(Math.abs))],
    };
  }
  if (res.L.frames < fps * 0.3 || res.R.frames < fps * 0.3) notes.push('単脚支持期の判定が不安定です。カメラに対してまっすぐ歩行し、足部まで映るように撮影してください。');
  for (const s of ['L', 'R']) {
    const X = res[s], J = SIDE_JA[s];
    if (Number.isFinite(X.pelvicDrop)) {
      const sv = sev(X.pelvicDrop, [6, 9, 13]);
      metrics.push(metric(`${J}立脚時 対側骨盤下制`, X.pelvicDrop, '°', '<5°', statusOf(sv), 1));
      if (sv) findings.push({ id: 'trendelenburg', side: s, severity: sv, value: `${fmt(X.pelvicDrop, 1)}°`, evidence: `${J}立脚期に対側骨盤が ${fmt(X.pelvicDrop, 1)}° 下制（トレンデレンブルグ徴候）`, frame: X.dropFrame });
    }
    if (Number.isFinite(X.trunkLean)) {
      const sv = sev(X.trunkLean, [7, 11, 16]);
      metrics.push(metric(`${J}立脚時 体幹の立脚側傾斜`, X.trunkLean, '°', '<5°', statusOf(sv), 1));
      if (sv) findings.push({ id: 'duchenne', side: s, severity: sv, value: `${fmt(X.trunkLean, 1)}°`, evidence: `${J}立脚期に体幹が立脚側へ ${fmt(X.trunkLean, 1)}° 側屈（デュシェンヌ徴候）`, frame: X.leanFrame });
    }
    if (Number.isFinite(X.fppa)) {
      metrics.push(metric(`${J}立脚時 膝外反(+)/内反(−)`, X.fppa, '°', '−5〜+8°', statusOf(X.fppa > 10 || X.fppa < -8 ? (Math.abs(X.fppa) > 15 ? 2 : 1) : 0), 1));
      if (X.fppaMax > 10) findings.push({ id: 'dynamic_valgus', side: s, severity: sev(X.fppaMax, [10, 15, 20]), value: `${fmt(X.fppaMax, 1)}°`, evidence: `${J}立脚期の膝外反（前額面投影角）${fmt(X.fppaMax, 1)}°`, frame: X.fppaFrame });
      else if (X.fppaMin < -8) findings.push({ id: 'varus_thrust', side: s, severity: sev(-X.fppaMin, [8, 12, 18]), value: `${fmt(-X.fppaMin, 1)}°`, evidence: `${J}立脚期の膝内反 ${fmt(-X.fppaMin, 1)}°（ラテラルスラストの可能性）`, frame: X.fppaFrame });
    }
  }
  // 歩隔
  const ratio = F.ankleSep.map((v, i) => v / F.hipW[i]);
  const ds = []; for (let i = 0; i < n; i++) if (stance[i] === null) ds.push(ratio[i]);
  const width = median(ds.length > fps * 0.3 ? ds : ratio);
  if (Number.isFinite(width)) {
    metrics.push(metric('歩隔（足関節間/股関節間）', width, '', '0.4〜1.1', statusOf(width > 1.3 ? (width > 1.7 ? 2 : 1) : width < 0.25 ? 1 : 0), 2));
    if (width > 1.3) findings.push({ id: 'wide_base', severity: width > 1.7 ? 2 : 1, value: `${fmt(width, 2)}`, evidence: `歩隔が股関節幅の ${fmt(width, 2)} 倍と拡大（ワイドベース）` });
    if (width < 0.25) findings.push({ id: 'narrow_base', severity: 1, value: `${fmt(width, 2)}`, evidence: `歩隔が股関節幅の ${fmt(width, 2)} 倍と狭小（はさみ足/タンデム傾向）` });
  }
  // 側方動揺（長周期成分を除去）
  const hx = F.hipMid.map((p) => (p ? p.x : NaN));
  const trend = smooth(interpolate(hx, n), Math.max(5, Math.round(fps * 2) | 1));
  const detr = hx.map((v, i) => v - trend[i]);
  const hipW = median(F.hipW);
  const sway = (percentile(detr, 0.95) - percentile(detr, 0.05)) / hipW;
  if (Number.isFinite(sway)) {
    metrics.push(metric('骨盤の側方動揺（股関節幅比）', sway, '', '<0.6', statusOf(sev(sway, [0.6, 0.9, 1.3])), 2));
    if (sway >= 0.6) findings.push({ id: 'lateral_sway', severity: sev(sway, [0.6, 0.9, 1.3]), value: fmt(sway, 2), evidence: `骨盤の側方動揺が股関節幅の ${fmt(sway, 2)} 倍` });
  }
  const series = [
    { title: '骨盤傾斜（+ = 右骨盤下制）', unit: '°', lines: [{ label: '骨盤', data: F.obliq }], band: [-5, 5] },
    { title: '体幹側屈（+ = 左へ傾斜）', unit: '°', lines: [{ label: '体幹', data: F.trunkLean }], band: [-5, 5] },
    { title: '膝外反(+)/内反(−) 前額面投影角', unit: '°', lines: [{ label: '左', data: F.fppa.L }, { label: '右', data: F.fppa.R }], band: [-5, 8] },
  ];
  return { metrics, findings, series, notes, extras: { res } };
}

// ─────────────────────────────────────────────── 反復動作（起立/スクワット）の検出
function detectReps(signal, D, { promRatio = 0.25 } = {}) {
  // signal: 大きいほど「立位/上方」
  const { fps, legLen } = D;
  const s = smooth(interpolate(signal, D.n), Math.max(3, Math.round(fps / 5) | 1));
  const tops = findPeaks(s, { minDist: Math.round(fps * 0.8), prominence: legLen * promRatio });
  const bottoms = findPeaks(s.map((v) => -v), { minDist: Math.round(fps * 0.8), prominence: legLen * promRatio });
  return { s, tops, bottoms };
}

// ─────────────────────────────────────────────── 起立・着座（矢状面）
function analyzeSTS(D) {
  const { n, fps, P, ok, legLen, t } = D;
  const facing = facingSeries(D);
  const metrics = [], findings = [], notes = [];
  const hipMid = [], shMid = [];
  for (let i = 0; i < n; i++) {
    const lh = P(LM.L_HIP, i), rh = P(LM.R_HIP, i), ls = P(LM.L_SHOULDER, i), rs = P(LM.R_SHOULDER, i);
    hipMid.push(ok(lh, rh) ? mid(lh, rh) : lh || rh || null);
    shMid.push(ok(ls, rs) ? mid(ls, rs) : ls || rs || null);
  }
  // カメラに近い側の下肢を主に使用
  const visSide = (() => {
    let l = 0, r = 0;
    for (let i = 0; i < n; i++) { if (P(LM.L_KNEE, i)) l++; if (P(LM.R_KNEE, i)) r++; }
    return l >= r ? 'L' : 'R';
  })();
  const S = SIDE[visSide];
  const trunk = new Array(n).fill(NaN), knee = new Array(n).fill(NaN), hip = new Array(n).fill(NaN), hipH = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const d = facing[i];
    const h = P(S.hip, i), k = P(S.knee, i), a = P(S.ankle, i);
    if (hipMid[i] && shMid[i]) { const v = sub(shMid[i], hipMid[i]); trunk[i] = Math.atan2(d * v.x, -v.y) * RAD; }
    if (ok(h, k, a)) knee[i] = 180 - jointAngle(h, k, a);
    if (ok(h, k) && Number.isFinite(trunk[i])) { const thigh = Math.atan2(d * (k.x - h.x), k.y - h.y) * RAD; hip[i] = thigh + trunk[i]; }
    if (hipMid[i]) {
      const la = P(LM.L_ANKLE, i), ra = P(LM.R_ANKLE, i);
      const ay = la && ra ? (la.y + ra.y) / 2 : (la || ra)?.y;
      hipH[i] = Number.isFinite(ay) ? ay - hipMid[i].y : -hipMid[i].y;
    }
  }
  const { s: hs, tops, bottoms } = detectReps(hipH, D, { promRatio: 0.2 });
  const amp = percentile(hs, 0.95) - percentile(hs, 0.05);
  const vel = derivative(hs, fps);
  const reps = [];
  for (const top of tops) {
    const b0 = [...bottoms].reverse().find((b) => b < top);
    const b1 = bottoms.find((b) => b > top);
    const start = b0 !== undefined ? b0 : 0;
    // 離殿開始: 底値から振幅の 10% 上昇
    const base = hs[start];
    let riseStart = start; while (riseStart < top && hs[riseStart] < base + amp * 0.1) riseStart++;
    let riseEnd = riseStart; while (riseEnd < top && hs[riseEnd] < base + amp * 0.9) riseEnd++;
    // 体幹前傾ピーク（離殿前後）
    const flexStart = Math.max(start, riseStart - Math.round(fps * 1.2));
    const tPeak = flexStart + argmax(trunk.slice(flexStart, riseEnd + 1));
    let descEnd = NaN, descStart = NaN;
    if (b1 !== undefined) {
      const topV = hs[top];
      descStart = top; while (descStart < b1 && hs[descStart] > topV - amp * 0.1) descStart++;
      descEnd = descStart; while (descEnd < b1 && hs[descEnd] > hs[b1] + amp * 0.1) descEnd++;
    }
    // 立位での膝・股関節
    const standKnee = median(knee.slice(Math.max(0, top - 2), top + 3));
    const standHip = median(hip.slice(Math.max(0, top - 2), top + 3));
    // 上肢支持: 離殿時に手関節が大腿付近
    let handUse = false;
    for (const sd of ['L', 'R']) {
      const w = P(SIDE[sd].wrist, riseStart), h = P(SIDE[sd].hip, riseStart), k = P(SIDE[sd].knee, riseStart);
      if (ok(w, h, k)) {
        const seg = sub(k, h); const L2 = seg.x ** 2 + seg.y ** 2;
        const u = Math.max(0, Math.min(1, ((w.x - h.x) * seg.x + (w.y - h.y) * seg.y) / L2));
        const pr = { x: h.x + seg.x * u, y: h.y + seg.y * u };
        if (dist(w, pr) < legLen * 0.15 && u > 0.35) handUse = true;
      }
    }
    // 足部位置: 離殿時の足関節が膝より前方
    const kk = P(S.knee, riseStart), aa = P(S.ankle, riseStart);
    const feetFwd = ok(kk, aa) ? (facing[riseStart] * (aa.x - kk.x)) / legLen : NaN;
    // 立ち上がり速度波形の分節（2 峰性）
    const rv = vel.slice(riseStart, riseEnd + 1);
    const vPeaks = findPeaks(rv, { minDist: Math.round(fps * 0.15), prominence: max(rv) * 0.3 });
    reps.push({
      top, start, riseStart, riseEnd, riseTime: (riseEnd - riseStart) / fps,
      descTime: Number.isFinite(descEnd) ? (descEnd - descStart) / fps : NaN, descEnd, end: b1,
      trunkPeak: trunk[tPeak], trunkFrame: tPeak, standKnee, standHip, handUse, feetFwd,
      segmented: vPeaks.length >= 2,
    });
  }
  if (!reps.length) {
    notes.push('起立動作を検出できませんでした。椅子に座った状態から開始し、全身（特に股関節〜足部）が映るよう真横から撮影してください。');
    return { metrics, findings, series: [{ title: '股関節の高さ', unit: 'px', lines: [{ label: '股関節', data: hipH }] }], notes, extras: {} };
  }
  metrics.push(metric('検出した起立回数', reps.length, ' 回', '', 'ok', 0));
  // 5回立ち上がりテスト
  if (reps.length >= 5) {
    const r5 = reps[4];
    const endIdx = Number.isFinite(r5.descEnd) ? r5.descEnd : r5.top;
    const total = (endIdx - reps[0].riseStart) / fps;
    const sv = sev(total, [12, 15, 20]);
    metrics.push(metric('5回立ち上がり時間', total, ' 秒', '<12 秒', statusOf(sv), 1, { normal: Number.isFinite(r5.descEnd) ? '<12 秒（5回目着座まで）' : '<12 秒（5回目立位まで）' }));
    if (sv) findings.push({ id: 'slow_5sts', severity: sv, value: `${fmt(total, 1)} 秒`, evidence: `5回立ち上がり時間 ${fmt(total, 1)} 秒（12秒以上で転倒・サルコペニアのリスク）` });
  } else {
    notes.push('起立回数が5回未満のため、5回立ち上がりテストの時間は算出していません。');
  }
  const riseTime = median(reps.map((r) => r.riseTime));
  metrics.push(metric('立ち上がり所要時間（1回）', riseTime, ' 秒', '<1.5 秒', statusOf(sev(riseTime, [1.5, 2.2, 3.0])), 2));
  if (riseTime >= 1.5) findings.push({ id: 'slow_rise', severity: sev(riseTime, [1.5, 2.2, 3.0]), value: `${fmt(riseTime, 2)} 秒`, evidence: `1回あたりの立ち上がり（離殿〜立位）に ${fmt(riseTime, 2)} 秒` });
  const trunkPeak = median(reps.map((r) => r.trunkPeak));
  const worstTrunkRep = reps[argmin(reps.map((r) => r.trunkPeak))];
  metrics.push(metric('離殿時の体幹前傾（最大）', trunkPeak, '°', '30〜55°', statusOf(trunkPeak < 25 ? (trunkPeak < 15 ? 2 : 1) : trunkPeak > 60 ? 1 : 0), 0));
  if (trunkPeak < 25) findings.push({ id: 'insufficient_trunk_flex', severity: trunkPeak < 15 ? 2 : 1, value: `${fmt(trunkPeak, 0)}°`, evidence: `離殿時の体幹前傾が ${fmt(trunkPeak, 0)}° と不十分（基準 30〜55°）`, frame: worstTrunkRep.trunkFrame });
  if (trunkPeak > 60) findings.push({ id: 'excessive_trunk_flex', severity: trunkPeak > 70 ? 2 : 1, value: `${fmt(trunkPeak, 0)}°`, evidence: `離殿時の体幹前傾が ${fmt(trunkPeak, 0)}° と過大（膝伸展筋力低下の代償の可能性）`, frame: reps[argmax(reps.map((r) => r.trunkPeak))].trunkFrame });
  const feet = median(reps.map((r) => r.feetFwd));
  if (Number.isFinite(feet)) {
    metrics.push(metric('離殿時 足部位置（膝との前後差/脚長）', feet, '', '≤0（膝の真下〜後方）', statusOf(feet > 0.12 ? (feet > 0.22 ? 2 : 1) : 0), 2));
    if (feet > 0.12) findings.push({ id: 'feet_forward', severity: feet > 0.22 ? 2 : 1, value: fmt(feet, 2), evidence: `離殿時に足部が膝より前方（脚長比 ${fmt(feet, 2)}）`, frame: reps[0].riseStart });
  }
  const standKnee = median(reps.map((r) => r.standKnee));
  const standHip = median(reps.map((r) => r.standHip));
  if (Number.isFinite(standKnee)) {
    metrics.push(metric('立位時 膝屈曲', standKnee, '°', '<10°', statusOf(sev(standKnee, [10, 18, 28])), 0));
    if (standKnee >= 10) findings.push({ id: 'incomplete_stand_knee', side: visSide, severity: sev(standKnee, [10, 18, 28]), value: `${fmt(standKnee, 0)}°`, evidence: `立位で膝が ${fmt(standKnee, 0)}° 屈曲位（伸展不全）`, frame: reps[0].top });
  }
  if (Number.isFinite(standHip)) {
    metrics.push(metric('立位時 股関節屈曲', standHip, '°', '<15°', statusOf(sev(standHip, [15, 25, 35])), 0));
    if (standHip >= 15) findings.push({ id: 'incomplete_stand_hip', severity: sev(standHip, [15, 25, 35]), value: `${fmt(standHip, 0)}°`, evidence: `立位で股関節が ${fmt(standHip, 0)}° 屈曲位（前傾姿勢が残存）`, frame: reps[0].top });
  }
  const handCount = reps.filter((r) => r.handUse).length;
  metrics.push(metric('上肢支持（大腿への手つき）', handCount, ` / ${reps.length} 回`, '0 回', handCount ? 'warn' : 'ok', 0));
  if (handCount >= Math.ceil(reps.length / 2)) findings.push({ id: 'hand_support', severity: handCount === reps.length ? 2 : 1, value: `${handCount}/${reps.length} 回`, evidence: `${reps.length}回中 ${handCount}回で離殿時に手を大腿へついている`, frame: reps.find((r) => r.handUse).riseStart });
  const desc = median(reps.map((r) => r.descTime));
  if (Number.isFinite(desc)) {
    metrics.push(metric('着座所要時間（1回）', desc, ' 秒', '≥0.8 秒', statusOf(desc < 0.6 ? 1 : 0), 2));
    if (desc < 0.6) findings.push({ id: 'poor_eccentric', severity: desc < 0.4 ? 2 : 1, value: `${fmt(desc, 2)} 秒`, evidence: `着座が ${fmt(desc, 2)} 秒と急速（ドスンと座る：遠心性制御の低下）` });
  }
  const segCount = reps.filter((r) => r.segmented).length;
  if (segCount >= Math.ceil(reps.length / 2)) findings.push({ id: 'segmented_rise', severity: 1, value: `${segCount}/${reps.length} 回`, evidence: '立ち上がり速度が2峰性：体幹前傾と下肢伸展が連続せず、途中で一旦止まっている' });

  const series = [
    { title: '股関節の高さ（足関節基準, px）', unit: 'px', lines: [{ label: '股関節高', data: hs }], marks: reps.map((r) => r.top) },
    { title: '体幹前傾角度', unit: '°', lines: [{ label: '体幹', data: trunk }], band: [30, 55] },
    { title: `膝関節屈曲角度（${SIDE_JA[visSide]}）`, unit: '°', lines: [{ label: SIDE_JA[visSide], data: knee }] },
  ];
  return { metrics, findings, series, notes, extras: { reps } };
}

// ─────────────────────────────────────────────── 片脚立位
function analyzeBalance(D) {
  const { n, fps, legLen, P, ok } = D;
  const F = frontalBasics(D);
  const metrics = [], findings = [], notes = [];
  const lifted = new Array(n).fill(null);
  const dy = F.ankleY.L.map((v, i) => v - F.ankleY.R[i]); // 正: 左足関節が低い → 右挙上
  const dyS = smooth(dy, Math.max(3, Math.round(fps / 5) | 1));
  for (let i = 0; i < n; i++) {
    if (dyS[i] > legLen * 0.08) lifted[i] = 'R'; else if (dyS[i] < -legLen * 0.08) lifted[i] = 'L';
  }
  // 最長の連続保持区間（0.25 秒以内の途切れは許容）
  const segs = { L: [], R: [] };
  let cur = null;
  const gapTol = Math.round(fps * 0.25);
  for (let i = 0; i <= n; i++) {
    const v = i < n ? lifted[i] : null;
    if (cur && v === cur.lift) { cur.end = i; continue; }
    if (cur && v !== cur.lift) {
      let j = i; while (j < n && j - cur.end <= gapTol && lifted[j] !== cur.lift) j++;
      if (j < n && lifted[j] === cur.lift && j - cur.end <= gapTol) { cur.end = j; i = j; continue; }
      segs[cur.lift === 'L' ? 'R' : 'L'].push(cur); // 立脚側でキー
      cur = null;
    }
    if (!cur && v) cur = { lift: v, start: i, end: i };
  }
  let any = false;
  const res = {};
  for (const s of ['L', 'R']) {
    const best = segs[s].sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
    if (!best || (best.end - best.start) / fps < 0.5) continue;
    any = true;
    const J = SIDE_JA[s];
    const dur = (best.end - best.start) / fps;
    const toEnd = best.end >= n - 2;
    const idx = []; for (let i = best.start; i <= best.end; i++) idx.push(i);
    const hipW = median(idx.map((i) => F.hipW[i]));
    const hx = idx.map((i) => F.hipMid[i]?.x ?? NaN);
    const shx = idx.map((i) => F.shMid[i]?.x ?? NaN);
    // 動揺: 肩中点の軌跡長（股関節幅/秒）
    let path = 0; for (let k = 1; k < shx.length; k++) if (Number.isFinite(shx[k]) && Number.isFinite(shx[k - 1])) path += Math.abs(shx[k] - shx[k - 1]);
    const swayVel = path / hipW / dur;
    const swayAmp = (percentile(hx, 0.95) - percentile(hx, 0.05)) / hipW;
    const sign = s === 'L' ? 1 : -1;
    const drop = percentile(idx.map((i) => F.obliq[i] * sign), 0.5);
    const lean = percentile(idx.map((i) => F.trunkLean[i] * sign), 0.5);
    // 上肢の外転（バランス代償）
    let armOut = 0, armN = 0;
    for (const i of idx) {
      const lw = P(LM.L_WRIST, i), rw = P(LM.R_WRIST, i), ls = P(LM.L_SHOULDER, i), rs = P(LM.R_SHOULDER, i);
      if (ok(lw, rw, ls, rs)) { armN++; if (Math.abs(lw.x - rw.x) > Math.abs(ls.x - rs.x) * 1.8) armOut++; }
    }
    res[s] = { dur, toEnd, swayVel, swayAmp, drop, lean, armRatio: armN ? armOut / armN : NaN, mid: idx[Math.floor(idx.length / 2)] };
    const sv = toEnd ? 0 : sev(dur, [15, 10, 5], false);
    metrics.push(metric(`${J}片脚立位 保持時間`, dur, ' 秒', '≥15 秒（運動器不安定症の基準）', toEnd ? 'ok' : statusOf(sv), 1, { display: `${fmt(dur, 1)} 秒${toEnd ? '以上（動画終了）' : ''}` }));
    if (!toEnd && sv) findings.push({ id: 'short_sls', side: s, severity: sv, value: `${fmt(dur, 1)} 秒`, evidence: `${J}片脚立位の保持時間 ${fmt(dur, 1)} 秒（15秒未満${dur < 5 ? '、5秒未満は転倒高リスク' : ''}）`, frame: best.end });
    if (toEnd && dur < 15) notes.push(`${J}片脚立位は動画終了まで保持（${fmt(dur, 1)} 秒）。15 秒以上撮影すると判定できます。`);
    metrics.push(metric(`${J}片脚立位 体幹動揺速度`, swayVel, ' 股幅/秒', '<0.5', statusOf(sev(swayVel, [0.5, 0.9, 1.4])), 2));
    if (swayVel >= 0.5) findings.push({ id: 'large_sway', side: s, severity: sev(swayVel, [0.5, 0.9, 1.4]), value: fmt(swayVel, 2), evidence: `${J}片脚立位中の体幹動揺が大きい（${fmt(swayVel, 2)} 股関節幅/秒）`, frame: res[s].mid });
    metrics.push(metric(`${J}片脚立位 対側骨盤下制`, drop, '°', '<4°', statusOf(sev(drop, [4, 7, 10])), 1));
    if (drop >= 4) findings.push({ id: 'trendelenburg', side: s, severity: sev(drop, [4, 7, 10]), value: `${fmt(drop, 1)}°`, evidence: `${J}片脚立位で対側骨盤が ${fmt(drop, 1)}° 下制`, frame: res[s].mid });
    metrics.push(metric(`${J}片脚立位 体幹の立脚側傾斜`, lean, '°', '<5°', statusOf(sev(lean, [6, 10, 15])), 1));
    if (lean >= 6) findings.push({ id: 'duchenne', side: s, severity: sev(lean, [6, 10, 15]), value: `${fmt(lean, 1)}°`, evidence: `${J}片脚立位で体幹が立脚側へ ${fmt(lean, 1)}° 傾斜`, frame: res[s].mid });
    if (res[s].armRatio > 0.4) findings.push({ id: 'arm_compensation', side: s, severity: 1, value: `${fmt(res[s].armRatio * 100, 0)}%`, evidence: `${J}片脚立位中、${fmt(res[s].armRatio * 100, 0)}% の時間で上肢を広げてバランスを保持`, frame: res[s].mid });
  }
  if (res.L && res.R && !res.L.toEnd && !res.R.toEnd) {
    const si = symmetryIndex(res.L.dur, res.R.dur);
    if (si > 30) notes.push(`片脚立位時間に左右差があります（左 ${fmt(res.L.dur, 1)} 秒・右 ${fmt(res.R.dur, 1)} 秒）。`);
  }
  if (!any) notes.push('片脚立位を検出できませんでした。正面から足部まで映るように撮影し、挙上側の足を床から十分に離してください。');
  const series = [
    { title: '左右足関節の高さの差（+ = 右足挙上）', unit: 'px', lines: [{ label: '差', data: dyS }] },
    { title: '骨盤傾斜（+ = 右骨盤下制）', unit: '°', lines: [{ label: '骨盤', data: F.obliq }], band: [-4, 4] },
    { title: '体幹側屈（+ = 左へ傾斜）', unit: '°', lines: [{ label: '体幹', data: F.trunkLean }], band: [-5, 5] },
  ];
  return { metrics, findings, series, notes, extras: { res } };
}

// ─────────────────────────────────────────────── スクワット（前額面）
function analyzeSquat(D) {
  const { n, fps, legLen, P, ok } = D;
  const F = frontalBasics(D);
  const metrics = [], findings = [], notes = [];
  const hipH = F.hipMid.map((p, i) => {
    const la = P(LM.L_ANKLE, i), ra = P(LM.R_ANKLE, i);
    return p && la && ra ? (la.y + ra.y) / 2 - p.y : NaN;
  });
  const { s, tops, bottoms } = detectReps(hipH, D, { promRatio: 0.12 });
  const standH = percentile(s, 0.95);
  const reps = bottoms.filter((b) => standH - s[b] > legLen * 0.1);
  if (!reps.length) {
    notes.push('スクワット動作を検出できませんでした。正面から全身を撮影し、しっかりしゃがみ込んでください。');
    return { metrics, findings, series: [], notes, extras: {} };
  }
  metrics.push(metric('検出した反復回数', reps.length, ' 回', '', 'ok', 0));
  const at = (arr) => reps.map((b) => median(arr.slice(Math.max(0, b - 2), b + 3)));
  const fL = median(at(F.fppa.L)), fR = median(at(F.fppa.R));
  const depth = median(reps.map((b) => (standH - s[b]) / legLen));
  // 側方偏位: 骨盤中点が両足関節中点からどれだけ偏るか（被験者左方向 +）
  const shift = median(reps.map((b) => {
    const p = F.hipMid[b], la = P(LM.L_ANKLE, b), ra = P(LM.R_ANKLE, b);
    if (!ok(p, la, ra)) return NaN;
    const base = Math.abs(la.x - ra.x) || 1;
    return ((p.x - (la.x + ra.x) / 2) * F.lateralSign[b]) / base;
  }));
  const obl = median(at(F.obliq));
  const lean = median(at(F.trunkLean));
  metrics.push(metric('しゃがみ込みの深さ（股関節下降/脚長）', depth, '', '≥0.35', statusOf(depth < 0.2 ? 1 : 0), 2));
  if (depth < 0.2) findings.push({ id: 'shallow_squat', severity: depth < 0.12 ? 2 : 1, value: fmt(depth, 2), evidence: `しゃがみ込みが浅い（股関節下降 脚長比 ${fmt(depth, 2)}）`, frame: reps[0] });
  for (const [sd, v] of [['L', fL], ['R', fR]]) {
    if (!Number.isFinite(v)) continue;
    const J = SIDE_JA[sd];
    const sv = sev(v, [10, 15, 20]);
    metrics.push(metric(`最下点 膝外反(+)/内反(−) ${J}`, v, '°', '−5〜+8°', statusOf(sv), 1));
    if (sv) findings.push({ id: 'dynamic_valgus', side: sd, severity: sv, value: `${fmt(v, 1)}°`, evidence: `スクワット最下点で${J}膝外反 ${fmt(v, 1)}°（knee-in）`, frame: reps[0] });
    if (v < -10) findings.push({ id: 'varus_thrust', side: sd, severity: 1, value: `${fmt(-v, 1)}°`, evidence: `スクワット最下点で${J}膝が外側へ偏位（内反 ${fmt(-v, 1)}°）`, frame: reps[0] });
  }
  if (Number.isFinite(fL) && Number.isFinite(fR) && Math.abs(fL - fR) > 8) notes.push(`膝の前額面角度に左右差（左 ${fmt(fL, 1)}°・右 ${fmt(fR, 1)}°）があります。`);
  if (Number.isFinite(shift)) {
    const sv = sev(Math.abs(shift), [0.12, 0.2, 0.3]);
    const toward = shift > 0 ? 'L' : 'R';
    metrics.push(metric('最下点 骨盤の側方偏位（支持基底比）', Math.abs(shift) * 100, ' %', '<12 %', statusOf(sv), 0, { display: `${fmt(Math.abs(shift) * 100, 0)} %（${SIDE_JA[toward]}寄り）` }));
    if (sv) findings.push({ id: 'lateral_shift', side: toward === 'L' ? 'R' : 'L', severity: sv, value: `${SIDE_JA[toward]}へ ${fmt(Math.abs(shift) * 100, 0)}%`, evidence: `しゃがみ込み時に骨盤が${SIDE_JA[toward]}側へ偏位（${SIDE_JA[toward === 'L' ? 'R' : 'L']}下肢への荷重回避の可能性）`, frame: reps[0] });
  }
  if (Number.isFinite(obl)) {
    metrics.push(metric('最下点 骨盤傾斜', Math.abs(obl), '°', '<4°', statusOf(sev(Math.abs(obl), [4, 7, 10])), 1));
    if (Math.abs(obl) >= 4) findings.push({ id: 'pelvic_obliquity', severity: sev(Math.abs(obl), [4, 7, 10]), value: `${fmt(Math.abs(obl), 1)}°`, evidence: `最下点で骨盤が傾斜（${obl > 0 ? '右' : '左'}側が低い ${fmt(Math.abs(obl), 1)}°）`, frame: reps[0], side: obl > 0 ? 'R' : 'L' });
  }
  if (Number.isFinite(lean) && Math.abs(lean) >= 6) findings.push({ id: 'trunk_lateral_lean', severity: sev(Math.abs(lean), [6, 10, 15]), value: `${fmt(Math.abs(lean), 1)}°`, evidence: `しゃがみ込み時に体幹が${lean > 0 ? '左' : '右'}へ ${fmt(Math.abs(lean), 1)}° 側屈`, frame: reps[0] });
  const series = [
    { title: '股関節の高さ（足関節基準, px）', unit: 'px', lines: [{ label: '股関節高', data: s }], marks: reps },
    { title: '膝外反(+)/内反(−) 前額面投影角', unit: '°', lines: [{ label: '左', data: F.fppa.L }, { label: '右', data: F.fppa.R }], band: [-5, 8] },
    { title: '骨盤傾斜（+ = 右骨盤下制）', unit: '°', lines: [{ label: '骨盤', data: F.obliq }], band: [-4, 4] },
  ];
  return { metrics, findings, series, notes, extras: { reps } };
}

// ─────────────────────────────────────────────── 上肢挙上
function analyzeUpper(D, ctx, view) {
  const { n, P, ok, fps } = D;
  const metrics = [], findings = [], notes = [];
  const elev = { L: new Array(n).fill(NaN), R: new Array(n).fill(NaN) };
  const elbow = { L: new Array(n).fill(NaN), R: new Array(n).fill(NaN) };
  const shrug = { L: new Array(n).fill(NaN), R: new Array(n).fill(NaN) };
  const trunk = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const lh = P(LM.L_HIP, i), rh = P(LM.R_HIP, i), ls = P(LM.L_SHOULDER, i), rs = P(LM.R_SHOULDER, i);
    const shW = ok(ls, rs) ? dist(ls, rs) : NaN;
    if (ok(lh, rh, ls, rs)) { const v = sub(mid(ls, rs), mid(lh, rh)); trunk[i] = Math.abs(Math.atan2(v.x, -v.y) * RAD); }
    for (const s of ['L', 'R']) {
      const S = SIDE[s];
      const sh = P(S.shoulder, i), el = P(S.elbow, i), wr = P(S.wrist, i), hp = P(S.hip, i), ear = P(S.ear, i);
      if (ok(sh, el, hp)) elev[s][i] = angleBetween(sub(el, sh), sub(hp, sh));
      if (ok(sh, el, wr)) elbow[s][i] = jointAngle(sh, el, wr);
      const ref = view === 'frontal' ? shW : (ok(sh, hp) ? dist(sh, hp) * 0.45 : NaN);
      if (ok(sh, ear) && Number.isFinite(ref)) shrug[s][i] = (sh.y - ear.y) / ref; // 肩-耳の垂直距離
    }
  }
  const trunkBase = percentile(trunk, 0.1);
  const res = {};
  for (const s of ['L', 'R']) {
    const J = SIDE_JA[s];
    const pk = argmax(elev[s]);
    if (pk < 0) continue;
    const peakVal = percentile(elev[s], 0.98);
    const base = percentile(shrug[s], 0.9);
    const atPeak = median(shrug[s].slice(Math.max(0, pk - 3), pk + 4));
    const shrugRatio = Number.isFinite(base) && base > 0 ? 1 - atPeak / base : NaN;
    const elbowAtPeak = median(elbow[s].slice(Math.max(0, pk - 3), pk + 4));
    const trunkAtPeak = median(trunk.slice(Math.max(0, pk - 3), pk + 4)) - trunkBase;
    res[s] = { peakVal, pk, shrugRatio, elbowAtPeak, trunkAtPeak };
    const sv = sev(peakVal, [150, 120, 90], false);
    metrics.push(metric(`最大挙上角度 ${J}`, peakVal, '°', '≥160°', statusOf(sv), 0));
    if (sv) findings.push({ id: 'limited_elevation', side: s, severity: sv, value: `${fmt(peakVal, 0)}°`, evidence: `${J}上肢の最大挙上 ${fmt(peakVal, 0)}°（基準 160〜180°）`, frame: pk });
    if (Number.isFinite(shrugRatio)) {
      metrics.push(metric(`肩甲帯挙上（肩−耳距離の短縮）${J}`, shrugRatio * 100, ' %', '<25 %', statusOf(sev(shrugRatio, [0.3, 0.45, 0.6])), 0));
      if (shrugRatio >= 0.3) findings.push({ id: 'shrug', side: s, severity: sev(shrugRatio, [0.3, 0.45, 0.6]), value: `${fmt(shrugRatio * 100, 0)}%`, evidence: `${J}挙上時に肩−耳距離が ${fmt(shrugRatio * 100, 0)}% 短縮（肩すくめ代償）`, frame: pk });
    }
    if (Number.isFinite(elbowAtPeak)) {
      metrics.push(metric(`最大挙上時 肘伸展角 ${J}`, elbowAtPeak, '°', '≥160°', statusOf(elbowAtPeak < 145 ? 1 : 0), 0));
      if (elbowAtPeak < 145) findings.push({ id: 'elbow_compensation', side: s, severity: elbowAtPeak < 120 ? 2 : 1, value: `${fmt(elbowAtPeak, 0)}°`, evidence: `${J}挙上時に肘が屈曲（${fmt(elbowAtPeak, 0)}°）`, frame: pk });
    }
    if (Number.isFinite(trunkAtPeak) && trunkAtPeak >= 8) findings.push({ id: 'trunk_compensation', side: s, severity: sev(trunkAtPeak, [8, 12, 18]), value: `${fmt(trunkAtPeak, 0)}°`, evidence: `${J}上肢挙上時に体幹が ${fmt(trunkAtPeak, 0)}° 傾斜（${view === 'frontal' ? '側屈' : '伸展/前傾'}による代償）`, frame: pk });
  }
  if (res.L && res.R) {
    const si = symmetryIndex(res.L.peakVal, res.R.peakVal);
    metrics.push(metric('最大挙上 左右差', Math.abs(res.L.peakVal - res.R.peakVal), '°', '<10°', statusOf(sev(Math.abs(res.L.peakVal - res.R.peakVal), [10, 20, 40])), 0));
    if (Math.abs(res.L.peakVal - res.R.peakVal) >= 10 && si > 5) {
      const low = res.L.peakVal < res.R.peakVal ? 'L' : 'R';
      findings.push({ id: 'elevation_asym', side: low, severity: sev(Math.abs(res.L.peakVal - res.R.peakVal), [10, 20, 40]), value: `${fmt(Math.abs(res.L.peakVal - res.R.peakVal), 0)}°`, evidence: `挙上角度の左右差 ${fmt(Math.abs(res.L.peakVal - res.R.peakVal), 0)}°（${SIDE_JA[low]}が小さい）`, frame: res[low].pk });
    }
  }
  notes.push(view === 'frontal' ? '正面撮影のため「外転（側方挙上）」として評価しています。' : '側方撮影のため「屈曲（前方挙上）」として評価しています。カメラ側の上肢の精度が高くなります。');
  const series = [
    { title: '上肢挙上角度（上腕−体幹）', unit: '°', lines: [{ label: '左', data: elev.L }, { label: '右', data: elev.R }], band: [160, 180] },
    { title: '肘関節伸展角度', unit: '°', lines: [{ label: '左', data: elbow.L }, { label: '右', data: elbow.R }] },
    { title: '体幹傾斜', unit: '°', lines: [{ label: '体幹', data: trunk }], band: [0, 8] },
  ];
  void fps;
  return { metrics, findings, series, notes, extras: { res } };
}

/** 解析のエントリポイント */
export function analyze(frames, { W, H, fps, mode, heightCm, affected }) {
  const D = prepare(frames, W, H, fps);
  const view = detectView(D);
  let task = mode;
  if (mode === 'gait_auto') task = view.view === 'frontal' ? 'gait_frontal' : 'gait_sagittal';
  const ctx = { heightCm, affected };
  let r;
  switch (task) {
    case 'gait_sagittal': r = analyzeGaitSagittal(D, ctx); break;
    case 'gait_frontal': r = analyzeGaitFrontal(D, ctx); break;
    case 'sts': r = analyzeSTS(D, ctx); break;
    case 'balance': r = analyzeBalance(D, ctx); break;
    case 'squat': r = analyzeSquat(D, ctx); break;
    case 'upper': r = analyzeUpper(D, ctx, view.view); break;
    case 'desk': r = analyzeDesk(frames, { W, H, fps, heightCm, affected }); break;
    case 'hand': r = analyzeHand(frames, { W, H, fps, affected }); break;
    default: throw new Error('unknown mode ' + mode);
  }
  const handRatio = frames.length ? frames.filter((f) => f.hands?.length).length / frames.length : 0;
  const quality = { detectedRatio: task === 'hand' ? handRatio : D.detectedRatio, frames: D.n, fps, view: view.view, viewRatio: view.ratio, handRatio };
  if (task === 'hand' || task === 'desk') { if (handRatio < 0.5 && task === 'hand') r.notes.unshift(`手を検出できたフレームが ${Math.round(handRatio * 100)}% と少なく、結果の信頼性が低下しています。`); }
  else if (D.detectedRatio < 0.7) r.notes.unshift(`人物を検出できたフレームが ${Math.round(D.detectedRatio * 100)}% と少なく、結果の信頼性が低下しています。`);
  const expected = { gait_sagittal: 'sagittal', sts: 'sagittal', gait_frontal: 'frontal', balance: 'frontal', squat: 'frontal' }[task];
  if (expected && expected !== view.view) r.notes.unshift(`撮影方向が「${expected === 'frontal' ? '正面' : '側方'}」でない可能性があります（推定: ${view.view === 'frontal' ? '正面' : '側方'}）。解析課題の選択を確認してください。`);
  // 同一 ID・同側の重複を統合（重症度の高いものを残す）
  const uniq = new Map();
  for (const f of r.findings) {
    const key = f.id + (f.side || '');
    if (!uniq.has(key) || uniq.get(key).severity < f.severity) uniq.set(key, f);
  }
  r.findings = [...uniq.values()].sort((a, b) => b.severity - a.severity);
  // 患側情報の付与
  if (affected === 'L' || affected === 'R') r.findings.forEach((f) => { f.isAffected = f.side ? f.side === affected : null; });
  return { task, quality, ...r, t: D.t };
}
