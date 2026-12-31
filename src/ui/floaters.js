// Where a pop-up message goes on screen: fully inside the view, clear of the ones already placed.
// `box` is { x, y, w, h } with x, y its centre; `placed` holds the boxes set this frame.
export function placeFloater(box, placed, { left, right, top, bottom }, gap = 6) {
  const clamp = (v, a, b) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
  const x = clamp(box.x, left + box.w / 2, right - box.w / 2);
  const lo = top + box.h / 2, hi = bottom - box.h / 2, y0 = clamp(box.y, lo, hi);
  const hits = y => placed.some(p => Math.abs(p.x - x) < (p.w + box.w) / 2 + gap && Math.abs(p.y - y) < (p.h + box.h) / 2 + gap - 0.01);
  // the free spot nearest to where it wants to be: there, or right above or below another one
  const spots = [y0, ...placed.flatMap(p => [p.y - (p.h + box.h) / 2 - gap, p.y + (p.h + box.h) / 2 + gap])].filter(y => y >= Math.min(lo, y0) && y <= Math.max(hi, y0) && !hits(y));
  spots.sort((a, b) => Math.abs(a - y0) - Math.abs(b - y0));
  const out = { x, y: spots[0] ?? y0, w: box.w, h: box.h, free: spots.length > 0 };
  if (out.free) placed.push(out);
  return out;
}

// Which message a new one replaces or repeats, so they never pile up over the road. `list` is oldest
// first, items { text, bubble }: `same` is the one on screen saying the same thing (counted up
// instead of shown twice), `drop` are the oldest of its kind that must go to keep within `max`.
export function admitFloater(list, text, bubble, max) {
  const same = list.find(f => f.text === text && f.bubble === bubble);
  if (same) return { same, drop: [] };
  const kind = list.filter(f => f.bubble === bubble);
  return { same: null, drop: kind.slice(0, Math.max(0, kind.length + 1 - max)) };
}
