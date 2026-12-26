// Map layers that feed themselves: once switched on they refresh on their own,
// and each can be switched off. They are drawn under the user's own shapes and
// points and never take a click meant for them.
import { supabase } from "@/api/base44Client";
import { AREA_PARTS, readParts } from "@/lib/areaParts";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// `everyMs` is how often a layer that is on looks again; areas are read again from
// their publisher only after `keepMs`.
export const AUTO_LAYERS = [
  { id: "alerts", label: "צבע אדום", color: "#ef4444", everyMs: 15 * 1000, hint: "התרעות פיקוד העורף דרך צבע אדום, מקור לא רשמי" },
  { id: "front", label: "קווי חזית", color: "#b91c1c", everyMs: 5 * MINUTE, keepMs: 3 * HOUR, hint: "מי שולט בשטח באזורי לחימה" },
  { id: "israel", label: "ישראל: קווים ושטחים", color: "#facc15", everyMs: 5 * MINUTE, keepMs: 12 * HOUR, hint: "הקו הצהוב בעזה ובלבנון, וחלוקת הקרקעות ביו\"ש" },
  { id: "aircraft", label: "מטוסים", color: "#facc15", everyMs: 30 * 1000, hint: "מטוסים שמשדרים מיקום. הכיסוי חלקי באזורי לחימה" },
];

// The user's choices are remembered after the first visit.
export const AUTO_DEFAULTS = { alerts: true, front: true, israel: false, aircraft: false };

// What can be switched on and off inside a layer.
export const AIRCRAFT_KINDS = [
  { id: "military", label: "צבאי", color: "#facc15", on: true },
  { id: "civil", label: "אזרחי", color: "#7dd3fc", on: true },
];
export const partsOf = (layerId) => (layerId === "aircraft" ? AIRCRAFT_KINDS : AREA_PARTS[layerId] || []);

const THREATS = {
  0: "ירי רקטות וטילים",
  1: "אירוע חומרים מסוכנים",
  2: "חדירת מחבלים",
  3: "רעידת אדמה",
  4: "צונאמי",
  5: "חדירת כלי טיס עוין",
  6: "אירוע רדיולוגי",
  7: "נשק לא קונבנציונלי",
};
export const threatLabel = (threat) => THREATS[threat] || "התרעה";

// An alert is shown as active for this long, then as a faint outline for a day.
export const ACTIVE_MS = 10 * 60 * 1000;
export const TRACE_MS = 24 * 3600 * 1000;

async function getOwn(path) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(path, { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `${path} failed (${res.status})`);
  return body;
}

// Live and past alerts as one list, newest first; the same alert appears in both feeds.
export function mergeAlerts(active = [], recent = []) {
  const seen = new Set();
  return [...active, ...(recent || [])]
    .filter((a) => {
      const key = `${a.threat}|${a.time.slice(0, 16)}|${[...a.cities].sort().join(",")}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((x, y) => y.time.localeCompare(x.time));
}

async function fetchAlerts() {
  const body = await getOwn("/api/alerts");
  return mergeAlerts(body.active, body.recent);
}

// The part of the world the map shows; aircraft are read around it.
export const mapView = { lat: 31.4, lon: 35.1, dist: 250 };

const fetchAircraft = async () => {
  const { lat, lon, dist } = mapView;
  const body = await getOwn(`/api/aircraft?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}&dist=${dist}`);
  return { items: body.items || [], source: body.source };
};

const fetchAreas = (layerId) => (isPartOn) => {
  const { keepMs } = AUTO_LAYERS.find((l) => l.id === layerId);
  return readParts(AREA_PARTS[layerId].filter((p) => isPartOn(p)), keepMs);
};

export const AUTO_FETCHERS = { alerts: fetchAlerts, front: fetchAreas("front"), israel: fetchAreas("israel"), aircraft: fetchAircraft };

// Outlines of the alert areas (from eladnava/pikud-haoref-api, Apache-2.0),
// loaded only when there is an alert to draw.
let areasPromise = null;
export function loadAlertAreas() {
  areasPromise ||= fetch("/alert-areas.json").then((r) => {
    if (!r.ok) throw new Error(`alert areas failed (${r.status})`);
    return r.json();
  }).catch((e) => { areasPromise = null; throw e; });
  return areasPromise;
}

// Country by the block its ICAO address belongs to.
const BLOCKS = [
  [0x010000, 0x017fff, "מצרים"], [0x06a000, 0x06afff, "קטאר"], [0x100000, 0x1fffff, "רוסיה"],
  [0x300000, 0x33ffff, "איטליה"], [0x340000, 0x37ffff, "ספרד"], [0x380000, 0x3bffff, "צרפת"],
  [0x3c0000, 0x3fffff, "גרמניה"], [0x400000, 0x43ffff, "בריטניה"], [0x448000, 0x44ffff, "בלגיה"],
  [0x468000, 0x46ffff, "יוון"], [0x480000, 0x487fff, "הולנד"], [0x488000, 0x48ffff, "פולין"],
  [0x4a0000, 0x4a7fff, "רומניה"], [0x4b0000, 0x4b7fff, "שווייץ"], [0x4b8000, 0x4bffff, "טורקיה"],
  [0x508000, 0x50ffff, "אוקראינה"], [0x706000, 0x706fff, "כווית"], [0x710000, 0x717fff, "סעודיה"],
  [0x718000, 0x71ffff, "דרום קוריאה"], [0x728000, 0x72ffff, "עיראק"], [0x730000, 0x737fff, "איראן"],
  [0x738000, 0x73ffff, "ישראל"], [0x740000, 0x747fff, "ירדן"], [0x780000, 0x7bffff, "סין"],
  [0x7c0000, 0x7fffff, "אוסטרליה"], [0x800000, 0x83ffff, "הודו"], [0x840000, 0x87ffff, "יפן"],
  [0x896000, 0x896fff, "איחוד האמירויות"], [0xa00000, 0xafffff, "ארה\"ב"], [0xc00000, 0xc3ffff, "קנדה"],
];
export function countryOf(hex) {
  const n = parseInt(hex, 16);
  return BLOCKS.find(([from, to]) => n >= from && n <= to)?.[2] || "";
}
