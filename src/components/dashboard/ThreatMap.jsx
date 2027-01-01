import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
import "leaflet-draw";
import { format } from "date-fns";
import { Satellite, Map, MapPin, Globe, Maximize2, Minimize2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useToast } from "@/components/ui/use-toast";
import { confirmDelete } from "@/components/ui/confirm";
import usePersistedState from "@/lib/usePersistedState";
import { ShapeSaveDialog, ShapeEditDialog } from "./ShapeDialog";
import PointsEditor from "./PointsEditor";
import LayersPanel from "./LayersPanel";
import LayerInfoPanel from "./LayerInfoPanel";
import TranslationTool from "./TranslationTool";
import ResearcherTool from "./ResearcherTool";
import CoordinateJump from "./CoordinateJump";
import LiveLayer from "./LiveLayer";
import AutoLayers from "./AutoLayers";
import AircraftFilter from "./AircraftFilter";
import BasemapMenu from "./BasemapMenu";
import useIsPhone from "@/hooks/useIsPhone";
import { flagUrl } from "@/lib/flags";
import { createClusterGroup } from "@/lib/markerCluster";
import { LabelDeclutter } from "@/lib/labelDeclutter";
import { readPoints } from "@/lib/shapePoints";
import { countryLabel, countryOf } from "@/lib/shapeSearch";
import { attackedMark, isAttacked, withAttacked } from "@/lib/attacked";

function makeIcon(color = "#3b82f6") {
  return new L.DivIcon({
    className: "",
    html: `<div style="
      width: 14px; height: 14px;
      background: ${color};
      border: 2px solid ${color}99;
      border-radius: 50%;
      box-shadow: 0 0 10px ${color}88, 0 0 20px ${color}44;
    "></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    popupAnchor: [0, -12]
  });
}

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

// Flag patterns must live inside the map's own <svg> element, otherwise the fill
// reference (url(#flagfill-x)) has nothing to resolve against.
function ensureFlagPatterns(map, flagIds) {
  const pane = map.getPane("overlayPane");
  const svg = pane ? pane.querySelector("svg") : null;
  if (!svg) return;

  let defs = svg.querySelector("#flag-fill-defs");
  if (!defs) {
    defs = document.createElementNS(SVG_NS, "defs");
    defs.setAttribute("id", "flag-fill-defs");
    svg.insertBefore(defs, svg.firstChild);
  }

  const key = flagIds.join(",");
  if (defs.getAttribute("data-flags") === key) return;
  defs.setAttribute("data-flags", key);
  while (defs.firstChild) defs.removeChild(defs.firstChild);

  flagIds.forEach((id) => {
    const pattern = document.createElementNS(SVG_NS, "pattern");
    pattern.setAttribute("id", `flagfill-${id}`);
    pattern.setAttribute("patternUnits", "objectBoundingBox");
    pattern.setAttribute("patternContentUnits", "objectBoundingBox");
    pattern.setAttribute("width", "1");
    pattern.setAttribute("height", "1");

    const image = document.createElementNS(SVG_NS, "image");
    image.setAttribute("width", "1");
    image.setAttribute("height", "1");
    image.setAttribute("preserveAspectRatio", "none");
    image.setAttribute("href", flagUrl(id, 640));
    image.setAttributeNS(XLINK_NS, "xlink:href", flagUrl(id, 640));

    pattern.appendChild(image);
    defs.appendChild(pattern);
  });
}

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function poiPopupHTML(poi, topicColor) {
  const color = poi.marker_color || topicColor || "#3b82f6";
  const date = poi.event_date ? format(new Date(poi.event_date), "dd.MM.yyyy HH:mm") : "";
  return `
    <div dir="rtl" style="min-width:200px;font-family:var(--font-mono)">
      <div style="display:flex;align-items:center;gap:6px;font-size:11px;font-weight:600;color:${color}">
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};box-shadow:0 0 6px ${color}"></span>
        <span dir="auto">${escapeHtml(poi.title)}</span>
      </div>
      ${poi.topic ? `<div style="font-size:11px;color:#9ca3af;margin-top:3px">${escapeHtml(poi.topic)}</div>` : ""}
      ${date ? `<div style="font-size:11px;color:#9ca3af;margin-top:5px">${date}</div>` : ""}
      ${poi.description ? `<div style="font-size:11px;color:#e5e7eb;margin-top:5px;line-height:1.4" dir="auto">${escapeHtml(poi.description)}</div>` : ""}
      ${poi.media_url ? `<a href="${escapeHtml(poi.media_url)}" target="_blank" rel="noopener noreferrer" style="display:block;font-size:11px;color:#60a5fa;margin-top:6px">↗ פתח קישור</a>` : ""}
      <button data-poi-delete style="margin-top:8px;padding:2px 8px;border:1px solid #ef4444;border-radius:4px;background:transparent;color:#ef4444;font-family:inherit;font-size:11px;cursor:pointer">מחק נקודה</button>
    </div>`;
}

function CenterTracker({ onCenterChange }) {
  const map = useMap();
  useEffect(() => {
    if (!onCenterChange) return;
    const report = () => {
      const c = map.getCenter();
      onCenterChange({ lat: c.lat, lng: c.lng });
    };
    report();
    map.on("moveend", report);
    return () => map.off("moveend", report);
  }, [map, onCenterChange]);
  return null;
}

function MapRecenter({ center, zoom }) {
  const map = useMap();
  const prevCenter = useRef(null);
  useEffect(() => {
    if (!center) return;
    const isSame = prevCenter.current &&
      prevCenter.current[0] === center[0] &&
      prevCenter.current[1] === center[1];
    if (!isSame) {
      map.flyTo(center, zoom || 14, { duration: 1.2 });
      prevCenter.current = center;
    }
  }, [center, zoom, map]);
  return null;
}

function MapResizer() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(container);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

// Mounts ONCE — only handles the draw toolbar
function MapRefSetter({ mapRef }) {
  const map = useMap();
  useEffect(() => { mapRef.current = map; }, [map, mapRef]);
  return null;
}

function DrawControl({ onShapeCreated, suppressDrawRef }) {
  const map = useMap();
  const onShapeCreatedRef = useRef(onShapeCreated);
  useEffect(() => { onShapeCreatedRef.current = onShapeCreated; }, [onShapeCreated]);

  useEffect(() => {
    if (!map) return;

    const drawControl = new L.Control.Draw({
      // Saved shapes are edited and deleted from their own panel.
      edit: false,
      draw: {
        polygon: { shapeOptions: { color: "#3b82f6", fillOpacity: 0.3 } },
        rectangle: { showArea: false, shapeOptions: { color: "#f59e0b", fillOpacity: 0.3 } },
        circle: { shapeOptions: { color: "#10b981", fillOpacity: 0.3 } },
        polyline: { shapeOptions: { color: "#8b5cf6", weight: 3 } },
        marker: false,
        circlemarker: false
      }
    });
    map.addControl(drawControl);

    const onCreated = (e) => {
      if (suppressDrawRef && suppressDrawRef.current) return;
      const geojson = e.layer && typeof e.layer.toGeoJSON === "function" ? e.layer.toGeoJSON() : null;
      onShapeCreatedRef.current(geojson, e.layerType, e.layer);
    };
    map.on(L.Draw.Event.CREATED, onCreated);

    return () => {
      map.off(L.Draw.Event.CREATED, onCreated);
      map.removeControl(drawControl);
    };
  }, [map]);

  return null;
}

// Draws shapes imperatively; redraws on ThreatMap notify (bypasses react-leaflet prop staleness inside MapContainer)
function ShapesLayer({ subscribe, getShapes, onShapeClick }) {
  const map = useMap();
  const groupRef = useRef(null);
  const onShapeClickRef = useRef(onShapeClick);
  useEffect(() => { onShapeClickRef.current = onShapeClick; }, [onShapeClick]);

  const draw = () => {
    if (!map) return;
    if (groupRef.current) groupRef.current.clearLayers();
    else groupRef.current = L.featureGroup().addTo(map);

    getShapes().forEach((shape) => {
      try {
        const geo = JSON.parse(shape.geojson);
        const flagFill = shape.fill_type === "flag" && shape.flag && shape.shape_type !== "polyline";
        const lyr = L.geoJSON(geo, {
          style: {
            color: shape.color || "#3b82f6",
            // A flag pattern is applied as the fill paint (falls back to the plain color)
            fillColor: flagFill ? `url(#flagfill-${shape.flag})` : (shape.color || "#3b82f6"),
            fillOpacity: shape.opacity ?? 0.3,
            weight: 2.5
          }
        });
        lyr.on("click", () => onShapeClickRef.current(shape));
        groupRef.current.addLayer(lyr);
        if (geo.properties?.attacked) {
          const mark = attackedMark(map, geo, lyr);
          mark.on("click", () => onShapeClickRef.current(shape));
          groupRef.current.addLayer(mark);
        }
      } catch (e) {}
    });

    // After the paths exist (and with them the map's <svg>), register the flag patterns
    ensureFlagPatterns(map, [...new Set(getShapes()
      .filter((s) => s.fill_type === "flag" && s.flag && s.shape_type !== "polyline")
      .map((s) => s.flag))]);
  };

  useEffect(() => {
    if (!map) return;
    draw();
    const unsub = subscribe(draw);
    return () => {
      unsub();
      if (groupRef.current) groupRef.current.clearLayers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  return null;
}

// Draws point-of-interest markers imperatively; respects topic visibility
function PointsLayer({ subscribe, getPoints, getTopicColor, onDelete }) {
  const map = useMap();
  const groupRef = useRef(null);
  const onDeleteRef = useRef(onDelete);

  useEffect(() => { onDeleteRef.current = onDelete; }, [onDelete]);

  const draw = () => {
    if (!map) return;
    if (groupRef.current) groupRef.current.clearLayers();
    else groupRef.current = createClusterGroup().addTo(map);

    getPoints().forEach((poi) => {
      if (!poi.latitude || !poi.longitude) return;
      const tColor = getTopicColor(poi.topic);
      const color = poi.marker_color || tColor || "#3b82f6";
      const m = L.marker([poi.latitude, poi.longitude], { icon: makeIcon(color), clusterColor: color });
      m.bindPopup(poiPopupHTML(poi, tColor));
      m.on("popupopen", () => {
        const el = m.getPopup().getElement();
        const btn = el && el.querySelector("[data-poi-delete]");
        if (btn) btn.addEventListener("click", () => onDeleteRef.current && onDeleteRef.current(poi.id));
      });
      groupRef.current.addLayer(m);
    });
  };

  useEffect(() => {
    if (!map) return;
    draw();
    const unsub = subscribe(draw);
    return () => {
      unsub();
      if (groupRef.current) groupRef.current.clearLayers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  return null;
}

// Shape names and place labels, drawn without overlap; see labelDeclutter.js.
function MapLabelsLayer({ subscribe, getShapes, labels }) {
  const map = useMap();
  const declutterRef = useRef(null);
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  useEffect(() => {
    if (!map) return;
    const declutter = new LabelDeclutter(map);
    declutterRef.current = declutter;
    const update = () => declutter.setData(getShapes(), labelsRef.current || []);
    update();
    const unsub = subscribe(update);
    return () => {
      unsub();
      declutter.destroy();
      declutterRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    declutterRef.current?.setData(getShapes(), labels || []);
  }, [labels, getShapes]);

  return null;
}

const BASEMAPS = [
  { id: "satellite",    label: "SAT",    icon: <Satellite className="w-3 h-3" /> },
  { id: "street",       label: "MAP",    icon: <Map className="w-3 h-3" /> },
  { id: "esri_street",  label: "STREET", icon: <Globe className="w-3 h-3" /> },
  { id: "hybrid",       label: "HYBRID", icon: <Satellite className="w-3 h-3" /> },
];

// The map opens on Israel on every visit.
const NO_COUNTRIES = [];
const ISRAEL = [[29.45, 34.2], [33.35, 35.95]];

export default function ThreatMap({
  pois = [],
  topics = [],
  visibleTopics = {},
  focusCoords,
  shapes = [],
  placeLabels = [],
  onShapeAdded,
  onShapeDeleted,
  onShapeEdited,
  onRevealLayer,
  onPointsEditing,
  finder,
  spotlight,
  visibleLayers = {},
  onToggleLayer,
  onDeleteLayer,
  isFullscreen = false,
  onToggleFullscreen,
  customLayerNames = [],
  onLayerNamesChange,
  liveItems = [],
  autoLayers,
  savedLiveIds = [],
  onLiveSave,
  onLiveDetails,
  onPoiDelete,
  onCenterChange
}) {
  const phone = useIsPhone();
  const [savedTileMode, setTileMode] = usePersistedState("view:basemap", "satellite");
  const tileMode = BASEMAPS.some((b) => b.id === savedTileMode) ? savedTileMode : "satellite";
  const mapRef = useRef(null);
  const researcherRef = useRef(null);
  const suppressDrawRef = useRef(false);

  // Shapes saved in this session render immediately, even before the server list catches up.
  const [freshShapes, setFreshShapes] = useState([]);
  const mergedShapes = useMemo(() => {
    const ids = new Set(shapes.map(s => s.id));
    const extra = freshShapes.filter(s => !ids.has(s.id));
    return extra.length ? [...extra, ...shapes] : shapes;
  }, [shapes, freshShapes]);

  // The shape whose points are being edited is drawn by the editor, not with the others.
  const [pointsShape, setPointsShape] = useState(null);
  const countries = finder?.countries || NO_COUNTRIES;
  const filteredShapes = mergedShapes.filter(s => {
    if (s.id === pointsShape?.id) return false;
    if (s.id === spotlight?.id) return true;   // picked in the search: shown whatever is filtered or off
    if (countries.length && !countries.includes(countryOf(s))) return false;
    const layer = s.layer_name || "default";
    return visibleLayers[layer] !== false;
  });

  const visiblePoints = pois.filter(p => visibleTopics[p.topic || "כללי"] === true);

  const allLayerNames = [...new Set(["default", ...(customLayerNames || []), ...mergedShapes.map(s => s.layer_name).filter(Boolean)])];
  const { toast } = useToast();
  const [pendingShape, setPendingShape] = useState(null);
  const [editingShape, setEditingShape] = useState(null);
  const [infoLayer, setInfoLayer] = useState(null);
  const [infoShape, setInfoShape] = useState(null);

  // Refs + subscription so map layers (inside MapContainer) redraw on prop changes
  const shapesRef = useRef(filteredShapes);
  shapesRef.current = filteredShapes;
  const pointsRef = useRef(visiblePoints);
  pointsRef.current = visiblePoints;
  const liveItemsRef = useRef(liveItems);
  liveItemsRef.current = liveItems;
  const topicColorRef = useRef({});
  topicColorRef.current = Object.fromEntries((topics || []).map(t => [t.name, t.color]));
  const subscribersRef = useRef(new Set());
  const subscribe = useCallback((fn) => {
    subscribersRef.current.add(fn);
    return () => subscribersRef.current.delete(fn);
  }, []);
  const getShapes = useCallback(() => shapesRef.current, []);
  const getPoints = useCallback(() => pointsRef.current, []);
  const getLiveItems = useCallback(() => liveItemsRef.current, []);
  const getTopicColor = useCallback((name) => topicColorRef.current[name], []);

  useEffect(() => {
    subscribersRef.current.forEach((fn) => fn());
  }, [pois, topics, visibleTopics, mergedShapes, visibleLayers, liveItems, pointsShape, countries, spotlight]);

  const handleSaveNew = async ({ label, color, layerName, fillType, flag }) => {
    if (!pendingShape || !pendingShape.geojson) { setPendingShape(null); return; }
    const { geojson, shapeType, layer } = pendingShape;
    const created = await base44.entities.map_shapes.create({
      shape_type: shapeType,
      geojson: JSON.stringify(geojson),
      label,
      color,
      fill_type: fillType || "color",
      flag: fillType === "flag" ? flag : null,
      opacity: 0.3,
      layer_name: layerName || "default"
    });
    if (layer && layer.remove) layer.remove();
    toast({ title: "הצורה נשמרה", description: label || undefined });
    setPendingShape(null);
    setFreshShapes((prev) => [created, ...prev]);
    onRevealLayer?.(layerName || "default");
    onShapeAdded(created);
  };

  const handleSaveEdit = async ({ label, color, layerName, fillType, flag, attacked }) => {
    if (!editingShape) return;
    const patch = {
      label,
      color,
      fill_type: fillType || "color",
      flag: fillType === "flag" ? flag : null,
      layer_name: layerName || "default"
    };
    if (attacked !== isAttacked(editingShape)) patch.geojson = withAttacked(editingShape.geojson, attacked);
    await onShapeEdited(editingShape.id, patch);
    setFreshShapes((prev) => prev.map((s) => (s.id === editingShape.id ? { ...s, ...patch } : s)));
    setEditingShape(null);
  };

  const handleDeleteLayerLocal = async (name) => {
    setFreshShapes((prev) => prev.filter((s) => (s.layer_name || "default") !== name));
    await onDeleteLayer?.(name);
  };

  const handleDeleteShape = async (id) => {
    const name = mergedShapes.find((s) => s.id === id)?.label || "ללא שם";
    // Deleting a shape also deletes its notes, so say how many there are.
    const notes = await base44.entities.layer_notes.filter({ shape_id: id }).then((rows) => rows.length, () => null);
    const also = notes === null ? " יחד עם המידע ששמור בה" : notes === 1 ? " יחד עם פריט מידע אחד ששמור בה" : notes ? ` יחד עם ${notes} פריטי מידע ששמורים בה` : "";
    if (!(await confirmDelete({ title: "מחיקת צורה?", description: `הצורה "${name}" תימחק לצמיתות${also}.` }))) return;
    await onShapeDeleted(id);
    setFreshShapes((prev) => prev.filter((s) => s.id !== id));
    setEditingShape(null);
  };

  const handleShapeClick = (shape) => {
    setInfoShape(shape);
    setInfoLayer(shape.layer_name || "default");
  };

  // A shape picked in the search: fly to it and mark its outline for a moment.
  const spotlightRef = useRef(null);
  useEffect(() => {
    const map = mapRef.current;
    const shape = spotlight && mergedShapes.find((s) => s.id === spotlight.id);
    if (!map || !shape || spotlight.still) return;
    if (spotlight.info) handleShapeClick(shape);
    try {
      const glow = L.geoJSON(JSON.parse(shape.geojson), { interactive: false, style: { className: "shape-spotlight", color: "#fff", weight: 6, fill: false } });
      map.flyToBounds(glow.getBounds(), { paddingTopLeft: [40, 100], paddingBottomRight: [40, 60], maxZoom: 17, duration: 1.2 });
      const showGlow = () => { glow.addTo(map); spotlightRef.current = setTimeout(() => glow.remove(), 2600); };
      map.once("moveend", showGlow);
      return () => { map.off("moveend", showGlow); clearTimeout(spotlightRef.current); glow.remove(); };
    } catch (e) {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotlight]);

  // A country picked in the filter whose shapes are all out of sight would leave an empty
  // map: move out to where they are. With any of them in view the map stays put.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !countries.length) return;
    const view = map.getBounds();
    const boxes = [];
    for (const s of filteredShapes) {
      try {
        const box = L.geoJSON(JSON.parse(s.geojson)).getBounds();
        if (!box.isValid()) continue;
        if (view.intersects(box)) return;
        boxes.push(box);
      } catch (e) {}
    }
    if (!boxes.length) return;
    // A few far ones would stretch the view over the whole world: aim at the main group.
    const middle = (key) => boxes.map((b) => b.getCenter()[key]).sort((x, y) => x - y)[Math.floor(boxes.length / 2)];
    const lat = middle("lat"), lng = middle("lng");
    const far = (b) => Math.hypot(b.getCenter().lat - lat, b.getCenter().lng - lng);
    const main = boxes.sort((x, y) => far(x) - far(y)).slice(0, boxes.length > 3 ? Math.ceil(boxes.length * 0.75) : boxes.length);
    const all = main.reduce((sum, b) => sum.extend(b), L.latLngBounds([]));
    map.flyToBounds(all, { paddingTopLeft: [phone ? 40 : 340, 90], paddingBottomRight: [40, 80], maxZoom: 12, duration: 1.2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countries]);

  const closeInfoPanel = () => {
    setInfoLayer(null);
    setInfoShape(null);
  };

  const researchFromInfo = () => {
    const target = infoShape;
    closeInfoPanel();
    researcherRef.current?.researchShape(target);
  };

  const editPointsFromInfo = () => {
    setPointsShape(infoShape);
    closeInfoPanel();
    onPointsEditing?.();
  };

  const savePoints = async (withPoints) => {
    const { id } = pointsShape;
    try {
      // Only the outline is written; name, colour, layer and the rest are not touched.
      const patch = { geojson: withPoints(mergedShapes.find((s) => s.id === id).geojson) };
      await onShapeEdited(id, patch);
      setFreshShapes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    } catch (e) {
      toast({ title: "הנקודות לא נשמרו", description: "נסה שוב. השינויים עדיין כאן.", variant: "destructive" });
      throw e;
    }
    toast({ title: "הנקודות נשמרו", description: pointsShape.label || undefined });
    setPointsShape(null);
  };

  const editShapeFromInfo = () => {
    setEditingShape(infoShape);
    closeInfoPanel();
  };

  return (
    <div className="relative isolate w-full h-full overflow-hidden lg:rounded-lg lg:border border-border">
      {/* Top controls */}
      <div className="absolute top-[calc(0.5rem+env(safe-area-inset-top))] left-[calc(3.5rem+env(safe-area-inset-left))] right-[calc(0.5rem+env(safe-area-inset-right))] z-[1000] flex justify-between gap-2 pointer-events-none lg:flex-col lg:justify-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div data-map-overlay title="נקודות מוצגות על המפה, לפי הנושאים שנבחרו" className="hidden lg:flex pointer-events-auto bg-black/70 border border-white/10 rounded-md px-2.5 py-1.5 items-center gap-1.5 text-xs text-white/80" dir="rtl">
          <MapPin className="w-3 h-3 text-primary" />
          <span className="font-semibold">{visiblePoints.filter(p => p.latitude && p.longitude).length}</span>
          <span>נקודות מוצגות</span>
        </div>
        <div data-map-overlay className="pointer-events-auto flex gap-1 flex-wrap justify-end items-center">
          {phone
            ? <BasemapMenu options={BASEMAPS} value={tileMode} onChange={setTileMode} />
            : BASEMAPS.map(({ id, label, icon }) => (
              <button key={id}
                onClick={() => setTileMode(id)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-mono transition-all ${tileMode === id ? "bg-primary text-primary-foreground" : "bg-black/70 text-white/60 hover:text-white border border-white/10"}`}
              >
                {icon} {label}
              </button>
            ))}
          {onToggleFullscreen && !phone && (
            <button
              onClick={onToggleFullscreen}
              title={isFullscreen ? "צא ממסך מלא" : "מסך מלא"}
              className="p-1.5 rounded text-white/60 hover:text-white bg-black/70 border border-white/10 hover:bg-white/10 transition-all"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      <div data-map-overlay className={`relative w-fit ms-auto items-center gap-1 pointer-events-auto [&>button]:h-10 lg:[&>button]:h-auto ${pointsShape ? "hidden" : "flex"}`}>
        <ResearcherTool ref={researcherRef} mapRef={mapRef} suppressDrawRef={suppressDrawRef} tileMode={tileMode} shapes={filteredShapes} pois={visiblePoints} placeLabels={placeLabels} />
        <TranslationTool mapRef={mapRef} suppressDrawRef={suppressDrawRef} />
        <CoordinateJump mapRef={mapRef} researcherRef={researcherRef} />
      </div>
      </div>

      <MapContainer
        bounds={ISRAEL}
        className="w-full h-full"
        style={{ minHeight: "100%" }}
        zoomControl={true}
      >
        <MapResizer />
        <CenterTracker onCenterChange={onCenterChange} />
        <MapRefSetter mapRef={mapRef} />
        {tileMode === "satellite" && (
          <TileLayer key="sat"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            attribution="Tiles &copy; Esri" />
        )}
        {tileMode === "street" && (
          <TileLayer key="street"
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://openstreetmap.org">OSM</a>' />
        )}
        {tileMode === "esri_street" && (
          <TileLayer key="esri_street"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
            attribution="Tiles &copy; Esri" />
        )}
        {/* Satellite imagery with place names, roads and borders drawn on top */}
        {tileMode === "hybrid" && (
          <TileLayer key="hybrid_base"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            attribution="Tiles &copy; Esri" />
        )}
        {tileMode === "hybrid" && (
          <TileLayer key="hybrid_labels"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" />
        )}

        {focusCoords && <MapRecenter center={[focusCoords.lat, focusCoords.lng]} zoom={14} />}
        <DrawControl suppressDrawRef={suppressDrawRef} onShapeCreated={(a, b, c) => {
          // Normalize both signatures: (geojson, shapeType, layer) or legacy (layer, shapeType)
          if (a && typeof a.toGeoJSON === "function") {
            setPendingShape({ geojson: a.toGeoJSON(), shapeType: b, layer: a });
          } else {
            setPendingShape({ geojson: a, shapeType: b, layer: c });
          }
        }} />
        <ShapesLayer subscribe={subscribe} getShapes={getShapes} onShapeClick={handleShapeClick} />
        <MapLabelsLayer subscribe={subscribe} getShapes={getShapes} labels={placeLabels} />
        <PointsLayer subscribe={subscribe} getPoints={getPoints} getTopicColor={getTopicColor} onDelete={onPoiDelete} />
        {autoLayers && <AutoLayers auto={autoLayers} />}
        <LiveLayer
          subscribe={subscribe}
          getItems={getLiveItems}
          onSave={onLiveSave}
          savedIds={savedLiveIds}
          onDetails={onLiveDetails} />
      </MapContainer>

      {!pointsShape && (autoLayers?.enabled.aircraft || countries.length > 0) && (
        <div className="absolute bottom-14 lg:bottom-12 left-1/2 -translate-x-1/2 z-[1000] max-w-[calc(100%-1rem)] flex flex-col items-center gap-1.5">
          {/* While a country filter is on, the map says so: otherwise shapes would seem to be lost. */}
          {countries.length > 0 && (
            <button data-map-overlay dir="rtl" onClick={() => finder.onCountries([])} aria-label="בטל את הסינון לפי מדינה"
              className="max-w-full min-h-9 flex items-center gap-2 px-3 rounded-md border border-primary bg-black/85 text-xs font-semibold text-white">
              <span className="truncate">רק {countries.map(countryLabel).join(", ")}</span>
              <X className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
          {autoLayers?.enabled.aircraft && <div data-map-overlay><AircraftFilter auto={autoLayers} /></div>}
        </div>
      )}

      <LayersPanel
        className={pointsShape ? "hidden" : "hidden lg:block lg:w-auto lg:absolute lg:bottom-10 lg:left-3 lg:z-[1000]"}
        shapes={mergedShapes}
        visibleLayers={visibleLayers}
        onToggleLayer={onToggleLayer}
        onDeleteLayer={handleDeleteLayerLocal}
        onLayerNamesChange={onLayerNamesChange}
        finder={phone ? undefined : finder}   // a phone has it in the layers tab
      />

      {pointsShape && mapRef.current && (
        <PointsEditor key={pointsShape.id} map={mapRef.current} shape={pointsShape} onSave={savePoints} onClose={() => setPointsShape(null)} />
      )}

      {infoShape && (
        <LayerInfoPanel
          shape={infoShape}
          onClose={closeInfoPanel}
          onEditShape={editShapeFromInfo}
          onEditPoints={readPoints(infoShape.geojson) ? editPointsFromInfo : undefined}
          onResearch={researchFromInfo}
        />
      )}

      <ShapeSaveDialog
        open={!!pendingShape}
        shapeType={pendingShape?.shapeType}
        onSave={handleSaveNew}
        onCancel={() => setPendingShape(null)}
        availableLayers={allLayerNames}
      />
      <ShapeEditDialog
        open={!!editingShape}
        shape={editingShape}
        onSave={handleSaveEdit}
        onDelete={handleDeleteShape}
        onCancel={() => setEditingShape(null)}
        availableLayers={allLayerNames}
      />
    </div>
  );
}
