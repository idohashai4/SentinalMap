import React, { useRef } from "react";

const SNAPS = ["closed", "half", "full"];
// Closed leaves only the bar with the tabs; the map ends right above it.
const HEIGHT = {
  closed: "var(--sheet-bar)",
  half: "55%",
  full: "calc(100% - env(safe-area-inset-top) - 3rem)",
};

// The console on a phone: a bar of tabs at the bottom that is tapped or dragged
// open. On a wide screen (`phone` false) it is the plain side panel.
export default function PhoneSheet({ phone, snap, onSnap, tabs, tab, onTab, header, children }) {
  const sheet = useRef(null);
  const drag = useRef(null);
  const justDragged = useRef(false);

  const onPointerDown = (e) => {
    justDragged.current = false;
    drag.current = { y: e.clientY, height: sheet.current.offsetHeight, moved: false };
  };

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const up = d.y - e.clientY;
    if (!d.moved) {
      if (Math.abs(up) < 8) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      sheet.current.style.transition = "none";
    }
    sheet.current.style.height = `${d.height + up}px`;
  };

  const onPointerEnd = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    justDragged.current = true;
    const el = sheet.current;
    const up = d.y - e.clientY;
    const share = (d.height + up) / el.parentElement.offsetHeight;
    let next = share < 0.3 ? "closed" : share < 0.75 ? "half" : "full";
    // A short swipe still moves one step in its direction.
    if (next === snap && Math.abs(up) > 30) {
      next = SNAPS[Math.max(0, Math.min(2, SNAPS.indexOf(snap) + Math.sign(up)))];
    }
    if (e.type === "pointercancel") next = snap;
    el.style.transition = "";
    el.style.height = HEIGHT[next];
    onSnap(next);
  };

  const onTabClick = (id) => {
    if (justDragged.current) return;
    if (id === tab && snap !== "closed") return onSnap("closed");
    onTab(id);
    if (snap === "closed") onSnap("half");
  };

  // The keyboard takes the lower half of the screen, so typing opens the sheet fully.
  const onFocus = (e) => {
    if (phone && sheet.current.contains(e.target) && e.target.matches("textarea, input:not([type=checkbox]):not([type=color]):not([type=range])")) onSnap("full");
  };

  return (
    <div
      ref={sheet}
      dir="rtl"
      data-snap={phone ? snap : undefined}
      onFocus={onFocus}
      style={phone ? { height: HEIGHT[snap] } : undefined}
      className={phone
        ? "absolute inset-x-0 bottom-0 z-[1100] flex flex-col overflow-hidden rounded-t-2xl border-t border-border bg-background shadow-[0_-8px_24px_rgba(0,0,0,0.5)] transition-[height] duration-200 motion-reduce:transition-none"
        : "w-[40%] border-l border-border flex flex-col overflow-hidden bg-gradient-to-b from-card/40 via-background to-background"}
    >
      {phone ? (
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className="shrink-0 touch-none select-none border-b border-border/70 bg-card/80"
        >
          <button
            onClick={() => !justDragged.current && onSnap(snap === "closed" ? "half" : "closed")}
            aria-label={snap === "closed" ? "פתח את הפאנל" : "סגור את הפאנל"}
            className="flex h-4 w-full items-center justify-center"
          >
            <span className="h-1 w-10 rounded-full bg-muted-foreground/50" />
          </button>
          <div role="tablist" aria-label="מסוף מחקר" className="flex h-12 px-1">
            {tabs.map(({ id, label, icon: Icon }) => {
              const active = id === tab && snap !== "closed";
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => onTabClick(id)}
                  className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-xs ${active ? "font-semibold text-primary" : "text-foreground/70"}`}
                >
                  <Icon className="h-5 w-5" /> {label}
                </button>
              );
            })}
          </div>
        </div>
      ) : header}

      {/* visibility: what is below the fold of a closed sheet must not be reached by keyboard */}
      <div
        style={phone && snap === "closed" ? { visibility: "hidden" } : undefined}
        className="thin-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:p-4 [&>*]:shrink-0"
      >
        {children}
      </div>
    </div>
  );
}
