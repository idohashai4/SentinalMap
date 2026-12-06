// GET /api/geoconfirmed?days=3|7  ->  { items: [...], fetchedAt }
//
// Recent geolocated events from GeoConfirmed's public API
// (https://geoconfirmed.org/scalar/v1), which they offer for research and
// analytical use. Following their fair-use guidance, the export is fetched at
// most once per 15 minutes per time range, with a descriptive User-Agent.
import { isAllowedUser } from "./_auth.js";

const EXPORT = "https://geoconfirmed.org/api/Map/export/csv";
const USER_AGENT = "SentinelPulse/1.0 (private research map)";
const CACHE_MS = 15 * 60 * 1000;
const cache = new Map(); // days -> { at, items }

// Semicolon-separated, with "quoted" fields and "" for a quote inside one.
function parseCsv(text, delimiter = ";") {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length >= head.length).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || "").trim()])));
}

const firstUrl = (value) => (String(value || "").match(/https?:\/\/[^\s,;]+/) || [])[0] || "";

function toItem(r) {
  const lat = parseFloat(r.Latitude);
  const lon = parseFloat(r.Longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !/^\d{4}-\d{2}-\d{2}$/.test(r.Date)) return null;
  return {
    id: r.Id,
    date: r.Date,
    conflict: r.Conflict,
    faction: r.Faction,
    origin: r.Origin,
    lat,
    lon,
    place: r.PlusCode.replace(/^\S+\s+/, ""), // "8GVRVMFM+6Q Vil'ne Pole, Donetsk Oblast, Ukraine" -> the place name
    description: r.Description,
    equipment: [r.EquipmentItems, r.Equipment].filter((v) => v && v.replace(/[(),\s]|presumed/g, "")).join(" · "),
    units: r.OrbatUnits || r.Units,
    sourceUrl: firstUrl(r.Source),
    geolocationUrl: firstUrl(r.Geolocation),
  };
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!(await isAllowedUser(req))) return res.status(401).json({ error: "Sign in required" });

  const days = String(req.query.days) === "7" ? 7 : 3;
  const hit = cache.get(days);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return res.status(200).json({ items: hit.items, fetchedAt: new Date(hit.at).toISOString() });
  }

  const start = new Date(Date.now() - days * 86400000);
  start.setUTCHours(0, 0, 0, 0);
  try {
    const r = await fetch(`${EXPORT}?start=${encodeURIComponent(start.toISOString())}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/csv" },
    });
    if (!r.ok) throw new Error(`GeoConfirmed returned ${r.status}`);
    const latest = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const items = parseCsv(await r.text())
      .map(toItem)
      // Undated rows are standing sites (bases, depots), not events; dates far in
      // the future are typos in the source.
      .filter((x) => x && x.date >= start.toISOString().slice(0, 10) && x.date <= latest)
      .sort((a, b) => b.date.localeCompare(a.date));
    const at = Date.now();
    cache.set(days, { at, items });
    return res.status(200).json({ items, fetchedAt: new Date(at).toISOString() });
  } catch (e) {
    if (hit) return res.status(200).json({ items: hit.items, fetchedAt: new Date(hit.at).toISOString(), stale: true });
    return res.status(502).json({ error: e.message || "GeoConfirmed is unreachable" });
  }
}
