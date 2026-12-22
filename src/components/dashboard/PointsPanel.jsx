import React, { useMemo, useState } from "react";
import { Clock, List, MapPin, Plus, Search, Tag, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import PanelSection from "./PanelSection";
import ActivityFeed from "./ActivityFeed";
import PointEntry from "./PointEntry";
import PointTimeline from "./PointTimeline";
import PlaceLabelsPanel from "./PlaceLabelsPanel";

const TABS = [
  { id: "list", label: "רשימה", icon: List },
  { id: "timeline", label: "ציר זמן", icon: Clock },
  { id: "labels", label: "תוויות", icon: Tag },
];

// The saved points: a searchable list and timeline, with the form for a new
// point opening only on request. Place labels sit in their own tab.
export default function PointsPanel({ pois = [], topics = [], placeLabels = [], mapCenter, onSelectPoint, onPointsChanged, onTopicsChanged, onLabelsChanged }) {
  const [tab, setTab] = useState("list");
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = useMemo(() => {
    if (!words.length) return pois;
    return pois.filter((p) => {
      const text = [p.title, p.topic, p.description, ...(Array.isArray(p.tags) ? p.tags : [])].filter(Boolean).join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pois, query]);

  return (
    <PanelSection
      icon={MapPin}
      title="נקודות"
      bodyClassName="p-0"
      action={
        <button
          onClick={() => setAdding((v) => !v)}
          aria-expanded={adding}
          className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
            adding ? "bg-muted text-foreground hover:bg-muted/70" : "bg-primary text-primary-foreground hover:bg-primary/90"
          }`}
        >
          {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {adding ? "סגור" : "נקודה חדשה"}
        </button>
      }
    >
      {adding && (
        <div className="border-b border-border/60 bg-muted/10 p-3">
          <PointEntry
            topics={topics}
            mapCenter={mapCenter}
            onCreated={() => { setAdding(false); onPointsChanged(); }}
            onTopicCreated={onTopicsChanged}
          />
        </div>
      )}

      <Tabs dir="rtl" value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="w-full h-auto p-1 bg-muted/30 border-b border-border/60 rounded-none gap-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id} className="flex-1 gap-1.5 rounded-md py-1.5 text-xs text-muted-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary data-[state=active]:shadow-none">
              <Icon className="w-3.5 h-3.5" /> {label}
            </TabsTrigger>
          ))}
        </TabsList>

        {tab !== "labels" && (
          <div className="flex items-center gap-2 px-2.5 pt-2.5">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                dir="auto"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="חיפוש בנקודות"
                placeholder="חיפוש בשם, תיאור, נושא או תגית"
                className="w-full rounded-md border border-border bg-muted/40 py-1.5 px-8 text-xs text-foreground placeholder-muted-foreground/70 focus:outline-none focus:border-primary/60"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label="נקה חיפוש" className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </label>
            <span className="shrink-0 text-xs text-muted-foreground" aria-live="polite">
              {words.length ? <>{found.length} מתוך {pois.length}</> : pois.length}
            </span>
          </div>
        )}

        <TabsContent value="list" className="mt-0 p-2.5">
          {words.length > 0 && found.length === 0
            ? <p className="py-8 text-center text-sm text-muted-foreground">לא נמצאו נקודות מתאימות</p>
            : <ActivityFeed pois={found} topics={topics} onSelectPoint={onSelectPoint} onChanged={onPointsChanged} />}
        </TabsContent>
        <TabsContent value="timeline" className="mt-0 p-3">
          <PointTimeline pois={found} onFocus={onSelectPoint} />
        </TabsContent>
        <TabsContent value="labels" className="mt-0 p-3">
          <PlaceLabelsPanel labels={placeLabels} onChanged={onLabelsChanged} />
        </TabsContent>
      </Tabs>
    </PanelSection>
  );
}
