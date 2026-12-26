import React from "react";
import { ACTIVE_MS, threatLabel } from "@/lib/autoLayers";
import { AREA_PARTS } from "@/lib/areaParts";
import { timeAgo } from "@/lib/liveFeeds";
import AircraftFilter from "./AircraftFilter";

function status(id, s) {
  if (!s) return "טוען...";
  if (s.error) return s.data === undefined ? "המקור לא עונה כרגע, מנסה שוב לבד" : "המקור לא עונה כרגע, מוצג העדכון האחרון";
  if (id === "aircraft") return `אזרחיים מוצגים עד 460 ק"מ ממרכז המפה · ${s.data.source}`;
  if (id !== "alerts") return "";
  const active = s.data.filter((a) => Date.now() - Date.parse(a.time) < ACTIVE_MS);
  return active.length ? `התרעה פעילה ב-${new Set(active.flatMap((a) => a.cities)).size} יישובים` : "אין התרעה פעילה";
}

const placesOf = (cities) => cities.length > 3 ? `${cities.slice(0, 3).join(", ")} ועוד ${cities.length - 3}` : cities.join(", ");

// The areas inside a layer: each has its own tick, date, source and colours.
function AreaParts({ layerId, auto }) {
  const data = auto.state[layerId]?.data;
  return (
    <ul className="px-2.5 pb-2 space-y-1">
      {AREA_PARTS[layerId].map((part) => {
        const on = auto.parts[layerId][part.id];
        const got = data?.[part.id];
        return (
          <li key={part.id}>
            <label className="flex items-center gap-2 min-h-7 cursor-pointer">
              <input type="checkbox" checked={on} onChange={() => auto.togglePart(layerId, part)} className="w-3.5 h-3.5 shrink-0 accent-[hsl(var(--primary))]" />
              <span className={`text-[11px] font-mono font-semibold ${on ? "text-foreground" : "text-foreground/60"}`}>{part.label}</span>
              {on && (
                <span className="text-[11px] font-mono text-foreground/60 truncate">
                  {!got ? "טוען..." : got.failed ? "המקור לא עונה, מנסה שוב לבד" : `${got.asOf ? `נכון ל-${got.asOf} · ` : ""}${part.source}`}
                </span>
              )}
            </label>
            {on && got?.geojson && (
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 ps-[22px] text-[11px] font-mono text-foreground/70">
                {part.legend.map((item) => (
                  <span key={item.label} className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: item.color }} />
                    {item.label}
                  </span>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Switch for one layer that feeds itself.
export default function AutoLayerRow({ layer, auto }) {
  const on = auto.enabled[layer.id];
  const s = auto.state[layer.id];
  const note = on ? status(layer.id, s) : "";
  return (
    <div className={`rounded-md border transition-all ${on ? "border-primary/30 bg-primary/5" : "border-border/50 bg-muted/20"}`}>
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        <button
          role="switch"
          aria-checked={on}
          aria-label={layer.label}
          onClick={() => auto.toggle(layer.id)}
          className={`relative w-8 h-4 rounded-full shrink-0 transition-colors after:absolute after:-inset-3 after:content-[''] ${on ? "bg-primary" : "bg-muted"}`}
        >
          <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
        </button>
        <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: layer.color }} />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-mono font-semibold text-foreground truncate">{layer.label}</p>
          <p className="text-[11px] font-mono text-foreground/60 line-clamp-2">{layer.hint}</p>
          {note && <p className="text-[11px] font-mono text-foreground/80">{note}</p>}
        </div>
      </div>
      {on && AREA_PARTS[layer.id] && <AreaParts layerId={layer.id} auto={auto} />}
      {on && layer.id === "aircraft" && <AircraftFilter auto={auto} className="px-2.5 pb-2" />}
      {on && layer.id === "alerts" && s?.data?.length > 0 && (
        <ul className="px-2.5 pb-2 space-y-0.5">
          {s.data.slice(0, 4).map((a) => (
            <li key={a.id} className="text-[11px] font-mono text-foreground/70">
              {timeAgo(a.time)} · {threatLabel(a.threat)} · {placesOf(a.cities)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
