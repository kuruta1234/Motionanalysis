// 解析対象者の追跡（複数人が映る動画で、選択した人物だけを追い続ける）
export class PersonTracker {
  constructor(aspect) { this.aspect = aspect; this.state = null; this.lost = 0; }
  key(box) { return { cx: box.cx * this.aspect, cy: box.cy, size: Math.max(box.w * this.aspect, box.h, 0.02) }; }
  init(box) { this.state = this.key(box); this.lost = 0; this.box = { ...box }; }
  /** 次のフレームで探す範囲（見失っている間は少しずつ広げる） */
  searchBox() {
    if (!this.box) return null;
    const g = 1 + Math.min(1.2, this.lost * 0.08);
    const cx = (this.box.x0 + this.box.x1) / 2, cy = (this.box.y0 + this.box.y1) / 2, hw = ((this.box.x1 - this.box.x0) / 2) * g, hh = ((this.box.y1 - this.box.y0) / 2) * g;
    return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
  }
  /** 候補の中から追跡中の人物を選ぶ（見つからなければ null） */
  pick(poses) {
    if (!this.state) return null;
    let best = null, bc = Infinity;
    for (const p of poses) {
      if (!p.box) continue;
      const k = this.key(p.box);
      const d = Math.hypot(k.cx - this.state.cx, k.cy - this.state.cy) / this.state.size;
      const cost = d + 0.5 * Math.abs(Math.log(k.size / this.state.size));
      if (cost < bc) { bc = cost; best = { p, k }; }
    }
    const limit = 0.7 + Math.min(1.5, this.lost * 0.05);
    if (best && bc < limit) {
      const a = 0.6;
      this.state = { cx: this.state.cx * (1 - a) + best.k.cx * a, cy: this.state.cy * (1 - a) + best.k.cy * a, size: this.state.size * (1 - a) + best.k.size * a };
      this.lost = 0;
      const b = best.p.box; this.box = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
      return best.p;
    }
    this.lost++;
    return null;
  }
}

/** 検出した手を対象者の左右の手に割り当てる（姿勢の手関節に最も近い手） */
export function assignHands(hands, poseLm, W, H) {
  const out = [];
  if (!hands.length) return out;
  const wr = poseLm ? { L: poseLm[15], R: poseLm[16] } : null;
  const shW = poseLm ? Math.hypot((poseLm[11].x - poseLm[12].x) * W, (poseLm[11].y - poseLm[12].y) * H) : NaN;
  for (const h of hands) {
    let side = h.label, d = 0;
    if (wr) {
      const dist = (p) => (p && (p.visibility ?? 1) > 0.2 ? Math.hypot((h.lm[0].x - p.x) * W, (h.lm[0].y - p.y) * H) : Infinity);
      const dl = dist(wr.L), dr = dist(wr.R);
      side = dl <= dr ? 'L' : 'R'; d = Math.min(dl, dr);
      // 対象者の手から遠い手（介助者の手など）は除外
      if (Number.isFinite(shW) && d > shW * 0.9) continue;
    }
    const prev = out.find((o) => o.side === side);
    if (prev) { if (d < prev._d) Object.assign(prev, { ...h, side, _d: d }); }
    else out.push({ ...h, side, _d: d });
  }
  return out.map(({ _d, ...h }) => h);
}
