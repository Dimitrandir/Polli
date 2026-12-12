"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { formatLongDate, todayKey, weekdayParts } from "@/lib/format";

import { monthGrid, monthKey, MONTHS, shiftMonth, WEEKDAYS } from "./MonthPicker";
import { inputClass } from "./Sheet";

/**
 * A date field for the staff screens: our own month grid instead of the browser's date picker.
 * The iPad's picker has a "Reset" button that turns its calendar back without telling the page,
 * so the page kept the day tapped before it. Here a tap on a day is the choice, and nothing else.
 */
export function DateField({
  value,
  onChange,
  min,
  title = "Изберете дата",
  disabled,
  "aria-label": ariaLabel,
}: {
  /** YYYY-MM-DD, or "" for none. */
  value: string;
  onChange: (value: string) => void;
  /** Days before this one (YYYY-MM-DD) cannot be picked. */
  min?: string;
  title?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`${inputClass} text-left`}
      >
        {value ? shortDate(value) : <span className="text-neutral-400">Изберете</span>}
      </button>
      {open && (
        <DateDialog
          title={title}
          value={value}
          min={min}
          onCancel={() => setOpen(false)}
          onPick={(day) => {
            setOpen(false);
            if (day !== value) onChange(day);
          }}
        />
      )}
    </>
  );
}

/** "ср, 10.12.2026": fits half the width of a phone. */
export function shortDate(key: string): string {
  return `${weekdayParts(key).weekday}, ${key.slice(8)}.${key.slice(5, 7)}.${key.slice(0, 4)}`;
}

function DateDialog({
  title,
  value,
  min,
  onCancel,
  onPick,
}: {
  title: string;
  value: string;
  min?: string;
  onCancel: () => void;
  onPick: (day: string) => void;
}) {
  const today = todayKey();
  const [month, setMonth] = useState(monthKey(value || today));
  const days = useMemo(() => monthGrid(month), [month]);
  const [year, m] = month.split("-").map(Number);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Close only the calendar, not the form under it.
      e.stopImmediatePropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  const host = document.querySelector(".staff-app") ?? document.body;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <button aria-label="Отказ" tabIndex={-1} className="absolute inset-0 bg-black/40" onClick={onCancel} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-sm rounded-t-2xl bg-white p-3 text-neutral-900 shadow-2xl sm:rounded-2xl"
      >
        <p className="px-2 pt-1 text-sm font-semibold text-neutral-500">{title}</p>
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-lg font-bold">
            {MONTHS[m - 1]} {year}
          </span>
          <span className="flex gap-1">
            <button type="button" aria-label="Предишен месец" onClick={() => setMonth(shiftMonth(month, -1))} className="p-2">
              <ChevronLeft size={22} />
            </button>
            <button type="button" aria-label="Следващ месец" onClick={() => setMonth(shiftMonth(month, 1))} className="p-2">
              <ChevronRight size={22} />
            </button>
          </span>
        </div>
        <div className="grid grid-cols-7 text-center text-sm text-neutral-500">
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const inMonth = day.slice(0, 7) === month.slice(0, 7);
            const tooEarly = !!min && day < min;
            const selected = day === value;
            return (
              <button
                type="button"
                key={day}
                disabled={tooEarly}
                aria-label={formatLongDate(day)}
                aria-pressed={selected}
                onClick={() => onPick(day)}
                className="flex h-11 items-center justify-center disabled:opacity-30"
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-base ${
                    selected
                      ? "bg-[var(--staff)] font-bold text-white"
                      : day === today
                        ? "font-bold ring-1 ring-[var(--staff)]"
                        : inMonth
                          ? ""
                          : "text-neutral-300"
                  }`}
                >
                  {Number(day.slice(8))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex gap-2 border-t border-neutral-200 pt-2">
          <button
            type="button"
            disabled={!!min && today < min}
            onClick={() => onPick(today)}
            className="flex-1 rounded-lg py-2.5 text-sm font-semibold text-[var(--staff)] hover:bg-neutral-50 disabled:opacity-30"
          >
            Днес
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-lg py-2.5 text-sm font-medium text-neutral-600 hover:bg-neutral-100"
          >
            Отказ
          </button>
        </div>
      </div>
    </div>,
    host,
  );
}
