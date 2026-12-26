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
const STATE_LAND = `${CIVIL_ADMIN}/${encodeURIComponent("מפת_חופש_המידע_מעודכנת_24_7_24_WFL1")}/FeatureServer/42`;
const AREA_ABC = `${CIVIL_ADMIN}/ABCarea/FeatureServer/0`;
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
const line = (color, dashArray = null) => ({ color, weight: 3, opacity: 0.95, dashArray, fill: false });

// value in the source -> [colour, Hebrew name]
const YEMEN = {
  "Houthi (Ansar Allah)": ["#22c55e", "חות'ים"],
  "Pro-Saudi Forces": ["#f59e0b", "כוחות הנתמכים בידי סעודיה"],
};
const SYRIA = {
  "Syrian Government": ["#22c55e", "הממשל הסורי"],
  "Syrian Democratic Force": ["#eab308", "הכוחות הכורדיים (SDF)"],
  "Turkish-backed forces": ["#14b8a6", "כוחות בגיבוי טורקי"],
  "Al-Tanf Garrison": ["#3b82f6", "אל-תנף"],
  "Druze Region": ["#f97316", "האזור הדרוזי"],
  UNDOF: ["#93c5fd", "אזור החיץ של האו\"ם"],
};
const ZONES = {
  6: ["#ea580c", "A"], 7: ["#fde047", "B"], C: ["#60a5fa", "C"],
  9: ["#86efac", "שמורה"], 10: ["#ea580c", "H1 בחברון"], 11: ["#38bdf8", "H2 בחברון"],
};
const LAND = {
  5: ["#a855f7", "רשומות בטאבו"], 2: ["#ec4899", "אחרי 1998"], 4: ["#6366f1", "אחרי 2004"],
};
const GAZA = {
  "Yellow Edge": ["#facc15", "הקו הצהוב"],
  "Coordination line June 2026": ["#fb923c", "קו התיאום, יוני 2026"],
};
const UNKNOWN = ["#94a3b8", ""];
const legendOf = (table, keys = Object.keys(table)) => keys.map((k) => ({ color: table[k][0], label: table[k][1] }));

// z: height of the part's own pane; all are under the user's shapes (400).
export const AREA_PARTS = {
  front: [
    {
      id: "ukraine", label: "אוקראינה", source: "DeepState", z: 350, on: true,
      read: readUkraine,
      style: () => filled("#ef4444"),
      legend: [{ color: "#ef4444", label: "שטח בשליטת רוסיה" }],
    },
    {
      id: "yemen", label: "תימן", source: "INSS", z: 349, on: true,
      read: async () => {
        const url = `${INSS}/Yemen_Controlled_Areas_2026/FeatureServer/0`;
        const [geojson, asOf] = await Promise.all([readArcgis(url, { fields: "control", tolerance: 0.002 }), editedOn(url)]);
        return { geojson, asOf };
      },
      style: (p) => filled((YEMEN[p.control] || UNKNOWN)[0], 0.16, 1),
      legend: legendOf(YEMEN),
    },
    {
      // Off at first: the publisher has not updated it since January 2026.
      id: "syria", label: "סוריה", source: "INSS", z: 348, on: false,
      read: async () => {
        const url = `${INSS}/Map_Syria_2024/FeatureServer/16`;
        const [geojson, asOf] = await Promise.all([readArcgis(url, { fields: "Area_Contr", tolerance: 0.002 }), editedOn(url)]);
        return { geojson, asOf };
      },
      style: (p) => filled((SYRIA[p.Area_Contr] || UNKNOWN)[0], 0.14, 1),
      legend: legendOf(SYRIA),
    },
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
        const [geojson, asOf] = await Promise.all([readArcgis(STATE_LAND, { fields: "TYPE" }), editedOn(STATE_LAND)]);
        return { geojson, asOf };
      },
      style: (p) => filled((LAND[p.TYPE] || UNKNOWN)[0], 0.45, 0.8),
      legend: legendOf(LAND, ["5", "2", "4"]),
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
