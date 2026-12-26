import { useEffect, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { ACTIVE_MS, TRACE_MS, countryOf, loadAlertAreas } from "@/lib/autoLayers";

const escapeHtml = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Own panes under the user's shapes (Leaflet draws those at 400). They let every
// click through, so shapes and drawing work the same with a layer on or off.
function usePane(name, zIndex) {
  const map = useMap();
  if (!map.getPane(name)) {
    const pane = map.createPane(name);
    pane.style.zIndex = zIndex;
    pane.style.pointerEvents = "none";
  }
  return map;
}

function FrontLayer({ front }) {
  const map = usePane("auto-front", 350);
  useEffect(() => {
    if (!front) return;
    const layer = L.geoJSON(front.geojson, {
      pane: "auto-front",
      interactive: false,
      attribution: "חזית: DeepState",
      style: { color: "#ef4444", weight: 1.5, opacity: 0.9, fillColor: "#b91c1c", fillOpacity: 0.18 },
    }).addTo(map);
    return () => { layer.remove(); };
  }, [map, front]);
  return null;
}

function AlertsLayer({ alerts }) {
  const map = usePane("auto-alerts", 390);
  const [areas, setAreas] = useState(null);
  // Alerts age without new data arriving: look again every half minute.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { setNow(Date.now()); }, [alerts]);

  const shown = (alerts || []).filter((a) => now - Date.parse(a.time) < TRACE_MS);
  const wanted = shown.length > 0;
  useEffect(() => {
    if (wanted && !areas) loadAlertAreas().then(setAreas).catch(() => {});
  }, [wanted, areas, now]);

  useEffect(() => {
    if (!areas || !shown.length) return;
    const group = L.layerGroup().addTo(map);
    const newest = new Map(); // place -> age of its latest alert
    shown.forEach((a) => a.cities.forEach((city) => {
      const age = now - Date.parse(a.time);
      if (!newest.has(city) || age < newest.get(city)) newest.set(city, age);
    }));
    newest.forEach((age, city) => {
      const ring = areas[city];
      if (!ring) return;
      const active = age < ACTIVE_MS;
      const style = {
        pane: "auto-alerts",
        interactive: false,
        color: "#ef4444",
        weight: active ? 2.5 : 1.5,
        opacity: active ? 1 : 0.55,
        dashArray: active ? null : "4 4",
        fillOpacity: active ? 0.4 : 0.06,
      };
      group.addLayer(ring.length > 1 ? L.polygon(ring, style) : L.circleMarker(ring[0], { ...style, radius: 10 }));
    });
    return () => { group.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, areas, alerts, now]);
  return null;
}

const planeIcon = (a) => new L.DivIcon({
  className: "",
  html: `<svg width="22" height="22" viewBox="0 0 24 24" style="transform:rotate(${Math.round(a.heading)}deg);opacity:${a.onGround ? 0.6 : 1};filter:drop-shadow(0 0 2px #000)"><path fill="#f8fafc" stroke="#0f172a" stroke-width="1" d="M12 2c.8 0 1.3 1 1.3 2.4V9l8.2 5v2l-8.2-2.5V19l2.4 1.7V22L12 21l-3.7 1v-1.3L10.7 19v-5.5L2.5 16v-2l8.2-5V4.4C10.7 3 11.2 2 12 2z"/></svg>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  popupAnchor: [0, -10],
});

function planePopup(a) {
  const line = [countryOf(a.id), a.registration].filter(Boolean).join(" · ");
  const flight = a.onGround ? "על הקרקע" : [
    a.altitudeM !== null && `גובה ${a.altitudeM.toLocaleString("he-IL")} מ'`,
    a.speedKmh !== null && `${a.speedKmh.toLocaleString("he-IL")} קמ"ש`,
  ].filter(Boolean).join(" · ");
  return `<div dir="rtl" style="min-width:160px;font-family:var(--font-mono);font-size:11px">
    <div style="font-weight:600"><bdi>${escapeHtml(a.type || "סוג לא ידוע")}</bdi>${a.callsign ? ` · <bdi>${escapeHtml(a.callsign)}</bdi>` : ""}</div>
    ${line ? `<div style="color:#9ca3af;margin-top:4px">${escapeHtml(line)}</div>` : ""}
    <div style="color:#e5e7eb;margin-top:4px">${escapeHtml(flight)}</div>
    <div style="color:#9ca3af;margin-top:6px">adsb.lol</div>
  </div>`;
}

// Aircraft are moved, not redrawn, so an open popup follows its aircraft.
function AircraftLayer({ aircraft }) {
  const map = useMap();
  const [group] = useState(() => ({ layer: L.layerGroup([], { attribution: "מטוסים: adsb.lol (ODbL)" }), byId: new Map() }));
  useEffect(() => {
    group.layer.addTo(map);
    return () => { group.layer.remove(); };
  }, [map, group]);
  useEffect(() => {
    const seen = new Set();
    (aircraft || []).forEach((a) => {
      seen.add(a.id);
      let marker = group.byId.get(a.id);
      if (!marker) {
        // Below the user's points and the live reports.
        marker = L.marker([a.lat, a.lon], { icon: planeIcon(a), zIndexOffset: -1000, keyboard: false }).bindPopup(planePopup(a), { autoPan: false });
        group.byId.set(a.id, marker);
        group.layer.addLayer(marker);
      } else {
        marker.setLatLng([a.lat, a.lon]).setIcon(planeIcon(a)).setPopupContent(planePopup(a));
      }
    });
    group.byId.forEach((marker, id) => {
      if (seen.has(id)) return;
      group.layer.removeLayer(marker);
      group.byId.delete(id);
    });
  }, [aircraft, group]);
  return null;
}

export default function AutoLayers({ auto }) {
  const { enabled, state } = auto;
  return (
    <>
      {enabled.front && <FrontLayer front={state.front?.data} />}
      {enabled.alerts && <AlertsLayer alerts={state.alerts?.data} />}
      {enabled.aircraft && <AircraftLayer aircraft={state.aircraft?.data} />}
    </>
  );
}
