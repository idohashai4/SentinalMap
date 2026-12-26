import React from "react";
import { AIRCRAFT_KINDS } from "@/lib/autoLayers";

// Military / civil switch with live counts, used in the panel and on the map itself.
export default function AircraftFilter({ auto, className = "" }) {
  const items = auto.state.aircraft?.data?.items;
  return (
    <div className={`flex items-center gap-1 ${className}`} dir="rtl" role="group" aria-label="סינון מטוסים">
      {AIRCRAFT_KINDS.map((kind) => {
        const on = auto.parts.aircraft[kind.id];
        const count = items?.filter((a) => a.military === (kind.id === "military")).length;
        return (
          <button
            key={kind.id}
            aria-pressed={on}
            onClick={() => auto.togglePart("aircraft", kind)}
            className={`flex items-center gap-1.5 min-h-8 px-2.5 rounded-md border text-xs font-semibold transition-all ${on ? "border-white/25 bg-black/80 text-white" : "border-white/10 bg-black/60 text-white/45"}`}
          >
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: on ? kind.color : "transparent", boxShadow: `inset 0 0 0 1.5px ${kind.color}` }} />
            {kind.label}
            {count !== undefined && <span className="tabular-nums opacity-75">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
