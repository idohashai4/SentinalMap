import { FLAGS } from "@/lib/flags";

// Finding the user's shapes by text and by country. Nothing here changes a shape.

export const NO_FLAG = "none";
export const countryOf = (shape) => (shape.fill_type === "flag" && shape.flag) || NO_FLAG;
export const layerOf = (shape) => shape.layer_name || "default";
// Flags that are not a country: the UN, NATO, armed groups and so on.
const STATES = new Set(["somaliland", "kurdistan"]);
export const isOrganization = (id) => id !== NO_FLAG && (id === "un" || (id.length > 2 && !STATES.has(id)));

const FINALS = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
// Lower case, no accents, vowel points or quote marks; "Airbase-5" and "airbase 5" are the same.
export function normalize(text) {
  return String(text || "").normalize("NFKD").replace(/[\u0300-\u036f\u0591-\u05c7]/g, "").toLowerCase()
    .replace(/ı/g, "i").replace(/["'`׳״‘’“”]/g, "").replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Words he may type in one language while the name is in the other.
const SAME = [
  ["בסיס", "base"], ["שגרירות", "embassy"], ["מחנה", "camp"], ["צבא", "army"], ["צי", "navy", "naval"],
  ["נמל", "port", "shipyard"], ["גרעיני", "גרעין", "nuclear"], ["מכם", "radar"], ["טילים", "טיל", "missile"],
  ["שליטה", "control"], ["חלל", "space"], ["נפט", "oil"], ["גז", "gas", "lng"],
].map((group) => group.map(normalize));

const ALIASES = {
  us: "usa america אמריקה", gb: "uk britain england אנגליה", ae: "uae אמירויות", tr: "turkey", sa: "saudi saudia",
  kr: "south korea", kp: "north korea", un: "united nations אום", ps: "palestine פלסטין", cd: "congo", ly: "libya",
  african_union: "african union au", hezbollah: "חיזבאלה", rsf: "sudan",
};
let english = null;
try { english = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) {}
const nameIn = (id) => { try { return id.length === 2 ? english?.of(id.toUpperCase()) || "" : id; } catch (e) { return ""; } };
const countryText = new Map();
function countryWords(id) {
  if (!id || id === NO_FLAG) return "";
  if (!countryText.has(id)) countryText.set(id, normalize(`${FLAGS.find((f) => f.id === id)?.label || ""} ${nameIn(id)} ${ALIASES[id] || ""}`));
  return countryText.get(id);
}

function centerOf(geojson) {
  let s = 90, n = -90, w = 180, e = -180;
  const walk = (c) => {
    if (typeof c[0] !== "number") return c.forEach(walk);
    w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]);
  };
  try { walk(JSON.parse(geojson).geometry.coordinates); } catch (err) { return null; }
  return s > n ? null : { lat: (s + n) / 2, lng: (w + e) / 2 };
}

// Town names around the world, downloaded the first time they are needed.
let placesPromise = null;
export function loadPlaces() {
  placesPromise ||= fetch("/places.json").then((r) => r.json()).then(({ places }) => {
    const list = [];
    for (const [cc, flat] of Object.entries(places)) for (let i = 0; i < flat.length; i += 3) list.push({ cc, name: flat[i], lat: flat[i + 1], lng: flat[i + 2] });
    return list;
  }).catch(() => { placesPromise = null; return []; });
  return placesPromise;
}

function nearest(center, places) {
  const k = Math.cos((center.lat * Math.PI) / 180);
  let best = null, bestD = Infinity;
  for (const p of places) {
    const dy = p.lat - center.lat;
    if (dy * dy > bestD) continue;
    let dx = Math.abs(p.lng - center.lng);
    if (dx > 180) dx = 360 - dx;
    const d = dy * dy + dx * dx * k * k;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best && { ...best, km: Math.sqrt(bestD) * 111 };
}

// Where a shape is, in words, from the nearest town and its distance. Near a border the
// town's country is not always the shape's, so it never says that the shape is "in" it.
function whereText(center, near, exact = false) {
  if (!center) return "";
  if (!near || near.km > 300) return `${Math.abs(center.lat).toFixed(1)}°${center.lat < 0 ? "S" : "N"} ${Math.abs(center.lng).toFixed(1)}°${center.lng < 0 ? "W" : "E"}`;
  const country = near.cc === "il" || near.cc === "ps" ? "" : FLAGS.find((f) => f.id === near.cc)?.label || nameIn(near.cc);
  const town = `${near.name}${country ? `, ${country}` : ""}`;
  if (exact && near.km >= 0.5) return `${Math.round(near.km)} ק״מ מ-${town}`;
  return near.km < 25 ? `ליד ${town}` : `${Math.round(near.km / 5) * 5} ק״מ מ-${town}`;
}

// One entry per shape with everything that can be searched. `previous` saves the work
// for shapes that did not change; `notes` is shape id -> text of its notes.
export function buildIndex(shapes, { places = [], notes = new Map(), previous = new Map() } = {}) {
  const next = new Map();
  for (const shape of shapes) {
    const old = previous.get(shape.id);
    const samePlace = old && old.shape.geojson === shape.geojson && old.places === places;
    const center = samePlace ? old.center : centerOf(shape.geojson);
    const near = samePlace ? old.near : center && places.length ? nearest(center, places) : null;
    const name = normalize(shape.label);
    next.set(shape.id, {
      shape, places, center, near, name,
      where: places.length ? whereText(center, near) : "",
      fields: [
        [name, 80], [countryWords(countryOf(shape)), 60], [normalize(layerOf(shape)), 40],
        [near && near.km <= 300 ? `${normalize(near.name)} ${countryWords(near.cc) || normalize(nameIn(near.cc))}` : "", 30],
        [normalize(notes.get(shape.id)), 20],
      ],
    });
  }
  // Same name near the same town: the distance tells them apart.
  const twins = new Map();
  for (const e of next.values()) if (e.where) twins.set(`${e.name}|${e.where}`, [...(twins.get(`${e.name}|${e.where}`) || []), e]);
  for (const group of twins.values()) if (group.length > 1) for (const e of group) e.where = whereText(e.center, e.near, true);
  return next;
}

// One typing mistake: a letter too many, missing, wrong, or two swapped.
function oneMistake(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

const starts = (text, word) => text.startsWith(word) || text.includes(` ${word}`);

function scoreWord(entry, variants) {
  for (const [text, weight] of entry.fields) {
    for (const word of variants) {
      if (!text) continue;
      if (starts(text, word)) return weight + 15;
      // Two letters ("us") inside a word mean nothing.
      if (word.length > 2 && text.includes(word)) return weight;
    }
  }
  const word = variants[0];
  if (word.length >= 5 && entry.name.split(" ").some((w) => oneMistake(w, word))) return 10;
  return 0;
}

const byName = new Intl.Collator("he", { numeric: true });

// Every word must be found somewhere; names come first. An empty query returns all, by name.
export function searchShapes(index, query, countries = []) {
  const only = countries.length ? new Set(countries) : null;
  const whole = normalize(query);
  const words = whole ? whole.split(" ").map((w) => [w, ...(w.length > 1 ? SAME.find((g) => g.includes(w)) || [] : []).filter((x) => x !== w)]) : [];
  const found = [];
  for (const entry of index.values()) {
    if (only && !only.has(countryOf(entry.shape))) continue;
    let score = 0;
    for (const word of words) {
      const s = scoreWord(entry, word);
      if (!s) { score = -1; break; }
      score += s;
    }
    const compact = whole.replace(/ /g, "");
    if (score < 0 && compact.length > 3 && entry.name.replace(/ /g, "").includes(compact)) score = 80;   // "airbase" finds "Air Base"
    if (score < 0) continue;
    if (whole && entry.name === whole) score += 100;
    found.push({ entry, score });
  }
  return found.sort((a, b) => b.score - a.score || !a.entry.name - !b.entry.name || byName.compare(a.entry.name, b.entry.name) || byName.compare(a.entry.where, b.entry.where)).map((f) => f.entry);
}

// [{ id, label, count }], most shapes first. "No flag" is always there when such shapes exist.
export function countryCounts(shapes) {
  const counts = new Map();
  for (const s of shapes) counts.set(countryOf(s), (counts.get(countryOf(s)) || 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count, label: countryLabel(id) })).sort((a, b) => b.count - a.count || byName.compare(a.label, b.label));
}

export const countryLabel = (id) => (id === NO_FLAG ? "ללא דגל" : FLAGS.find((f) => f.id === id)?.label || id);
