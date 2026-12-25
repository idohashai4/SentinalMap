// GET /api/vidit  ->  { items: [...], fetchedAt }
//
// Geolocations from Vidit (vidit.app), read from its public catalog (open to
// readers without an account): events that took place in the last 48 hours, and
// verified events added to the catalog in the last 48 hours whatever their
// date. Unreviewed machine detections ("draft") are taken only when the event
// itself is from the last 48 hours: many of those uploaded are months old.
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
  const query = (filter, sort, statuses) => {
    const params = new URLSearchParams({ ...filter, sort, limit: "100" });
    statuses.forEach((s) => params.append("status", s));
    return fetch(`${API}?${params}`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } }).then((r) => {
      if (!r.ok) throw new Error(`Vidit returned ${r.status}`);
      return r.json();
    });
  };
  try {
    const [happened, added] = await Promise.all([
      query({ occurred_date_from: from }, "occurred", ["draft", "geolocated"]),
      query({ submitted_from: from }, "newest", ["geolocated"]),
    ]);
    const byId = new Map();
    const seenDrafts = new Set();
    const take = (rows, recentlyAdded) => {
      for (const e of Array.isArray(rows) ? rows : []) {
        const draft = e.status === "draft";
        if (!draft && e.status !== "geolocated") continue;
        if (!e.coords || !Number.isFinite(e.coords.lat) || !Number.isFinite(e.coords.lng)) continue;
        // A date far in the future is a typo in the source: treat it as unknown.
        const date = e.occurred_date && e.occurred_date <= latest ? e.occurred_date : null;
        if (!recentlyAdded && (!date || date < from)) continue;
        if (draft) {
          // Some detections carry the date of the post, while the title says the footage is older.
          const years = (e.title || "").match(/\b20\d\d\b/g) || [];
          if (years.some((y) => y < from.slice(0, 4))) continue;
          // One post with several clips yields the same detection several times.
          const same = `${e.title}|${e.coords.lat.toFixed(2)}|${e.coords.lng.toFixed(2)}`;
          if (seenDrafts.has(same)) continue;
          seenDrafts.add(same);
        }
        const prev = byId.get(e.id);
        byId.set(e.id, {
          id: e.id,
          date,
          title: e.title || "",
          lat: e.coords.lat,
          lon: e.coords.lng,
          draft,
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
