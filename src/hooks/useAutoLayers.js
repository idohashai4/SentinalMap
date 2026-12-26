import { useCallback, useEffect, useState } from "react";
import { AUTO_DEFAULTS, AUTO_FETCHERS, AUTO_LAYERS } from "@/lib/autoLayers";
import usePersistedState from "@/lib/usePersistedState";

// Keeps the self-feeding layers up to date while they are switched on.
export default function useAutoLayers() {
  const [stored, setStored] = usePersistedState("view:auto-layers", AUTO_DEFAULTS);
  const [state, setState] = useState({}); // id -> { data, updatedAt, error }

  const load = useCallback(async (id) => {
    try {
      const data = await AUTO_FETCHERS[id]();
      setState((p) => {
        // Unchanged data keeps its identity, so the map is not redrawn and an open popup stays open.
        const same = p[id]?.data !== undefined && JSON.stringify(p[id].data) === JSON.stringify(data);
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

  const enabled = Object.fromEntries(AUTO_LAYERS.map((l) => [l.id, isOn(l.id)]));
  return { enabled, state, toggle };
}
