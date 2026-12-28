import L from "leaflet";

// "Attacked" is a mark the user puts on a shape by hand. It is kept in the
// properties of the shape's own GeoJSON, so it travels with the shape.

export function isAttacked(shape) {
  try { return JSON.parse(shape.geojson).properties?.attacked === true; } catch (e) { return false; }
}

// The shape's GeoJSON string with the mark set or removed; the outline is untouched.
export function withAttacked(geojson, attacked) {
  const feature = JSON.parse(geojson);
  const { attacked: _, ...properties } = feature.properties || {};
  return JSON.stringify({ ...feature, properties: attacked ? { ...properties, attacked: true } : properties });
}

// The corner of the outline closest to the upper right of its bounding box.
export function upperRightCorner(feature) {
  const points = [];
  const walk = (c) => { if (typeof c[0] === "number") points.push(c); else c.forEach(walk); };
  walk(feature.geometry.coordinates);
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const east = Math.max(...xs), north = Math.max(...ys);
  const w = east - Math.min(...xs) || 1, h = north - Math.min(...ys) || 1;
  let best = points[0], bestD = Infinity;
  for (const p of points) {
    const d = ((east - p[0]) / w) ** 2 + ((north - p[1]) / h) ** 2;
    if (d < bestD) { best = p; bestD = d; }
  }
  return L.latLng(best[1], best[0]);
}

const X = "M4 4 16 16M16 4 4 16";
export const attackedIcon = () => L.divIcon({
  className: "",
  html: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke-linecap="round" role="img" aria-label="הותקף" style="display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))"><path d="${X}" stroke="#fff" stroke-width="7"/><path d="${X}" stroke="#dc2626" stroke-width="4"/></svg>`,
  iconSize: [20, 20],
  iconAnchor: [4, 16],   // just outside the corner, up and to the right
});
