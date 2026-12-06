// 3D 骨格ビューア（Canvas 2D による簡易 3D 投影。ドラッグで回転、ホイールで拡大）
import { CONNECTIONS, COLOR_L, COLOR_R } from './pose.js';

const LEFT = new Set([7, 11, 13, 15, 23, 25, 27, 29, 31]);
const RIGHT = new Set([8, 12, 14, 16, 24, 26, 28, 30, 32]);

export class Viewer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.yaw = -0.6; this.pitch = 0.25; this.zoom = 1; this.centerX = 0.5;
    this.skeletons = []; // [{ world, color, alpha, label }]
    this.trails = [];
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.yaw = drag.yaw + (e.clientX - drag.x) * 0.01;
      this.pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + (e.clientY - drag.y) * 0.01));
      this.draw();
    });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.4, Math.min(4, this.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); this.draw(); }, { passive: false });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  setView(name) {
    const v = { front: [0, 0], side: [-Math.PI / 2, 0], top: [0, 1.45], back: [Math.PI, 0], iso: [-0.6, 0.25] }[name];
    if (v) { [this.yaw, this.pitch] = v; this.draw(); }
  }

  set(skeletons) { this.skeletons = skeletons; this.draw(); }

  project(p, cx, cy, s) {
    // world: x 右, y 下, z 手前が負（カメラ方向）→ 表示座標
    const x = p.x, y = -p.y, z = -p.z;
    const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw);
    const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    return { X: cx + x1 * s, Y: cy - y2 * s, Z: z2 };
  }

  draw() {
    const c = this.canvas; const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#111a2e'); g.addColorStop(1, '#0b1220');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const s = (Math.min(w, h) / 2.3) * this.zoom; const cx = w * this.centerX, cy = h * 0.5;
    // 床面（足部の最下点の高さ）
    let floorY = 0.9;
    const first = this.skeletons.find((k) => k.world);
    if (first) floorY = Math.max(...[27, 28, 29, 30, 31, 32].map((i) => first.world[i].y));
    ctx.strokeStyle = 'rgba(148,163,184,0.18)'; ctx.lineWidth = 1;
    for (let k = -5; k <= 5; k++) {
      const a = this.project({ x: k * 0.2, y: floorY, z: -1 }, cx, cy, s), b = this.project({ x: k * 0.2, y: floorY, z: 1 }, cx, cy, s);
      const a2 = this.project({ x: -1, y: floorY, z: k * 0.2 }, cx, cy, s), b2 = this.project({ x: 1, y: floorY, z: k * 0.2 }, cx, cy, s);
      ctx.beginPath(); ctx.moveTo(a.X, a.Y); ctx.lineTo(b.X, b.Y); ctx.moveTo(a2.X, a2.Y); ctx.lineTo(b2.X, b2.Y); ctx.stroke();
    }
    // カメラ方向の矢印
    const o = this.project({ x: 0, y: floorY, z: -0.9 }, cx, cy, s), o2 = this.project({ x: 0, y: floorY, z: -1.25 }, cx, cy, s);
    ctx.strokeStyle = 'rgba(148,163,184,.6)'; ctx.beginPath(); ctx.moveTo(o.X, o.Y); ctx.lineTo(o2.X, o2.Y); ctx.stroke();
    ctx.fillStyle = 'rgba(148,163,184,.8)'; ctx.font = '10px sans-serif'; ctx.fillText('カメラ', o2.X + 4, o2.Y);
    if (!this.skeletons.length || !first) {
      ctx.fillStyle = '#64748b'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('解析後に 3D 骨格が表示されます（ドラッグで回転）', w / 2, h / 2); ctx.textAlign = 'start';
      return;
    }
    for (const sk of this.skeletons) {
      if (!sk.world) continue;
      const pts = sk.world.map((p) => this.project(p, cx, cy, s));
      const segs = CONNECTIONS.map(([a, b]) => ({ a, b, z: (pts[a].Z + pts[b].Z) / 2 })).sort((p, q) => p.z - q.z);
      ctx.globalAlpha = sk.alpha ?? 1; ctx.lineCap = 'round';
      for (const { a, b } of segs) {
        ctx.strokeStyle = sk.color || (LEFT.has(a) && LEFT.has(b) ? COLOR_L : RIGHT.has(a) && RIGHT.has(b) ? COLOR_R : '#e2e8f0');
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(pts[a].X, pts[a].Y); ctx.lineTo(pts[b].X, pts[b].Y); ctx.stroke();
      }
      pts.forEach((p, i) => {
        if ((i > 0 && i < 7) || (i > 8 && i < 11) || (i >= 17 && i <= 22)) return;
        ctx.fillStyle = sk.color || (LEFT.has(i) ? COLOR_L : RIGHT.has(i) ? COLOR_R : '#e2e8f0');
        ctx.beginPath(); ctx.arc(p.X, p.Y, 3.5, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    // 凡例
    let ly = 16;
    for (const sk of this.skeletons) if (sk.label) {
      ctx.fillStyle = sk.color || '#e2e8f0'; ctx.fillRect(10, ly - 7, 12, 4);
      ctx.fillStyle = '#cbd5e1'; ctx.font = '11px sans-serif'; ctx.fillText(sk.label, 28, ly - 2); ly += 16;
    }
  }
}
