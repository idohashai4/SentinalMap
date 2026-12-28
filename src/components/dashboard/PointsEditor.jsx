import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Check, Loader2, Trash2, Undo2, X } from "lucide-react";
import { confirmDelete } from "@/components/ui/confirm";
import { minPoints, pickHandles, readPoints, writePoints } from "@/lib/shapePoints";

const PANE = "shapeEditPane";
const round = (v) => Math.round(v * 1e6) / 1e6;

// A finger needs a wide target; the dot drawn inside it stays small.
const isTouch = () => window.matchMedia("(pointer: coarse)").matches;

function handleIcon(kind, selected, size, touch) {
  return L.divIcon({
    className: `shape-edit-handle ${kind}${selected ? " selected" : ""}${touch ? " touch" : ""}`,
    html: "<i></i>",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

// Editing the points of one saved shape, right on the map. Nothing is saved until "שמור".
export default function PointsEditor({ map, shape, onSave, onClose }) {
  const start = useMemo(() => readPoints(shape.geojson), [shape.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [points, setPoints] = useState(start.points);
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(-1);
  const [hidden, setHidden] = useState(0);
  const [saving, setSaving] = useState(false);
  const { closed } = start;
  const dirty = history.length > 0;
  const canDelete = selected >= 0 && points.length > minPoints(closed);

  const live = useRef({});
  live.current = { points, selected, history };
  const drawn = useRef(null);
  const dragging = useRef(false);

  const change = useCallback((next, nextSelected) => {
    const before = live.current.points;
    setHistory((h) => [...h, before]);
    setPoints(next);
    setSelected(nextSelected);
  }, []);

  const undo = useCallback(() => {
    const { history: h } = live.current;
    if (!h.length) return;
    setPoints(h[h.length - 1]);
    setHistory(h.slice(0, -1));
    setSelected(-1);
  }, []);

  const removeSelected = () => { if (canDelete) change(points.filter((_, i) => i !== selected), -1); };

  // The map in editing mode: only the outline being edited reacts to touch.
  useEffect(() => {
    const box = map.getContainer();
    if (!map.getPane(PANE)) map.createPane(PANE).style.zIndex = 650;   // above the names
    box.classList.add("shape-editing");
    const style = { pane: PANE, interactive: false, color: shape.color || "#3b82f6", weight: 2.5, fillOpacity: 0.2 };
    const latlngs = start.points.map(([x, y]) => [y, x]);
    const outline = closed ? L.polygon(latlngs, style) : L.polyline(latlngs, style);
    const group = L.layerGroup().addTo(map);
    outline.addTo(map);
    drawn.current = { outline, group };

    const b = outline.getBounds();
    const size = map.latLngToContainerPoint(b.getSouthEast()).subtract(map.latLngToContainerPoint(b.getNorthWest()));
    // Stay where the user is looking, unless no point is in view or the shape is too small to work on.
    if (!latlngs.some((p) => map.getBounds().contains(p)) || Math.max(size.x, size.y) < 160) {
      map.fitBounds(b, { paddingTopLeft: [40, 70], paddingBottomRight: [40, 150], maxZoom: 18, animate: false });
    }
    const clear = () => setSelected(-1);
    map.on("click", clear);
    return () => {
      map.off("click", clear);
      outline.remove();
      group.remove();
      drawn.current = null;
      box.classList.remove("shape-editing");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, shape.id]);

  // Handles for the current points, zoom and view.
  const drawHandles = useCallback(() => {
    if (!drawn.current || dragging.current) return;   // the map may pan under a dragged point
    const { points: pts, selected: sel } = live.current;
    const { outline, group } = drawn.current;
    const touch = isTouch();
    const SIZE = touch ? 40 : 22;
    const toLatLng = ([x, y]) => L.latLng(y, x);
    const pixels = pts.map((p) => map.latLngToLayerPoint(toLatLng(p)));
    const view = map.getBounds().pad(0.1);
    const shown = pickHandles(pixels, closed, touch ? 34 : 18, sel);
    outline.setLatLngs(pts.map(toLatLng));
    group.clearLayers();

    const add = (latlng, kind, isSelected, label, { onTap, moved }) => {
      const m = L.marker(latlng, {
        pane: PANE, draggable: true, autoPan: true, autoPanPadding: [30, 60], autoPanSpeed: 6, keyboard: false,
        icon: handleIcon(kind, isSelected, SIZE, touch), title: "", zIndexOffset: kind === "point" ? 1000 : 0,
      });
      m.on("add", () => { m.getElement().setAttribute("role", "button"); m.getElement().setAttribute("aria-label", label); });
      m.on("dblclick", () => {});            // two quick taps on a point must not zoom the map
      m.on("click", onTap);
      m.on("dragstart", () => { dragging.current = true; m.getElement()?.classList.add("selected"); });
      m.on("drag", () => outline.setLatLngs(moved(m.getLatLng()).map(toLatLng)));
      m.on("dragend", () => {
        dragging.current = false;
        const at = m.getLatLng();
        change(moved(L.latLng(round(at.lat), round(at.lng))), m.index);
      });
      group.addLayer(m);
      return m;
    };

    pts.forEach((p, i) => {
      if (!shown.has(i) || !view.contains(toLatLng(p))) return;
      const m = add(toLatLng(p), "point", i === sel, `נקודה ${i + 1}`, {
        onTap: () => setSelected((s) => (s === i ? -1 : i)),
        moved: (at) => pts.map((q, k) => (k === i ? [at.lng, at.lat] : q)),
      });
      m.index = i;
    });
    // A small dot in the middle of every side that is long enough: a new point starts there.
    const sides = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % pts.length;
      if (!shown.has(i) || !shown.has(j) || pixels[i].distanceTo(pixels[j]) < (touch ? 72 : 44)) continue;
      const mid = map.layerPointToLatLng(pixels[i].add(pixels[j]).divideBy(2));
      if (!view.contains(mid)) continue;
      const moved = (at) => [...pts.slice(0, i + 1), [at.lng, at.lat], ...pts.slice(i + 1)];
      const m = add(mid, "between", false, `הוסף נקודה אחרי ${i + 1}`, {
        onTap: () => change(moved(L.latLng(round(mid.lat), round(mid.lng))), i + 1),
        moved,
      });
      m.index = i + 1;
    }
    setHidden(pts.length - shown.size);
  }, [map, closed, change]);

  useEffect(drawHandles, [drawHandles, points, selected]);
  useEffect(() => {
    map.on("moveend zoomend viewreset", drawHandles);
    return () => map.off("moveend zoomend viewreset", drawHandles);
  }, [map, drawHandles]);

  const keys = useRef(null);
  keys.current = (e) => {
    if (e.target.matches?.("input, textarea, select") || saving) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); undo(); }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeSelected(); }
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await onSave((geojson) => writePoints(geojson, points));
    } catch (e) {
      setSaving(false);   // stay here, so the work is not lost
    }
  };

  const cancel = async () => {
    if (dirty && !(await confirmDelete({ title: "לצאת בלי לשמור?", description: "השינויים בנקודות יימחקו, והצורה תישאר כמו שהייתה.", confirmLabel: "צא בלי לשמור" }))) return;
    onClose();
  };

  const button = "flex-1 min-h-11 px-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-35";
  return (
    <div data-map-overlay dir="rtl" role="toolbar" aria-label="עריכת נקודות"
      className="absolute bottom-7 lg:bottom-6 inset-x-2 lg:inset-x-auto lg:left-1/2 lg:-translate-x-1/2 lg:w-[440px] z-[1000] rounded-xl border border-white/15 bg-[#0f172a]/95 p-2.5 shadow-2xl">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <p className="text-sm font-bold text-white truncate" dir="auto">{shape.label || "צורה ללא שם"}</p>
        <span className="text-xs text-white/50 shrink-0">{points.length} נקודות</span>
      </div>
      <p className="px-1 mt-0.5 mb-2 text-xs leading-snug text-white/65">
        {hidden ? `גרור נקודה כדי להזיז. עוד ${hidden} נקודות יופיעו בהתקרבות.` : "גרור נקודה כדי להזיז, או עיגול קטן כדי להוסיף."}
      </p>
      <div className="flex gap-1.5">
        <button onClick={undo} disabled={!dirty || saving} className={`${button} bg-white/10 text-white hover:bg-white/15`}><Undo2 className="w-4 h-4" /> אחורה</button>
        <button onClick={removeSelected} disabled={!canDelete || saving} className={`${button} bg-red-600/20 text-red-300 hover:bg-red-600/35`}><Trash2 className="w-4 h-4" /> מחק נקודה</button>
        <button onClick={cancel} disabled={saving} className={`${button} bg-white/10 text-white hover:bg-white/15`}><X className="w-4 h-4" /> ביטול</button>
        <button onClick={save} disabled={!dirty || saving} className={`${button} bg-primary text-primary-foreground hover:bg-primary/90`}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} שמור
        </button>
      </div>
    </div>
  );
}
