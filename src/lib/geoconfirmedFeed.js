// Recent geolocated events from GeoConfirmed (geoconfirmed.org), through the
// app's own /api/geoconfirmed function, shaped like the other live items.
import { supabase } from "@/api/base44Client";

export const GEOCONFIRMED_COLOR = "#f97316";

const ORIGIN = { UAV: "רחפן", SAT: "לוויין", VID: "סרטון", PIC: "תמונה", ARTY: "ארטילריה" };

// The last 3 days, the same window as Monitor the Situation.
export async function fetchGeoConfirmed(query = "") {
  const { data } = await supabase.auth.getSession();
  const res = await fetch("/api/geoconfirmed", {
    headers: { Authorization: `Bearer ${data.session?.access_token || ""}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `GeoConfirmed failed (${res.status})`);

  const q = (query || "").trim().toLowerCase();
  return (body.items || [])
    .filter((e) => !q || [e.description, e.place, e.conflict, e.faction, e.units, e.equipment].filter(Boolean).join(" ").toLowerCase().includes(q))
    .map((e) => {
      // Descriptions start with the video's timestamps: "0:01-0:10 - ..."
      const text = (e.description || "").replace(/^[\d:.\s,-]+-\s*/, "").trim() || "אירוע מאומת";
      return {
        id: `gc-${e.id}`,
        group: "mts",
        color: GEOCONFIRMED_COLOR,
        lat: e.lat,
        lon: e.lon,
        title: text.length > 140 ? `${text.slice(0, 137)}...` : text,
        summary: e.description || "",
        detail: [e.faction, e.place, ORIGIN[e.origin] || e.origin, e.equipment, e.units].filter(Boolean).join(" · "),
        // Only the day is known: it sorts after reports from that day that carry an exact time.
        time: `${e.date}T00:00:00Z`,
        dateOnly: true,
        sourceName: "GeoConfirmed",
        sourceUrl: e.sourceUrl || e.geolocationUrl || "",
        geolocationUrl: e.geolocationUrl || "",
      };
    });
}
