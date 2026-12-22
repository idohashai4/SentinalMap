import React, { useState } from "react";

// The basemap choice on a phone: one button instead of four.
export default function BasemapMenu({ options, value, onChange }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === value) || options[0];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`סוג מפה: ${current.label}`}
        className="flex h-10 w-10 items-center justify-center rounded-md border border-white/10 bg-black/70 text-white/80 [&_svg]:h-4 [&_svg]:w-4"
      >
        {current.icon}
      </button>
      {open && (
        <>
          <div className="fixed inset-0" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-12 w-36 overflow-hidden rounded-lg border border-border bg-card shadow-2xl">
            {options.map(({ id, label, icon }) => (
              <button
                key={id}
                onClick={() => { onChange(id); setOpen(false); }}
                className={`flex h-11 w-full items-center gap-2 px-3 text-sm ${id === value ? "bg-primary/15 text-primary" : "text-foreground/80"}`}
              >
                {icon} {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
