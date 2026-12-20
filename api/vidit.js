// GET /api/vidit  ->  { items: [...], fetchedAt }
//
// Geolocations published on Vidit (vidit.app) during the last 48 hours, read
// from its public catalog (open to readers without an account). Only reviewed
// events are taken, not unreviewed machine detections. Each item credits the
// analyst and links back to the event, as Vidit asks of anyone reusing the
// work. Fetched at most once per 15 minutes, with a descriptive User-Agent.
import { isAllowedUser } from "./_auth.js";

const API = "https://api.vidit.app/api/v1/events";
const USER_AGENT = "SentinelPulse/1.0 (private research map)";
const CACHE_MS = 15 * 60 * 1000;
let cache = null; // { at, items }

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!(await isAllowedUser(req))) return res.status(401).json({ error: "Sign in required" });

  if (cache && Date.now() - cache.at < CACHE_MS) {
    return res.status(200).json({ items: cache.items, fetchedAt: new Date(cache.at).toISOString() });
  }

  // Vidit, too, records only the day of an event.
  const from = new Date(Date.now() - 48 * 3600 * 1000).toISOString().slice(0, 10);
  const latest = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const params = new URLSearchParams({ occurred_date_from: from, status: "geolocated", sort: "occurred", limit: "100" });
  try {
    const r = await fetch(`${API}?${params}`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    if (!r.ok) throw new Error(`Vidit returned ${r.status}`);
    const rows = await r.json();
    const items = (Array.isArray(rows) ? rows : [])
      .filter((e) => e.coords && Number.isFinite(e.coords.lat) && Number.isFinite(e.coords.lng))
      // Dates far in the future are typos in the source.
      .filter((e) => e.occurred_date && e.occurred_date >= from && e.occurred_date <= latest)
      .map((e) => ({
        id: e.id,
        date: e.occurred_date,
        title: e.title || "",
        lat: e.coords.lat,
        lon: e.coords.lng,
        conflicts: (e.conflicts || []).map((c) => c.name).filter(Boolean),
        tags: (e.tags || []).map((t) => t.name).filter(Boolean),
        analyst: e.owner?.username || "",
        url: `https://vidit.app/events/${e.id}`,
      }));
    cache = { at: Date.now(), items };
    return res.status(200).json({ items, fetchedAt: new Date(cache.at).toISOString() });
  } catch (e) {
    if (cache) return res.status(200).json({ items: cache.items, fetchedAt: new Date(cache.at).toISOString(), stale: true });
    return res.status(502).json({ error: e.message || "Vidit is unreachable" });
  }
}
