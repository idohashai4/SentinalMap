// Geolocations from Vidit (vidit.app) that took place or were added in the last 48 hours, through the
// app's own /api/vidit function, shaped like the other live items.
import { supabase } from "@/api/base44Client";

export const VIDIT_COLOR = "#a3e635";

export async function fetchVidit(query = "") {
  const { data } = await supabase.auth.getSession();
  const res = await fetch("/api/vidit", {
    headers: { Authorization: `Bearer ${data.session?.access_token || ""}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Vidit failed (${res.status})`);

  const q = (query || "").trim().toLowerCase();
  return (body.items || [])
    .filter((e) => !q || [e.title, ...(e.conflicts || []), ...(e.tags || [])].join(" ").toLowerCase().includes(q))
    .map((e) => {
      const when = !e.date
        ? "תאריך האירוע לא ידוע"
        : e.date < new Date(Date.now() - 48 * 3600 * 1000).toISOString().slice(0, 10)
          ? `קרה ב-${e.date}`
          : "";
      return {
        id: `vidit-${e.id}`,
        group: "mts",
        color: VIDIT_COLOR,
        lat: e.lat,
        lon: e.lon,
        title: e.title || "גיאולוקציה",
        summary: "",
        detail: [
          e.draft && "זיהוי אוטומטי, לא נבדק",
          ...(e.conflicts || []),
          e.analyst && `גיאולוקציה: @${e.analyst}`,
          when && (e.recentlyAdded ? `${when} · נוסף למאגר ב-48 השעות האחרונות` : when),
        ].filter(Boolean).join(" · "),
        // Only the day is known: it sorts after reports from that day that carry an exact time.
        time: e.date ? `${e.date}T00:00:00Z` : null,
        dateOnly: true,
        sourceName: e.draft ? "Vidit · זיהוי אוטומטי" : "Vidit",
        sourceUrl: e.url,
      };
    });
}
