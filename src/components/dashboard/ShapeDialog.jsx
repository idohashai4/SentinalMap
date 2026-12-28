import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Trash2, Save, X, Pencil } from "lucide-react";
import FillPicker from "./FillPicker";
import { isAttacked } from "@/lib/attacked";

const SHAPE_NAMES = { polygon: "פוליגון", rectangle: "מלבן", circle: "עיגול", polyline: "קו" };

const STORAGE_KEY = "map_layer_names";
function getStoredLayers() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch { return []; }
}

// Modal for saving a newly drawn shape
export function ShapeSaveDialog({ open, shapeType, onSave, onCancel, availableLayers }) {
  const [label, setLabel] = useState("");
  const [color, setColor] = useState("#3b82f6");
  const [fillType, setFillType] = useState("color");
  const [flag, setFlag] = useState(null);
  const [layerName, setLayerName] = useState("default");
  const layerOptions = availableLayers && availableLayers.length ? availableLayers : ["default", ...getStoredLayers()];

  if (!open) return null;

  const canSave = fillType === "color" || !!flag;

  const handleSave = () => {
    if (!canSave) return;
    onSave({ label, color, layerName, fillType, flag });
    setLabel("");
    setColor("#3b82f6");
    setFillType("color");
    setFlag(null);
    setLayerName("default");
  };

  const handleFillChange = (patch) => {
    if (patch.fillType !== undefined) setFillType(patch.fillType);
    if (patch.flag !== undefined) setFlag(patch.flag);
    if (patch.color !== undefined) setColor(patch.color);
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative z-10 bg-[#0f172a] border border-white/10 rounded-xl p-5 w-80 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-mono font-bold text-white uppercase">{SHAPE_NAMES[shapeType] ? `${SHAPE_NAMES[shapeType]} חדש` : "צורה חדשה"}</h3>
          <button onClick={onCancel} className="text-white/40 hover:text-white/80 transition-colors"><X className="w-4 h-4" /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-xs font-mono text-white/50 uppercase block mb-1.5">שם (לא חובה)</label>
            <input autoFocus dir="auto" value={label} onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSave()}
              placeholder="למשל: אזור חיץ, מחנה, מוצב"
              className="w-full bg-white/5 border border-white/10 rounded-md px-3 py-2 text-sm text-white placeholder-white/30 font-mono focus:outline-none focus:border-primary/60" />
          </div>
          <div>
            <label className="text-xs font-mono text-white/50 uppercase block mb-1.5">שכבה</label>
            <select value={layerName} onChange={(e) => setLayerName(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-md px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-primary/60">
              {layerOptions.map(l => <option key={l} value={l} style={{ background: "#0f172a" }}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-mono text-white/50 uppercase block mb-2">מילוי</label>
            <FillPicker fillType={fillType} flag={flag} color={color} onChange={handleFillChange} />
          </div>
        </div>
        <div className="flex gap-2 mt-5">
          <button onClick={onCancel} className="flex-1 py-2 rounded-md bg-white/5 text-white/60 text-xs font-mono hover:bg-white/10 transition-colors">ביטול</button>
          <button onClick={handleSave} disabled={!canSave}
            className={`flex-1 py-2 rounded-md text-primary-foreground text-xs font-mono font-semibold flex items-center justify-center gap-1.5 transition-colors ${canSave ? "bg-primary hover:bg-primary/90" : "bg-primary/30 cursor-not-allowed"}`}>
            <Save className="w-3.5 h-3.5" /> שמור
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Modal for editing an existing shape (label + color + layer)
export function ShapeEditDialog({ open, shape, onSave, onDelete, onCancel, availableLayers }) {
  const [label, setLabel] = useState(shape?.label || "");
  const [color, setColor] = useState(shape?.color || "#3b82f6");
  const [fillType, setFillType] = useState(shape?.fill_type || "color");
  const [flag, setFlag] = useState(shape?.flag || null);
  const [layerName, setLayerName] = useState(shape?.layer_name || "default");
  const [attacked, setAttacked] = useState(shape ? isAttacked(shape) : false);
  const layerOptions = availableLayers && availableLayers.length ? availableLayers : ["default", ...getStoredLayers()];

  React.useEffect(() => {
    if (shape) {
      setLabel(shape.label || "");
      setColor(shape.color || "#3b82f6");
      setFillType(shape.fill_type || "color");
      setFlag(shape.flag || null);
      setLayerName(shape.layer_name || "default");
      setAttacked(isAttacked(shape));
    }
  }, [shape]);

  const canSave = fillType === "color" || !!flag;
  const payload = () => ({ label, color, layerName, fillType, flag, attacked });

  const handleFillChange = (patch) => {
    if (patch.fillType !== undefined) setFillType(patch.fillType);
    if (patch.flag !== undefined) setFlag(patch.flag);
    if (patch.color !== undefined) setColor(patch.color);
  };

  if (!open || !shape) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative z-10 bg-[#0f172a] border border-white/10 rounded-xl p-5 w-80 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-mono font-bold text-white uppercase flex items-center gap-2">
            <Pencil className="w-4 h-4 text-primary" /> עריכת {SHAPE_NAMES[shape.shape_type] || "צורה"}
          </h3>
          <button onClick={onCancel} className="text-white/40 hover:text-white/80 transition-colors"><X className="w-4 h-4" /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-xs font-mono text-white/50 uppercase block mb-1.5">שם</label>
            <input autoFocus dir="auto" value={label} onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && canSave && onSave(payload())}
              placeholder="שם הצורה"
              className="w-full bg-white/5 border border-white/10 rounded-md px-3 py-2 text-sm text-white placeholder-white/30 font-mono focus:outline-none focus:border-primary/60" />
          </div>
          <div>
            <label className="text-xs font-mono text-white/50 uppercase block mb-1.5">שכבה</label>
            <select value={layerName} onChange={(e) => setLayerName(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-md px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-primary/60">
              {layerOptions.map(l => <option key={l} value={l} style={{ background: "#0f172a" }}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-mono text-white/50 uppercase block mb-2">מילוי</label>
            <FillPicker fillType={fillType} flag={flag} color={color} onChange={handleFillChange} />
          </div>
          <button type="button" role="switch" aria-checked={attacked} onClick={() => setAttacked(!attacked)}
            className={`w-full flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-mono transition-colors ${attacked ? "bg-red-600/20 border-red-500/60 text-red-300" : "bg-white/5 border-white/10 text-white/50 hover:text-white/80"}`}>
            <X className={`w-4 h-4 ${attacked ? "text-red-500" : "text-white/30"}`} strokeWidth={4} />
            <span className="flex-1 text-right">הותקף</span>
            <span className={`w-8 h-4 rounded-full p-0.5 flex transition-colors ${attacked ? "bg-red-600 justify-end" : "bg-white/15 justify-start"}`}>
              <span className="w-3 h-3 rounded-full bg-white" />
            </span>
          </button>
        </div>
        <div className="flex gap-2 mt-5">
          <button onClick={() => onDelete(shape.id)}
            className="py-2 px-3 rounded-md bg-red-600/20 text-red-400 text-xs font-mono hover:bg-red-600/40 transition-colors flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5" /> מחק
          </button>
          <button onClick={onCancel} className="flex-1 py-2 rounded-md bg-white/5 text-white/60 text-xs font-mono hover:bg-white/10 transition-colors">ביטול</button>
          <button onClick={() => onSave(payload())} disabled={!canSave}
            className={`flex-1 py-2 rounded-md text-primary-foreground text-xs font-mono font-semibold flex items-center justify-center gap-1.5 transition-colors ${canSave ? "bg-primary hover:bg-primary/90" : "bg-primary/30 cursor-not-allowed"}`}>
            <Save className="w-3.5 h-3.5" /> שמור
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
