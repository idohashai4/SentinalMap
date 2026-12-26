// GET /api/aircraft  ->  { items: [...], fetchedAt }
//
// Military aircraft that broadcast their position right now, from adsb.lol
// (community receivers, data under ODbL). Read at most once per 20 seconds.
import { isAllowedUser } from "./_auth.js";

const API = "https://api.adsb.lol/v2/mil";
const USER_AGENT = "SentinelPulse/1.0 (private research map)";
const CACHE_MS = 20 * 1000;
let cache = null; // { at, items }

export function toAircraft(a) {
  if (!Number.isFinite(a?.lat) || !Number.isFinite(a?.lon)) return null;
  // Ground vehicles, towers and test transmitters also carry the military flag.
  if (/^C/.test(a.category || "") || a.t === "TWR" || /^TEST/.test(a.flight || "")) return null;
  const onGround = a.alt_baro === "ground";
  return {
    id: a.hex,
    callsign: (a.flight || "").trim(),
    registration: a.r || "",
    type: a.t || "",
    lat: a.lat,
    lon: a.lon,
    heading: Number.isFinite(a.track) ? a.track : Number.isFinite(a.true_heading) ? a.true_heading : Number.isFinite(a.mag_heading) ? a.mag_heading : 0,
    altitudeM: onGround ? 0 : Number.isFinite(a.alt_baro) ? Math.round(a.alt_baro * 0.3048) : null,
    speedKmh: Number.isFinite(a.gs) ? Math.round(a.gs * 1.852) : null,
    onGround,
  };
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!(await isAllowedUser(req))) return res.status(401).json({ error: "Sign in required" });

  if (!cache || Date.now() - cache.at >= CACHE_MS) {
    try {
      const r = await fetch(API, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`adsb.lol returned ${r.status}`);
      const body = await r.json();
      cache = { at: Date.now(), items: (body.ac || []).map(toAircraft).filter(Boolean) };
    } catch (e) {
      // Positions a few minutes old would put aircraft in the wrong place.
      if (!cache || Date.now() - cache.at > 2 * 60 * 1000) return res.status(502).json({ error: e.message || "adsb.lol is unreachable" });
    }
  }
  return res.status(200).json({ items: cache.items, fetchedAt: new Date(cache.at).toISOString() });
}
