// GET /api/aircraft?lat=32&lon=35&dist=250
//   ->  { items: [...], source, fetchedAt }
//
// Aircraft that broadcast their position right now: military ones worldwide, and
// everything within `dist` nautical miles (100 or 250) of the point. Read from
// community receivers: adsb.lol (ODbL) and, when it does not answer, adsb.fi
// (personal, non-commercial use). Each place is read at most once per 20 seconds.
import { isAllowedUser } from "./_auth.js";

const USER_AGENT = "SentinelPulse/1.0 (private research map)";
const CACHE_MS = 20 * 1000;
const STALE_MS = 2 * 60 * 1000; // older positions would put aircraft in the wrong place

const SOURCES = [
  {
    name: "adsb.lol",
    mil: "https://api.adsb.lol/v2/mil",
    near: (lat, lon, dist) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${dist}`,
    gapMs: 0,
  },
  {
    name: "adsb.fi",
    mil: "https://opendata.adsb.fi/api/v2/mil",
    near: (lat, lon, dist) => `https://opendata.adsb.fi/api/v3/lat/${lat}/lon/${lon}/dist/${dist}`,
    gapMs: 1100, // one request per second
  },
];
let preferred = 0; // the source that answered last
const cache = new Map(); // place -> { at, items, source }

// Drones that fly for armed forces but are listed without the military flag.
const MILITARY_TYPES = new Set(["HRON", "Q9", "Q4"]);

export function toAircraft(a) {
  if (!Number.isFinite(a?.lat) || !Number.isFinite(a?.lon)) return null;
  // Ground vehicles, towers and test transmitters broadcast too.
  if (/^C/.test(a.category || "") || a.t === "TWR" || /^TEST/.test(a.flight || "")) return null;
  const onGround = a.alt_baro === "ground";
  return {
    id: a.hex,
    military: Boolean((a.dbFlags || 0) & 1) || MILITARY_TYPES.has(a.t),
    callsign: (a.flight || "").trim(),
    registration: a.r || "",
    type: a.t || "",
    model: a.desc || "",
    lat: a.lat,
    lon: a.lon,
    heading: [a.track, a.true_heading, a.mag_heading].find(Number.isFinite) ?? 0,
    altitudeM: onGround ? 0 : Number.isFinite(a.alt_baro) ? Math.round(a.alt_baro * 0.3048) : null,
    speedKmh: Number.isFinite(a.gs) ? Math.round(a.gs * 1.852) : null,
    onGround,
  };
}

// The same aircraft can be in both answers; parked civil aircraft are left out.
export function mergeAircraft(mil, near) {
  const byId = new Map();
  for (const a of near.map(toAircraft)) if (a && (a.military || !a.onGround)) byId.set(a.id, a);
  for (const a of mil.map(toAircraft)) if (a) byId.set(a.id, { ...a, military: true });
  return [...byId.values()];
}

async function getAircraft(url) {
  const r = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  const body = await r.json();
  if (!Array.isArray(body.ac)) throw new Error("sent an unexpected answer");
  return body.ac;
}

async function readSource(source, place) {
  const near = await getAircraft(source.near(...place));
  if (source.gapMs) await new Promise((done) => setTimeout(done, source.gapMs));
  return mergeAircraft(await getAircraft(source.mil), near);
}

export async function readAircraft(place) {
  const problems = [];
  for (let i = 0; i < SOURCES.length; i++) {
    const index = (preferred + i) % SOURCES.length;
    const source = SOURCES[index];
    try {
      const items = await readSource(source, place);
      preferred = index;
      return { at: Date.now(), items, source: source.name };
    } catch (e) {
      problems.push(`${source.name} ${e.message || "failed"}`);
    }
  }
  throw new Error(problems.join("; "));
}

const within = (value, limit, fallback) => {
  const n = value === undefined || value === "" ? NaN : Number(value);
  return Number.isFinite(n) ? Math.max(-limit, Math.min(limit, n)) : fallback;
};

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!(await isAllowedUser(req))) return res.status(401).json({ error: "Sign in required" });

  const q = req.query || {};
  // Rounded, so small moves of the map share one read.
  const half = (n) => Math.round(n * 2) / 2;
  const place = [half(within(q.lat, 85, 32)), half(within(q.lon, 180, 35)), Number(q.dist) === 100 ? 100 : 250];
  const key = place.join(",");

  let hit = cache.get(key);
  if (!hit || Date.now() - hit.at >= CACHE_MS) {
    try {
      hit = await readAircraft(place);
      cache.set(key, hit);
      for (const [k, v] of cache) if (Date.now() - v.at > STALE_MS) cache.delete(k);
    } catch (e) {
      console.error(`aircraft: ${e.message}`);
      if (!hit || Date.now() - hit.at > STALE_MS) return res.status(502).json({ error: e.message });
    }
  }
  return res.status(200).json({ items: hit.items, source: hit.source, fetchedAt: new Date(hit.at).toISOString() });
}
