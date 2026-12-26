// GET /api/alerts  ->  { active: [...], recent: [...], fetchedAt }
//
// Home Front Command alerts as published by Tzeva Adom (tzevaadom.co.il), an
// unofficial public feed. For documentation and research only: it is no
// replacement for the official alerts.
//
// The live feed is read at most once per 8 seconds and the history once per
// minute, however many screens are open.
import { isAllowedUser } from "./_auth.js";

const LIVE = "https://api.tzevaadom.co.il/notifications";
const HISTORY = "https://api.tzevaadom.co.il/alerts-history";
const USER_AGENT = "SentinelPulse/1.0 (private research map)";
const RECENT_MS = 7 * 24 * 3600 * 1000;

const cached = (ms, load) => {
  let hit = null; // { at, value }
  return async () => {
    if (hit && Date.now() - hit.at < ms) return hit.value;
    const value = await load();
    hit = { at: Date.now(), value };
    return value;
  };
};

async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Tzeva Adom returned ${r.status}`);
  const body = await r.json();
  if (!Array.isArray(body)) throw new Error("Tzeva Adom returned an unexpected answer");
  return body;
}

export function toAlert(a, id) {
  const cities = Array.isArray(a?.cities) ? a.cities.filter((c) => typeof c === "string" && c) : [];
  if (!cities.length || a.isDrill) return null;
  const seconds = Number(a.time);
  const threat = Number(a.threat);
  return {
    id,
    time: new Date(Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : Date.now()).toISOString(),
    threat: Number.isInteger(threat) ? threat : null,
    cities,
  };
}

export const liveAlerts = (rows) => rows.map((a, i) => toAlert(a, `live-${a?.notificationId || i}`)).filter(Boolean);

export const recentAlerts = (groups, now = Date.now()) =>
  groups
    .flatMap((g) => (Array.isArray(g?.alerts) ? g.alerts : []).map((a, i) => toAlert(a, `${g.id}-${i}`)))
    .filter((a) => a && now - Date.parse(a.time) < RECENT_MS)
    .sort((x, y) => y.time.localeCompare(x.time));

const live = cached(8 * 1000, async () => liveAlerts(await getJson(LIVE)));
const history = cached(60 * 1000, async () => recentAlerts(await getJson(HISTORY)));

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!(await isAllowedUser(req))) return res.status(401).json({ error: "Sign in required" });

  const [active, recent] = await Promise.allSettled([live(), history()]);
  // "No alerts" and "the feed did not answer" must never look the same.
  if (active.status === "rejected") return res.status(502).json({ error: active.reason?.message || "Tzeva Adom is unreachable" });
  return res.status(200).json({
    active: active.value,
    recent: recent.status === "fulfilled" ? recent.value : null,
    fetchedAt: new Date().toISOString(),
  });
}
