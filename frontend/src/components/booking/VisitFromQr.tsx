"use client";

import { CalendarPlus, Check, LoaderCircle, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { accountApi } from "@/lib/account-api";
import { ApiError } from "@/lib/api";
import { googleCalendarUrl, visitApi, visitIcsUrl, type Visit } from "@/lib/visit-api";

import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { BookingCard } from "./BookingCard";

const linkClass =
  "inline-flex items-center justify-center gap-2 rounded-full bg-surface px-6 py-3 text-sm font-semibold tracking-wide text-ink ring-1 ring-line transition hover:bg-accent-soft/40 hover:ring-accent/60";

/** The page behind the QR code on the salon's tablet: add the visit to the phone's calendar or to the profile. */
export function VisitFromQr({ token, linkOnLoad = false }: { token: string; linkOnLoad?: boolean }) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [loggedIn, setLoggedIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [justLinked, setJustLinked] = useState(false);
  const autoLinked = useRef(false);

  async function link() {
    setLinking(true);
    setError(null);
    try {
      setVisit(await visitApi.link(token));
      setJustLinked(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Нещо се обърка. Опитайте отново.");
    } finally {
      setLinking(false);
    }
  }

  useEffect(() => {
    Promise.all([visitApi.get(token), accountApi.session().catch(() => null)])
      .then(([v, session]) => {
        setVisit(v);
        const authenticated = Boolean(session?.authenticated);
        setLoggedIn(authenticated);
        // Back from the login page: finish what the client started.
        if (linkOnLoad && authenticated && v.link === "free" && !autoLinked.current) {
          autoLinked.current = true;
          void link();
        }
      })
      .catch((e: unknown) =>
        setError(
          e instanceof ApiError && e.status === 404
            ? "Кодът е изтекъл. Помолете салона да ви покаже нов или вижте часа в профила си."
            : e instanceof Error
              ? e.message
              : "Нещо се обърка.",
        ),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per token
  }, [token]);

  const loginHref = `/vhod?next=${encodeURIComponent(`/chas/${token}?svarzhi=1`)}`;

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-accent">SIS Esthetics</p>
      <h1 className="mt-2 mb-8 font-display text-5xl font-semibold text-ink">Вашият час</h1>

      {!visit && !error && <Skeleton className="h-80" />}
      {error && (
        <p role="alert" className="mb-6 rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {visit && (
        <>
          <BookingCard booking={{ ...visit, note: "", can_cancel: false, cancel_token: "", moved: null }} />

          {visit.status !== "cancelled" && (
            <>
              <section className="mt-8 rounded-3xl bg-surface p-6 ring-1 ring-line">
                <h2 className="flex items-center gap-2 font-semibold text-ink">
                  <CalendarPlus className="size-5 text-accent" /> Добави в календара на телефона
                </h2>
                <p className="mt-1 text-sm text-ink-soft">Телефонът ще ви напомни за часа. Не трябва профил.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <a href={googleCalendarUrl(visit)} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    Google Календар
                  </a>
                  <a href={visitIcsUrl(token)} className={linkClass}>
                    iPhone / друг календар
                  </a>
                </div>
              </section>

              <section className="mt-4 rounded-3xl bg-surface p-6 ring-1 ring-line">
                <h2 className="flex items-center gap-2 font-semibold text-ink">
                  <UserRound className="size-5 text-accent" /> Свържи с профила ми
                </h2>
                {visit.link === "mine" ? (
                  <>
                    <p className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-ink" role="status">
                      <Check className="size-4 text-accent" />
                      {justLinked ? "Готово! Часът е в профила ви." : "Часът вече е в профила ви."}
                    </p>
                    <p className="mt-1 text-sm text-ink-soft">
                      Ще получавате имейл, ако салонът го премести, и напомняне ден преди него.
                    </p>
                    <Link href="/profil" className={`${linkClass} mt-4`}>
                      Към профила ми
                    </Link>
                  </>
                ) : visit.link === "other" ? (
                  <p className="mt-2 text-sm text-ink-soft">Този час вече е свързан с друг профил.</p>
                ) : visit.link === "expired" ? (
                  <p className="mt-2 text-sm text-ink-soft">
                    Времето за свързване изтече. Помолете салона да ви покаже нов код.
                  </p>
                ) : (
                  <>
                    <p className="mt-1 text-sm text-ink-soft">
                      Влезте с имейла си и часът ще се появи в профила ви, с напомняне по имейл ден преди него.
                    </p>
                    {loggedIn ? (
                      <Button className="mt-4" onClick={link} disabled={linking}>
                        {linking && <LoaderCircle className="size-4 animate-spin" />} Свържи с профила ми
                      </Button>
                    ) : (
                      <Link
                        href={loginHref}
                        className="mt-4 inline-flex items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-semibold tracking-wide text-bg transition hover:bg-accent hover:text-accent-ink"
                      >
                        Влез и свържи
                      </Link>
                    )}
                  </>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
