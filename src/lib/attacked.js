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

const RED = "#dc2626";
const MAX = 12;   // the X on screen, in pixels; smaller on a small shape
const MIN = 5;    // under this the shape itself is only a few pixels wide: no X

function cornerIcon(size) {
  const X = "M2 2 10 10M10 2 2 10";
  return L.divIcon({
    className: "",
    html: `<svg width="${size}" height="${size}" viewBox="0 0 12 12" fill="none" stroke-linecap="round" role="img" aria-label="הותקף" style="display:block;overflow:visible"><path d="${X}" stroke="#fff" stroke-opacity=".9" stroke-width="3.4"/><path d="${X}" stroke="${RED}" stroke-width="2"/></svg>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

// The corner of the outline nearest to the upper right.
function corner(feature) {
  const pts = [];
  const walk = (c) => (typeof c[0] === "number" ? pts.push(c) : c.forEach(walk));   // any kind of shape
  walk(feature.geometry.coordinates);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const e = Math.max(...xs), n = Math.max(...ys), w = e - Math.min(...xs) || 1, h = n - Math.min(...ys) || 1;
  const far = (p) => ((e - p[0]) / w) ** 2 + ((n - p[1]) / h) ** 2;
  const best = pts.reduce((a, b) => (far(b) < far(a) ? b : a));
  return L.latLng(best[1], best[0]);
}

// Shown only, never saved: a red outline over the shape's own colour, and a small
// X on its corner. Call it with a freshly drawn shape layer.
export function attackedMark(map, feature, shapeLayer) {
  const group = L.featureGroup();
  shapeLayer.setStyle({ color: RED });
  const mark = L.marker(corner(feature), { icon: cornerIcon(MAX), keyboard: false });
  const fit = () => {
    const b = shapeLayer.getBounds(), z = map.getZoom();
    const s = map.project(b.getNorthEast(), z).subtract(map.project(b.getSouthWest(), z));
    const size = Math.min(MAX, Math.round(0.3 * Math.min(Math.abs(s.x), Math.abs(s.y))));
    if (size < MIN) return void group.removeLayer(mark);
    if (mark.options.icon.options.iconSize[0] !== size) mark.setIcon(cornerIcon(size));
    group.addLayer(mark);
  };
  group.on("add", () => map.on("zoomend", fit)).on("remove", () => map.off("zoomend", fit));
  fit();
  return group;
}
