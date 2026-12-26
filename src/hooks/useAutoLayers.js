import { useCallback, useEffect, useRef, useState } from "react";
import { AUTO_DEFAULTS, AUTO_FETCHERS, AUTO_LAYERS, partsOf } from "@/lib/autoLayers";
import usePersistedState from "@/lib/usePersistedState";

// Areas keep their identity between reads, so comparing them is a glance; the
// small feeds are compared by content.
function sameData(a, b) {
  if (a === undefined || b === undefined) return false;
  const keys = Object.keys(b);
  if (keys.length === Object.keys(a).length && keys.every((k) => a[k] === b[k])) return true;
  if (keys.some((k) => b[k]?.geojson)) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

// Keeps the self-feeding layers up to date while they are switched on.
export default function useAutoLayers() {
  const [stored, setStored] = usePersistedState("view:auto-layers", AUTO_DEFAULTS);
  const [storedParts, setStoredParts] = usePersistedState("view:auto-parts", {}); // "layer.part" -> on or off
  const [state, setState] = useState({}); // id -> { data, updatedAt, error }

  const isPartOn = (layerId, part) => storedParts?.[`${layerId}.${part.id}`] ?? part.on;
  const isPartOnRef = useRef(isPartOn);
  isPartOnRef.current = isPartOn;

  const load = useCallback(async (id) => {
    try {
      const data = await AUTO_FETCHERS[id]((part) => isPartOnRef.current(id, part));
      setState((p) => {
        // Unchanged data keeps its identity, so the map is not redrawn and an open popup stays open.
        const same = sameData(p[id]?.data, data);
        return { ...p, [id]: { data: same ? p[id].data : data, updatedAt: new Date().toISOString(), error: null } };
      });
    } catch (e) {
      setState((p) => ({ ...p, [id]: { ...p[id], error: e.message || "failed" } }));
    }
  }, []);

  const isOn = (id) => stored?.[id] ?? AUTO_DEFAULTS[id];
  const onKey = AUTO_LAYERS.filter((l) => isOn(l.id)).map((l) => l.id).join(",");

  useEffect(() => {
    const on = AUTO_LAYERS.filter((l) => onKey.split(",").includes(l.id));
    const last = {};
    const run = (layer) => { last[layer.id] = Date.now(); load(layer.id); };
    on.forEach(run);
    const timers = on.map((l) => setInterval(() => { if (!document.hidden) run(l); }, l.everyMs));
    // Back from another tab: refresh whatever fell behind meanwhile.
    const onVisible = () => {
      if (!document.hidden) on.filter((l) => Date.now() - last[l.id] >= l.everyMs).forEach(run);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      timers.forEach(clearInterval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onKey, load]);

  const toggle = useCallback((id) => {
    setStored((p) => ({ ...AUTO_DEFAULTS, ...p, [id]: !(p?.[id] ?? AUTO_DEFAULTS[id]) }));
  }, [setStored]);

  const togglePart = useCallback((layerId, part) => {
    const key = `${layerId}.${part.id}`;
    setStoredParts((p) => ({ ...p, [key]: !(p?.[key] ?? part.on) }));
  }, [setStoredParts]);

  // Areas that were off have not been read yet: read them as soon as they are switched on.
  const areasKey = ["front", "israel"].map((id) => partsOf(id).filter((part) => isPartOn(id, part)).map((part) => part.id).join("+")).join("|");
  const firstAreas = useRef(areasKey);
  useEffect(() => {
    if (firstAreas.current === areasKey) return;
    firstAreas.current = areasKey;
    ["front", "israel"].filter((id) => onKey.split(",").includes(id)).forEach(load);
  }, [areasKey, onKey, load]);

  const parts = Object.fromEntries(AUTO_LAYERS.map((l) => [l.id, Object.fromEntries(partsOf(l.id).map((part) => [part.id, isPartOn(l.id, part)]))]));
  const enabled = Object.fromEntries(AUTO_LAYERS.map((l) => [l.id, isOn(l.id)]));
  return { enabled, parts, state, toggle, togglePart, refresh: load };
}
