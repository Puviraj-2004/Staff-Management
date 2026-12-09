"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { closeDialogAnimated } from "@/lib/dialogAnimation";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning";
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const titleId = useId();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.removeAttribute("data-closing");
      dlg.showModal();
    } else if (!open && dlg.open) {
      void closeDialogAnimated(dlg);
    }
  }, [open]);

  async function handleConfirmClick() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleDismiss() {
    if (busyRef.current) return;
    await closeDialogAnimated(dialogRef.current);
    onCancel();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        void handleDismiss();
      }}
      onClose={() => {
        if (!busyRef.current) onCancel();
      }}
      className="w-[calc(100%-2rem)] max-w-md rounded-3xl glass-card p-0"
    >
      <div className="p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-2xl shrink-0 brand-pill-soft">
            <AlertTriangle className="w-5 h-5 text-[#0058cc]" />
          </div>
          <div className="space-y-1">
            <h1 id={titleId} className="text-base font-semibold text-slate-900">
              {title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{description}</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/60">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={() => void handleDismiss()}
            className="rounded-xl glass-subtle px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-white/90 disabled:opacity-50 transition-colors"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleConfirmClick}
            className="inline-flex items-center gap-1.5 rounded-xl brand-btn px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
