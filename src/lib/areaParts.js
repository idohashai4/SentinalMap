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
export async function readArcgis(url, { fields = "", where = "1=1", tolerance = 0.0002, precision = 4 } = {}) {
  const features = [];
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({
      where, outFields: fields, outSR: "4326", maxAllowableOffset: String(tolerance),
      geometryPrecision: String(precision), resultOffset: String(features.length), f: "geojson",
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
const STATE_LAND = `${CIVIL_ADMIN}/${encodeURIComponent("בעלויות_קרקע_-_חופש_המידע")}/FeatureServer/0`;
// Kinds of land the Civil Administration no longer publishes: a public copy of its
// own ownership layer from August 2018, and Regavim's copy with data up to October 2021.
const LAND_2018 = "https://services5.arcgis.com/jT9QGg5EVnLcQqRI/arcgis/rest/services/Baalut_Karka_Most_Updated/FeatureServer/2";
const LAND_2021 = `https://services2.arcgis.com/nRuYLb9nXNGlfBWa/arcgis/rest/services/${encodeURIComponent("2022בעלות")}/FeatureServer/104`;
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

// value in the source -> [colour, Hebrew name]
const SYRIA = {
  "Syrian Government": ["#22c55e", "הממשל הסורי"],
  "Syrian Democratic Force": ["#eab308", "הכוחות הכורדיים (SDF)"],
  "Turkish-backed forces": ["#14b8a6", "כוחות בגיבוי טורקי"],
  "Al-Tanf Garrison": ["#3b82f6", "אל-תנף"],
  "Druze Region": ["#f97316", "האזור הדרוזי"],
  UNDOF: ["#93c5fd", "אזור החיץ של האו\"ם"],
};
// The US State Department's world boundary lines. Unlabelled is an ordinary border.
const BOUNDARIES = "https://services6.arcgis.com/R6wlO6UHmSzqm9Vs/arcgis/rest/services/DoS_LSIB_11_3_1_G99_5/FeatureServer/0";
const INDIA = {
  "Line of Actual Control": ["#ef4444", "קו השליטה בפועל מול סין (LAC)"],
  "1972 Line of Control": ["#f59e0b", "קו השליטה מול פקיסטן בקשמיר (LoC)"],
  border: ["#fda4af", "שאר הגבול בין הודו לסין"],
};
const ZONES = {
  6: ["#ea580c", "A"], 7: ["#fde047", "B"], C: ["#60a5fa", "C"],
  9: ["#86efac", "שמורה"], 10: ["#ea580c", "H1 בחברון"], 11: ["#38bdf8", "H2 בחברון"],
};
const LAND = {
  state: ["#6366f1", "אדמות מדינה"], tabu: ["#004da8", "רשומות בטאבו"], custodian: ["#22d3ee", "בניהול הממונה"],
  jewish: ["#ec4899", "אדמות יהודים"], bought: ["#fbcfe8", "רכישות ישראליות"],
  waqf: ["#15803d", "ווקף"], church: ["#b45309", "כנסייה"],
};
// The code each source gives a kind of land -> our group.
const LAND_GROUP = {
  1: "state", 2: "state", 3: "state", 4: "state", 7: "state", 5: "tabu", 6: "tabu", 13: "custodian",
  8: "jewish", 9: "jewish", 10: "bought", 11: "waqf", 12: "church",
};
// Reads the wanted kinds from several sources and draws the groups in the order
// given, the last on top. Many are single plots, so they are read at about 5 metres. One silent source does not hide what the others have.
async function readLand(sources, order) {
  const reads = await Promise.allSettled(sources.map(async ([url, field, codes]) => {
    const { features } = await readArcgis(url, { fields: field, where: `${field} IN (${codes})`, tolerance: 0.00005, precision: 5 });
    return features.map((f) => ({ ...f, properties: { group: LAND_GROUP[f.properties[field]] } }));
  }));
  const features = reads.flatMap((r) => r.value || []);
  if (!features.length) throw reads[0].reason;
  features.sort((x, y) => order.indexOf(x.properties.group) - order.indexOf(y.properties.group));
  return { geojson: { type: "FeatureCollection", features }, partial: reads.some((r) => r.status === "rejected") };
}
// Solid colour on a see-through pane, so that sources that overlap do not darken each other.
const landStyle = ({ group }) => filled(LAND[group][0], 1, 0.8);
const GAZA = {
  "Yellow Edge": ["#facc15", "הקו הצהוב"],
  "Coordination line June 2026": ["#fb923c", "קו התיאום, יוני 2026"],
};

// z: height of the part's own pane; all are under the user's shapes (400).
// opacity: of the whole pane, 1 when missing.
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
      // The publisher last updated it in January 2026; the panel shows that date.
      id: "syria", label: "סוריה", source: "INSS", z: 348, on: true,
      read: async () => {
        const url = `${INSS}/Map_Syria_2024/FeatureServer/16`;
        const [geojson, asOf] = await Promise.all([readArcgis(url, { fields: "Area_Contr", tolerance: 0.002 }), editedOn(url)]);
        return { geojson, asOf };
      },
      style: (p) => filled((SYRIA[p.Area_Contr] || UNKNOWN)[0], 0.14, 1),
      legend: legendOf(SYRIA),
    },
    monitorPart("sudan", "סודאן", true, {
      SAF: ["#3b82f6", "צבא סודאן"], RSF: ["#f97316", "כוחות התמיכה המהירה (RSF)"],
    }),
    monitorPart("sahel", "סאהל (מאלי, בורקינה פאסו, ניז'ר)", false, {
      JIHADI: ["#f97316", "ארגוני ג'יהאד"], STATE: ["#3b82f6", "צבאות המדינות"],
    }),
    {
      id: "india", label: "הודו מול סין ופקיסטן", source: "משרד החוץ האמריקאי", z: 349, on: true,
      read: async () => ({
        geojson: await readArcgis(BOUNDARIES, {
          fields: "LABEL",
          where: "LABEL IN ('Line of Actual Control','1972 Line of Control') OR (COUNTRY1='CHINA' AND COUNTRY2='INDIA')",
        }),
        asOf: "4.2024",
      }),
      style: ({ LABEL }) => {
        const kind = INDIA[LABEL] ? LABEL : "border";
        return kind === "border" ? { ...line(INDIA.border[0]), weight: 2 } : line(INDIA[kind][0], "8 6");
      },
      legend: legendOf(INDIA),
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
      id: "state", label: "אדמות מדינה ביו\"ש", source: "המנהל האזרחי. ישנות: 2018, ניהול הממונה: 2021", z: 345, opacity: 0.55, on: true,
      read: async () => {
        const [land, edited] = await Promise.all([
          readLand([[STATE_LAND, "type", "2,4,5"], [LAND_2018, "TYPE_", "1,3,6,7,13"], [LAND_2021, "TYPE", "13"]], ["state", "tabu", "custodian"]),
          editedOn(STATE_LAND).catch(() => ""),
        ]);
        return { geojson: land.geojson, asOf: edited && land.partial ? `${edited}, חלק מהשטחים לא נטענו` : edited };
      },
      style: landStyle,
      legend: legendOf(LAND, ["state", "tabu", "custodian"]),
    },
    {
      id: "owners", label: "אדמות יהודים, ווקף וכנסייה ביו\"ש", source: "עותק של שכבת המנהל האזרחי, ורגבים", z: 346, opacity: 0.6, on: true,
      read: async () => {
        const land = await readLand([[LAND_2018, "TYPE_", "8,9,10,11,12"], [LAND_2021, "TYPE", "8,9"]], ["waqf", "church", "jewish", "bought"]);
        return { geojson: land.geojson, asOf: land.partial ? "2018-2021, חלק מהשטחים לא נטענו" : "2018-2021" };
      },
      style: landStyle,
      legend: legendOf(LAND, ["jewish", "bought", "waqf", "church"]),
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
