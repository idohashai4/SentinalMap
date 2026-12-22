import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle } from "lucide-react";

// One confirmation dialog for every delete in the app:
//   if (!(await confirmDelete({ title, description }))) return;
// Resolves to true only when the person presses the delete button.
let show = null;

export function confirmDelete({ title, description = "", confirmLabel = "מחק" }) {
  return new Promise((resolve) => {
    if (!show) return resolve(window.confirm(`${title}\n${description}`));
    show({ title, description, confirmLabel, resolve });
  });
}

export function ConfirmHost() {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    show = (next) => setRequest((prev) => { prev?.resolve(false); return next; });
    return () => { show = null; };
  }, []);

  const answer = (value) => {
    request?.resolve(value);
    setRequest(null);
  };

  useEffect(() => {
    if (!request) return;
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); answer(false); } };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  if (!request) return null;
  return createPortal(
    <div className="fixed inset-0 z-[10001] flex items-center justify-center p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/70" onClick={() => answer(false)} />
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text"
        className="relative z-10 w-80 max-w-full rounded-xl border border-white/10 bg-[#0f172a] p-5 shadow-2xl">
        <div className="mb-2 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <h3 id="confirm-title" className="text-sm font-bold text-white">{request.title}</h3>
        </div>
        <p id="confirm-text" className="mb-5 text-sm leading-relaxed text-white/70 break-words">{request.description}</p>
        <div className="flex gap-2">
          {/* Cancel has the focus, so a stray Enter never deletes. */}
          <button autoFocus onClick={() => answer(false)} className="flex-1 rounded-md bg-white/10 py-2 text-sm text-white hover:bg-white/15 transition-colors">ביטול</button>
          <button onClick={() => answer(true)} className="flex-1 rounded-md bg-red-600 py-2 text-sm font-semibold text-white hover:bg-red-500 transition-colors">{request.confirmLabel}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
