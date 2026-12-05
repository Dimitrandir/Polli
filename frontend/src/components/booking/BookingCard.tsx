import clsx from "clsx";
import { CalendarCheck, CalendarClock } from "lucide-react";

import type { Booking } from "@/lib/api";
import { formatLongDate, formatPrice, formatTime } from "@/lib/format";

const STATUS: Record<Booking["status"], { label: string; tone: string }> = {
  confirmed: { label: "Потвърдена", tone: "bg-success/15 text-success" },
  completed: { label: "Изпълнена", tone: "bg-surface-2 text-ink-soft" },
  no_show: { label: "Неявяване", tone: "bg-danger/10 text-danger" },
  cancelled: { label: "Отказана", tone: "bg-danger/10 text-danger" },
};

function isMoved(booking: Booking) {
  return (
    Boolean(booking.moved) &&
    booking.status === "confirmed" &&
    new Date(booking.end).getTime() > Date.now()
  );
}

/** The salon moved this visit: the old time, and a "Разбрах" button while the client has not confirmed seeing it. */
function MovedNotice({
  booking,
  onSeen,
}: {
  booking: Booking;
  onSeen?: () => void;
}) {
  const moved = booking.moved;
  if (!isMoved(booking) || !moved) return null;
  const before = `${formatLongDate(moved.from)}, ${formatTime(moved.from)}`;
  if (moved.seen) {
    return (
      <p className="mb-5 flex items-center gap-2 text-sm text-ink-soft">
        <CalendarClock className="size-4 shrink-0" /> Преместен от салона (беше{" "}
        {before})
      </p>
    );
  }
  return (
    <div
      role="status"
      className="mb-6 rounded-2xl bg-accent-soft p-4 text-ink sm:p-5"
    >
      <p className="flex items-center gap-2 font-semibold">
        <CalendarClock className="size-5 shrink-0 text-accent" /> Салонът
        премести този час
      </p>
      <p className="mt-2 text-sm">
        Беше:{" "}
        <span className="line-through decoration-ink-soft/60">{before}</span>
        <br />
        Нов час:{" "}
        <strong>
          {formatLongDate(booking.start)}, {formatTime(booking.start)}
        </strong>
      </p>
      <p className="mt-2 text-sm text-ink-soft">
        Ако новият час не ви е удобен, обадете се или ни пишете.
      </p>
      {onSeen && (
        <button
          type="button"
          onClick={onSeen}
          className="mt-3 rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-accent-ink transition hover:opacity-90"
        >
          Разбрах
        </button>
      )}
    </div>
  );
}

export function BookingCard({
  booking,
  onMoveSeen,
}: {
  booking: Booking;
  onMoveSeen?: () => void;
}) {
  const status = STATUS[booking.status];
  return (
    <div className="rounded-[2rem] bg-surface p-6 ring-1 ring-line sm:p-8">
      <MovedNotice booking={booking} onSeen={onMoveSeen} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
            <CalendarCheck className="size-6" />
          </span>
          <div>
            <p className="font-display text-2xl font-semibold text-ink">
              {formatLongDate(booking.start)}
            </p>
            <p className="text-ink-soft">
              {formatTime(booking.start)} – {formatTime(booking.end)}
            </p>
          </div>
        </div>
        <span
          className={clsx(
            "rounded-full px-3 py-1 text-xs font-semibold",
            status.tone,
          )}
        >
          {isMoved(booking) ? "Преместен" : status.label}
        </span>
      </div>

      <ul className="mt-6 divide-y divide-line border-y border-line">
        {booking.items.map((item) => (
          <li
            key={`${item.service}-${item.start}`}
            className="flex items-center justify-between gap-4 py-4"
          >
            <div>
              <p className="font-semibold text-ink">{item.service_name}</p>
              <p className="text-sm text-ink-soft">
                {item.specialist_name} · {formatTime(item.start)} –{" "}
                {formatTime(item.end)}
              </p>
            </div>
            <span className="tabular-nums text-ink">
              {formatPrice(item.price)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-baseline justify-between">
        <span className="text-sm text-ink-soft">
          Общо, плащане на място с карта или в брой
        </span>
        <span className="font-display text-3xl font-semibold text-ink">
          {formatPrice(booking.total_price)}
        </span>
      </div>
      {booking.note && (
        <p className="mt-4 rounded-2xl bg-surface-2 p-4 text-sm text-ink-soft">
          „{booking.note}“
        </p>
      )}
    </div>
  );
}
