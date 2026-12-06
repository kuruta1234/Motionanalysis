// 上肢・手指の解析（机上での物品操作・リーチ / 手指の細かい動き）
import {
  SIDE, mean, max, min, median, percentile, std, symmetryIndex, interpolate, smooth, findPeaks, fmt, jointAngle, dist, mid,
} from './signal.js';

const SIDE_JA = { L: '左', R: '右' };
const sev = (v, th, higherIsWorse = true) => { let s = 0; th.forEach((t, i) => { if (higherIsWorse ? v >= t : v <= t) s = i + 1; }); return s; };
const statusOf = (s) => (s >= 2 ? 'bad' : s === 1 ? 'warn' : 'ok');
const metric = (label, value, unit, normal, status, digits = 1, extra = {}) => ({ label, value, display: fmt(value, digits, unit), unit, normal, status, ...extra });

const v3 = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) });
const n3 = (a) => Math.hypot(a.x, a.y, a.z);
const ang3 = (a, b) => { const d = n3(a) * n3(b); return d ? Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y + a.z * b.z) / d))) * 180 / Math.PI : NaN; };

const FINGERS = { 母指: [1, 2, 3, 4], 示指: [5, 6, 7, 8], 中指: [9, 10, 11, 12], 環指: [13, 14, 15, 16], 小指: [17, 18, 19, 20] };

/** 手の系列を作成: side ごとに各フレームの手ランドマーク（無ければ null） */
function handSeries(frames, side) { return frames.map((f) => f.hands?.find((h) => h.side === side) || null); }

/** 指の総屈曲角（MCP + PIP + DIP）。world（3D）を優先 */
function fingerFlex(hand, ids) {
  const P = hand.world || hand.lm;
  const w = P[0];
  const [a, b, c, d] = ids.map((i) => P[i]);
  const base = ids[0] === 1 ? v3(a, w) : v3(a, w);
  return ang3(base, v3(b, a)) + ang3(v3(b, a), v3(c, b)) + ang3(v3(c, b), v3(d, c));
}
const handSize = (hand) => { const P = hand.world || hand.lm; return n3(v3(P[9], P[0])) || NaN; };
const aperture = (hand, i = 4, j = 8) => { const P = hand.world || hand.lm; return n3(v3(P[i], P[j])) / handSize(hand); };

/** 単純な DFT による振戦の検出（3.5〜12 Hz の卓越周波数） */
function tremorSpectrum(sig, fps) {
  const x = interpolate(sig, Math.round(fps * 0.3));
  const trend = smooth(x, Math.max(5, Math.round(fps * 0.4) | 1));
  const d = x.map((v, i) => v - trend[i]).filter(Number.isFinite);
  const n = d.length; if (n < fps * 2 || fps < 20) return null;
  let best = { f: 0, p: 0 }; const powers = [];
  for (let f = 2; f <= Math.min(14, fps / 2 - 1); f += 0.25) {
    let re = 0, im = 0;
    for (let k = 0; k < n; k++) { const a = (2 * Math.PI * f * k) / fps; re += d[k] * Math.cos(a); im -= d[k] * Math.sin(a); }
    const p = (re * re + im * im) / n;
    powers.push(p);
    if (f >= 3.5 && f <= 12 && p > best.p) best = { f, p };
  }
  const rms = Math.sqrt(d.reduce((s, v) => s + v * v, 0) / n);
  return { freq: best.f, ratio: best.p / (median(powers) || 1e-9), rms };
}

/** 動作（運動区間）の切り出し: 速度が閾値を超える区間 */
function segments(speed, fps, thr) {
  const out = []; let s = -1; const gap = Math.round(fps * 0.15); let lastHigh = -1;
  for (let i = 0; i <= speed.length; i++) {
    const hi = i < speed.length && speed[i] > thr;
    if (hi) { if (s < 0) s = i; lastHigh = i; }
    else if (s >= 0 && i - lastHigh > gap) { if ((lastHigh - s) / fps >= 0.2) out.push([s, lastHigh]); s = -1; }
  }
  return out;
}

// ───────────────────────────────────────────── 机上での物品操作・リーチ
export function analyzeDesk(frames, { W, H, fps, heightCm, affected }) {
  const n = frames.length;
  const metrics = [], findings = [], notes = [], series = [];
  const P = (i, k) => { const l = frames[i]?.lm?.[k]; return l && (l.visibility ?? 1) >= 0.3 ? { x: l.x * W, y: l.y * H } : null; };
  // 尺度: 肩幅（px）。身長入力時は cm に換算（肩峰幅 ≈ 身長 × 0.23）
  const shW = median(frames.map((_, i) => { const a = P(i, 11), b = P(i, 12); return a && b ? dist(a, b) : NaN; }));
  const handScalePx = median(frames.flatMap((f) => (f.hands || []).map((h) => Math.hypot((h.lm[9].x - h.lm[0].x) * W, (h.lm[9].y - h.lm[0].y) * H))));
  const scalePx = Number.isFinite(shW) ? shW : handScalePx * 3.6;
  const cmPerPx = heightCm > 0 ? (heightCm * 0.23) / scalePx : NaN;
  const unit = Number.isFinite(cmPerPx) ? 'cm' : '肩幅';
  const toU = (px) => (Number.isFinite(cmPerPx) ? px * cmPerPx : px / scalePx);
  if (!Number.isFinite(scalePx)) { notes.push('上半身または手を検出できませんでした。机と上半身・手が映るように撮影してください。'); return { metrics, findings, series, notes, extras: {} }; }

  const res = {}; const speedSeries = {}; const apSeries = {};
  const trunk = frames.map((_, i) => { const ls = P(i, 11), rs = P(i, 12), lh = P(i, 23), rh = P(i, 24); if (!(ls && rs && lh && rh)) return NaN; const s = mid(ls, rs), h = mid(lh, rh); return Math.abs(Math.atan2(s.x - h.x, h.y - s.y) * 180 / Math.PI); });
  const shMid = frames.map((_, i) => { const a = P(i, 11), b = P(i, 12); return a && b ? mid(a, b) : null; });
  for (const s of ['L', 'R']) {
    const S = SIDE[s];
    const hs = handSeries(frames, s);
    // 手関節位置（手のランドマーク優先、無ければ姿勢の手関節）
    const xs = [], ys = [];
    for (let i = 0; i < n; i++) {
      const h = hs[i]; const p = h ? { x: h.lm[0].x * W, y: h.lm[0].y * H } : P(i, S.wrist);
      xs.push(p ? p.x : NaN); ys.push(p ? p.y : NaN);
    }
    const valid = xs.filter(Number.isFinite).length;
    if (valid < fps) continue;
    const sx = smooth(interpolate(xs, Math.round(fps * 0.3)), 3), sy = smooth(interpolate(ys, Math.round(fps * 0.3)), 3);
    const speed = sx.map((x, i) => (i && Number.isFinite(x) && Number.isFinite(sx[i - 1]) ? toU(Math.hypot(x - sx[i - 1], sy[i] - sy[i - 1])) * fps : NaN));
    const spS = smooth(speed, Math.max(3, Math.round(fps / 6) | 1));
    speedSeries[s] = spS;
    const peak = percentile(spS, 0.98);
    const segs = segments(spS, fps, Math.max(peak * 0.15, Number.isFinite(cmPerPx) ? 3 : 0.06));
    const mv = segs.map(([a, b]) => {
      let path = 0; for (let i = a + 1; i <= b; i++) if (Number.isFinite(sx[i]) && Number.isFinite(sx[i - 1])) path += Math.hypot(sx[i] - sx[i - 1], sy[i] - sy[i - 1]);
      const straight = Math.hypot(sx[b] - sx[a], sy[b] - sy[a]);
      const sp = spS.slice(a, b + 1); const pk = max(sp);
      const units = findPeaks(sp, { minDist: Math.max(2, Math.round(fps * 0.08)), prominence: pk * 0.2 }).length || 1;
      // 体幹の代償: 肩中点の移動量 / 手の移動量
      let trunkMove = 0; if (shMid[a] && shMid[b]) trunkMove = Math.hypot(shMid[b].x - shMid[a].x, shMid[b].y - shMid[a].y);
      const trunkTilt = max(trunk.slice(a, b + 1)) - min(trunk.slice(a, b + 1));
      // 肘の伸展
      const elbow = max(frames.slice(a, b + 1).map((_, k) => { const sh = P(a + k, S.shoulder), el = P(a + k, S.elbow), wr = P(a + k, S.wrist); return sh && el && wr ? jointAngle(sh, el, wr) : NaN; }));
      // 肩すくめ: 肩−耳距離の最小値 / 安静時
      const se = frames.slice(a, b + 1).map((_, k) => { const sh = P(a + k, S.shoulder), ear = P(a + k, S.ear); return sh && ear ? sh.y - ear.y : NaN; });
      return { a, b, dur: (b - a) / fps, path: toU(path), straight: toU(straight), curv: straight > scalePx * 0.15 ? path / straight : NaN, peak: pk, units, trunkRatio: path ? trunkMove / path : NaN, trunkTilt, elbow, shrugMin: min(se) };
    });
    const restSE = percentile(frames.map((_, i) => { const sh = P(i, S.shoulder), ear = P(i, S.ear); return sh && ear ? sh.y - ear.y : NaN; }), 0.8);
    const activeTime = spS.filter((v) => v > Math.max(peak * 0.15, 0.0001)).length / fps;
    // 把持（母指−示指間距離）
    const ap = hs.map((h) => (h ? aperture(h) : NaN)); apSeries[s] = smooth(interpolate(ap, Math.round(fps * 0.3)), 3);
    const tr = tremorSpectrum(hs.some(Boolean) ? hs.map((h) => (h ? h.lm[8].y * H : NaN)) : sy, fps);
    res[s] = {
      moves: mv.length, activeTime, peak: median(mv.map((m) => m.peak)), dur: median(mv.map((m) => m.dur)),
      curv: median(mv.map((m) => m.curv)), units: median(mv.map((m) => m.units)), trunkRatio: median(mv.map((m) => m.trunkRatio)),
      trunkTilt: median(mv.map((m) => m.trunkTilt)), elbow: max(mv.map((m) => m.elbow)),
      shrug: Number.isFinite(restSE) && restSE > 0 ? 1 - median(mv.map((m) => m.shrugMin)) / restSE : NaN,
      apMax: percentile(ap, 0.95), apMin: percentile(ap, 0.05), tremor: tr,
      frame: mv[0] ? Math.round((mv[0].a + mv[0].b) / 2) : undefined,
      handRatio: hs.filter(Boolean).length / n,
    };
  }
  const sides = Object.keys(res);
  if (!sides.length) { notes.push('上肢の動きを検出できませんでした。'); return { metrics, findings, series, notes, extras: {} }; }
  const u = (v, d = 1) => `${fmt(v, d)} ${unit}`;
  for (const s of sides) {
    const X = res[s], J = SIDE_JA[s];
    metrics.push(metric(`${J} 動作回数（運動区間）`, X.moves, ' 回', '', 'ok', 0));
    metrics.push(metric(`${J} 上肢の活動時間`, X.activeTime, ' 秒', '', 'ok', 1));
    if (Number.isFinite(X.peak)) metrics.push(metric(`${J} 最大移動速度`, X.peak, ` ${unit}/秒`, '', 'ok', 1));
    if (Number.isFinite(X.dur)) {
      const sv = sev(X.dur, [1.5, 2.2, 3.5]);
      metrics.push(metric(`${J} 1動作の所要時間`, X.dur, ' 秒', '<1.5 秒', statusOf(sv), 2));
      if (sv) findings.push({ id: 'reach_slow', side: s, severity: sv, value: `${fmt(X.dur, 2)} 秒`, evidence: `${J}上肢の1動作あたり ${fmt(X.dur, 2)} 秒`, frame: X.frame });
    }
    if (Number.isFinite(X.curv)) {
      const sv = sev(X.curv, [1.35, 1.6, 2.0]);
      metrics.push(metric(`${J} 軌道の曲がり（経路長/直線距離）`, X.curv, '', '<1.3', statusOf(sv), 2));
      if (sv) findings.push({ id: 'reach_curved', side: s, severity: sv, value: fmt(X.curv, 2), evidence: `${J}手の軌道が迂回（経路長が直線距離の ${fmt(X.curv, 2)} 倍）`, frame: X.frame });
    }
    if (Number.isFinite(X.units)) {
      const sv = sev(X.units, [3, 4, 6]);
      metrics.push(metric(`${J} 運動単位数（速度ピーク数/動作）`, X.units, '', '1〜2', statusOf(sv), 0));
      if (sv) findings.push({ id: 'reach_unsmooth', side: s, severity: sv, value: `${fmt(X.units, 0)}`, evidence: `${J}1動作あたりの速度ピーク ${fmt(X.units, 0)} 個（動きがぎこちなく分節的）`, frame: X.frame });
    }
    if (Number.isFinite(X.trunkRatio)) {
      const tr = Math.max(X.trunkRatio, Number.isFinite(X.trunkTilt) ? X.trunkTilt / 40 : 0);
      const sv = sev(tr, [0.25, 0.4, 0.6]);
      metrics.push(metric(`${J} 体幹の代償（体幹移動/手の移動）`, X.trunkRatio * 100, ' %', '<25 %', statusOf(sv), 0));
      if (sv) findings.push({ id: 'reach_trunk_comp', side: s, severity: sv, value: `${fmt(X.trunkRatio * 100, 0)}%`, evidence: `${J}上肢の操作中に体幹が大きく動く（手の移動の ${fmt(X.trunkRatio * 100, 0)}%、体幹傾斜変化 ${fmt(X.trunkTilt, 0)}°）`, frame: X.frame });
    }
    if (Number.isFinite(X.elbow)) {
      metrics.push(metric(`${J} 動作中の最大肘伸展`, X.elbow, '°', '≥150°（リーチ時）', statusOf(X.elbow < 130 ? 1 : 0), 0));
      if (X.elbow < 130 && X.moves) findings.push({ id: 'reach_elbow_limited', side: s, severity: X.elbow < 110 ? 2 : 1, value: `${fmt(X.elbow, 0)}°`, evidence: `${J}リーチ中の肘伸展が最大 ${fmt(X.elbow, 0)}° にとどまる`, frame: X.frame });
    }
    if (Number.isFinite(X.shrug)) {
      metrics.push(metric(`${J} 肩すくめ（肩−耳距離の短縮）`, X.shrug * 100, ' %', '<20 %', statusOf(sev(X.shrug, [0.25, 0.4, 0.55])), 0));
      if (X.shrug >= 0.25) findings.push({ id: 'shrug', side: s, severity: sev(X.shrug, [0.25, 0.4, 0.55]), value: `${fmt(X.shrug * 100, 0)}%`, evidence: `${J}上肢操作中に肩甲帯が挙上（肩−耳距離が ${fmt(X.shrug * 100, 0)}% 短縮）`, frame: X.frame });
    }
    if (Number.isFinite(X.apMax) && X.handRatio > 0.3) {
      metrics.push(metric(`${J} 最大手指開排（母指−示指間/手長）`, X.apMax, '', '≥0.9', statusOf(X.apMax < 0.6 ? 1 : 0), 2));
      if (X.apMax < 0.6) findings.push({ id: 'finger_ext_limited', side: s, severity: X.apMax < 0.4 ? 2 : 1, value: fmt(X.apMax, 2), evidence: `${J}物品把持前の手指の開きが小さい（母指−示指間 手長比 ${fmt(X.apMax, 2)}）`, frame: X.frame });
    }
    if (X.tremor && X.tremor.ratio > 8 && toU(X.tremor.rms) > (Number.isFinite(cmPerPx) ? 0.25 : 0.006)) {
      findings.push({ id: 'tremor', side: s, severity: X.tremor.ratio > 20 ? 2 : 1, value: `${fmt(X.tremor.freq, 1)} Hz`, evidence: `${J}手に ${fmt(X.tremor.freq, 1)} Hz の律動的な揺れ（振戦の疑い、振幅 ${u(toU(X.tremor.rms) * 2.8, 2)}）` });
      metrics.push(metric(`${J} 振戦の卓越周波数`, X.tremor.freq, ' Hz', '—', 'warn', 1));
    }
  }
  if (res.L && res.R) {
    const aff = affected === 'L' || affected === 'R' ? affected : null;
    const ratio = aff ? res[aff].activeTime / Math.max(0.01, res[aff === 'L' ? 'R' : 'L'].activeTime) : NaN;
    if (aff) {
      metrics.push(metric('患側/健側 上肢使用比（活動時間）', ratio, '', '≥0.7', statusOf(sev(ratio, [0.6, 0.35, 0.15], false)), 2));
      if (ratio < 0.6) findings.push({ id: 'hand_nonuse', side: aff, severity: sev(ratio, [0.6, 0.35, 0.15], false), value: fmt(ratio, 2), evidence: `患側（${SIDE_JA[aff]}）上肢の使用が健側の ${fmt(ratio * 100, 0)}%（学習性不使用の可能性）` });
    } else {
      const si = symmetryIndex(res.L.dur, res.R.dur);
      if (si > 30) notes.push(`左右の動作時間に差があります（左 ${fmt(res.L.dur, 2)} 秒・右 ${fmt(res.R.dur, 2)} 秒）。`);
    }
  }
  if (!Number.isFinite(cmPerPx)) notes.push('身長を入力すると、手の移動速度・距離を cm 単位で表示します。');
  notes.push('机上動作は、机・上半身・両手が映るよう斜め前方または正面から撮影すると精度が上がります。');
  const t = frames.map((f) => f.t);
  if (speedSeries.L || speedSeries.R) series.push({ title: `手の移動速度（${unit}/秒）`, unit, lines: [...(speedSeries.L ? [{ label: '左', data: speedSeries.L }] : []), ...(speedSeries.R ? [{ label: '右', data: speedSeries.R }] : [])] });
  if ((apSeries.L || []).some(Number.isFinite) || (apSeries.R || []).some(Number.isFinite)) series.push({ title: '手指の開き（母指−示指間 / 手長）', unit: '', lines: [...(apSeries.L ? [{ label: '左', data: apSeries.L }] : []), ...(apSeries.R ? [{ label: '右', data: apSeries.R }] : [])] });
  series.push({ title: '体幹の傾き', unit: '°', lines: [{ label: '体幹', data: trunk }], band: [0, 8] });
  void t;
  return { metrics, findings, series, notes, extras: { res } };
}

// ───────────────────────────────────────────── 手指の細かい動き
export function analyzeHand(frames, { fps, affected }) {
  const n = frames.length;
  const metrics = [], findings = [], notes = [], series = [];
  const res = {};
  const flexLines = []; const apLines = [];
  for (const s of ['L', 'R']) {
    const hs = handSeries(frames, s);
    const cnt = hs.filter(Boolean).length;
    if (cnt < fps * 0.8) continue;
    const J = SIDE_JA[s];
    const flex = {};
    for (const [name, ids] of Object.entries(FINGERS)) flex[name] = smooth(interpolate(hs.map((h) => (h ? fingerFlex(h, ids) : NaN)), Math.round(fps * 0.3)), 3);
    const ap = smooth(interpolate(hs.map((h) => (h ? aperture(h) : NaN)), Math.round(fps * 0.3)), 3);
    const meanFlex = flex.示指.map((_, i) => mean(['示指', '中指', '環指', '小指'].map((f) => flex[f][i])));
    // 指の可動範囲
    const rom = {}; for (const f of Object.keys(FINGERS)) rom[f] = percentile(flex[f], 0.97) - percentile(flex[f], 0.03);
    const romMean = mean(['示指', '中指', '環指', '小指'].map((f) => rom[f]));
    const extMin = percentile(meanFlex, 0.03), flexMax = percentile(meanFlex, 0.97);
    // 母指−示指タッピング
    const taps = findPeaks(ap, { minDist: Math.max(2, Math.round(fps * 0.12)), prominence: 0.15 });
    const troughs = findPeaks(ap.map((v) => -v), { minDist: Math.max(2, Math.round(fps * 0.12)), prominence: 0.15 });
    let tap = null;
    if (taps.length >= 4) {
      const intervals = taps.slice(1).map((p, k) => (p - taps[k]) / fps);
      const amps = taps.map((p) => { const tr = troughs.filter((q) => Math.abs(q - p) < fps * 0.6); return tr.length ? ap[p] - min(tr.map((q) => ap[q])) : NaN; }).filter(Number.isFinite);
      const third = Math.max(1, Math.floor(amps.length / 3));
      tap = {
        count: taps.length, freq: 1 / median(intervals), cv: std(intervals) / mean(intervals),
        amp: median(amps), decrement: amps.length >= 6 ? mean(amps.slice(-third)) / mean(amps.slice(0, third)) : NaN,
        hesitations: intervals.filter((x) => x > 2 * median(intervals)).length,
      };
    }
    // 母指対立: 母指先端と各指先端の最小距離（手長比）
    const opp = {};
    for (const [name, tip] of [['示指', 8], ['中指', 12], ['環指', 16], ['小指', 20]]) opp[name] = min(hs.map((h) => (h ? aperture(h, 4, tip) : NaN)));
    const tr = tremorSpectrum(hs.map((h) => (h ? h.lm[8].y : NaN)), fps);
    res[s] = { cnt, rom, romMean, extMin, flexMax, tap, opp, tremor: tr, frameFlex: hs.findIndex(Boolean) + argmaxSafe(meanFlex.slice(hs.findIndex(Boolean))) };
    flexLines.push({ label: J, data: meanFlex }); apLines.push({ label: J, data: ap });

    metrics.push(metric(`${J} 手指屈曲の可動範囲（示〜小指の平均）`, romMean, '°', '≥150°（握り−開き）', statusOf(sev(romMean, [120, 80, 40], false)), 0));
    if (romMean < 120) findings.push({ id: 'finger_rom_limited', side: s, severity: sev(romMean, [120, 80, 40], false), value: `${fmt(romMean, 0)}°`, evidence: `${J}手指の屈伸の可動範囲が ${fmt(romMean, 0)}°（指ごと: ${['示指', '中指', '環指', '小指'].map((f) => `${f} ${fmt(rom[f], 0)}°`).join('・')}）`, frame: res[s].frameFlex });
    metrics.push(metric(`${J} 最大伸展時の指屈曲（残存屈曲）`, extMin, '°', '<30°', statusOf(sev(extMin, [35, 60, 90])), 0));
    if (extMin >= 35) findings.push({ id: 'finger_ext_limited', side: s, severity: sev(extMin, [35, 60, 90]), value: `${fmt(extMin, 0)}°`, evidence: `${J}手指を伸ばしたときも屈曲が ${fmt(extMin, 0)}° 残る（手指伸展の不足）` });
    metrics.push(metric(`${J} 最大握り時の指屈曲`, flexMax, '°', '≥180°', statusOf(sev(flexMax, [170, 120, 80], false)), 0));
    if (flexMax < 170 && romMean >= 40) findings.push({ id: 'grip_incomplete', side: s, severity: sev(flexMax, [170, 120, 80], false), value: `${fmt(flexMax, 0)}°`, evidence: `${J}握り込み時の指屈曲が ${fmt(flexMax, 0)}°（完全な握りに達していない）`, frame: res[s].frameFlex });
    if (tap) {
      const svF = sev(tap.freq, [2.0, 1.5, 1.0], false);
      metrics.push(metric(`${J} タッピング回数`, tap.count, ' 回', '', 'ok', 0));
      metrics.push(metric(`${J} タッピング頻度`, tap.freq, ' 回/秒', '≥2.5 回/秒', statusOf(svF), 2));
      if (svF) findings.push({ id: 'tap_slow', side: s, severity: svF, value: `${fmt(tap.freq, 2)} 回/秒`, evidence: `${J}母指−示指タッピングが ${fmt(tap.freq, 2)} 回/秒と遅い` });
      metrics.push(metric(`${J} タッピング振幅（手長比）`, tap.amp, '', '≥0.6', statusOf(sev(tap.amp, [0.5, 0.35, 0.2], false)), 2));
      if (tap.amp < 0.5) findings.push({ id: 'tap_small', side: s, severity: sev(tap.amp, [0.5, 0.35, 0.2], false), value: fmt(tap.amp, 2), evidence: `${J}タッピングの開きが小さい（手長比 ${fmt(tap.amp, 2)}）` });
      if (Number.isFinite(tap.decrement)) {
        metrics.push(metric(`${J} 振幅の減衰（後半/前半）`, tap.decrement * 100, ' %', '≥80 %', statusOf(sev(tap.decrement, [0.75, 0.6, 0.4], false)), 0));
        if (tap.decrement < 0.75) findings.push({ id: 'tap_decrement', side: s, severity: sev(tap.decrement, [0.75, 0.6, 0.4], false), value: `${fmt(tap.decrement * 100, 0)}%`, evidence: `${J}反復とともに振幅が減少（後半は前半の ${fmt(tap.decrement * 100, 0)}%）` });
      }
      metrics.push(metric(`${J} リズムのばらつき（CV）`, tap.cv * 100, ' %', '<20 %', statusOf(sev(tap.cv, [0.2, 0.3, 0.45])), 0));
      if (tap.cv >= 0.2 || tap.hesitations) findings.push({ id: 'tap_irregular', side: s, severity: Math.max(1, sev(tap.cv, [0.2, 0.3, 0.45])), value: `CV ${fmt(tap.cv * 100, 0)}%`, evidence: `${J}タッピングのリズムが不規則（CV ${fmt(tap.cv * 100, 0)}%、途切れ ${tap.hesitations} 回）` });
    }
    const oppBad = Object.entries(opp).filter(([, v]) => v > 0.3);
    metrics.push(metric(`${J} 母指対立（小指との最小距離/手長）`, opp.小指, '', '<0.25（接触）', statusOf(opp.小指 > 0.3 ? (opp.小指 > 0.6 ? 2 : 1) : 0), 2));
    if (oppBad.length && Number.isFinite(opp.小指) && opp.小指 > 0.3) findings.push({ id: 'opposition_limited', side: s, severity: opp.小指 > 0.6 ? 2 : 1, value: oppBad.map(([k]) => k).join('・'), evidence: `${J}母指が ${oppBad.map(([k, v]) => `${k}（${fmt(v, 2)}）`).join('・')} に届いていない（対立・指尖つまみの制限）` });
    if (tr && tr.ratio > 8 && tr.rms > 0.002) findings.push({ id: 'tremor', side: s, severity: tr.ratio > 20 ? 2 : 1, value: `${fmt(tr.freq, 1)} Hz`, evidence: `${J}手指に ${fmt(tr.freq, 1)} Hz の律動的な揺れ（振戦の疑い）` });
  }
  if (!Object.keys(res).length) notes.push('手を検出できませんでした。手全体が大きく映るように撮影してください（手のひらをカメラに向けると精度が上がります）。');
  if (res.L && res.R) {
    const si = symmetryIndex(res.L.romMean, res.R.romMean);
    if (si > 20) { const low = res.L.romMean < res.R.romMean ? 'L' : 'R'; findings.push({ id: 'hand_asym', side: low, severity: si > 40 ? 2 : 1, value: `SI ${fmt(si, 0)}%`, evidence: `手指可動範囲の左右差（左 ${fmt(res.L.romMean, 0)}°・右 ${fmt(res.R.romMean, 0)}°）` }); }
    if (res.L.tap && res.R.tap) { const s2 = symmetryIndex(res.L.tap.freq, res.R.tap.freq); if (s2 > 20) notes.push(`タッピング頻度に左右差（左 ${fmt(res.L.tap.freq, 2)}・右 ${fmt(res.R.tap.freq, 2)} 回/秒）`); }
  }
  notes.push('手指の評価課題例: ①グー・パーの反復 ②母指と示指のタッピング（できるだけ速く大きく 10 回以上）③母指と各指の対立（指折り）。');
  void affected; void n;
  if (flexLines.length) series.push({ title: '手指の屈曲角（示〜小指の平均, MCP+PIP+DIP）', unit: '°', lines: flexLines });
  if (apLines.length) series.push({ title: '母指−示指間の距離（手長比）', unit: '', lines: apLines });
  return { metrics, findings, series, notes, extras: { res } };
}

function argmaxSafe(arr) { let bi = 0, bv = -Infinity; arr.forEach((v, i) => { if (Number.isFinite(v) && v > bv) { bv = v; bi = i; } }); return bi; }
