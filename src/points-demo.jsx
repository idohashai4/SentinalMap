// Preview only, never on main: the real map with sample shapes kept in memory. Nothing is saved.
// #phone shows it in a phone-size frame. A shape can be passed after "s=" in the hash.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import ThreatMap from "@/components/dashboard/ThreatMap";
import { ConfirmHost } from "@/components/ui/confirm";
import { Toaster } from "@/components/ui/toaster";
const h = location.hash.slice(1);
const given = /s=([^&]+)/.exec(h)?.[1];
if (h.includes("touch")) { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q === "(pointer: coarse)" ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(q)); }
const base = { shape_type: "polygon", layer_name: "default", color: "#3b82f6", fill_type: "color", flag: null, opacity: 0.3 };
const poly = (pts) => JSON.stringify({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...pts, pts[0]]] } });
const small = poly([[34.9, 32.0], [34.93, 32.012], [34.95, 31.99], [34.92, 31.975], [34.895, 31.985]]);
const first = [{ ...base, id: "a", label: given ? "US Base- Key West" : "אזור לדוגמה", geojson: given ? poly(JSON.parse(decodeURIComponent(given))) : small }];
const start = JSON.parse(first[0].geojson).geometry.coordinates[0].reduce((b, p) => [[Math.min(b[0][0], p[0]), Math.min(b[0][1], p[1])], [Math.max(b[1][0], p[0]), Math.max(b[1][1], p[1])]], [[999, 999], [-999, -999]]);
const focus = { lat: (start[0][1] + start[1][1]) / 2, lng: (start[0][0] + start[1][0]) / 2 };
function Demo() {
  const [shapes, setShapes] = useState(first);
  return <div style={{ position: "fixed", inset: 0 }}><ThreatMap shapes={shapes} focusCoords={focus} onShapeAdded={() => {}} onShapeEdited={async (id, d) => setShapes((l) => l.map((s) => (s.id === id ? { ...s, ...d } : s)))} /></div>;
}
const root = createRoot(document.getElementById("root"));
if (h.startsWith("phone")) root.render(<iframe title="phone" src={`/points-demo.html#touch&${h}`.replace("&phone", "")} style={{ width: 360, height: 693, border: 0, display: "block", margin: "0 auto" }} />);
else root.render(<QueryClientProvider client={new QueryClient()}><Demo /><ConfirmHost /><Toaster /></QueryClientProvider>);
