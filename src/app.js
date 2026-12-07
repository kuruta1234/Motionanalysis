// アプリ本体（UI・再生・解析フロー・結果表示・レポート）
import { initPose, initHands, detectAll, detectInRegion, detectHands, drawSkeleton, drawHand, beginSequence, MARKER_POINTS, MARKER_NAMES, LEFT, RIGHT, COLOR_L, COLOR_R } from './pose.js';
import { applyEdits, setKey, deltaAt, editStats, toggleSwap } from './editor.js';
import { postprocess } from './postproc.js';
const quality = () => document.querySelector('#quality')?.value || 'heavy';
import { PersonTracker, assignHands } from './tracker.js';
import { CHANGELOG } from './changelog.js';
import { VIEW_STYLES } from './viewer3d.js';

// バージョン（package.json の version。表示は「大きな更新.小さな更新」）
let APP_VERSION = CHANGELOG[0].version;
fetch('../package.json').then((r) => r.json()).then((p) => { APP_VERSION = p.version.split('.').slice(0, 2).join('.'); showVersion(); }).catch(() => {});
function showVersion() {
  document.querySelectorAll('.app-ver').forEach((el) => (el.textContent = 'v' + APP_VERSION));
  document.title = `リハ動作解析 v${APP_VERSION}`;
}
function showAbout() {
  const d = document.createElement('div'); d.className = 'modal';
  d.innerHTML = `<div class="modal-card"><h3>リハ動作解析 <span class="app-ver"></span></h3>
    <p class="muted small">バージョン番号は「大きな更新.小さな更新」です（例: 1.5 → 小さな更新で 1.6、大きな更新で 2.0）。</p>
    ${CHANGELOG.map((c) => `<h4>v${c.version} <span class="muted small">${c.date}</span></h4><ul>${c.items.map((i) => `<li>${i}</li>`).join('')}</ul>`).join('')}
    <div style="text-align:right"><button class="primary">閉じる</button></div></div>`;
  document.body.appendChild(d); showVersion();
  d.onclick = (e) => { if (e.target === d || e.target.tagName === 'BUTTON') d.remove(); };
}
import { analyze, MODES } from './metrics.js';
import { buildPlan } from './knowledge.js';
import { drawChart, legendHtml } from './charts.js';
import { computeAngles3D, summarizeAngles, ANGLE_DEFS } from './angles3d.js';
import { Viewer3D } from './viewer3d.js';
import { fmt, jointAngle, mid } from './signal.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLOR_A = '#14b8a6', COLOR_B = '#f59e0b';
const MODE_LABEL = { ...Object.fromEntries(Object.entries(MODES).map(([k, v]) => [k, v.label])), gait_auto: '歩行（自動判定）' };

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove('show'), ms);
}

// ───────────────────────────────────────────── クリップ（動画 + 解析結果）
class Clip {
  constructor(id) {
    this.id = id;
    this.panel = $('#panel' + id);
    this.stage = $('.stage', this.panel);
    this.video = $('video', this.panel);
    this.canvas = $('canvas.overlay', this.panel);
    this.side = $(`.card[data-clip="${id}"]`);
    this.reset();
    this.drawings = [];
    this.pending = [];
    new ResizeObserver(() => this.layout()).observe(this.stage);
    this.video.addEventListener('loadedmetadata', () => { this.layout(); this.render(); });
    this.canvas.addEventListener('pointerdown', (e) => { if (this.editing && editDown(this, e)) e.stopImmediatePropagation(); }, true);
    this.canvas.addEventListener('pointerdown', (e) => onCanvasClick(this, e));
    this.canvas.addEventListener('pointermove', (e) => editMove(this, e));
    this.canvas.addEventListener('pointerup', (e) => editUp(this, e));
    this.canvas.addEventListener('pointercancel', (e) => editUp(this, e));
  }
  reset() {
    this.file = null; this.name = ''; this.url && URL.revokeObjectURL(this.url); this.url = null;
    this.frames = null; this.fps = 0; this.W = 0; this.H = 0; this.start = 0; this.end = 0;
    this.result = null; this.angles = null; this.plan = null; this.snapshots = {}; this.mode = null;
    this.virtualTime = 0; this.hasVideo = false;
    this.sel = null; this.rawFrames = null; this.edits = {}; this.swaps = []; this.undo = []; this.editing = false; this.hover = -1;
    if (this.side) { updateSelInfo(this); updateEditUI(this); }
  }
  get loaded() { return this.hasVideo || !!this.frames; }
  get duration() { return this.hasVideo ? this.video.duration || 0 : (this.frames ? this.frames[this.frames.length - 1].t + 1 / this.fps : 0); }
  get time() { return this.hasVideo ? this.video.currentTime : this.virtualTime; }
  set time(v) { if (this.hasVideo) this.video.currentTime = v; else this.virtualTime = v; this.render(); }
  get srcW() { return this.hasVideo ? this.video.videoWidth : this.W; }
  get srcH() { return this.hasVideo ? this.video.videoHeight : this.H; }

  async loadFile(file) {
    this.reset();
    this.file = file; this.name = file.name;
    this.url = URL.createObjectURL(file);
    this.video.src = this.url;
    await new Promise((res, rej) => { this.video.onloadedmetadata = res; this.video.onerror = () => rej(new Error('この動画形式は再生できません')); });
    this.hasVideo = true;
    this.stage.classList.remove('empty');
    $('.fname', this.side).textContent = `${file.name}（${this.video.videoWidth}×${this.video.videoHeight}, ${this.video.duration.toFixed(1)} 秒）`;
    $('.tStart', this.side).value = 0;
    $('.tEnd', this.side).value = this.video.duration.toFixed(1);
    $('.analyze', this.side).disabled = false;
    $('.selPerson', this.side).disabled = false; $('.selRegion', this.side).disabled = false;
    this.layout(); this.render();
  }

  layout() {
    const sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    const vw = this.srcW, vh = this.srcH;
    if (!vw || !vh || !sw || !sh) return;
    const s = Math.min(sw / vw, sh / vh);
    const w = Math.round(vw * s), h = Math.round(vh * s);
    const left = Math.round((sw - w) / 2), top = Math.round((sh - h) / 2);
    for (const el of [this.video, this.canvas]) Object.assign(el.style, { width: w + 'px', height: h + 'px', left: left + 'px', top: top + 'px' });
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    this.dispW = w; this.dispH = h;
    this.render();
  }

  frameIndexAt(time) {
    const f = this.frames; if (!f || !f.length) return -1;
    if (time < f[0].t - 1 / this.fps || time > f[f.length - 1].t + 1 / this.fps) return -1;
    let lo = 0, hi = f.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (f[m].t < time) lo = m + 1; else hi = m; }
    if (lo > 0 && Math.abs(f[lo - 1].t - time) < Math.abs(f[lo].t - time)) lo--;
    return lo;
  }

  render(liveLm = null, liveHands = null) {
    const ctx = this.canvas.getContext('2d'); if (!this.dispW) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.dispW, this.dispH);
    const w = this.dispW, h = this.dispH;
    const idx = this.frameIndexAt(this.time);
    const lm = liveLm || (idx >= 0 ? this.frames[idx].lm : null);
    // 軌跡
    const trail = $('#trail').value;
    if (trail && this.frames) {
      const pt = (f) => {
        if (!f.lm) return null;
        if (trail === 'pelvis') return mid(f.lm[23], f.lm[24]);
        if (trail === 'shoulders') return mid(f.lm[11], f.lm[12]);
        const p = f.lm[+trail]; return p && p.visibility >= 0.3 ? p : null;
      };
      ctx.lineWidth = 2; ctx.lineJoin = 'round';
      const pts = this.frames.map(pt);
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? 'rgba(250,204,21,0.35)' : 'rgba(250,204,21,0.95)';
        ctx.beginPath(); let pen = false;
        const endI = pass === 0 ? pts.length - 1 : Math.max(0, idx);
        for (let i = 0; i <= endI; i++) {
          const p = pts[i]; if (!p) { pen = false; continue; }
          if (!pen) { ctx.moveTo(p.x * w, p.y * h); pen = true; } else ctx.lineTo(p.x * w, p.y * h);
        }
        ctx.stroke();
      }
    }
    const handsNow = liveHands || (idx >= 0 ? this.frames[idx].hands : null);
    if ($('#showSkel').checked && handsNow) handsNow.forEach((hd) => drawHand(ctx, hd, w, h, { scale: Math.max(0.7, Math.min(1.4, w / 600)) }));
    if (($('#showSkel').checked || this.editing) && lm) {
      drawSkeleton(ctx, lm, w, h, { scale: Math.max(0.6, Math.min(1.4, w / 700)) });
      if ($('#showAngles').checked && idx >= 0 && this.angles && !this.editing) drawAngleLabels(ctx, lm, this.angles, idx, w, h);
      if (this.editing && idx >= 0) drawEditHandles(ctx, this, idx, lm, w, h);
    }
    // 骨格推定前: 選択した人物を表示
    if (!this.frames && this.sel && Math.abs(this.time - this.sel.t) < 0.2) {
      const b = this.sel.box, pad = 0.02;
      if (this.sel.lm) drawSkeleton(ctx, this.sel.lm, w, h, { color: '#22d3ee', scale: 0.8 });
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect((b.x0 - pad) * w, (b.y0 - pad) * h, (b.w + pad * 2) * w, (b.h + pad * 2) * h); ctx.setLineDash([]);
      const lx = Math.min(w - 70, Math.max(0, (b.x0 - pad) * w)), ly = Math.max(0, (b.y0 - pad) * h - 22);
      ctx.fillStyle = '#22d3ee'; ctx.fillRect(lx, ly, 68, 20); ctx.fillStyle = '#0f172a'; ctx.font = '700 12px -apple-system, sans-serif'; ctx.fillText(this.sel.lm ? '解析対象' : '指定範囲', lx + 9, ly + 14);
    }
    drawMeasurements(ctx, this, w, h);
  }

  syncControls() {
    $('.analyze', this.side).disabled = !this.hasVideo;
    $('.selPerson', this.side).disabled = !this.hasVideo;
    $('.selRegion', this.side).disabled = !this.hasVideo;
  }
}

function drawAngleLabels(ctx, lm, angles, i, w, h) {
  const items = [
    [25, 'kneeFlex_L'], [26, 'kneeFlex_R'], [23, 'hipFlex_L'], [24, 'hipFlex_R'],
    [13, 'elbowFlex_L'], [14, 'elbowFlex_R'], [11, 'shoulderFlex_L'], [12, 'shoulderFlex_R'], [27, 'ankleDF_L'], [28, 'ankleDF_R'],
  ];
  ctx.font = `600 ${Math.max(10, Math.round(w / 60))}px -apple-system, sans-serif`;
  for (const [k, key] of items) {
    const p = lm[k], v = angles[key]?.[i];
    if (!p || p.visibility < 0.5 || !Number.isFinite(v)) continue;
    const txt = `${Math.round(v)}°`;
    const x = p.x * w + 8, y = p.y * h - 6;
    const tw = ctx.measureText(txt).width;
    ctx.fillStyle = 'rgba(15,23,42,.75)'; ctx.fillRect(x - 3, y - 12, tw + 6, 16);
    ctx.fillStyle = '#fff'; ctx.fillText(txt, x, y);
  }
}

// ───────────────────────────────────────────── 計測ツール（角度・距離）
let tool = null;
function onCanvasClick(clip, e) {
  if (!tool || !clip.dispW) return;
  const r = clip.canvas.getBoundingClientRect();
  const p = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  clip.pending.push(p);
  const need = tool === 'angle' ? 3 : 2;
  if (clip.pending.length >= need) { clip.drawings.push({ type: tool, pts: clip.pending.slice(0, need) }); clip.pending = []; }
  clip.render();
}
function drawMeasurements(ctx, clip, w, h) {
  const sw = clip.srcW, sh = clip.srcH;
  const toPx = (p) => ({ x: p.x * w, y: p.y * h });
  const toSrc = (p) => ({ x: p.x * sw, y: p.y * sh });
  const label = (txt, at) => {
    ctx.font = '600 12px -apple-system, sans-serif';
    const tw = ctx.measureText(txt).width;
    ctx.fillStyle = 'rgba(250,250,250,.95)'; ctx.fillRect(at.x + 6, at.y - 18, tw + 8, 18);
    ctx.fillStyle = '#0f172a'; ctx.fillText(txt, at.x + 10, at.y - 5);
  };
  const all = [...clip.drawings, ...(clip.pending.length ? [{ type: tool, pts: clip.pending, partial: true }] : [])];
  for (const d of all) {
    const P = d.pts.map(toPx);
    ctx.strokeStyle = '#facc15'; ctx.fillStyle = '#facc15'; ctx.lineWidth = 2;
    ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    P.forEach((p) => { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); });
    if (d.partial) continue;
    const S = d.pts.map(toSrc);
    if (d.type === 'angle') label(`${jointAngle(S[0], S[1], S[2]).toFixed(1)}°`, P[1]);
    else {
      const dx = S[1].x - S[0].x, dy = S[1].y - S[0].y;
      if (d.type === 'vertical') {
        const a = Math.abs(Math.atan2(dx, -dy) * 180 / Math.PI); const v = a > 90 ? 180 - a : a;
        ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(250,204,21,.6)'; ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y - 60); ctx.lineTo(P[0].x, P[0].y + 60); ctx.stroke(); ctx.setLineDash([]);
        label(`鉛直から ${v.toFixed(1)}°`, P[1]);
      } else if (d.type === 'horizontal') {
        const a = Math.abs(Math.atan2(-dy, dx) * 180 / Math.PI); const v = a > 90 ? 180 - a : a;
        ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(250,204,21,.6)'; ctx.beginPath(); ctx.moveTo(P[0].x - 60, P[0].y); ctx.lineTo(P[0].x + 60, P[0].y); ctx.stroke(); ctx.setLineDash([]);
        label(`水平から ${v.toFixed(1)}°`, P[1]);
      } else {
        const px = Math.hypot(dx, dy);
        const cm = pxToCm(clip, px);
        label(Number.isFinite(cm) ? `${cm.toFixed(1)} cm（推定）` : `${px.toFixed(0)} px`, P[1]);
      }
    }
  }
}
/** 身長入力時: 現在フレームの脚長（画素）から cm 換算 */
function pxToCm(clip, px) {
  const hcm = +$('#pHeight').value; const i = clip.frameIndexAt(clip.time);
  if (!(hcm > 0) || i < 0 || !clip.frames[i].lm) return NaN;
  const lm = clip.frames[i].lm; const sw = clip.srcW, sh = clip.srcH;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * sw, (lm[a].y - lm[b].y) * sh);
  const leg = Math.max(d(23, 25) + d(25, 27), d(24, 26) + d(26, 28));
  return leg ? (px / leg) * hcm * 0.49 : NaN;
}

// ───────────────────────────────────────────── 状態
const A = new Clip('A');
const B = new Clip('B');
const viewer = new Viewer3D($('#c3d'));
let playing = false;
let rafId = 0;
let lastTick = 0;

function master() { return A.loaded ? A : B; }
function bTimeFor(tA) { return B.start + (tA - A.start); }

// ───────────────────────────────────────────── 再生制御（A を基準に B を同期）
function updateTimeUI() {
  const m = master(); const d = m.duration || 0;
  $('#seek').value = d ? Math.round((m.time / d) * 1000) : 0;
  $('#timeLabel').textContent = `${m.time.toFixed(2)} / ${d.toFixed(2)} s`;
  update3D();
  updateChartCursors();
}

function setTime(t) {
  const m = master(); t = Math.max(0, Math.min(m.duration || 0, t));
  m.time = t;
  if (m === A && B.loaded && compareActive()) B.time = Math.max(0, Math.min(B.duration, bTimeFor(t)));
  updateTimeUI();
}

function compareActive() { return B.loaded && !$('#panelB').classList.contains('hidden'); }

function tick(now) {
  if (!playing) return;
  const m = master();
  const rate = +$('#rate').value;
  if (!m.hasVideo) {
    m.virtualTime += ((now - lastTick) / 1000) * rate;
    if (m.virtualTime >= m.duration) { m.virtualTime = 0; }
  }
  lastTick = now;
  if (m === A && compareActive()) {
    const tb = bTimeFor(A.time);
    if (B.hasVideo) {
      if (Math.abs(B.video.currentTime - tb) > 0.12) B.video.currentTime = Math.max(0, Math.min(B.duration, tb));
    } else B.virtualTime = tb;
    B.render();
  }
  m.render();
  updateTimeUI();
  rafId = requestAnimationFrame(tick);
}

function play() {
  if (playing) return pause();
  const m = master(); if (!m.loaded) return;
  playing = true; $('#btnPlay').textContent = '❚❚ 停止';
  const rate = +$('#rate').value;
  for (const c of [A, B]) if (c.hasVideo && (c === m || compareActive())) { c.video.playbackRate = rate; c.video.play().catch(() => {}); }
  lastTick = performance.now(); rafId = requestAnimationFrame(tick);
}
function pause() {
  playing = false; $('#btnPlay').textContent = '▶ 再生';
  for (const c of [A, B]) if (c.hasVideo) c.video.pause();
  cancelAnimationFrame(rafId);
  setTime(master().time);
}
for (const c of [A, B]) c.video.addEventListener('ended', () => { if (c === master()) pause(); });
for (const c of [A, B]) c.video.addEventListener('seeked', () => c.render());

$('#btnPlay').onclick = play;
$('#seek').oninput = (e) => { const m = master(); setTime((+e.target.value / 1000) * (m.duration || 0)); };
$('#rate').onchange = () => { for (const c of [A, B]) if (c.hasVideo) c.video.playbackRate = +$('#rate').value; };
const stepFrame = (dir) => { pause(); const m = master(); const dt = m.fps ? 1 / m.fps : 1 / 30; setTime(m.time + dir * dt); };
$('#btnStepF').onclick = () => stepFrame(1);
$('#btnStepB').onclick = () => stepFrame(-1);
for (const id of ['showSkel', 'showAngles', 'trail']) $('#' + id).addEventListener('change', () => { A.render(); B.render(); });
$$('[data-view]').forEach((b) => (b.onclick = () => viewer.setView(b.dataset.view)));
$('#walk3d').onchange = () => update3D();
$$('[data-style]').forEach((b) => (b.onclick = () => {
  viewer.setStyle(b.dataset.style);
  $$('[data-style]').forEach((x) => x.classList.toggle('on', x === b));
  try { localStorage.setItem('viewStyle', b.dataset.style); } catch {}
}));
{ const st = (() => { try { return localStorage.getItem('viewStyle'); } catch { return null; } })(); if (st && VIEW_STYLES[st]) $(`[data-style="${st}"]`)?.click(); }
$('#verBadge').onclick = showAbout;
{ const q = (() => { try { return localStorage.getItem('quality'); } catch { return null; } })(); if (q) $('#quality').value = q; }
$('#quality').onchange = () => { try { localStorage.setItem('quality', $('#quality').value); } catch {} initPose(quality()).catch(() => {}); };
showVersion();
$$('#toolSeg button').forEach((b) => (b.onclick = () => {
  tool = tool === b.dataset.tool ? null : b.dataset.tool;
  $$('#toolSeg button').forEach((x) => x.classList.toggle('on', x.dataset.tool === tool));
  for (const c of [A, B]) { c.pending = []; c.canvas.classList.toggle('tool', !!tool); c.canvas.style.pointerEvents = tool || c.editing ? 'auto' : 'none'; c.render(); }
  if (tool) toast(tool === 'angle' ? '3点をクリック（2点目が角の頂点）' : '2点をクリック');
}));
$('#btnClearDraw').onclick = () => { for (const c of [A, B]) { c.drawings = []; c.pending = []; c.render(); } };
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); play(); }
  if (e.code === 'ArrowRight') { e.preventDefault(); stepFrame(1); }
  if (e.code === 'ArrowLeft') { e.preventDefault(); stepFrame(-1); }
  if (e.code === 'Escape' && tool) $(`#toolSeg button[data-tool="${tool}"]`).click();
});

function enablePlayback() {
  const on = A.loaded || B.loaded;
  for (const id of ['btnPlay', 'seek', 'btnStepB', 'btnStepF']) $('#' + id).disabled = !on;
}

// ───────────────────────────────────────────── 3D 表示とライブ角度
function update3D() {
  const sk = [];
  const iA = A.frameIndexAt(A.time);
  if (iA >= 0 && !A.frames[iA].world && A.frames[iA].hands?.length) sk.push({ world: null, hands: A.frames[iA].hands });
  const motion = (c, i) => {
    const f = c.frames[i]; if (!f.root || !$('#walk3d')?.checked) return {};
    const trail = [];
    for (let j = Math.max(0, i - Math.round(c.fps * 4)); j <= i; j++) if (c.frames[j]?.root) trail.push(c.frames[j].root);
    return { root: f.root, lift: f.lift, floorY: f.floorY, trail };
  };
  if (iA >= 0 && A.frames[iA].world) sk.push({ ...motion(A, iA), world: A.frames[iA].world, hands: A.frames[iA].hands, label: compareActive() && B.frames ? 'A ' + (A.name || '') : '', color: compareActive() && B.frames ? COLOR_A : null });
  if (compareActive() && B.frames) {
    const iB = B.frameIndexAt(B.time);
    if (iB >= 0 && B.frames[iB].world) sk.push({ lift: motion(B, iB).lift, world: B.frames[iB].world, hands: B.frames[iB].hands, color: COLOR_B, alpha: 0.85, label: 'B ' + $('#labelB').value });
  }
  // ライブ角度
  const live = $('#live');
  const showLive = iA >= 0 && !!A.angles && !!A.frames[iA].lm;
  viewer.centerX = showLive ? 0.36 : 0.5;
  viewer.set(sk);
  if (!showLive) { live.innerHTML = ''; live.style.display = 'none'; return; }
  live.style.display = 'block';
  const rows = [['体幹前傾', 'trunkFlex'], ['体幹側屈', 'trunkLat'], ['肩屈曲', 'shoulderFlex'], ['肩外転', 'shoulderAbd'], ['肘屈曲', 'elbowFlex'], ['股屈曲', 'hipFlex'], ['股外転', 'hipAbd'], ['膝屈曲', 'kneeFlex'], ['足背屈', 'ankleDF']];
  const v = (k) => { const x = A.angles[k]?.[iA]; return Number.isFinite(x) ? Math.round(x) + '°' : '—'; };
  live.innerHTML = `<table><tr><th></th><th>左</th><th>右</th></tr>${rows.map(([lb, k]) => A.angles[k] ? `<tr><td>${lb}</td><td class="n" colspan="2" style="text-align:center">${v(k)}</td></tr>` : `<tr><td>${lb}</td><td class="n">${v(k + '_L')}</td><td class="n">${v(k + '_R')}</td></tr>`).join('')}</table>`;
}

// ───────────────────────────────────────────── 動画の読み込み
for (const c of [A, B]) {
  const drop = $('.drop', c.side); const input = $('input[type=file]', drop);
  drop.onclick = () => input.click();
  input.onchange = () => input.files[0] && openVideo(c, input.files[0]);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) openVideo(c, f); };
  $('.setStart', c.side).onclick = () => { $('.tStart', c.side).value = c.time.toFixed(2); };
  $('.setEnd', c.side).onclick = () => { $('.tEnd', c.side).value = c.time.toFixed(2); };
  $('.analyze', c.side).onclick = () => runAnalysis(c);
  $('.selPerson', c.side).onclick = () => selectPersonUI(c, c.time);
  $('.selRegion', c.side).onclick = () => selectPersonUI(c, c.time, { manual: true });
  $('.cancelRun', c.side).onclick = () => { c.cancel = true; $('.cancelRun', c.side).textContent = '中止しています…'; setTimeout(() => ($('.cancelRun', c.side).textContent = '■ 中止'), 1500); };
  $('.proceed', c.side).onclick = () => proceed(c);
  $('.reEdit', c.side).onclick = () => enterEdit(c);
  $('.swapLR', c.side).onclick = () => {
    const i = c.frameIndexAt(c.time); if (i < 0 || !c.rawFrames?.[i]?.lm) return toast('このフレームには骨格がありません');
    pushUndo(c); toggleSwap(c, i, editSpan(c)); applyEdits(c); afterEdit(c); toast('左右を入れ替えました（もう一度押すと元に戻ります）');
  };
  $('.undoEdit', c.side).onclick = () => {
    const u = c.undo.pop(); if (!u) return toast('元に戻す修正がありません');
    Object.assign(c, JSON.parse(u)); applyEdits(c); afterEdit(c);
  };
  $('.resetEdit', c.side).onclick = () => {
    if (!editStats(c).points && !c.swaps.length) return;
    if (!confirm('マーカーの修正をすべて解除しますか？')) return;
    pushUndo(c); c.edits = {}; c.swaps = []; applyEdits(c); afterEdit(c);
  };
}
// ステージへのドロップでも読み込み
$('#panelA .stage').ondragover = (e) => e.preventDefault();
$('#panelA .stage').ondrop = (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) openVideo(A, f); };

async function openVideo(c, file) {
  try {
    pause();
    if (c === B) { $('#panelB').classList.remove('hidden'); $('#vrow').classList.add('compare'); }
    await c.loadFile(file);
    c.drawings = [];
    enablePlayback(); setTime(0);
    renderAll();
    A.layout(); B.layout();
    // 最初に解析する人物を選ぶ
    await selectPersonUI(c, 0);
  } catch (e) { toast('読み込みに失敗しました: ' + e.message, 5000); }
}

$('#btnClearB').onclick = () => {
  pause(); exitEdit(B); B.video.removeAttribute('src'); B.video.load(); B.reset(); B.drawings = [];
  B.stage.classList.add('empty'); $('.fname', B.side).textContent = ''; $('.analyze', B.side).disabled = true;
  $('#panelB').classList.add('hidden'); $('#vrow').classList.remove('compare');
  renderAll(); A.layout(); update3D();
};
$('#labelB').oninput = () => { $('#titleB').textContent = '動画B：' + $('#labelB').value; };

// ───────────────────────────────────────────── 解析
function seekTo(video, t) {
  return new Promise((resolve) => {
    let done = false;
    const fin = () => { if (done) return; done = true; video.removeEventListener('seeked', fin); resolve(); };
    video.addEventListener('seeked', fin);
    setTimeout(fin, 3000);
    video.currentTime = t;
  });
}

const PERSON_COLORS = ['#22d3ee', '#f472b6', '#a3e635', '#facc15'];
const mkBox = (x0, y0, x1, y1) => {
  [x0, x1] = [Math.max(0, Math.min(x0, x1)), Math.min(1, Math.max(x0, x1))]; [y0, y1] = [Math.max(0, Math.min(y0, y1)), Math.min(1, Math.max(y0, y1))];
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
};
const overlap = (a, b) => { const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return w > 0 && h > 0 ? (w * h) / ((a.x1 - a.x0) * (a.y1 - a.y0) || 1) : 0; };
/** 解析する人物をドラッグで囲んで指定する（正規化座標の矩形を返す） */
function drawRegion(c, message) {
  return new Promise((resolve) => {
    c.layout();
    const ctx = c.canvas.getContext('2d'); const w = c.dispW, h = c.dispH; const dpr = window.devicePixelRatio || 1;
    let st = null, cur = null;
    const pos = (e) => { const r = c.canvas.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(2,6,23,.45)'; ctx.fillRect(0, 0, w, h);
      if (st && cur) {
        const x = Math.min(st.x, cur.x) * w, y = Math.min(st.y, cur.y) * h, bw = Math.abs(cur.x - st.x) * w, bh = Math.abs(cur.y - st.y) * h;
        ctx.clearRect(x, y, bw, bh);
        ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 5]); ctx.strokeRect(x, y, bw, bh); ctx.setLineDash([]);
        for (const [px, py] of [[x, y], [x + bw, y], [x, y + bh], [x + bw, y + bh]]) { ctx.fillStyle = '#22d3ee'; ctx.fillRect(px - 4, py - 4, 8, 8); }
      } else {
        ctx.fillStyle = '#e2e8f0'; ctx.font = '600 14px -apple-system, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('解析する人物（頭からつま先まで）をドラッグで囲んでください', w / 2, h / 2); ctx.textAlign = 'start';
      }
    };
    const banner = document.createElement('div'); banner.className = 'pick-banner';
    banner.innerHTML = `<b>範囲を指定</b><span>${message}</span><button class="mini">キャンセル</button>`;
    c.stage.appendChild(banner);
    const prevPE = c.canvas.style.pointerEvents; c.canvas.style.pointerEvents = 'auto'; c.canvas.style.cursor = 'crosshair';
    const onDown = (e) => { e.stopImmediatePropagation(); st = pos(e); cur = st; c.canvas.setPointerCapture(e.pointerId); draw(); };
    const onMove = (e) => { if (!st) return; e.stopImmediatePropagation(); cur = pos(e); draw(); };
    const onUp = (e) => {
      if (!st) return; e.stopImmediatePropagation(); cur = pos(e);
      if (Math.abs(cur.x - st.x) > 0.02 && Math.abs(cur.y - st.y) > 0.04) done(mkBox(st.x, st.y, cur.x, cur.y));
      else { st = cur = null; draw(); }
    };
    const done = (v) => {
      c.canvas.removeEventListener('pointerdown', onDown, true); c.canvas.removeEventListener('pointermove', onMove, true); c.canvas.removeEventListener('pointerup', onUp, true);
      banner.remove(); c.canvas.style.pointerEvents = prevPE; c.canvas.style.cursor = ''; c.render(); resolve(v);
    };
    c.canvas.addEventListener('pointerdown', onDown, true); c.canvas.addEventListener('pointermove', onMove, true); c.canvas.addEventListener('pointerup', onUp, true);
    banner.querySelector('button').onclick = () => done(null);
    draw();
  });
}
/** 複数人が映っている場合に、解析する人物をクリックで選ぶ */
function choosePerson(c, poses) {
  return new Promise((resolve) => {
    c.layout();
    const ctx = c.canvas.getContext('2d'); const w = c.dispW, h = c.dispH; const dpr = window.devicePixelRatio || 1;
    let hover = -1;
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(2,6,23,.35)'; ctx.fillRect(0, 0, w, h);
      poses.forEach((p, i) => {
        const b = p.box; const col = PERSON_COLORS[i % 4];
        drawSkeleton(ctx, p.lm, w, h, { color: col, scale: 0.8, alpha: i === hover ? 1 : 0.8 });
        ctx.strokeStyle = col; ctx.lineWidth = i === hover ? 4 : 2; ctx.setLineDash(i === hover ? [] : [6, 4]);
        const pad = 0.02; ctx.strokeRect((b.x0 - pad) * w, (b.y0 - pad) * h, (b.w + pad * 2) * w, (b.h + pad * 2) * h); ctx.setLineDash([]);
        const lx = Math.min(w - 74, Math.max(0, (b.x0 - pad) * w)), ly0 = (b.y0 - pad) * h - 26, ly = Math.max(28, ly0 < 0 ? (b.y0 - pad) * h + 2 : ly0);
        ctx.fillStyle = col; ctx.fillRect(lx, ly, 72, 24); ctx.fillStyle = '#0f172a'; ctx.font = '700 13px -apple-system, sans-serif'; ctx.fillText(`人物 ${i + 1}`, lx + 10, ly + 17);
      });
    };
    const at = (e) => {
      const r = c.canvas.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      let bi = -1, bd = Infinity;
      poses.forEach((p, i) => { const b = p.box; const inside = x >= b.x0 - 0.03 && x <= b.x1 + 0.03 && y >= b.y0 - 0.03 && y <= b.y1 + 0.03; const d = Math.hypot(x - b.cx, y - b.cy) - (inside ? 10 : 0); if (d < bd) { bd = d; bi = i; } });
      return bi;
    };
    const banner = document.createElement('div'); banner.className = 'pick-banner';
    banner.innerHTML = `<b>解析する人物をクリック</b><span>${poses.length} 人を検出。目的の人物がいなければ「範囲を指定」</span><button class="mini primary manual">範囲を指定</button><button class="mini cancel">キャンセル</button>`;
    c.stage.appendChild(banner);
    const prevPE = c.canvas.style.pointerEvents; c.canvas.style.pointerEvents = 'auto'; c.canvas.style.cursor = 'pointer';
    const done = (v) => { c.canvas.removeEventListener('pointerdown', onDown, true); c.canvas.removeEventListener('pointermove', onMove); banner.remove(); c.canvas.style.pointerEvents = prevPE; c.canvas.style.cursor = ''; resolve(v); };
    const onMove = (e) => { const i = at(e); if (i !== hover) { hover = i; draw(); } };
    const onDown = (e) => { e.stopImmediatePropagation(); done(at(e)); };
    c.canvas.addEventListener('pointerdown', onDown, true); c.canvas.addEventListener('pointermove', onMove);
    banner.querySelector('.cancel').onclick = () => done(null);
    banner.querySelector('.manual').onclick = () => done('manual');
    draw();
  });
}

let busy = false;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function updateSelInfo(c) {
  const el = $('.selInfo', c.side); if (!el) return;
  el.innerHTML = c.sel ? `<span class="ok">✓ 解析対象を選択済み</span>（${c.sel.t.toFixed(1)} 秒の時点）` : c.hasVideo ? '<span class="warn">解析する人物が未選択です</span>' : '';
}

/** 解析する人物を選ぶ。'ok' | 'none' | 'cancel'
 *  自動: AI が画面内の人の体（頭・肩・腰・膝など）を検出し、候補をクリックで選ぶ
 *  範囲指定: ドラッグで囲んだ範囲を拡大して検出（小さく映った人・介助者と重なる人向け） */
async function pickPerson(c, tStart, ptext, { manual = false, allowNone = false } = {}) {
  ptext.textContent = 'AI モデルを準備中…';
  await initPose(quality());
  const v = c.video; const dur = v.duration || 0; const W = v.videoWidth, H = v.videoHeight;
  let t = clamp(tStart, 0, dur), poses = [];
  if (!manual) {
    ptext.textContent = '人物を検出中…';
    for (let k = 0; k < 16 && t <= dur; k++, t += Math.max(0.5, dur / 40)) {
      beginSequence(0); await seekTo(v, t);
      poses = detectAll(v, 0);
      if (poses.length) break;
    }
    if (!poses.length) { t = clamp(tStart, 0, dur); await seekTo(v, t); if (allowNone) return 'none'; }
  }
  if (c === master()) updateTimeUI();
  let choice = 'manual';
  if (poses.length) {
    ptext.textContent = `${poses.length} 人を検出しました。解析する人物をクリックしてください（いなければ「範囲を指定」）`;
    choice = await choosePerson(c, poses);
    if (choice == null) return 'cancel';
  }
  if (choice !== 'manual') {
    c.sel = { t, box: poses[choice].box, lm: poses[choice].lm };
  } else {
    const msg = poses.length || manual ? '解析する人物をドラッグで囲んでください' : '人物を自動で検出できませんでした。解析する人物をドラッグで囲んでください';
    ptext.textContent = msg;
    const rect = await drawRegion(c, msg);
    if (!rect) return 'cancel';
    ptext.textContent = '指定した範囲で人物を検出中…';
    let found = [];
    // 囲んだ範囲の外は塗りつぶして検出（隣の介助者を拾わないように）
    const mask = mkBox(rect.x0 - 0.02, rect.y0 - 0.02, rect.x1 + 0.02, rect.y1 + 0.02);
    const ok = (p) => overlap(p.box, mask) > 0.75 && p.box.h > rect.h * 0.3;
    for (const m of [1.15, 1.5, 1.0]) {
      beginSequence(0); found = detectInRegion(v, 0, rect, W, H, m, mask).filter(ok);
      if (found.length) break;
    }
    const best = found.map((p) => ({ p, o: p.box.w * p.box.h })).sort((x, y) => y.o - x.o)[0];
    if (best) {
      c.sel = { t, box: best.p.box, lm: best.p.lm, manual: true };
      toast('指定した範囲で人物を検出しました');
    } else {
      c.sel = { t, box: rect, lm: null, manual: true };
      toast('範囲内では骨格を検出できませんでした。この範囲を手がかりに追跡します（明るさ・映り方によっては推定できないことがあります）', 6000);
    }
  }
  updateSelInfo(c); c.render();
  return 'ok';
}

async function selectPersonUI(c, t, opts = {}) {
  if (busy || !c.hasVideo) return 'busy';
  busy = true; pause();
  const prog = $('.progress', c.side), bar = $('.bar', prog), ptext = $('.ptext', prog);
  prog.classList.remove('hidden'); bar.style.width = '0%';
  let r = 'error';
  try {
    const hands = ['desk', 'hand'].includes($('#mode').value);
    r = await pickPerson(c, t, ptext, { ...opts, allowNone: hands && !opts.manual });
    ptext.textContent = r === 'ok' ? `人物を選択しました。解析区間を確認して「${$('.analyze', c.side).textContent}」を押してください`
      : r === 'none' ? '人物は検出されませんでした（手指のみで解析できます。人物も解析する場合は「範囲を指定」）'
        : '人物の選択をキャンセルしました';
    if (r === 'ok') toast('解析する人物を選択しました');
  } catch (e) { console.error(e); ptext.textContent = 'エラー: ' + e.message; }
  finally { busy = false; c.render(); }
  return r;
}

async function runAnalysis(c) {
  if (busy || !c.hasVideo) return;
  if (c.rawFrames && (editStats(c).points || c.swaps.length) && !confirm('骨格を推定し直すと、マーカーの修正は破棄されます。続けますか？')) return;
  const mode = $('#mode').value;
  const needHands = mode === 'desk' || mode === 'hand';
  const v = c.video; const dur = v.duration;
  let t0 = Math.max(0, +$('.tStart', c.side).value || 0);
  let t1 = Math.min(dur, +$('.tEnd', c.side).value || dur);
  if (t1 - t0 < 0.5) { t0 = 0; t1 = dur; }
  // ── 解析する人物（未選択・区間外なら解析開始時点で選ぶ）
  if (!c.sel || c.sel.t < t0 - 0.05 || c.sel.t > t1 + 0.05) {
    if (c.sel) toast('選択した時点が解析区間の外のため、解析開始時点で人物を選び直してください', 4500);
    const r = await selectPersonUI(c, t0);
    if (r === 'busy') return;
    if (r !== 'ok' && !(r === 'none' && needHands)) return;
    if (r === 'none') c.sel = null;
  }
  exitEdit(c);
  busy = true; pause(); c.cancel = false;
  const prog = $('.progress', c.side), bar = $('.bar', prog), ptext = $('.ptext', prog);
  prog.classList.remove('hidden'); $('.cancelRun', c.side).classList.remove('hidden');
  const btns = $$('.analyze, .selPerson, .selRegion'); btns.forEach((b) => (b.disabled = true));
  try {
    ptext.textContent = 'AI モデルを準備中…'; bar.style.width = '2%';
    const delegate = await initPose(quality());
    if (needHands) { ptext.textContent = '手指の AI モデルを準備中…'; await initHands(); }
    const W = v.videoWidth, H = v.videoHeight;
    const span = t1 - t0;
    const fps = span <= 30 ? 30 : Math.max(10, Math.floor(1200 / span));
    const n = Math.max(1, Math.floor(span * fps));
    const times = Array.from({ length: n }, (_, k) => t0 + k / fps);
    // 選択した時点から前方へ、次に後方へ追跡する
    const kSel = c.sel ? clamp(Math.round((c.sel.t - t0) * fps), 0, n - 1) : 0;
    const frames = new Array(n);
    const started = performance.now();
    let done = 0;
    const runPass = async (order) => {
      const tracker = new PersonTracker(W / H);
      if (c.sel) { tracker.init(c.sel.box, c.sel.lm); if (!c.sel.lm) tracker.lost = 4; }
      beginSequence(0);
      let clock = 0;
      for (const k of order) {
        if (c.cancel) throw new Error('CANCEL');
        const t = times[k];
        await seekTo(v, t); clock += 1000 / fps;
        let r = null;
        if (c.sel) {
          // 前フレームの位置の周辺だけを切り出し（周囲は塗りつぶし）、拡大して推定
          const sb = tracker.searchBox();
          r = tracker.pick(detectInRegion(v, clock, sb, W, H, 1.1, sb));
          if (!r && tracker.lost > 2) { tracker.lost--; r = tracker.pick(detectAll(v, clock)); }
        }
        const hands = needHands ? assignHands(detectHands(v, clock), r?.lm, W, H) : null;
        frames[k] = { t, lm: r?.lm || null, world: r?.world || null, ...(needHands ? { hands } : {}) };
        done++;
        if (done % 2 === 0) {
          c.render(r?.lm || null, hands);
          const el = (performance.now() - started) / 1000; const eta = (el / done) * (n - done);
          bar.style.width = `${(done / n) * 100}%`;
          ptext.textContent = `骨格を推定中 ${done}/${n} フレーム（残り約 ${Math.ceil(eta)} 秒）`;
          $('#timeLabel').textContent = `${t.toFixed(2)} / ${dur.toFixed(2)} s`;
        }
      }
    };
    await runPass(Array.from({ length: n - kSel }, (_, i) => kSel + i));
    if (kSel > 0) await runPass(Array.from({ length: kSel }, (_, i) => kSel - 1 - i));
    if (c.sel && !frames.some((f) => f.lm)) throw new Error('選択した人物を追跡できませんでした。人物を選び直してください');
    ptext.textContent = '推定結果を補正中（外れ値の除去・補間・平滑化）…';
    await new Promise((r) => setTimeout(r, 10));
    const proc = postprocess(frames, { fps, W, H });
    Object.assign(c, { rawFrames: proc, edits: {}, swaps: [], undo: [], fps, W, H, start: t0, end: t1, delegate, result: null, angles: null, plan: null, snapshots: {} });
    applyEdits(c);
    bar.style.width = '100%';
    ptext.textContent = `骨格の推定が完了（${n} フレーム）。マーカーを確認・修正して「④ 分析へ進む」を押してください`;
    await seekTo(v, times[kSel]);
    renderAll(); setTime(c === A ? times[kSel] : A.loaded ? A.time : times[kSel]);
    enterEdit(c);
    toast('骨格の推定が完了しました。マーカーを確認し、必要ならドラッグで修正してください', 4500);
  } catch (e) {
    if (e.message === 'CANCEL') { ptext.textContent = '骨格の推定を中止しました'; bar.style.width = '0%'; toast('骨格の推定を中止しました'); c.render(); }
    else { console.error(e); ptext.textContent = 'エラー: ' + e.message; toast('解析に失敗しました: ' + e.message, 6000); }
  } finally {
    busy = false; c.cancel = false; $('.cancelRun', c.side).classList.add('hidden'); A.syncControls(); B.syncControls();
  }
}

// ───────────────────────────────────────────── マーカーの確認・修正
const editSpan = (c) => Math.round((+$('.editSpan', c.side).value || 0) * (c.fps || 30));
function pushUndo(c) { c.undo.push(JSON.stringify({ edits: c.edits, swaps: c.swaps })); if (c.undo.length > 60) c.undo.shift(); }
function updateEditUI(c) {
  const box = $('.editbox', c.side); if (!box) return;
  box.classList.toggle('hidden', !c.editing);
  $('.reEdit', c.side).classList.toggle('hidden', c.editing || !c.rawFrames);
  const st = editStats(c);
  $('.editCount', c.side).textContent = st.points || st.swaps ? `修正: ${st.points} か所（${st.frames} フレーム）${st.swaps ? `・左右入れ替え ${st.swaps} フレーム` : ''}` : 'まだ修正はありません';
  $('.proceed', c.side).textContent = c.result ? '④ 修正を反映して再分析' : '④ 分析へ進む';
  let banner = $('.edit-banner', c.stage);
  if (c.editing && !banner) {
    banner = document.createElement('div'); banner.className = 'pick-banner edit-banner';
    banner.innerHTML = '<b>マーカーの確認・修正</b><span>ずれた点をドラッグで修正（◀︎ ▶︎ でコマ送り）</span><button class="mini primary">分析へ進む →</button>';
    banner.querySelector('button').onclick = () => proceed(c);
    c.stage.appendChild(banner);
  } else if (!c.editing && banner) banner.remove();
  c.canvas.classList.toggle('edit', c.editing);
  c.canvas.style.pointerEvents = tool || c.editing ? 'auto' : 'none';
}
function enterEdit(c) {
  if (!c.rawFrames) return;
  c.editing = true; updateEditUI(c); c.render();
  if (!c.result) renderAll();
}
function exitEdit(c) {
  if (!c.editing) return;
  c.editing = false; c.hover = -1; updateEditUI(c); c.render();
}
function afterEdit(c) { updateEditUI(c); c.render(); update3D(); }

async function proceed(c) {
  if (busy || !c.rawFrames) return;
  busy = true; exitEdit(c);
  const prog = $('.progress', c.side), bar = $('.bar', prog), ptext = $('.ptext', prog);
  try {
    ptext.textContent = '動作を解析中…'; bar.style.width = '100%';
    await new Promise((r) => setTimeout(r, 20));
    applyEdits(c);
    computeResults(c);
    ptext.textContent = 'スナップショットを作成中…';
    const keep = c.time;
    await captureSnapshots(c);
    if (c.hasVideo) await seekTo(c.video, keep);
    const st = editStats(c);
    ptext.textContent = `完了（${c.frames.length} フレーム, ${c.fps} fps 解析${st.points ? `・マーカー修正 ${st.points} か所` : ''}）`;
    renderAll(); updateEditUI(c);
    toast('解析が完了しました');
  } catch (e) { console.error(e); ptext.textContent = 'エラー: ' + e.message; toast('解析に失敗しました: ' + e.message, 6000); }
  finally { busy = false; }
}

function drawEditHandles(ctx, c, idx, lm, w, h) {
  const sc = Math.max(0.85, Math.min(1.4, w / 700));
  for (const k of MARKER_POINTS) {
    const p = lm[k]; if (!p) continue;
    const keyed = c.edits[k]?.some((e) => e.i === idx);
    const moved = !keyed && !!deltaAt(c.edits[k], idx);
    const r = (k <= 10 ? 5 : 7) * sc * (c.hover === k ? 1.4 : 1);
    ctx.globalAlpha = (p.visibility ?? 1) < 0.3 && !keyed ? 0.55 : 1;
    ctx.beginPath(); ctx.arc(p.x * w, p.y * h, r, 0, Math.PI * 2);
    ctx.fillStyle = keyed ? '#facc15' : 'rgba(255,255,255,.28)'; ctx.fill();
    ctx.lineWidth = 2.2 * sc; ctx.strokeStyle = keyed || moved ? '#facc15' : LEFT.has(k) ? COLOR_L : RIGHT.has(k) ? COLOR_R : '#ffffff'; ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const k = c.hover; const p = k >= 0 && lm[k];
  if (p) {
    const txt = MARKER_NAMES[k] || ''; ctx.font = '600 12px -apple-system, sans-serif';
    const tw = ctx.measureText(txt).width; const x = Math.min(w - tw - 12, p.x * w + 12), y = Math.max(18, p.y * h - 10);
    ctx.fillStyle = 'rgba(15,23,42,.88)'; ctx.fillRect(x - 4, y - 14, tw + 8, 19); ctx.fillStyle = '#fff'; ctx.fillText(txt, x, y);
  }
}
let drag = null;
function editHit(c, e) {
  const r = c.canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  const idx = c.frameIndexAt(c.time); const lm = idx >= 0 && c.frames[idx].lm;
  let best = -1, bd = 14;
  if (lm) for (const k of MARKER_POINTS) { const d = Math.hypot(lm[k].x * r.width - x, lm[k].y * r.height - y); if (d < bd) { bd = d; best = k; } }
  return { idx, k: best, x: clamp(x / r.width, 0, 1), y: clamp(y / r.height, 0, 1) };
}
function editDown(c, e) {
  if (busy) return false;
  const hit = editHit(c, e); if (hit.k < 0) return false;
  pause(); pushUndo(c);
  drag = { c, k: hit.k, idx: hit.idx };
  c.canvas.setPointerCapture(e.pointerId); c.canvas.style.cursor = 'grabbing';
  return true;
}
function editMove(c, e) {
  if (!c.editing) return;
  if (drag && drag.c === c) {
    const hit = editHit(c, e);
    const f = c.frames[drag.idx]; const lm = f.lm.slice(); lm[drag.k] = { ...lm[drag.k], x: hit.x, y: hit.y }; c.frames[drag.idx] = { ...f, lm }; // 元データ（rawFrames）は変更しない
    drag.pos = { x: hit.x, y: hit.y }; c.render();
    return;
  }
  const hit = editHit(c, e);
  if (hit.k !== c.hover) { c.hover = hit.k; c.canvas.style.cursor = hit.k >= 0 ? 'grab' : ''; c.render(); }
}
function editUp(c) {
  if (!drag || drag.c !== c) return;
  if (drag.pos) { setKey(c, drag.k, drag.idx, drag.pos, editSpan(c)); applyEdits(c); }
  else c.undo.pop();
  drag = null; c.canvas.style.cursor = 'grab';
  afterEdit(c);
}

function computeResults(c) {
  const mode = $('#mode').value;
  const ctx = { W: c.W, H: c.H, fps: c.fps, mode, heightCm: +$('#pHeight').value || 0, affected: $('#pAffected').value };
  c.mode = mode;
  c.result = analyze(c.frames, ctx);
  c.angles = computeAngles3D(c.frames, c.fps);
  c.angleSummary = summarizeAngles(c.angles);
  c.plan = buildPlan(c.result.findings, { affected: ctx.affected });
}

async function captureSnapshots(c) {
  c.snapshots = {};
  if (!c.hasVideo || !c.plan) return;
  const targets = c.plan.problems.filter((p) => Number.isInteger(p.frame) && p.frame >= 0 && p.frame < c.frames.length);
  const cv = document.createElement('canvas');
  const W = 480, H = Math.round((480 * c.H) / c.W);
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  for (const p of targets) {
    const key = p.frame;
    if (c.snapshots[key]) continue;
    await seekTo(c.video, c.frames[key].t);
    ctx.drawImage(c.video, 0, 0, W, H);
    drawSkeleton(ctx, c.frames[key].lm, W, H, { scale: 0.8 });
    c.snapshots[key] = cv.toDataURL('image/jpeg', 0.82);
  }
}

// ───────────────────────────────────────────── 結果の描画
function renderAll() {
  const c = A.result ? A : null;
  $('#btnSave').disabled = $('#btnCsv').disabled = $('#btnPdf').disabled = !A.result;
  $('#tabCompare').classList.toggle('hidden', !(A.result && B.result));
  if (!c) {
    $('#tab-summary').innerHTML = A.rawFrames
      ? '<div class="empty-msg">骨格の推定が完了しました。動画上のマーカーを確認・修正し、「④ 分析へ進む」を押すと結果が表示されます。</div>'
      : '<div class="empty-msg">動画を読み込み、① 解析する人物を選択 → ② 骨格を推定 → ③ マーカーの確認・修正 → ④ 分析へ進む の順に進めてください。</div>';
    for (const id of ['problems', 'program', 'charts', 'metrics', 'compare']) $('#tab-' + id).innerHTML = '';
    update3D();
    return;
  }
  renderSummary(c); renderProblems(c); renderProgram(c); renderCharts(); renderMetrics(); renderCompare();
  update3D();
}

const sevBadge = (s) => `<span class="badge sev${s}">${{ 1: '軽度', 2: '中等度', 3: '重度' }[s] || ''}</span>`;

function renderSummary(c) {
  const r = c.result, plan = c.plan, q = r.quality;
  const kpis = r.metrics.slice(0, 8).map((m) => `<div class="kpi ${m.status}"><div class="k">${esc(m.label)}</div><div class="v">${esc(m.display)}</div><div class="n">目安: ${esc(m.normal || '—')}</div></div>`).join('');
  const chips = plan.problems.map((p) => `<span class="badge sev${p.severity}">${esc(p.title)}${p.sideLabel ? `（${p.sideLabel}）` : ''}</span>`).join('');
  $('#tab-summary').innerHTML = `
    <div class="summary-head">${kpis}</div>
    <div class="summary-text">${esc(plan.summary)}</div>
    ${plan.problems.length ? `<h3 class="section">抽出された問題点（${plan.problems.length} 項目）</h3><div class="prob-list-mini">${chips}</div>` : ''}
    ${r.notes.length ? `<ul class="notes">${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <p class="muted small" style="margin-top:12px">解析課題: ${esc(MODE_LABEL[r.task] || r.task)} ／ 撮影方向の推定: ${q.view === 'frontal' ? '正面' : '側方'} ／ 解析フレーム: ${q.frames}（${q.fps} fps） ／ 人物検出率: ${Math.round(q.detectedRatio * 100)}% ／ 推論: ${c.delegate || '-'}</p>
    <p class="disclaimer">※ 本ソフトウェアの結果は単眼カメラ動画からの AI 推定値に基づく参考情報です。撮影条件により誤差が生じます。診断・治療方針の決定は、必ず担当療法士・医師による評価と臨床判断に基づいて行ってください。</p>`;
}

function renderProblems(c) {
  const plan = c.plan;
  if (!plan.problems.length) { $('#tab-problems').innerHTML = '<div class="empty-msg">基準値から外れた項目は検出されませんでした。</div>'; return; }
  $('#tab-problems').innerHTML = plan.problems.map((p) => {
    const snap = Number.isInteger(p.frame) ? c.snapshots[p.frame] : null;
    return `<div class="problem">
      <div>
        <h4>${sevBadge(p.severity)} ${esc(p.title)} ${p.sideLabel ? `<span class="badge ${p.isAffected ? 'tag-aff' : 'sev1'}">${p.sideLabel}${p.isAffected ? '（患側）' : ''}</span>` : ''} <span class="muted small">${esc(p.category)}</span></h4>
        <div class="evidence">📐 ${esc(p.evidence)}</div>
        <p class="desc">${esc(p.description)}</p>
        <div class="cols">
          <div><h5>考えられる原因</h5><ul>${p.causes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
          <div><h5>推奨される追加評価</h5><ul>${p.checks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
        </div>
        <h5 style="margin:8px 0 2px;color:var(--accent);font-size:12px">改善の方針</h5><ul>${p.strategies.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>
      <div>${snap ? `<img class="snap" src="${snap}" data-frame="${p.frame}" title="クリックでこの場面へ移動"/><div class="snap-cap">${c.frames[p.frame].t.toFixed(2)} 秒の場面（クリックで移動）</div>` : (Number.isInteger(p.frame) ? `<button class="mini" data-frame="${p.frame}">該当場面へ移動</button>` : '')}</div>
    </div>`;
  }).join('');
  $$('#tab-problems [data-frame]').forEach((el) => (el.onclick = () => { pause(); setTime(A.frames[+el.dataset.frame].t); }));
}

function exHtml(e, i) {
  return `<div class="ex"><h4><span class="num">${i + 1}</span>${esc(e.name)}</h4>
    <dl><dt>目的</dt><dd>${esc(e.aim)}</dd><dt>方法</dt><dd>${esc(e.method)}</dd><dt>回数・量</dt><dd>${esc(e.dose)}</dd><dt>段階づけ</dt><dd>${esc(e.progression)}</dd><dt>注意点</dt><dd>${esc(e.caution)}</dd></dl>
    <div class="for">対象となる問題点: ${e.problems.map(esc).join('、')}${e.sides.length ? ` ／ 重点側: ${e.sides.join('・')}` : ''}</div></div>`;
}

function renderProgram(c) {
  const plan = c.plan;
  if (!plan.problems.length) { $('#tab-program').innerHTML = '<div class="empty-msg">問題点が検出されなかったため、訓練の提案はありません。</div>'; return; }
  const main = plan.program.slice(0, 6), more = plan.program.slice(6);
  $('#tab-program').innerHTML = `
    <h3 class="section">改善の方針</h3>
    <ul class="strategies">${plan.strategies.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <h3 class="section">優先度の高い訓練プログラム</h3>
    ${main.map(exHtml).join('')}
    ${more.length ? `<details><summary style="cursor:pointer;margin:8px 0;font-weight:600">その他の訓練候補（${more.length}）</summary>${more.map((e, i) => exHtml(e, i + main.length)).join('')}</details>` : ''}
    <p class="disclaimer">※ 訓練内容・負荷量は一般的な目安です。対象者の病態・禁忌（術後の制限、心肺機能、疼痛など）に応じて担当療法士が調整してください。</p>`;
}

// グラフ
let chartRegs = [];
function chartBox(container, series, t, title) {
  const box = document.createElement('div'); box.className = 'chart-box';
  box.innerHTML = `<div class="ct"><span>${esc(title || series.title)}</span><span>${legendHtml(series)}</span></div><canvas></canvas>`;
  container.appendChild(box);
  const cv = $('canvas', box);
  const reg = { cv, series, t, map: null };
  reg.draw = () => { reg.map = drawChart(cv, series, t, { cursor: A.loaded ? A.time - (series.relative ? A.start : 0) : null }); };
  cv.onclick = (e) => { if (!reg.map) return; const r = cv.getBoundingClientRect(); pause(); setTime(reg.map.xToTime(e.clientX - r.left) + (series.relative ? A.start : 0)); };
  chartRegs.push(reg);
  requestAnimationFrame(reg.draw);
}
let cursorPending = false;
function updateChartCursors() {
  if (cursorPending || !$('#tab-charts').classList.contains('active')) return;
  cursorPending = true;
  setTimeout(() => { cursorPending = false; chartRegs.forEach((r) => r.cv.isConnected && r.draw()); }, playing ? 120 : 0);
}

function angleSeries(def) {
  const cmp = compareActive() && B.angles;
  const lines = [];
  const tA = A.frames.map((f) => f.t - (cmp ? A.start : 0));
  const tB = cmp ? B.frames.map((f) => f.t - B.start) : null;
  if (def.sided) {
    lines.push({ label: cmp ? 'A 左' : '左', data: A.angles[def.key + '_L'], t: tA, color: '#2563eb' });
    lines.push({ label: cmp ? 'A 右' : '右', data: A.angles[def.key + '_R'], t: tA, color: '#e8590c' });
    if (cmp) {
      lines.push({ label: 'B 左', data: B.angles[def.key + '_L'], t: tB, color: '#93c5fd', dash: [5, 4] });
      lines.push({ label: 'B 右', data: B.angles[def.key + '_R'], t: tB, color: '#fdba74', dash: [5, 4] });
    }
  } else {
    lines.push({ label: cmp ? 'A' : def.label.split(' ')[0], data: A.angles[def.key], t: tA, color: COLOR_A });
    if (cmp) lines.push({ label: 'B', data: B.angles[def.key], t: tB, color: COLOR_B, dash: [5, 4] });
  }
  return { title: def.label, unit: '°', lines, band: def.band, relative: !!cmp };
}

function renderCharts() {
  chartRegs = [];
  const el = $('#tab-charts'); el.innerHTML = '';
  const r = A.result;
  const h1 = document.createElement('h3'); h1.className = 'section'; h1.textContent = `課題別の解析グラフ（${MODE_LABEL[r.task] || ''}）`; el.appendChild(h1);
  const g1 = document.createElement('div'); g1.className = 'angle-grid'; el.appendChild(g1);
  const tA = A.frames.map((f) => f.t);
  r.series.forEach((s) => chartBox(g1, s, tA));
  const h2 = document.createElement('h3'); h2.className = 'section'; h2.textContent = '3D 関節角度（全関節）' + (compareActive() && B.angles ? ' ― 実線: A ／ 破線: B（各解析開始からの時間）' : ''); el.appendChild(h2);
  const g2 = document.createElement('div'); g2.className = 'angle-grid'; el.appendChild(g2);
  if (A.frames.some((f) => f.world)) ANGLE_DEFS.forEach((d) => chartBox(g2, angleSeries(d), tA)); else { h2.remove(); g2.remove(); }
  const p = document.createElement('p'); p.className = 'disclaimer'; p.textContent = 'グラフをクリックすると、その時点の動画へ移動します。3D 角度は単眼動画からの推定値で、カメラから遠い側やカメラ方向の動きは誤差が大きくなります。'; el.appendChild(p);
}

function renderMetrics() {
  const r = A.result; const cmp = compareActive() && B.result && B.result.task === r.task;
  const bMap = cmp ? Object.fromEntries(B.result.metrics.map((m) => [m.label, m])) : {};
  const st = { ok: '良好', warn: '注意', bad: '要改善' };
  let html = `<h3 class="section">課題別の計測値</h3><table class="mt"><tr><th>項目</th><th>${cmp ? 'A' : '計測値'}</th>${cmp ? `<th>B（${esc($('#labelB').value)}）</th>` : ''}<th>目安</th><th>判定</th></tr>`;
  html += r.metrics.map((m) => `<tr><td>${esc(m.label)}</td><td class="v">${esc(m.display)}</td>${cmp ? `<td class="v">${esc(bMap[m.label]?.display ?? '—')}</td>` : ''}<td>${esc(m.normal || '')}</td><td class="status-${m.status}">${st[m.status] || ''}</td></tr>`).join('');
  html += '</table>';
  const bAng = compareActive() && B.angleSummary ? Object.fromEntries(B.angleSummary.map((x) => [x.key, x])) : null;
  html += `<h3 class="section" style="margin-top:18px">3D 関節角度の要約（解析区間内）</h3><table class="mt"><tr><th>関節</th><th>最大</th><th>最小</th><th>可動範囲</th><th>平均</th>${bAng ? '<th>B 可動範囲</th><th>差（A−B）</th>' : ''}</tr>`;
  html += A.angleSummary.map((x) => {
    const b = bAng?.[x.key];
    return `<tr><td>${esc(x.label)}</td><td class="v">${fmt(x.max, 0, '°')}</td><td class="v">${fmt(x.min, 0, '°')}</td><td class="v">${fmt(x.rom, 0, '°')}</td><td>${fmt(x.mean, 0, '°')}</td>${bAng ? `<td class="v">${fmt(b?.rom, 0, '°')}</td><td>${fmt(x.rom - (b?.rom ?? NaN), 0, '°')}</td>` : ''}</tr>`;
  }).join('');
  html += '</table>';
  $('#tab-metrics').innerHTML = html;
}

function renderCompare() {
  const el = $('#tab-compare');
  if (!(A.result && B.result)) { el.innerHTML = ''; return; }
  const same = A.result.task === B.result.task;
  const lb = esc($('#labelB').value);
  const aIds = new Set(A.plan.problems.map((p) => p.id + (p.side || '')));
  const bIds = new Set(B.plan.problems.map((p) => p.id + (p.side || '')));
  const label = (p) => `${esc(p.title)}${p.sideLabel ? `（${p.sideLabel}）` : ''}`;
  const resolved = B.plan.problems.filter((p) => !aIds.has(p.id + (p.side || '')));
  const added = A.plan.problems.filter((p) => !bIds.has(p.id + (p.side || '')));
  const kept = A.plan.problems.filter((p) => bIds.has(p.id + (p.side || '')));
  const bMap = Object.fromEntries(B.result.metrics.map((m) => [m.label, m]));
  const rank = { ok: 0, warn: 1, bad: 2 };
  const rows = A.result.metrics.filter((m) => bMap[m.label]).map((m) => {
    const b = bMap[m.label]; const d = rank[b.status] - rank[m.status];
    const mark = d > 0 ? '<span class="cmp-up">▲ 改善</span>' : d < 0 ? '<span class="cmp-down">▼ 低下</span>' : '<span class="muted">→</span>';
    const diff = Number.isFinite(m.value) && Number.isFinite(b.value) ? fmt(m.value - b.value, 1, m.unit) : '—';
    return `<tr><td>${esc(m.label)}</td><td class="v">${esc(b.display)}</td><td class="v">${esc(m.display)}</td><td>${diff}</td><td>${mark}</td></tr>`;
  }).join('');
  el.innerHTML = `
    ${same ? '' : '<p class="notes">A と B の解析課題が異なるため、問題点のみ比較しています。同じ課題で解析すると計測値も比較できます。</p>'}
    <p class="muted small">B（${lb}）を基準に、A（今回）の変化を表示します。判定の変化（良好/注意/要改善）で「改善・低下」を表示しています。</p>
    <div class="summary-head">
      <div class="kpi ok"><div class="k">解消した問題点</div><div class="v">${resolved.length}</div><div class="n">${resolved.map(label).join('、') || '—'}</div></div>
      <div class="kpi warn"><div class="k">継続している問題点</div><div class="v">${kept.length}</div><div class="n">${kept.map(label).join('、') || '—'}</div></div>
      <div class="kpi bad"><div class="k">新たに検出された問題点</div><div class="v">${added.length}</div><div class="n">${added.map(label).join('、') || '—'}</div></div>
    </div>
    ${rows ? `<h3 class="section" style="margin-top:16px">計測値の比較</h3><table class="mt"><tr><th>項目</th><th>B（${lb}）</th><th>A（今回）</th><th>差（A−B）</th><th>変化</th></tr>${rows}</table>` : ''}
    <p class="disclaimer">関節角度の重ね合わせは「関節角度グラフ」タブ、3D 骨格の重ね合わせは上部の 3D ビューで確認できます（再生すると A と B が解析開始時刻を揃えて同期再生されます）。</p>`;
}

// タブ
$$('.tabs button').forEach((b) => (b.onclick = () => {
  $$('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'charts') chartRegs.forEach((r) => r.draw());
}));

// 課題のヒント
function updateHint() { const m = $('#mode').value; $('#modeHint').textContent = (MODES[m === 'gait_auto' ? 'gait_sagittal' : m]?.hint || '') + (m === 'gait_auto' ? ' 正面・側方は自動で判定します。' : ''); }
$('#mode').onchange = () => {
  updateHint();
  for (const c of [A, B]) if (c.frames) { computeResults(c); }
  if (A.frames) { renderAll(); toast('解析課題を変更し、再計算しました（スナップショットは再解析で更新されます）'); }
};
for (const id of ['pHeight', 'pAffected']) $('#' + id).addEventListener('change', () => { for (const c of [A, B]) if (c.frames) computeResults(c); if (A.frames) renderAll(); });
updateHint();
$('#pDate').valueAsDate = new Date();

// ───────────────────────────────────────────── 保存・読み込み・出力
function patient() {
  return { name: $('#pName').value, date: $('#pDate').value, age: $('#pAge').value, sex: $('#pSex').value, height: $('#pHeight').value, affected: $('#pAffected').value, dx: $('#pDx').value, therapist: $('#pTherapist').value };
}
function setPatient(p = {}) {
  $('#pName').value = p.name || ''; $('#pDate').value = p.date || ''; $('#pAge').value = p.age || ''; $('#pSex').value = p.sex || '';
  $('#pHeight').value = p.height || ''; $('#pAffected').value = p.affected || ''; $('#pDx').value = p.dx || ''; $('#pTherapist').value = p.therapist || '';
}
const clipData = (c) => c.frames && { name: c.name, W: c.W, H: c.H, fps: c.fps, start: c.start, end: c.end, frames: c.frames, snapshots: c.snapshots, ...(editStats(c).points || c.swaps.length ? { rawFrames: c.rawFrames, edits: c.edits, swaps: c.swaps } : {}) };
const baseName = () => `${$('#pName').value || '動作解析'}_${$('#pDate').value || ''}`.replace(/[\\/:*?"<>|]/g, '_');

async function saveText(name, content, ext) {
  if (window.native) { const r = await window.native.saveText(name, content, ext); if (r.ok) toast('保存しました: ' + r.filePath); return; }
  const blob = new Blob([ext === 'csv' ? '﻿' + content : content], { type: 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
}

$('#btnSave').onclick = () => {
  const data = { app: 'rehab-motion-analysis', version: 2, appVersion: APP_VERSION, savedAt: new Date().toISOString(), patient: patient(), mode: $('#mode').value, labelB: $('#labelB').value, A: clipData(A), B: clipData(B) };
  saveText(baseName() + '.json', JSON.stringify(data), 'json');
};

$('#btnOpen').onclick = async () => {
  let text;
  if (window.native) text = await window.native.openJson();
  else text = await new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = () => i.files[0].text().then(res); i.click(); });
  if (!text) return;
  try {
    const d = JSON.parse(text);
    if (d.app !== 'rehab-motion-analysis') throw new Error('このアプリの解析データではありません');
    pause(); setPatient(d.patient); $('#mode').value = d.mode; updateHint(); $('#labelB').value = d.labelB || '比較'; $('#labelB').oninput();
    for (const [c, cd] of [[A, d.A], [B, d.B]]) {
      exitEdit(c); c.video.removeAttribute('src'); c.reset(); c.drawings = [];
      if (!cd) { if (c === B) $('#btnClearB').onclick(); continue; }
      Object.assign(c, { name: cd.name, W: cd.W, H: cd.H, fps: cd.fps, start: cd.start, end: cd.end, rawFrames: cd.rawFrames || cd.frames, edits: cd.edits || {}, swaps: cd.swaps || [], snapshots: cd.snapshots || {}, virtualTime: cd.start });
      applyEdits(c); updateEditUI(c);
      c.stage.classList.remove('empty');
      $('.fname', c.side).textContent = `${cd.name}（保存データ・動画なし）`;
      if (c === B) { $('#panelB').classList.remove('hidden'); $('#vrow').classList.add('compare'); }
      computeResults(c); c.layout();
    }
    enablePlayback(); renderAll(); setTime(A.start);
    toast('解析データを読み込みました（同じ動画を読み込むと映像付きで確認できます）', 4000);
  } catch (e) { toast('読み込みに失敗しました: ' + e.message, 5000); }
};

$('#btnCsv').onclick = () => {
  const keys = Object.keys(A.angles);
  const labelOf = (k) => { const [base, s] = k.split('_'); const d = ANGLE_DEFS.find((x) => x.key === base); return `${d.label}${s ? (s === 'L' ? '_左' : '_右') : ''}`; };
  const extra = A.result.series.flatMap((s) => s.lines.map((l) => ({ name: `${s.title}_${l.label}`, data: l.data })));
  const head = ['時間(秒)', ...keys.map(labelOf), ...extra.map((e) => e.name)];
  const lines = [head.map((h) => `"${h.replace(/"/g, '""')}"`).join(',')];
  A.frames.forEach((f, i) => {
    const row = [f.t.toFixed(3), ...keys.map((k) => fmtNum(A.angles[k][i])), ...extra.map((e) => fmtNum(e.data[i]))];
    lines.push(row.join(','));
  });
  saveText(baseName() + '_関節角度.csv', lines.join('\n'), 'csv');
};
const fmtNum = (v) => (Number.isFinite(v) ? v.toFixed(2) : '');

$('#btnPdf').onclick = async () => {
  buildReport();
  await new Promise((r) => setTimeout(r, 120));
  if (window.native) { const r = await window.native.savePdf(baseName() + '_レポート.pdf'); if (r.ok) toast('PDF を保存しました'); }
  else window.print();
};

function chartImage(series, t, w = 900, h = 220) {
  const cv = document.createElement('canvas');
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  Object.defineProperty(cv, 'clientWidth', { value: w }); Object.defineProperty(cv, 'clientHeight', { value: h });
  drawChart(cv, series, t);
  return cv.toDataURL('image/png');
}

function buildReport() {
  const p = patient(); const r = A.result; const plan = A.plan;
  const aff = { L: '左', R: '右' }[p.affected] || 'なし/両側';
  const tA = A.frames.map((f) => f.t);
  const metricsRows = r.metrics.map((m) => `<tr><td>${esc(m.label)}</td><td><b>${esc(m.display)}</b></td><td>${esc(m.normal || '')}</td><td>${{ ok: '良好', warn: '注意', bad: '要改善' }[m.status]}</td></tr>`).join('');
  const probs = plan.problems.map((x) => `<div class="rp"><div>
      <h3>${esc(x.title)}${x.sideLabel ? `（${x.sideLabel}${x.isAffected ? '・患側' : ''}）` : ''} ― ${x.severityLabel}</h3>
      <div class="ev">${esc(x.evidence)}</div>
      <b style="font-size:9pt">考えられる原因</b><ul>${x.causes.slice(0, 4).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <b style="font-size:9pt">追加評価</b><ul><li>${x.checks.map(esc).join('、')}</li></ul>
      <b style="font-size:9pt">改善の方針</b><ul>${x.strategies.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    </div><div>${Number.isInteger(x.frame) && A.snapshots[x.frame] ? `<img src="${A.snapshots[x.frame]}"/>` : ''}</div></div>`).join('');
  const exs = plan.program.slice(0, 8).map((e, i) => `<div class="rex"><b>${i + 1}. ${esc(e.name)}</b><br/>目的: ${esc(e.aim)}<br/>方法: ${esc(e.method)}<br/>回数: ${esc(e.dose)} ／ 段階づけ: ${esc(e.progression)}<br/>注意: ${esc(e.caution)}<br/><span style="color:#475569">対象: ${e.problems.map(esc).join('、')}</span></div>`).join('');
  const charts = r.series.slice(0, 3).map((s) => `<div><b style="font-size:9.5pt">${esc(s.title)}</b><img class="chart-img" src="${chartImage(s, tA)}"/></div>`).join('');
  const angRows = A.angleSummary.map((x) => `<tr><td>${esc(x.label)}</td><td>${fmt(x.max, 0, '°')}</td><td>${fmt(x.min, 0, '°')}</td><td>${fmt(x.rom, 0, '°')}</td></tr>`).join('');
  let cmpHtml = '';
  if (B.result && compareActive()) cmpHtml = `<h2>比較（B: ${esc($('#labelB').value)}）</h2>` + $('#tab-compare').innerHTML.replace(/class="disclaimer"[^>]*>[^<]*<\/p>/g, '>');
  $('#report').innerHTML = `
    <h1>動作解析レポート <span style="font-size:9pt;color:#64748b;font-weight:400">リハ動作解析 v${APP_VERSION}</span></h1>
    <table class="meta"><tr><td>氏名/ID: <b>${esc(p.name || '—')}</b></td><td>評価日: ${esc(p.date || '—')}</td><td>年齢: ${esc(p.age || '—')}</td><td>性別: ${esc(p.sex || '—')}</td><td>身長: ${esc(p.height ? p.height + ' cm' : '—')}</td><td>患側: ${aff}</td></tr>
    <tr><td colspan="4">診断名・主訴: ${esc(p.dx || '—')}</td><td colspan="2">担当: ${esc(p.therapist || '—')}</td></tr>
    <tr><td colspan="6">解析課題: ${esc(MODE_LABEL[r.task] || r.task)} ／ 動画: ${esc(A.name)}（${A.start.toFixed(1)}〜${A.end.toFixed(1)} 秒, ${A.fps} fps 解析, 人物検出率 ${Math.round(r.quality.detectedRatio * 100)}%）</td></tr></table>
    <h2>総合所見</h2><div class="summary-text">${esc(plan.summary)}</div>
    ${r.notes.length ? `<p style="font-size:9pt;color:#92400e">${r.notes.map(esc).join('<br/>')}</p>` : ''}
    <h2>計測値</h2><table><tr><th>項目</th><th>計測値</th><th>目安</th><th>判定</th></tr>${metricsRows}</table>
    <h2>問題点と改善の方針</h2>${probs || '<p>基準値から外れた項目はありませんでした。</p>'}
    <h2 class="pb">訓練プログラム（優先度順）</h2>${exs || '<p>—</p>'}
    <h2>解析グラフ</h2>${charts}
    <h2>3D 関節角度の要約</h2><table><tr><th>関節</th><th>最大</th><th>最小</th><th>可動範囲</th></tr>${angRows}</table>
    ${cmpHtml}
    <p style="font-size:8pt;color:#64748b;margin-top:5mm">※ 本レポートは単眼カメラ動画からの AI 姿勢推定に基づく参考情報です。診断・治療方針は担当療法士・医師の臨床判断により決定してください。</p>
    <div class="sign"><span>評価者: ____________________</span><span>確認者: ____________________</span></div>`;
}

$('#btnNew').onclick = () => {
  if (A.result && !confirm('現在の解析結果を破棄して新規作成しますか？')) return;
  pause();
  for (const c of [A, B]) { exitEdit(c); c.video.removeAttribute('src'); c.video.load(); c.reset(); c.drawings = []; c.stage.classList.add('empty'); $('.fname', c.side).textContent = ''; $('.analyze', c.side).disabled = true; $('.selPerson', c.side).disabled = true; $('.selRegion', c.side).disabled = true; $('.progress', c.side).classList.add('hidden'); c.render(); }
  $('#panelB').classList.add('hidden'); $('#vrow').classList.remove('compare');
  setPatient({ date: new Date().toISOString().slice(0, 10) });
  enablePlayback(); renderAll(); updateTimeUI();
};

window.addEventListener('resize', () => { A.layout(); B.layout(); });
enablePlayback(); renderAll();
// 起動時に AI モデルを先読み
initPose(quality()).catch((e) => console.warn('preload failed', e));

// テスト用フック
window.__app = { A, B, runAnalysis, computeResults, buildReport, selectPersonUI, proceed, enterEdit, setTime };
