import React from "react";
import { ACTIVE_MS, AUTO_LAYERS, threatLabel } from "@/lib/autoLayers";
import { timeAgo } from "@/lib/liveFeeds";

function status(id, s) {
  if (!s) return "טוען...";
  if (s.error) return s.data === undefined ? "המקור לא עונה כרגע, מנסה שוב לבד" : "המקור לא עונה כרגע, מוצג העדכון האחרון";
  if (id === "front") return `מפה מ-${s.data.day.split("-").reverse().join(".")}`;
  if (id === "aircraft") return `${s.data.length} מטוסים על המפה`;
  const active = s.data.filter((a) => Date.now() - Date.parse(a.time) < ACTIVE_MS);
  return active.length ? `התרעה פעילה ב-${new Set(active.flatMap((a) => a.cities)).size} יישובים` : "אין התרעה פעילה";
}

const placesOf = (cities) => cities.length > 3 ? `${cities.slice(0, 3).join(", ")} ועוד ${cities.length - 3}` : cities.join(", ");

// Switches for the layers that feed themselves.
export default function AutoLayerRows({ auto }) {
  return AUTO_LAYERS.map((layer) => {
    const on = auto.enabled[layer.id];
    const s = auto.state[layer.id];
    return (
      <div key={layer.id} className={`rounded-md border transition-all ${on ? "border-primary/30 bg-primary/5" : "border-border/50 bg-muted/20"}`}>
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
            {on && <p className="text-[11px] font-mono text-foreground/80">{status(layer.id, s)}</p>}
          </div>
        </div>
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
  });
}
