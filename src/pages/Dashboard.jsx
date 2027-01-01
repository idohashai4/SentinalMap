import React, { useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe2, Activity, Folder, Layers, MapPin, Radio } from "lucide-react";

import ThreatMap from "@/components/dashboard/ThreatMap";
import PointsPanel from "@/components/dashboard/PointsPanel";
import LayersPanel from "@/components/dashboard/LayersPanel";
import TopicsPanel from "@/components/dashboard/TopicsPanel";
import LiveLayersPanel from "@/components/dashboard/LiveLayersPanel";
import LiveReportPanel from "@/components/dashboard/LiveReportPanel";
import useLiveLayers from "@/hooks/useLiveLayers";
import useAutoLayers from "@/hooks/useAutoLayers";
import { fetchEventSourceUrl } from "@/lib/monitorSituationFeed";
import { LIVE_COLORS, LIVE_TOPIC } from "@/lib/liveFeeds";
import { useToast } from "@/components/ui/use-toast";
import { confirmDelete } from "@/components/ui/confirm";
import PhoneSheet from "@/components/dashboard/PhoneSheet";
import useIsPhone from "@/hooks/useIsPhone";
import usePersistedState from "@/lib/usePersistedState";
import { countryOf } from "@/lib/shapeSearch";

const SHAPES_LIMIT = 2000;

const fetchAllShapes = async () => {
  const shapes = await base44.entities.map_shapes.list("-created_date", SHAPES_LIMIT);
  return Array.isArray(shapes) ? shapes : shapes?.items || [];
};

const PHONE_TABS = [
  { id: "topics", label: "נושאים", icon: Folder },
  { id: "points", label: "נקודות", icon: MapPin },
  { id: "layers", label: "שכבות", icon: Layers },
  { id: "live", label: "חי", icon: Radio },
];

export default function Dashboard() {
  const [focusCoords, setFocusCoords] = useState(null);
  const [mapCenter, setMapCenter] = useState(null);
  // Which topics and layers are shown is remembered between visits.
  const [visibleTopics, setVisibleTopics] = usePersistedState("view:topics", {});
  const [visibleLayers, setVisibleLayers] = usePersistedState("view:layers", {});
  // Country filter and the shape picked in the search; not remembered, so nothing stays hidden by surprise.
  const [countries, setCountries] = useState([]);
  const [spotlight, setSpotlight] = useState(null);
  const phone = useIsPhone();
  const [sheet, setSheet] = useState("closed");
  const [phoneTab, setPhoneTab] = useState("topics");
  // A phone shows one section at a time; a wide screen shows them all.
  const onPhoneTab = (id) => phoneTab === id ? "" : "hidden lg:block";
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [reportItem, setReportItem] = useState(null);
  const [mapScalePct, setMapScalePct] = useState(90);
  const [customLayerNames, setCustomLayerNames] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("map_layer_names") || "[]");
      const cleaned = stored.filter((n) => n !== "IRAN Bases" && n !== "LAF" && n !== "Global" && n !== "military Bases" && n !== "Energy" && n !== "Strategic Infrastructure");
      if (cleaned.length !== stored.length) localStorage.setItem("map_layer_names", JSON.stringify(cleaned));
      return cleaned;
    } catch {return [];}
  });
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const live = useLiveLayers();
  const auto = useAutoLayers();
  const [savedLiveIds, setSavedLiveIds] = useState(() => {
    try {return JSON.parse(localStorage.getItem("live_saved_ids") || "[]");} catch {return [];}
  });
  const [savedLiveMap, setSavedLiveMap] = useState(() => {
    try {return JSON.parse(localStorage.getItem("live_saved_map") || "{}");} catch {return {};}
  });

  const handleToggleTopic = (name) => {
    // Topics start hidden; the first click shows them.
    setVisibleTopics((prev) => ({ ...prev, [name]: prev[name] !== true }));
  };

  const handleTopicRenamed = (oldName, newName) => {
    setVisibleTopics((prev) => {
      if (!(oldName in prev)) return prev;
      const next = { ...prev, [newName]: prev[oldName] };
      delete next[oldName];
      return next;
    });
  };

  const handleToggleLayer = (name) => {
    setSpotlight(null);
    setVisibleLayers((prev) => ({ ...prev, [name]: prev[name] === false ? true : false }));
  };

  const { data: pois = [], isLoading } = useQuery({
    queryKey: ["points_of_interest"],
    queryFn: () => base44.entities.points_of_interest.list("-event_date", 500)
  });

  const { data: topics = [] } = useQuery({
    queryKey: ["poi_topics"],
    queryFn: () => base44.entities.poi_topics.list("-created_date", 100)
  });

  const { data: shapes = [] } = useQuery({
    queryKey: ["map_shapes"],
    queryFn: () => fetchAllShapes()
  });

  const { data: placeLabels = [] } = useQuery({
    queryKey: ["place_labels"],
    queryFn: () => base44.entities.place_labels.list("-created_date", 200)
  });

  const refreshPoints = () => queryClient.invalidateQueries({ queryKey: ["points_of_interest"] });
  const refreshTopics = () => queryClient.invalidateQueries({ queryKey: ["poi_topics"] });
  const refreshLabels = () => queryClient.invalidateQueries({ queryKey: ["place_labels"] });
  const refreshShapes = () => queryClient.invalidateQueries({ queryKey: ["map_shapes"] });

  // Put the freshly saved shape straight into the cache so the map and the layers
  // list update immediately, instead of waiting for the background re-fetch.
  const handleShapeAdded = (created) => {
    if (created && created.id) {
      queryClient.setQueryData(["map_shapes"], (prev) => {
        const list = Array.isArray(prev) ? prev : [];
        return [created, ...list.filter((s) => s.id !== created.id)];
      });
      const layer = created.layer_name || "default";
      // A new shape outside the current country filter would vanish as it is saved.
      if (countries.length && !countries.includes(countryOf(created))) setSpotlight({ id: created.id, still: true });
      setVisibleLayers((prev) => (prev[layer] === false ? { ...prev, [layer]: true } : prev));
    } else {
      refreshShapes();
    }
  };

  const handleRevealLayer = (name) => {
    setVisibleLayers((prev) => (prev[name] === false ? { ...prev, [name]: true } : prev));
  };

  const finder = {
    countries,
    onCountries: (next) => { setSpotlight(null); setCountries(next); },
    onPick: (shape, info = false) => { setSheet("closed"); setSpotlight({ id: shape.id, info }); },
    onRevealLayer: handleRevealLayer,
  };

  const handleSelectPoint = (poi) => {
    if (poi.latitude && poi.longitude) {
      setSheet("closed");
      // A point of a hidden topic would leave an empty map: show its topic.
      const topic = poi.topic || "כללי";
      setVisibleTopics((prev) => prev[topic] === true ? prev : { ...prev, [topic]: true });
      setFocusCoords({ lat: poi.latitude, lng: poi.longitude });
    }
  };

  // The shapes list is updated in place: re-downloading every shape after each
  // change is what made the map slow to settle.
  const updateShapes = (fn) => queryClient.setQueryData(["map_shapes"], (prev) => fn(Array.isArray(prev) ? prev : []));

  const handleShapeDeleted = async (id) => {
    await base44.entities.map_shapes.delete(id);
    updateShapes((list) => list.filter((s) => s.id !== id));
  };

  const handleShapeEdited = async (id, data) => {
    const saved = await base44.entities.map_shapes.update(id, data);
    updateShapes((list) => list.map((s) => (s.id === id ? { ...s, ...data, ...(saved || {}) } : s)));
  };

  const handleDeleteLayer = async (name) => {
    await base44.entities.map_shapes.deleteMany({ layer_name: name });
    updateShapes((list) => list.filter((s) => (s.layer_name || "default") !== name));
  };

  const handleFocusLive = (item) => {
    setSheet("closed");
    setFocusCoords({ lat: item.lat, lng: item.lon });
  };

  const handleSaveLive = async (item) => {
    if (savedLiveIds.includes(item.id)) return;
    if (!topics.some((t) => t.name === LIVE_TOPIC)) {
      await base44.entities.poi_topics.create({ name: LIVE_TOPIC, color: "#a855f7" });
      refreshTopics();
    }
    setVisibleTopics((prev) => ({ ...prev, [LIVE_TOPIC]: true }));
    const sourceUrl = item.sourceUrl || (await fetchEventSourceUrl(item.eventId).catch(() => null))?.url || "";
    const created = await base44.entities.points_of_interest.create({
      title: item.title,
      topic: LIVE_TOPIC,
      event_date: item.time || new Date().toISOString(),
      latitude: item.lat,
      longitude: item.lon,
      description: [item.detail, item.summary, item.sourceName ? `מקור: ${item.sourceName}` : ""].
      filter(Boolean).
      join(" · "),
      marker_color: item.color || LIVE_COLORS[item.group] || "#a855f7",
      media_url: sourceUrl,
      tags: [item.sourceName].filter(Boolean)
    });
    const next = [...savedLiveIds, item.id];
    setSavedLiveIds(next);
    localStorage.setItem("live_saved_ids", JSON.stringify(next));
    const nextMap = { ...savedLiveMap, [item.id]: created.id };
    setSavedLiveMap(nextMap);
    localStorage.setItem("live_saved_map", JSON.stringify(nextMap));
    refreshPoints();
    toast({ title: "נשמר כנקודת מחקר", description: item.title });
  };

  const handleUnsaveLive = async (item) => {
    const poiId = savedLiveMap[item.id] ||
    pois.find((p) => p.topic === LIVE_TOPIC && p.title === item.title)?.id;
    if (poiId) await base44.entities.points_of_interest.delete(poiId);
    const nextIds = savedLiveIds.filter((id) => id !== item.id);
    setSavedLiveIds(nextIds);
    localStorage.setItem("live_saved_ids", JSON.stringify(nextIds));
    const nextMap = { ...savedLiveMap };
    delete nextMap[item.id];
    setSavedLiveMap(nextMap);
    localStorage.setItem("live_saved_map", JSON.stringify(nextMap));
    refreshPoints();
    toast({ title: "נקודת המחקר נמחקה", description: item.title });
  };

  const handlePoiDelete = async (id) => {
    const title = pois.find((p) => p.id === id)?.title || "";
    if (!(await confirmDelete({ title: "מחיקת נקודה?", description: `הנקודה "${title}" תימחק לצמיתות.` }))) return;
    await base44.entities.points_of_interest.delete(id);
    refreshPoints();
    toast({ title: "הנקודה נמחקה", duration: 2000 });
  };

  // Stable identity: a new array on every render made the map rebuild its live
  // markers (and close the popup the user just opened) after any state change.
  const activeLiveItems = useMemo(() => Object.entries(live.enabled).flatMap(([group, on]) =>
  on ? live.items[group] || [] : []
  ), [live.enabled, live.items]);

  return (
    <div className="h-dvh flex flex-col bg-background overflow-hidden">
      {/* Header */}
      <header className="hidden lg:flex shrink-0 border-b border-border bg-card/80 backdrop-blur-sm px-6 py-3 items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-1.5 rounded-md bg-primary/10">
            <Globe2 className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-sm lg:text-base font-bold font-mono uppercase text-foreground">
              מפת המחקר שלי
            </h1>
            <p className="text-xs text-muted-foreground font-mono">
              World Research Map · נקודות עניין ונושאים
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="relative flex-1 lg:flex overflow-hidden" dir="ltr">
        {/* Map Panel - 60% */}
        {/* On a phone the map fills the screen above the tab bar; touching it closes the sheet. */}
        <div
          onPointerDown={() => phone && setSheet("closed")}
          className={mapFullscreen ?
          "fixed inset-0 z-[2000] p-2 bg-background flex flex-col" :
          "absolute inset-x-0 top-0 bottom-[calc(var(--sheet-bar)-1rem)] lg:static lg:h-full lg:w-[60%] lg:p-3"}>
          <div className={mapFullscreen ? "flex items-center justify-between gap-2 mb-2 shrink-0 px-1" : "hidden"}>
            <span className="text-xs font-mono uppercase text-muted-foreground">מפה במסך מלא</span>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-muted-foreground">גודל</span>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={mapScalePct}
                  onChange={(e) => setMapScalePct(Number(e.target.value))}
                  className="w-28 accent-primary" />
                
                <span className="text-[11px] font-mono text-muted-foreground w-8">{mapScalePct}%</span>
              </div>
              <button
                onClick={() => setMapFullscreen(false)}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs font-mono bg-primary text-primary-foreground hover:bg-primary/90 transition-colors">
                
                יציאה
              </button>
            </div>
          </div>
          <div className={mapFullscreen ? "flex-1 flex items-center justify-center min-h-0" : "w-full h-full"}>
            <div
              className={mapFullscreen ? "w-full" : "w-full h-full"}
              style={mapFullscreen ? { height: `${mapScalePct}%` } : undefined}>
              
              {isLoading ?
              <div className="w-full h-full rounded-lg bg-muted/20 border border-border flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-muted-foreground border-t-primary rounded-full animate-spin" />
                </div> :

              <ThreatMap
                pois={pois}
                topics={topics}
                visibleTopics={visibleTopics}
                focusCoords={focusCoords}
                shapes={shapes}
                placeLabels={placeLabels}
                onShapeAdded={handleShapeAdded}
                onRevealLayer={handleRevealLayer}
                onPointsEditing={() => setSheet("closed")}
                finder={finder}
                spotlight={spotlight}
                onShapeDeleted={handleShapeDeleted}
                onShapeEdited={handleShapeEdited}
                visibleLayers={visibleLayers}
                onToggleLayer={handleToggleLayer}
                onDeleteLayer={handleDeleteLayer}
                isFullscreen={mapFullscreen}
                onToggleFullscreen={() => setMapFullscreen((f) => !f)}
                customLayerNames={customLayerNames}
                onLayerNamesChange={setCustomLayerNames}
                liveItems={activeLiveItems}
                autoLayers={auto}
                savedLiveIds={savedLiveIds}
                onLiveSave={handleSaveLive}
                onLiveDetails={setReportItem}
                onPoiDelete={handlePoiDelete}
                onCenterChange={setMapCenter} />

              }
            </div>
          </div>
        </div>

        {/* Control Panel - 40% */}
        <PhoneSheet
          phone={phone}
          snap={sheet}
          onSnap={setSheet}
          tabs={PHONE_TABS}
          tab={phoneTab}
          onTab={setPhoneTab}
          header={
          <div className="shrink-0 px-3 lg:px-4 py-3 border-b border-border/70 bg-card/50 backdrop-blur-sm flex items-center gap-2.5">
            <div className="p-1.5 rounded-md bg-primary/10 border border-primary/20">
              <Activity className="w-4 h-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-xs font-bold uppercase text-[hsl(var(--foreground))]">מסוף מחקר</h2>
              
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded-full border border-border bg-muted/40 text-muted-foreground shrink-0 font-bold">
              {pois.length} רשומות
            </span>
          </div>
          }>
            <div className={onPhoneTab("topics")}>
            <TopicsPanel
              topics={topics}
              pois={pois}
              visibleTopics={visibleTopics}
              onToggleTopic={handleToggleTopic}
              onRenamed={handleTopicRenamed}
              onChanged={() => {refreshTopics();refreshPoints();}} />
            </div>
            

            <div className={onPhoneTab("live")}>
            <LiveLayersPanel
              live={live}
              auto={auto}
              savedIds={savedLiveIds}
              onFocus={handleFocusLive}
              onSave={handleSaveLive}
              onUnsave={handleUnsaveLive}
              onDetails={setReportItem} />
            </div>
            

            <div className={onPhoneTab("points")}>
            <PointsPanel
              pois={pois}
              topics={topics}
              placeLabels={placeLabels}
              mapCenter={mapCenter || focusCoords || null}
              onSelectPoint={handleSelectPoint}
              onPointsChanged={refreshPoints}
              onTopicsChanged={refreshTopics}
              onLabelsChanged={refreshLabels} />
            </div>

            {phone &&
            <div className={onPhoneTab("layers")}>
              <LayersPanel
                shapes={shapes}
                visibleLayers={visibleLayers}
                onToggleLayer={handleToggleLayer}
                onDeleteLayer={handleDeleteLayer}
                onLayerNamesChange={setCustomLayerNames}
                finder={finder} />
            </div>
            }
        </PhoneSheet>
      </div>

      {reportItem && <LiveReportPanel item={reportItem} onClose={() => setReportItem(null)} />}
    </div>);

}
