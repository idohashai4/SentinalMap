// Areas and lines on the map that others publish and keep up to date: who holds
// what in a conflict zone, and the land division in Judea and Samaria. They are
// read straight from the publisher, so nothing is copied into this app and a
// change there shows here on the next read.

const HEBREW_DATE = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Jerusalem" });
export const showDate = (value) => HEBREW_DATE.format(new Date(value));

async function getJson(url) {
  const res = await fetch(url);
  const body = await res.json().catch(() => null);
  // ArcGIS reports a refusal inside a normal answer.
  if (!res.ok || !body || body.error) throw new Error(`map source failed (${body?.error?.code || res.status})`);
  return body;
}

// Every shape of one ArcGIS layer. `tolerance` drops detail finer than that many
// degrees (0.0002 is about 20 metres).
export async function readArcgis(url, { fields = "", where = "1=1", tolerance = 0.0002 } = {}) {
  const features = [];
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({
      where, outFields: fields, outSR: "4326", maxAllowableOffset: String(tolerance),
      geometryPrecision: "4", resultOffset: String(features.length), f: "geojson",
    });
    const body = await getJson(`${url}/query?${query}`);
    features.push(...(body.features || []));
    const more = body.exceededTransferLimit || body.properties?.exceededTransferLimit;
    if (!more || !body.features?.length) break;
  }
  const drawn = features.filter((f) => f.geometry);
  if (!drawn.length) throw new Error("map source is empty");
  return { type: "FeatureCollection", features: drawn };
}

// When the publisher last changed the layer.
async function editedOn(url) {
  const info = await getJson(`${url}?f=json`);
  const at = info.editingInfo?.dataLastEditDate || info.editingInfo?.lastEditDate;
  return at ? showDate(at) : "";
}

const INSS = "https://services-eu1.arcgis.com/cOhMqNf3ihcdtO7J/arcgis/rest/services";
const IOM = "https://services6.arcgis.com/CWNTZEiDIOVhaMLA/arcgis/rest/services";
const CIVIL_ADMIN = "https://services7.arcgis.com/LNelXmPD58p66zmN/arcgis/rest/services";
const civilAdmin = (service) => `${CIVIL_ADMIN}/${encodeURIComponent(service)}/FeatureServer/0`;
const STATE_LAND = civilAdmin("בעלויות_קרקע_-_חופש_המידע");
const AREA_ABC = civilAdmin("ABCarea");
const YOSH_ORDERS = "https://services-eu1.arcgis.com/DI4iI0B7NY22mpeS/arcgis/rest/services/YOSH_TZAVIM_FULL_WFL1/FeatureServer";
const JUDEA_SAMARIA = "https://services2.arcgis.com/xMRYm7cNgdR5RN6F/arcgis/rest/services/Judea_Samaria/FeatureServer/0";

const FRONT = "https://raw.githubusercontent.com/cyterat/deepstate-map-data/main/data/deepstatemap_data_";

// One file per day; today's appears during the morning, so step back to the newest.
export async function readUkraine(now = new Date()) {
  for (let back = 0; back < 7; back++) {
    const day = new Date(now.getTime() - back * 86400000).toISOString().slice(0, 10);
    const res = await fetch(`${FRONT}${day.replace(/-/g, "")}.geojson`);
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`front line failed (${res.status})`);
    const geojson = await res.json();
    if (geojson.features?.length) return { geojson, asOf: showDate(day) };
  }
  throw new Error("no front line file from the last week");
}

const filled = (color, fillOpacity = 0.18, weight = 1.5) => ({ color, weight, opacity: 0.9, fillColor: color, fillOpacity });
const UNKNOWN = ["#94a3b8", ""];
const legendOf = (table, keys = Object.keys(table)) => keys.map((k) => ({ color: table[k][0], label: table[k][1] }));
const line = (color, dashArray = null) => ({ color, weight: 3, opacity: 0.95, dashArray, fill: false });

// Who holds what in several wars, worked out from news reports and Wikipedia's
// conflict maps by the Global Situation Monitor and published every hour. All its
// conflicts come in one file, so parts that load together share one read.
const MONITOR = "https://hassmax.github.io/situationmonitor/data/events.json";
let monitorRead = null;
function readMonitor() {
  if (!monitorRead) {
    monitorRead = getJson(MONITOR);
    const done = () => { monitorRead = null; };
    monitorRead.then(done, done);
  }
  return monitorRead;
}

const CONTESTED = ["#e5e7eb", "קרבות"];
// sides: side in the source -> [colour, Hebrew name]
const monitorPart = (id, label, on, sides) => ({
  id, label, source: "Global Situation Monitor, ויקיפדיה", z: 349, on,
  read: async () => {
    const { frontline } = await readMonitor();
    const areas = (frontline?.areas || []).filter((a) => a.conflict === id && a.polygons?.length);
    if (!areas.length) throw new Error("no control areas");
    const dates = areas.map((a) => a.as_of).filter(Boolean).sort();
    return {
      geojson: {
        type: "FeatureCollection",
        features: areas.map((a) => ({
          type: "Feature",
          properties: { side: a.id.split("-").pop() },
          geometry: { type: "MultiPolygon", coordinates: a.polygons },
        })),
      },
      asOf: dates.length ? showDate(dates.at(-1)) : "",
    };
  },
  style: ({ side }) => (side === "contested"
    ? { ...filled(CONTESTED[0], 0.2, 1), dashArray: "3 4" }
    : filled((sides[side] || UNKNOWN)[0], 0.16, 1)),
  legend: [...Object.values(sides), CONTESTED].map(([color, name]) => ({ color, label: name })),
});

// Syria: Wikipedia's map of towns, a dot in the colour of whoever holds the town.
const SYRIA_TOWNS = "https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&prop=revisions&rvprop=content|timestamp&rvslots=main&titles=Module:Syrian%20Civil%20War%20detailed%20map";
const SYRIA = {
  grey: ["#22c55e", "הממשל הסורי וצבא טורקיה"],
  yellow: ["#eab308", "ה-SDF לשעבר, כיום בצבא סוריה"],
  lime: ["#f97316", "מיליציות דרוזיות"],
  blue: ["#60a5fa", "צה\"ל"],
  red: ["#ef4444", "רוסיה"],
  black: ["#111827", "דאעש"],
};
const TOWN = /\{\s*lat\s*=\s*"?([\d.]+)"?\s*,\s*long\s*=\s*"?([\d.]+)"?\s*,\s*mark\s*=\s*"([^"]+)"\s*,\s*marksize\s*=\s*"?(\d+)/g;
const TOWN_MARK = /^(?:map-dot|location dot|dot)[-_ ](grey|yellow|lime|blue|red|black)(?![a-z])/i;
export function parseTowns(text) {
  const features = [];
  // Lines that start with -- are switched off by the editors.
  for (const [, lat, lon, mark, size] of text.replace(/^\s*--.*$/gm, "").matchAll(TOWN)) {
    const side = mark.match(TOWN_MARK)?.[1].toLowerCase();
    // Government towns fill the country, so only the larger ones are drawn.
    if (!side || (side === "grey" && Number(size) < 7)) continue;
    features.push({
      type: "Feature",
      properties: { side, size: Number(size) },
      geometry: { type: "Point", coordinates: [Number(lon), Number(lat)] },
    });
  }
  return features;
}
async function readSyria() {
  const body = await getJson(SYRIA_TOWNS);
  const last = body.query?.pages?.[0]?.revisions?.[0];
  const features = parseTowns(last?.slots?.main?.content || "");
  if (features.length < 50) throw new Error("no towns in the Syria map");
  return { geojson: { type: "FeatureCollection", features }, asOf: showDate(last.timestamp) };
}

// value in the source -> [colour, Hebrew name]
const ZONES = {
  6: ["#ea580c", "A"], 7: ["#fde047", "B"], C: ["#60a5fa", "C"],
  9: ["#86efac", "שמורה"], 10: ["#ea580c", "H1 בחברון"], 11: ["#38bdf8", "H2 בחברון"],
};
const LAND = {
  5: ["#a855f7", "רשומות בטאבו"], 2: ["#ec4899", "מוכרזות אחרי 1998"], 4: ["#6366f1", "עברו קו כחול אחרי 2004"],
};
const GAZA = {
  "Yellow Edge": ["#facc15", "הקו הצהוב"],
  "Coordination line June 2026": ["#fb923c", "קו התיאום, יוני 2026"],
};

// A layer that is one kind of thing in one colour, with the publisher's own date.
const readDated = (url) => async () => {
  const [geojson, asOf] = await Promise.all([readArcgis(url), editedOn(url)]);
  return { geojson, asOf };
};

// z: height of the part's own pane; all are under the user's shapes (400).
export const AREA_PARTS = {
  front: [
    {
      id: "ukraine", label: "אוקראינה", source: "DeepState", z: 350, on: true,
      read: readUkraine,
      style: () => filled("#ef4444"),
      legend: [{ color: "#ef4444", label: "שטח בשליטת רוסיה" }],
    },
    monitorPart("yemen", "תימן", true, {
      HOUTHI: ["#22c55e", "חות'ים"], ROYG: ["#f59e0b", "הממשלה וכוחות בגיבוי סעודיה"],
    }),
    {
      id: "syria", label: "סוריה", source: "ויקיפדיה", z: 348, on: true,
      read: readSyria,
      style: ({ side, size }) => ({
        radius: Math.min(7, 1.5 + size / 4), color: "#0f172a", weight: 0.8, opacity: 0.9, fillColor: SYRIA[side][0], fillOpacity: 0.85,
      }),
      legend: legendOf(SYRIA),
    },
    monitorPart("sudan", "סודאן", true, {
      SAF: ["#3b82f6", "צבא סודאן"], RSF: ["#f97316", "כוחות התמיכה המהירה (RSF)"],
    }),
    monitorPart("drc", "מזרח קונגו", false, {
      M23: ["#f97316", "M23"], FARDC: ["#3b82f6", "צבא קונגו"],
    }),
    monitorPart("ethiopia", "אתיופיה", false, {
      ENDF: ["#3b82f6", "צבא אתיופיה"], TPLF: ["#f97316", "כוחות תיגראי"], FANO: ["#c026d3", "מיליציות פאנו"],
    }),
    monitorPart("somalia", "סומליה", false, {
      SHABAAB: ["#f97316", "א-שבאב"], SFG: ["#3b82f6", "ממשלת סומליה"],
    }),
    monitorPart("sahel", "סאהל (מאלי, בורקינה פאסו, ניז'ר)", false, {
      JIHADI: ["#f97316", "ארגוני ג'יהאד"], STATE: ["#3b82f6", "צבאות המדינות"],
    }),
    monitorPart("myanmar", "מיאנמר", false, {
      JUNTA: ["#f97316", "הצבא השליט"], RESIST: ["#3b82f6", "כוחות המורדים"],
    }),
  ],
  israel: [
    {
      id: "gaza", label: "הקו הצהוב בעזה", source: "IOM, האו\"ם", z: 347, on: true,
      read: async () => {
        const geojson = await readArcgis(`${IOM}/Yellow_Line/FeatureServer/0`, { fields: "Name", tolerance: 0.0001 });
        // The source lists each line twice.
        const byName = new Map(geojson.features.filter((f) => GAZA[f.properties.Name]).map((f) => [f.properties.Name, f]));
        if (!byName.size) throw new Error("the Gaza lines are gone from the source");
        return { geojson: { ...geojson, features: [...byName.values()] }, asOf: "6.2026" };
      },
      style: (p) => line(GAZA[p.Name][0], p.Name === "Yellow Edge" ? null : "8 6"),
      legend: legendOf(GAZA),
    },
    {
      id: "lebanon", label: "הקו הצהוב בלבנון", source: "INSS", z: 346, on: true,
      read: async () => {
        const url = `${INSS}/Lebanon_Yellow_Line_2026_22JUNE2026GDB/FeatureServer/0`;
        const geojson = await readArcgis(url, { fields: "Notes" });
        const noted = Date.parse(geojson.features[0].properties.Notes);
        return { geojson, asOf: Number.isNaN(noted) ? await editedOn(url) : showDate(noted) };
      },
      style: () => ({ ...filled("#facc15", 0.12, 3) }),
      legend: [{ color: "#facc15", label: "השטח שבתוך הקו" }],
    },
    {
      id: "state", label: "אדמות מדינה ביו\"ש", source: "המנהל האזרחי", z: 345, on: true,
      read: async () => {
        const [geojson, asOf] = await Promise.all([readArcgis(STATE_LAND, { fields: "type" }), editedOn(STATE_LAND)]);
        return { geojson, asOf };
      },
      style: (p) => filled((LAND[p.type] || UNKNOWN)[0], 0.45, 0.8),
      legend: legendOf(LAND, ["5", "2", "4"]),
    },
    {
      id: "towns", label: "תחומי שיפוט של יישובים", source: "המנהל האזרחי", z: 347, on: false,
      read: readDated(civilAdmin("צוי_בדבר_תחום_שיפוט_ישוב__חופש_המידע")),
      style: () => filled("#22d3ee", 0.1, 2),
      legend: [{ color: "#22d3ee", label: "תחום השיפוט שבצו" }],
    },
    {
      id: "firing", label: "שטחי אש", source: "המנהל האזרחי", z: 343, on: false,
      read: readDated(civilAdmin("שטחי_אש_חופש_המידע")),
      style: () => filled("#f43f5e", 0.18, 1.5),
      legend: [{ color: "#f43f5e", label: "שטחי אש ושטחים סגורים" }],
    },
    {
      // The newest order in this source is from the end of 2009. Orders whose end
      // date has passed are left out; no end date is stored as 1899.
      id: "seizure", label: "צווי תפיסה", source: "אשכול יהודה ושומרון", z: 346, on: false,
      read: async () => ({
        geojson: await readArcgis(`${YOSH_ORDERS}/12`, { where: "TO_DATE IS NULL OR TO_DATE < DATE '1901-01-01' OR TO_DATE > CURRENT_DATE" }),
        asOf: "31.12.2009",
      }),
      style: () => filled("#f97316", 0.4, 1),
      legend: [{ color: "#f97316", label: "צווים שלא נקבע להם סיום, או שטרם פגו" }],
    },
    {
      id: "expropriation", label: "צווי הפקעה", source: "המנהל האזרחי", z: 346, on: false,
      read: readDated(civilAdmin("צווי_הפקעה_חופש_המידע")),
      style: () => filled("#14b8a6", 0.4, 1),
      legend: [{ color: "#14b8a6", label: "שטח שהופקע" }],
    },
    {
      // Area C is what is left of the whole region, so the region is drawn first.
      id: "abc", label: "שטחי A, B, C", source: "המנהל האזרחי, גבול האזור: למ\"ס", z: 344, on: true,
      read: async () => {
        const [zones, region, asOf] = await Promise.all([
          readArcgis(AREA_ABC, { fields: "EZOR" }), readArcgis(JUDEA_SAMARIA), editedOn(AREA_ABC),
        ]);
        const whole = region.features.map((f) => ({ ...f, properties: { EZOR: "C" } }));
        return { geojson: { type: "FeatureCollection", features: [...whole, ...zones.features] }, asOf };
      },
      style: (p) => filled((ZONES[p.EZOR] || UNKNOWN)[0], p.EZOR === "C" ? 0.12 : 0.35, p.EZOR === "C" ? 2 : 0.8),
      legend: legendOf(ZONES, ["6", "7", "C", "9", "11"]),
    },
  ],
};

// A part is read again only when what we have is older than maxAge. When the
// publisher does not answer, the last good copy stays on the map.
const FAILED = { failed: true };
const kept = new Map(); // part id -> { at, value }
export async function readParts(parts, maxAge) {
  const entries = await Promise.all(parts.map(async (part) => {
    const last = kept.get(part.id);
    if (last && Date.now() - last.at < maxAge) return [part.id, last.value];
    try {
      const value = await part.read();
      kept.set(part.id, { at: Date.now(), value });
      return [part.id, value];
    } catch (e) {
      console.warn(`${part.id}: ${e.message}`);
      return [part.id, last ? last.value : FAILED];
    }
  }));
  return Object.fromEntries(entries);
}
