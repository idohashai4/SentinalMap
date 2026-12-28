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

// A big X in the middle of the shape, right above its name (or in its place when it has none).
const SIZE = 34;
const NAME_TOP = 16;   // pixels from the middle to just above the name; keeps the name where it is
const X = "M5 5 19 19M19 5 5 19";
export const attackedIcon = (hasName) => L.divIcon({
  className: "",
  html: `<svg width="${SIZE}" height="${SIZE}" viewBox="0 0 24 24" fill="none" stroke-linecap="round" role="img" aria-label="הותקף" style="display:block;filter:drop-shadow(0 1px 3px rgba(0,0,0,.8))"><path d="${X}" stroke="#fff" stroke-width="8.5"/><path d="${X}" stroke="#dc2626" stroke-width="5.5"/></svg>`,
  iconSize: [SIZE, SIZE],
  iconAnchor: [SIZE / 2, hasName ? SIZE + NAME_TOP : SIZE / 2],
});
