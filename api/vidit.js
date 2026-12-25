// GET /api/vidit  ->  { items: [...], fetchedAt }
//
// Geolocations from Vidit (vidit.app), read from its public catalog (open to
// readers without an account): events that took place in the last 48 hours, and
// events added to the catalog in the last 48 hours whatever their date. Only
// verified events are taken: unreviewed machine detections ("draft") are most
// of what is uploaded and mostly irrelevant.
// Each item credits the analyst and links back to the event, as Vidit asks of
// anyone reusing the work. Fetched at most once per 15 minutes, with a
// descriptive User-Agent.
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

  // Vidit records only the day of an event, and filters additions by day too.
  const from = new Date(Date.now() - 48 * 3600 * 1000).toISOString().slice(0, 10);
  const latest = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const query = (filter, sort) => {
    const params = new URLSearchParams({ ...filter, sort, status: "geolocated", limit: "100" });
    return fetch(`${API}?${params}`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } }).then((r) => {
      if (!r.ok) throw new Error(`Vidit returned ${r.status}`);
      return r.json();
    });
  };
  try {
    const [happened, added] = await Promise.all([
      query({ occurred_date_from: from }, "occurred"),
      query({ submitted_from: from }, "newest"),
    ]);
    const byId = new Map();
    const take = (rows, recentlyAdded) => {
      for (const e of Array.isArray(rows) ? rows : []) {
        if (e.status !== "geolocated") continue;
        if (!e.coords || !Number.isFinite(e.coords.lat) || !Number.isFinite(e.coords.lng)) continue;
        // A date far in the future is a typo in the source: treat it as unknown.
        const date = e.occurred_date && e.occurred_date <= latest ? e.occurred_date : null;
        if (!recentlyAdded && (!date || date < from)) continue;
        const prev = byId.get(e.id);
        byId.set(e.id, {
          id: e.id,
          date,
          title: e.title || "",
          lat: e.coords.lat,
          lon: e.coords.lng,
          recentlyAdded: recentlyAdded || Boolean(prev?.recentlyAdded),
          conflicts: (e.conflicts || []).map((c) => c.name).filter(Boolean),
          tags: (e.tags || []).map((t) => t.name).filter(Boolean),
          analyst: e.owner?.username || "",
          url: `https://vidit.app/events/${e.id}`,
        });
      }
    };
    take(happened, false);
    take(added, true);
    const items = [...byId.values()].sort((x, y) => (y.date || "").localeCompare(x.date || ""));
    cache = { at: Date.now(), items };
    return res.status(200).json({ items, fetchedAt: new Date(cache.at).toISOString() });
  } catch (e) {
    if (cache) return res.status(200).json({ items: cache.items, fetchedAt: new Date(cache.at).toISOString(), stale: true });
    return res.status(502).json({ error: e.message || "Vidit is unreachable" });
  }
}
