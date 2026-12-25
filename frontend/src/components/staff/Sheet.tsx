"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  unsaved = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Something is typed or chosen: a tap outside, X or Esc asks before throwing it away. */
  unsaved?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const close = useCallback(() => (unsaved ? setAsking(true) : onClose()), [unsaved, onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button aria-label="Затвори" className="absolute inset-0 bg-black/40" onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <h2 className="text-lg font-semibold text-neutral-900">{title}</h2>
          <button aria-label="Затвори" onClick={close} className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {asking && (
          <div role="alertdialog" aria-label="Незапазени данни" className="border-t border-amber-300 bg-amber-50 px-4 py-3">
            <p className="text-sm font-semibold text-amber-950">Въведеното не е запазено. Да затворя ли?</p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm font-semibold">
              <button
                type="button"
                autoFocus
                onClick={() => setAsking(false)}
                className="rounded-xl bg-neutral-800 px-3 py-3 text-white"
              >
                Продължи писането
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-red-300 bg-white px-3 py-3 text-red-700"
              >
                Затвори без запис
              </button>
            </div>
          </div>
        )}
        {footer && !asking && <div className="border-t border-neutral-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-base text-neutral-900 outline-none focus:border-[var(--staff)] focus:ring-2 focus:ring-[var(--staff)]/30";
