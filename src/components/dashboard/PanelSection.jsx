import React from "react";
import { ChevronDown } from "lucide-react";
import useIsPhone from "@/hooks/useIsPhone";
import usePersistedState from "@/lib/usePersistedState";

const ACCENTS = {
  primary: "text-primary bg-primary/10 border-primary/20",
  chart2: "text-chart-2 bg-chart-2/10 border-chart-2/20",
  chart3: "text-chart-3 bg-chart-3/10 border-chart-3/20",
  chart4: "text-chart-4 bg-chart-4/10 border-chart-4/20",
  chart5: "text-chart-5 bg-chart-5/10 border-chart-5/20",
};

// Titled card used for every block of the research console. With `foldKey` the
// title folds the card, and the choice is remembered in this browser.
export default function PanelSection({ foldKey, ...props }) {
  const phone = useIsPhone();
  return foldKey && !phone ? <FoldingSection foldKey={foldKey} {...props} /> : <Section {...props} />;
}

function FoldingSection({ foldKey, ...props }) {
  const [folded, setFolded] = usePersistedState(`view:folded:${foldKey}`, false);
  return <Section {...props} folded={folded === true} onFold={() => setFolded(folded !== true)} />;
}

function Section({ icon: Icon, title, accent = "primary", action, className = "", dir, bodyClassName = "p-3", folded = false, onFold, overMap = false, children }) {
  const heading = (
    <>
      {Icon && (
        <span className={`p-1 rounded border ${ACCENTS[accent] || ACCENTS.primary}`}>
          <Icon className="w-3 h-3" />
        </span>
      )}
      <h3 className="flex-1 text-start text-sm font-bold text-foreground">{title}</h3>
    </>
  );
  return (
    <section dir={dir} data-map-overlay={overMap || undefined} className={`rounded-lg border border-border/70 bg-card/60 overflow-hidden ${className}`}>
      <header className={`flex items-center gap-2 px-3 py-2 bg-muted/30 ${folded ? "" : "border-b border-border/60"}`}>
        {onFold ? (
          <button onClick={onFold} aria-expanded={!folded} className="flex flex-1 min-w-0 items-center gap-2">
            {heading}
            <ChevronDown className={`w-4 h-4 shrink-0 text-muted-foreground transition-transform ${folded ? "" : "rotate-180"}`} />
          </button>
        ) : heading}
        {action}
      </header>
      {!folded && <div className={bodyClassName}>{children}</div>}
    </section>
  );
}
