import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, EyeOff, Flag, Info, Layers, Search, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { flagUrl } from "@/lib/flags";
import { buildIndex, countryCounts, countryLabel, countryOf, isOrganization, layerOf, loadPlaces, NO_FLAG, searchShapes } from "@/lib/shapeSearch";

const PAGE = 60;
const NO_NOTES = new Map();

function Swatch({ shape }) {
  const flag = countryOf(shape);
  return flag === NO_FLAG
    ? <span className="w-5 h-3.5 shrink-0 rounded-sm border border-white/25" style={{ background: shape.color || "#3b82f6" }} />
    : <FlagImage id={flag} />;
}

function FlagImage({ id }) {
  // A small copy of the flag; the map itself uses the large one.
  return <img src={flagUrl(id, 40).replace("width=640", "width=120")} alt="" loading="lazy" className="w-5 h-3.5 shrink-0 rounded-sm object-cover bg-white/10" />;
}

function CountryPill({ id, count, on, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex items-center gap-1.5 min-h-9 lg:min-h-7 px-2 rounded-md border text-xs transition-all ${
        on ? "bg-primary border-primary text-primary-foreground font-semibold" : `bg-muted/20 text-foreground/80 hover:bg-muted/40 ${id === NO_FLAG ? "border-dashed border-foreground/35" : "border-border/60"}`
      }`}
    >
      {id === NO_FLAG ? <Flag className="w-3 h-3 opacity-50" /> : <FlagImage id={id} />}
      {countryLabel(id)}
      <span className="tabular-nums opacity-65">{count}</span>
    </button>
  );
}

// Search by text and filter by country, on top of the layers list. The filter decides
// what the map shows; the search only finds. `children` is the layers list: it folds into
// one row while there are results, so there is a single list to scroll.
export default function PolygonFinder({ shapes, visibleLayers, countries, onCountries, onPick, onRevealLayer, children }) {
  const [query, setQuery] = useState("");
  const [used, setUsed] = useState(false);       // the search was touched: load what it needs
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [places, setPlaces] = useState([]);
  const [layersOpen, setLayersOpen] = useState(false);
  const active = !!query.trim() || countries.length > 0;

  useEffect(() => {
    if (!used && !active) return;
    let here = true;
    loadPlaces().then((p) => here && p.length && setPlaces(p));
    return () => { here = false; };
  }, [used, active]);

  const { data: notes = NO_NOTES } = useQuery({
    queryKey: ["layer_notes", "search"],
    queryFn: async () => {
      const byShape = new Map();
      for (const n of await base44.entities.layer_notes.list("-created_date", 1000)) {
        if (n.shape_id) byShape.set(n.shape_id, `${byShape.get(n.shape_id) || ""} ${n.title || ""} ${n.text || ""}`);
      }
      return byShape;
    },
    enabled: used || active,
    staleTime: 60_000,
  });

  const last = useRef(new Map());
  const index = useMemo(() => {
    if (!used && !active) return last.current;
    last.current = buildIndex(shapes, { places, notes, previous: last.current });
    return last.current;
  }, [shapes, places, notes, used, active]);
  const results = useMemo(() => (active ? searchShapes(index, query, countries) : []), [index, query, countries, active]);
  const counts = useMemo(() => countryCounts(shapes), [shapes]);
  const off = useMemo(() => results.filter((e) => visibleLayers[layerOf(e.shape)] === false), [results, visibleLayers]);

  useEffect(() => { setLimit(PAGE); }, [query, countries]);

  const toggle = (id) => onCountries(countries.includes(id) ? countries.filter((c) => c !== id) : [...countries, id]);
  const pill = ({ id, count }) => <CountryPill key={id} id={id} count={count} on={countries.includes(id)} onClick={() => toggle(id)} />;
  const states = counts.filter((c) => !isOrganization(c.id) && c.id !== NO_FLAG);
  const groups = counts.filter((c) => isOrganization(c.id));
  const none = counts.find((c) => c.id === NO_FLAG);

  return (
    <div className="space-y-2" data-finding={active || undefined}>
      <form className="relative" onSubmit={(e) => { e.preventDefault(); if (results[0] && query.trim()) onPick(results[0].shape); }}>
        <Search className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
        <input
          type="text"
          enterKeyHint="search"
          dir="auto"
          value={query}
          onFocus={() => setUsed(true)}
          onChange={(e) => { setUsed(true); setQuery(e.target.value); }}
          placeholder="חיפוש פוליגון"
          aria-label="חיפוש פוליגון"
          className="w-full min-h-10 lg:min-h-8 bg-muted/40 border border-border rounded-md ps-8 pe-8 text-xs text-foreground placeholder-muted-foreground/70 focus:outline-none focus:border-primary/50"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="נקה חיפוש" className="absolute end-0 top-0 h-full px-2.5 text-muted-foreground hover:text-foreground">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>

      <div className="rounded-md border border-border/60">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full min-h-10 lg:min-h-8 flex items-center gap-2 px-2.5 text-xs text-foreground/85">
          <Flag className={`w-3.5 h-3.5 shrink-0 ${countries.length ? "text-primary" : "text-muted-foreground"}`} />
          <span className="flex-1 min-w-0 truncate text-start">{countries.length ? `רק ${countries.map(countryLabel).join(", ")}` : "סינון לפי מדינה"}</span>
          <ChevronDown className={`w-4 h-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div className="thin-scroll max-h-[38vh] lg:max-h-52 overflow-y-auto overscroll-contain border-t border-border/60 p-2 space-y-2">
            <div className="flex flex-wrap gap-1.5">{none && pill(none)}{states.map(pill)}</div>
            {groups.length > 0 && (
              <>
                <p className="text-[11px] text-muted-foreground">ארגונים וקבוצות</p>
                <div className="flex flex-wrap gap-1.5">{groups.map(pill)}</div>
              </>
            )}
          </div>
        )}
      </div>

      {active && (
        <button type="button" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)} className="w-full min-h-10 lg:min-h-8 flex items-center gap-2 px-2.5 rounded-md border border-border/60 text-xs text-foreground/85">
          <Layers className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
          <span className="flex-1 text-start">רשימת השכבות</span>
          <ChevronDown className={`w-4 h-4 shrink-0 text-muted-foreground transition-transform ${layersOpen ? "rotate-180" : ""}`} />
        </button>
      )}
      {(!active || layersOpen) && children}

      {active && (
        <div>
          <div className="flex items-center gap-2 px-0.5 pb-1 text-[11px] text-muted-foreground">
            <span aria-live="polite">{results.length ? `${results.length} פוליגונים` : "לא נמצא פוליגון מתאים"}</span>
            {countries.length > 0 && <button type="button" onClick={() => onCountries([])} className="ms-auto min-h-8 lg:min-h-0 px-1 text-primary hover:underline">הצג את כל המדינות</button>}
          </div>
          {!results.length && countries.length > 0 && query.trim() && <p className="px-0.5 pb-1 text-[11px] text-muted-foreground">החיפוש מוגבל עכשיו ל{countries.map(countryLabel).join(", ")}.</p>}
          {countries.length > 0 && off.length > 0 && (
            <button type="button" onClick={() => new Set(off.map((e) => layerOf(e.shape))).forEach(onRevealLayer)}
              className="w-full mb-1.5 min-h-9 lg:min-h-7 flex items-center justify-center gap-1.5 rounded-md border border-border/60 bg-muted/20 text-[11px] text-foreground/80 hover:bg-muted/40">
              <EyeOff className="w-3 h-3" /> {off.length} בשכבות כבויות. הדלק אותן
            </button>
          )}
          <div className="space-y-1">
            {results.slice(0, limit).map(({ shape, where }) => (
              <div key={shape.id} className="flex rounded-md border border-border/50 bg-muted/20 hover:bg-muted/40 transition-colors">
                <button type="button" data-result onClick={() => onPick(shape)} className="flex-1 min-w-0 min-h-11 lg:min-h-9 flex items-center gap-2 px-2 py-1 text-start">
                  <Swatch shape={shape} />
                  <span className="flex-1 min-w-0">
                    <bdi className="block truncate text-xs text-foreground">{shape.label?.trim() || "ללא שם"}</bdi>
                    {/* The place first and whole; the layer name only where it still fits on the line. */}
                    <span className="flex flex-wrap gap-x-2 h-4 leading-4 overflow-hidden text-[11px] text-muted-foreground">
                      {where && <span className="truncate max-w-full">{where}</span>}
                      <bdi className={`truncate max-w-full ${where ? "opacity-70" : ""}`}>{layerOf(shape)}</bdi>
                    </span>
                  </span>
                  {visibleLayers[layerOf(shape)] === false && <EyeOff aria-label="השכבה כבויה" className="w-3 h-3 shrink-0 text-muted-foreground/70" />}
                </button>
                <button type="button" onClick={() => onPick(shape, true)} aria-label={`פתח את המידע של ${shape.label || "הפוליגון"}`} className="w-10 lg:w-8 shrink-0 flex items-center justify-center text-muted-foreground hover:text-cyan-400">
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {results.length > limit && (
              <button type="button" onClick={() => setLimit(limit + PAGE)} className="w-full min-h-10 lg:min-h-8 text-xs text-primary hover:underline">הצג עוד {Math.min(PAGE, results.length - limit)}</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
