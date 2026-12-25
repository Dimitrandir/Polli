"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { ApiError } from "@/lib/api";
import { formatLongDate, formatTime } from "@/lib/format";
import { staffApi, type StaffBooking } from "@/lib/staff-api";

import { Sheet } from "./Sheet";

/** The QR code the client scans from the tablet: their visit goes into their phone calendar or their profile. */
export function BookingQrSheet({ booking, onClose }: { booking: StaffBooking; onClose: () => void }) {
  const [qr, setQr] = useState<{ svg: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    staffApi
      // The address the tablet has the site open on, so the phone reaches the same site.
      .bookingQr(booking.id, window.location.origin)
      .then(setQr)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Не успях да направя кода."));
  }, [booking.id]);

  return (
    <Sheet
      title="QR код за клиента"
      onClose={onClose}
      footer={
        <button
          onClick={onClose}
          className="w-full rounded-xl bg-[var(--staff)] px-4 py-3 text-base font-semibold text-white"
        >
          Готово
        </button>
      }
    >
      <p className="text-center text-neutral-900">
        <strong>{booking.client.name}</strong> · {formatLongDate(booking.start)}, {formatTime(booking.start)}
      </p>
      <div className="mx-auto mt-4 flex aspect-square w-full max-w-[320px] items-center justify-center rounded-2xl border border-neutral-200 bg-white p-2">
        {qr ? (
          <div
            role="img"
            aria-label="QR код на часа"
            className="w-full [&_svg]:h-auto [&_svg]:w-full"
            // The SVG comes from our own server (segno), not from user input.
            dangerouslySetInnerHTML={{ __html: qr.svg }}
          />
        ) : error ? (
          <p role="alert" className="px-4 text-center text-sm text-red-600">
            {error}
          </p>
        ) : (
          <LoaderCircle className="animate-spin text-neutral-400" size={32} />
        )}
      </div>
      <p className="mt-4 text-center text-sm text-neutral-600">
        Клиентът сканира кода с камерата на телефона и избира „Добави в календара“ или „Свържи с профила ми“.
      </p>
      {qr && (
        <p className="mt-1 text-center text-xs text-neutral-500">Кодът важи до {formatTime(qr.expires_at)}, а за свързване с профил – 30 минути.</p>
      )}
    </Sheet>
  );
}
