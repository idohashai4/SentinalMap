// The points of a saved shape, as an editable list, and back to GeoJSON.

const same = (a, b) => a[0] === b[0] && a[1] === b[1];

// { points: [[lng, lat], ...], closed } or null when the shape has no points to edit
// (a circle is stored as its centre only).
export function readPoints(geojson) {
  try {
    const { geometry: g } = JSON.parse(geojson);
    if (g.type === "LineString") return { points: g.coordinates, closed: false };
    if (g.type !== "Polygon" || g.coordinates.length !== 1) return null;
    const ring = g.coordinates[0];
    return { points: same(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring, closed: true };
  } catch (e) {
    return null;
  }
}

// The same GeoJSON with new points; everything else in it (the "attacked" mark too) stays.
export function writePoints(geojson, points) {
  const feature = JSON.parse(geojson);
  const { geometry: g } = feature;
  const coordinates = g.type === "Polygon" ? [[...points, points[0]]] : points;
  return JSON.stringify({ ...feature, geometry: { ...g, coordinates } });
}

export const minPoints = (closed) => (closed ? 3 : 2);

const area = (a, b, c) => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));

// Which points get a handle: all of them when there is room, otherwise the ones that
// shape the outline most, at least `gap` pixels apart. Zooming in brings the rest.
export function pickHandles(pixels, closed, gap, keep = -1) {
  const n = pixels.length;
  const weight = pixels.map((p, i) => {
    if (i === keep) return Infinity;
    if (!closed && (i === 0 || i === n - 1)) return 1e12;
    return area(pixels[(i + n - 1) % n], p, pixels[(i + 1) % n]);
  });
  const shown = new Set();
  const cells = new Map();
  const cell = (p) => [Math.floor(p.x / gap), Math.floor(p.y / gap)];
  for (const i of pixels.map((_, k) => k).sort((a, b) => weight[b] - weight[a])) {
    const p = pixels[i], [cx, cy] = cell(p);
    let free = true;
    for (let x = cx - 1; free && x <= cx + 1; x++) for (let y = cy - 1; free && y <= cy + 1; y++) {
      free = !(cells.get(`${x},${y}`) || []).some((q) => Math.hypot(q.x - p.x, q.y - p.y) < gap);
    }
    if (!free) continue;
    shown.add(i);
    const key = `${cx},${cy}`;
    cells.set(key, [...(cells.get(key) || []), p]);
  }
  return shown;
}
