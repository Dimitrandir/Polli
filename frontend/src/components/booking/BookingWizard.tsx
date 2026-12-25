"use client";

import { ArrowLeft, Phone } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { accountApi } from "@/lib/account-api";
import { api, ApiError, type Category } from "@/lib/api";
import { initialState, nextStep, previousStep, reducer, type SpecialistProfile, type Step } from "@/lib/booking-state";
import { NEW_BOOKING_EVENT } from "@/lib/site";

import { Skeleton } from "../ui/Skeleton";
import { DetailsStep } from "./DetailsStep";
import { DoneStep } from "./DoneStep";
import { ServicesStep } from "./ServicesStep";
import { Stepper } from "./Stepper";
import { MobileBar, Summary } from "./Summary";
import { TimeStep } from "./TimeStep";

export function BookingWizard({
  initialCategories,
  preselect,
  profiles,
  salonPhone,
  mapsUrl,
}: {
  initialCategories?: Category[];
  /** Id of a service to start with, e.g. from "Запази час" on the services page. */
  preselect?: number;
  /** Photos and positions of the team, for picking a specialist. */
  profiles?: SpecialistProfile[];
  /** For the call button when the salon does not take online bookings from this client. */
  salonPhone?: string;
  /** Google Maps link for "Виж на картата" after booking. */
  mapsUrl?: string;
}) {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState());
  const [categories, setCategories] = useState<Category[] | null>(initialCategories ?? null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (categories) return;
    api
      .categories()
      .then(setCategories)
      .catch((e: unknown) => setLoadError(e instanceof ApiError ? e.message : String(e)));
  }, [categories]);

  // A logged-in client the salon blocked learns it before choosing anything, not at the last step.
  useEffect(() => {
    let live = true;
    accountApi
      .session()
      .then((s) => {
        if (live && s.user?.online_blocked) setBlocked(true);
      })
      .catch(() => null);
    return () => {
      live = false;
    };
  }, []);

  const preselected = useRef(false);
  useEffect(() => {
    if (!categories || !preselect || preselected.current) return;
    preselected.current = true;
    const service = categories
      .flatMap((c) => c.groups.flatMap((g) => g.services))
      .find((s) => s.id === preselect && s.is_online_bookable && s.specialists.length > 0);
    if (service) dispatch({ type: "toggleService", service });
  }, [categories, preselect]);

  // "Запази час" in the header while this page is open: start a new booking.
  useEffect(() => {
    const restart = () => {
      dispatch({ type: "reset" });
      setNotice(null);
    };
    window.addEventListener(NEW_BOOKING_EVENT, restart);
    return () => window.removeEventListener(NEW_BOOKING_EVENT, restart);
  }, []);

  const go = useCallback((step: Step) => {
    dispatch({ type: "goTo", step });
    setNotice(null);
    topRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const next = () => go(nextStep(state.step));

  const direction = useRef(1);
  const order: Step[] = ["services", "time", "details", "done"];
  const previousIndex = useRef(0);
  const index = order.indexOf(state.step);
  if (index !== previousIndex.current) {
    direction.current = index > previousIndex.current ? 1 : -1;
    previousIndex.current = index;
  }
  const offset = reduceMotion ? 0 : 40 * direction.current;

  if (blocked) return <CallInstead phone={salonPhone ?? ""} />;

  return (
    <div ref={topRef} className="scroll-mt-24">
      {state.step !== "done" && (
        <div className="mb-10 flex items-center gap-4">
          {state.step !== "services" && (
            <button
              onClick={() => go(previousStep(state.step))}
              aria-label="Назад"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-ink ring-1 ring-line transition hover:ring-accent/60"
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <Stepper step={state.step} onJump={go} />
        </div>
      )}

      <div className={state.step === "done" ? "" : "grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] xl:gap-14"}>
        <div className="min-w-0 pb-32 lg:pb-0">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={state.step}
              initial={{ opacity: 0, x: offset }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -offset }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              {state.step === "services" &&
                (categories ? (
                  <ServicesStep categories={categories} profiles={profiles} state={state} dispatch={dispatch} />
                ) : loadError ? (
                  <p role="alert" className="rounded-2xl bg-surface p-6 text-danger ring-1 ring-line">
                    {loadError}
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: 6 }, (_, i) => (
                      <Skeleton key={i} className="h-36" />
                    ))}
                  </div>
                ))}
              {state.step === "time" && <TimeStep state={state} dispatch={dispatch} notice={notice} />}
              {state.step === "details" && (
                <DetailsStep
                  state={state}
                  onBooked={(booking) => {
                    dispatch({ type: "booked", booking });
                    topRef.current?.scrollIntoView({ block: "start" });
                  }}
                  onSlotTaken={(message) => {
                    dispatch({ type: "slotTaken" });
                    setNotice(message);
                  }}
                />
              )}
              {state.step === "done" && state.booking && (
                <DoneStep booking={state.booking} mapsUrl={mapsUrl} onAgain={() => dispatch({ type: "reset" })} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {state.step !== "done" && <Summary state={state} dispatch={dispatch} onNext={next} />}
      </div>

      {state.step !== "done" && <MobileBar state={state} onNext={next} />}
    </div>
  );
}

/** The salon does not take online bookings from this client: the same words the server answers with, and a call button. */
function CallInstead({ phone }: { phone: string }) {
  return (
    <div role="status" className="flex flex-col items-center rounded-3xl bg-surface px-6 py-12 text-center ring-1 ring-line">
      <Phone className="size-8 text-accent" />
      <p className="mt-4 font-semibold text-ink">В момента не можем да приемем онлайн резервация.</p>
      <p className="mt-1 text-sm text-ink-soft">Моля, свържете се със салона по телефона.</p>
      {phone && (
        <a
          href={`tel:${phone.replace(/[^\d+]/g, "")}`}
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink"
        >
          <Phone className="size-4" /> Обадете се: {phone}
        </a>
      )}
    </div>
  );
}
