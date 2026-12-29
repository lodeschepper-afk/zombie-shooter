// Gives every rectangle of the building its own patch of the light map. The baker and the game run the same code, so both agree.
export function packCharts(quads, W = 2048) {
  const L = (v) => Math.hypot(v[0], v[1], v[2]), size = quads.map((q) => [Math.min(W, Math.max(2, Math.ceil(L(q.u) * q.den) + 1)), Math.min(W, Math.max(2, Math.ceil(L(q.v) * q.den) + 1))]);
  const order = quads.map((_, i) => i).sort((a, b) => size[b][1] - size[a][1] || size[b][0] - size[a][0] || a - b), charts = new Array(quads.length), rows = []; let top = 0;
  for (const i of order) { const [w, h] = size[i]; let r = rows.find((r) => r.x + w <= W && r.h >= h && r.h <= h * 1.25 + 1); if (!r) { r = { x: 0, y: top, h }; rows.push(r); if (rows.length > 60) rows.shift(); top += h; } charts[i] = [r.x, r.y, w, h]; r.x += w; }
  return { charts, W, H: Math.ceil(top / 64) * 64 };
}
