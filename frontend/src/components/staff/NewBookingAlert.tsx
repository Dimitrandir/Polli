"use client";

import { BellRing, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { type NewOnlineBooking, staffApi } from "@/lib/staff-api";

export const NEW_BOOKINGS_REFRESH_MS = 30_000;
const SINCE_KEY = "staff.newBookingsSince";

function readSince(): string | null {
  try {
    return window.localStorage.getItem(SINCE_KEY);
  } catch {
    return null;
  }
}

function saveSince(value: string) {
  try {
    window.localStorage.setItem(SINCE_KEY, value);
  } catch {
    // private mode: the alert still works while the page stays open
  }
}

/** A short two-note chime. Browsers allow sound only after someone has touched the page once. */
function chime() {
  try {
    const Audio =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Audio) return;
    const ctx = new Audio();
    [880, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.55);
    });
    window.setTimeout(() => void ctx.close(), 1500);
  } catch {
    // no sound is fine; the card is what matters
  }
}

/**
 * The salon tablet keeps the calendar open all day: when a client books online, a card with a chime
 * appears and stays until someone taps it. Checks every 30 seconds.
 */
export function NewBookingAlert({
  onShow,
  onNew,
}: {
  onShow: (date: string) => void;
  onNew?: () => void;
}) {
  const [items, setItems] = useState<NewOnlineBooking[]>([]);
  const onNewRef = useRef(onNew);
  onNewRef.current = onNew;

  const check = useCallback(async () => {
    const since = readSince();
    const data = await staffApi.newBookings(since ?? undefined);
    saveSince(data.now);
    if (since && data.bookings.length > 0) {
      setItems((current) => {
        const known = new Set(current.map((b) => b.id));
        return [...current, ...data.bookings.filter((b) => !known.has(b.id))];
      });
      chime();
      onNewRef.current?.();
    }
  }, []);

  useEffect(() => {
    void check().catch(() => null);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible")
        void check().catch(() => null);
    }, NEW_BOOKINGS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [check]);

  if (items.length === 0) return null;
  const dismiss = (id: number) =>
    setItems((current) => current.filter((b) => b.id !== id));

  return (
    <div
      role="alert"
      className="fixed top-3 left-1/2 z-50 flex w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col gap-2"
    >
      {items.map((b) => (
        <div
          key={b.id}
          className="rounded-2xl border-2 border-[var(--staff)] bg-white p-4 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <BellRing
              className="mt-0.5 shrink-0 text-[var(--staff)]"
              size={24}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--staff)]">
                Нов онлайн час
              </p>
              <p className="text-lg font-bold">{b.client}</p>
              <p className="text-sm text-neutral-600">{b.summary}</p>
            </div>
            <button
              aria-label="Затвори"
              onClick={() => dismiss(b.id)}
              className="text-neutral-400"
            >
              <X size={20} />
            </button>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => {
                onShow(b.date);
                dismiss(b.id);
              }}
              className="flex-1 rounded-xl bg-[var(--staff)] px-4 py-2.5 font-semibold text-white"
            >
              Покажи в календара
            </button>
            <button
              onClick={() => dismiss(b.id)}
              className="rounded-xl border border-neutral-300 px-4 py-2.5 font-semibold"
            >
              Добре
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
