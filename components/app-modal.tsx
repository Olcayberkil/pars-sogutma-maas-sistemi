"use client";
import { useEffect, useRef, useId, type ReactNode } from "react";
import { X } from "lucide-react";

export default function Modal({ children, title, eyebrow, onClose, busy = false, wide = false }: { children: ReactNode; title: string; eyebrow?: string; onClose: () => void; busy?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
    // React's autoFocus can run before showModal opens a newly mounted dialog.
    // Focus the first usable field once it is visible, keeping keyboard search
    // and data-entry dialogs ready to type into.
    ref.current?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled])')?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);
  return <dialog ref={ref} className={`modal ${wide ? "modal-wide" : ""}`} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} onClick={(event) => { if (event.target === ref.current && !busy) { const rect = ref.current.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }}>
    <div className="modal-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2 id={titleId}>{title}</h2></div><button type="button" className="icon-btn" aria-label="Pencereyi kapat" onClick={onClose} disabled={busy}><X size={20} /></button></div>
    {children}
  </dialog>;
}
