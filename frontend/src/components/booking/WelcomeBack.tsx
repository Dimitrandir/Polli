"use client";

import clsx from "clsx";
import { CalendarCheck, Check, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { accountApi } from "@/lib/account-api";
import type { Booking, Category } from "@/lib/api";
import type { Action, BookingState } from "@/lib/booking-state";
import { formatDayMonth, formatLongDate, formatTime } from "@/lib/format";
import { nextVisit, recentServices } from "@/lib/returning-client";

type Visitor = { firstName: string; bookings: Booking[] };

/** "Здравей, Петя!" and the services of her last visits, one tap to book again. Nothing for guests. */
export function WelcomeBack({
  categories,
  state,
  dispatch,
}: {
  categories: Category[];
  state: BookingState;
  dispatch: (a: Action) => void;
}) {
  const [visitor, setVisitor] = useState<Visitor | null>(null);

  useEffect(() => {
    let live = true;
    accountApi
      .session()
      .then(async (s) => {
        if (!s.user) return;
        const bookings = s.user.has_profile ? await accountApi.bookings().catch(() => []) : [];
        if (live) setVisitor({ firstName: s.user.first_name ?? "", bookings });
      })
      .catch(() => null);
    return () => {
      live = false;
    };
  }, []);

  if (!visitor) return null;
  const recent = recentServices(visitor.bookings, categories);
  const upcoming = nextVisit(visitor.bookings);
  const selectedIds = new Set(state.selected.map((s) => s.id));

  return (
    <section aria-label="Добре дошли отново" className="mb-8 rounded-3xl bg-surface p-5 ring-1 ring-line sm:p-7">
      <h3 className="font-display text-3xl font-semibold text-ink">
        Здравей{visitor.firstName ? `, ${visitor.firstName}` : ""}!
      </h3>
      <p className="mt-1 text-ink-soft">
        {recent.length
          ? recent.length === 1
            ? "Радваме се да те видим отново. Да запишем ли пак същото?"
            : "Радваме се да те видим отново. Да запишем ли пак някое от последните?"
          : "Радваме се да те видим. Избери услуга по-долу."}
      </p>

      {upcoming && (
        <p className="mt-4 flex items-start gap-2 text-sm text-ink">
          <CalendarCheck className="mt-0.5 size-4 shrink-0 text-accent" />
          <span>
            Следващият ти час е {formatLongDate(upcoming.start).toLowerCase()} от {formatTime(upcoming.start)}.{" "}
            <Link href="/profil" className="font-semibold text-accent underline-offset-4 hover:underline">
              Виж в профила
            </Link>
          </span>
        </p>
      )}

      {recent.length > 0 && (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {recent.map(({ service, lastVisit, specialist }) => {
            const chosen = selectedIds.has(service.id);
            return (
              <li key={service.id}>
                <button
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => {
                    if (!chosen && specialist) {
                      dispatch({ type: "setCategorySpecialist", category: service.category, specialistId: specialist.id });
                    }
                    dispatch({ type: "toggleService", service });
                  }}
                  className={clsx(
                    "flex h-full w-full items-start gap-3 rounded-2xl p-4 text-left ring-1 transition",
                    chosen ? "bg-ink text-bg ring-ink" : "bg-bg text-ink ring-line hover:ring-accent/60",
                  )}
                >
                  <span
                    className={clsx(
                      "grid size-8 shrink-0 place-items-center rounded-full",
                      chosen ? "bg-accent text-accent-ink" : "bg-surface-2 text-accent",
                    )}
                  >
                    {chosen ? <Check className="size-4" /> : <RotateCcw className="size-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold">
                      {service.name}
                      {service.option ? `, ${service.option}` : ""}
                    </span>
                    <span className={clsx("mt-0.5 block text-sm", chosen ? "text-bg/75" : "text-ink-soft")}>
                      Последно на {formatDayMonth(lastVisit)}
                      {specialist ? ` при ${specialist.name}` : ""}
                    </span>
                    <span className={clsx("mt-2 block text-sm font-semibold", chosen ? "text-bg" : "text-accent")}>
                      {chosen ? "Избрано" : "Запиши отново"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
