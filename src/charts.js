// 時系列グラフ（Canvas）
import { COLOR_L, COLOR_R } from './pose.js';

const PALETTE = { 左: COLOR_L, 右: COLOR_R };
const FALLBACK = ['#0f766e', '#7c3aed', '#64748b'];

export function drawChart(canvas, series, t, { cursor = null } = {}) {
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth || 600, cssH = canvas.clientHeight || 200;
  canvas.width = cssW * dpr; canvas.height = cssH * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const W = cssW - pad.l - pad.r, H = cssH - pad.t - pad.b;
  const all = series.lines.flatMap((l) => l.data.filter(Number.isFinite));
  const allT = series.lines.map((l) => l.t || t).filter((a) => a && a.length);
  if (!all.length || !allT.length) { ctx.fillStyle = '#94a3b8'; ctx.font = '12px sans-serif'; ctx.fillText('データなし', pad.l + 10, pad.t + 20); return null; }
  let lo = Math.min(...all), hi = Math.max(...all);
  if (series.band) { lo = Math.min(lo, series.band[0]); hi = Math.max(hi, series.band[1]); }
  const span = hi - lo || 1; lo -= span * 0.08; hi += span * 0.08;
  const t0 = Math.min(...allT.map((a) => a[0])), t1 = Math.max(...allT.map((a) => a[a.length - 1])) || 1;
  const X = (tt) => pad.l + ((tt - t0) / (t1 - t0 || 1)) * W;
  const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * H;
  // 正常範囲
  if (series.band) {
    ctx.fillStyle = 'rgba(16,185,129,0.10)';
    ctx.fillRect(pad.l, Y(series.band[1]), W, Y(series.band[0]) - Y(series.band[1]));
  }
  // 軸と目盛
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.fillStyle = '#64748b'; ctx.font = '11px -apple-system, sans-serif';
  const ticks = niceTicks(lo, hi, 5);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of ticks) { const y = Y(v); ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + W, y); ctx.stroke(); ctx.fillText(String(+v.toFixed(2)), pad.l - 6, y); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const v of niceTicks(t0, t1, 8)) { const x = X(v); if (x < pad.l || x > pad.l + W) continue; ctx.fillText(`${+v.toFixed(1)}s`, x, pad.t + H + 6); }
  if (lo < 0 && hi > 0) { ctx.strokeStyle = '#94a3b8'; ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(pad.l + W, Y(0)); ctx.stroke(); }
  // イベント（踵接地）
  if (series.events) {
    for (const [side, idxs] of Object.entries(series.events)) {
      ctx.strokeStyle = side === 'L' ? COLOR_L : COLOR_R; ctx.globalAlpha = 0.25; ctx.setLineDash([3, 3]);
      for (const i of idxs) { const x = X(t[i]); ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + H); ctx.stroke(); }
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
  }
  if (series.marks) {
    ctx.fillStyle = '#0f766e';
    for (const i of series.marks) { const x = X(t[i]); ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x - 4, pad.t - 6 + 6); ctx.lineTo(x + 4, pad.t); ctx.fill(); ctx.globalAlpha = 0.2; ctx.fillRect(x - 0.5, pad.t, 1, H); ctx.globalAlpha = 1; }
  }
  // 系列
  series.lines.forEach((line, k) => {
    ctx.strokeStyle = line.color || PALETTE[line.label] || FALLBACK[k % FALLBACK.length]; ctx.lineWidth = 1.8;
    ctx.setLineDash(line.dash || []);
    const lt = line.t || t;
    ctx.beginPath(); let pen = false;
    line.data.forEach((v, i) => {
      if (!Number.isFinite(v)) { pen = false; return; }
      const x = X(lt[i]), y = Y(v);
      if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke(); ctx.setLineDash([]);
  });
  if (cursor != null) {
    const x = X(cursor); ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + H); ctx.stroke();
  }
  return { xToTime: (px) => t0 + ((px - pad.l) / W) * (t1 - t0) };
}

function niceTicks(lo, hi, n) {
  const span = hi - lo; if (!(span > 0)) return [lo];
  const raw = span / n; const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || mag * 10;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

export function legendHtml(series) {
  return series.lines.map((l, k) => `<span class="lg"><i style="background:${l.color || PALETTE[l.label] || FALLBACK[k % FALLBACK.length]}"></i>${l.label}</span>`).join('') +
    (series.band ? '<span class="lg"><i class="band"></i>目安範囲</span>' : '');
}
