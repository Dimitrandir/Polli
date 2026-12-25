"use client";

import { Check, Globe } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { clockLabel, minutesInDay, snapMinutes, STAFF_START_STEP, type Block } from "@/lib/calendar";
import type { Interval, TimeOff } from "@/lib/staff-api";

/** Pixels per minute: one hour is 84 px tall, as in Studio24 on a phone. */
export const PX = 1.4;
const GUTTER = 52;
/** Dropped visits land on the hour or the half hour. */
const DROP_STEP = STAFF_START_STEP;
/** On a phone a visit is picked up by holding it, so a normal swipe still scrolls the calendar. */
const LONG_PRESS_MS = 400;
/** Dragging the bottom edge of a visit changes its length in 15-minute steps. */
const RESIZE_STEP = 15;

export type GridColumn = {
  key: string;
  date: string;
  specialist: number;
  title: string;
  color: string;
  /** Title in the specialist's colour (day view) or plain with a highlight for today (week view). */
  titleStyle: "color" | "plain";
  highlight?: boolean;
  /** A short note under the title, e.g. "без онлайн записване". */
  badge?: string;
  working: Interval[];
  timeOff: TimeOff[];
  blocks: Block[];
  onTitleClick?: () => void;
};

type Drag = { block: Block; from: number; grab: number; target: number; start: number };
type Resize = { block: Block; column: number; end: number };

export function TimeGrid({
  columns,
  hours,
  now,
  scrollerRef,
  onEmpty,
  onOpenBooking,
  onOpenTimeOff,
  onMove,
  onResize,
}: {
  columns: GridColumn[];
  hours: { from: number; to: number };
  now: { date: string; minutes: number };
  scrollerRef: React.RefObject<HTMLDivElement | null>;
  onEmpty: (column: GridColumn, minutes: number) => void;
  onOpenBooking: (bookingId: number) => void;
  onOpenTimeOff: (timeOff: TimeOff, column: GridColumn) => void;
  onMove: (block: Block, column: GridColumn, minutes: number) => void;
  /** The bottom edge of a visit was dragged to `end` (minutes in the day). */
  onResize?: (block: Block, column: GridColumn, end: number) => void;
}) {
  const top = hours.from * 60;
  const height = (hours.to - hours.from) * 60 * PX;
  const columnRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [resize, setResize] = useState<Resize | null>(null);
  const suppressClick = useRef(false);
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);

  function setDragState(next: Drag | null) {
    dragRef.current = next;
    setDrag(next);
  }

  /** Column index and start minute for a pointer position, keeping the grab point under the finger. */
  function targetAt(x: number, y: number, current: Drag): { target: number; start: number } {
    const rects = columnRefs.current.map((el) => el?.getBoundingClientRect());
    let target = current.target;
    let best = Infinity;
    rects.forEach((rect, i) => {
      if (!rect) return;
      const distance = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
      if (distance < best) {
        best = distance;
        target = i;
      }
    });
    const rect = rects[target];
    const duration = current.block.end - current.block.start;
    const raw = rect ? top + (y - rect.top) / PX - current.grab : current.start;
    const start = Math.max(0, Math.min(24 * 60 - duration, Math.round(raw / DROP_STEP) * DROP_STEP));
    return { target, start };
  }

  function autoScroll(x: number, y: number) {
    const el = scrollerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const edge = 48;
    if (y > r.bottom - edge) el.scrollTop += 14;
    else if (y < r.top + edge + 36) el.scrollTop -= 14;
    if (x > r.right - edge) el.scrollLeft += 14;
    else if (x < r.left + GUTTER + edge / 2) el.scrollLeft -= 14;
  }

  function track(x: number, y: number) {
    const current = dragRef.current;
    if (!current) return;
    autoScroll(x, y);
    const next = targetAt(x, y, current);
    if (next.target !== current.target || next.start !== current.start) setDragState({ ...current, ...next });
  }

  function drop() {
    const current = dragRef.current;
    cleanup.current?.();
    cleanup.current = null;
    setDragState(null);
    if (!current) return;
    const moved = current.target !== current.from || current.start !== current.block.start;
    if (!moved) return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    onMove(current.block, columns[current.target], current.start);
  }

  function begin(block: Block, from: number, grab: number, touch: boolean) {
    setDragState({ block, from, grab, target: from, start: block.start });
    navigator.vibrate?.(25);
    const listeners: [EventTarget, string, EventListener, AddEventListenerOptions?][] = touch
      ? [
          [
            document,
            "touchmove",
            ((e: TouchEvent) => {
              e.preventDefault(); // keep the page still while a visit is being dragged
              track(e.touches[0].clientX, e.touches[0].clientY);
            }) as EventListener,
            { passive: false },
          ],
          [document, "touchend", drop as EventListener],
          [document, "touchcancel", drop as EventListener],
        ]
      : [
          [window, "pointermove", ((e: PointerEvent) => track(e.clientX, e.clientY)) as EventListener],
          [window, "pointerup", drop as EventListener],
        ];
    for (const [target, type, fn, options] of listeners) target.addEventListener(type, fn, options);
    cleanup.current = () => {
      for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
    };
  }

  /** Mouse: drag after a small move. Touch: hold, then drag. */
  function onBlockPointerDown(e: React.PointerEvent, block: Block, columnIndex: number) {
    if (block.booking.status !== "confirmed" || (e.pointerType === "mouse" && e.button !== 0)) return;
    const column = columnRefs.current[columnIndex];
    if (!column) return;
    const grab = top + (e.clientY - column.getBoundingClientRect().top) / PX - block.start;
    const startX = e.clientX;
    const startY = e.clientY;
    const touch = e.pointerType === "touch";
    cleanup.current?.();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", onPendingMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    const onPendingMove = (ev: PointerEvent) => {
      const distance = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (touch && distance > 8) stop(); // a swipe: let the calendar scroll
      if (!touch && distance > 4) {
        stop();
        begin(block, columnIndex, grab, false);
        track(ev.clientX, ev.clientY);
      }
    };
    window.addEventListener("pointermove", onPendingMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    if (touch) {
      timer = setTimeout(() => {
        stop();
        begin(block, columnIndex, grab, true);
      }, LONG_PRESS_MS);
    }
    cleanup.current = stop;
  }

  /** Mouse or pen on the bottom edge: the visit follows it at once. A finger goes through `onResizeTouchStart`. */
  function onResizePointerDown(e: React.PointerEvent, block: Block, columnIndex: number) {
    if (!onResize || block.booking.status !== "confirmed" || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.stopPropagation(); // the visit itself must not start its own drag
    if (e.pointerType === "touch") return; // Safari on iPhone/iPad: touch events below, which it can't take over for scrolling
    e.preventDefault();
    startResize(block, columnIndex, false);
  }

  /**
   * A finger on the bottom edge. Listened to natively with `passive: false`, so that `preventDefault` really stops
   * Safari from scrolling, selecting text or opening its menu — on iOS those take the finger away mid-drag.
   * A tap without moving opens the visit, as a tap anywhere else on it does.
   */
  function onResizeTouchStart(e: TouchEvent, block: Block, columnIndex: number) {
    if (!onResize || block.booking.status !== "confirmed" || e.touches.length !== 1) return;
    e.preventDefault();
    e.stopPropagation();
    startResize(block, columnIndex, true, e.touches[0].clientY);
  }

  function startResize(block: Block, columnIndex: number, touch: boolean, startY = 0) {
    const column = columnRefs.current[columnIndex];
    if (!column || !onResize) return;
    cleanup.current?.();
    let state: Resize = { block, column: columnIndex, end: block.end };
    let moved = false;
    setResize(state);
    const follow = (x: number, y: number) => {
      if (Math.abs(y - startY) > 6) moved = true;
      autoScroll(x, y);
      const raw = top + (y - column.getBoundingClientRect().top) / PX;
      const end = Math.max(block.start + RESIZE_STEP, Math.min(24 * 60, Math.round(raw / RESIZE_STEP) * RESIZE_STEP));
      if (end !== state.end) {
        state = { ...state, end };
        setResize(state);
      }
    };
    const finish = (commit: boolean) => {
      cleanup.current?.();
      cleanup.current = null;
      setResize(null);
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      if (!commit) return;
      if (state.end !== block.end) onResize(block, columns[columnIndex], state.end);
      else if (touch && !moved) onOpenBooking(block.booking.id);
    };
    const listeners: [EventTarget, string, EventListener, AddEventListenerOptions?][] = touch
      ? [
          [
            document,
            "touchmove",
            ((ev: TouchEvent) => {
              ev.preventDefault();
              follow(ev.touches[0].clientX, ev.touches[0].clientY);
            }) as EventListener,
            { passive: false },
          ],
          [document, "touchend", (() => finish(true)) as EventListener],
          [document, "touchcancel", (() => finish(false)) as EventListener],
        ]
      : [
          [window, "pointermove", ((ev: PointerEvent) => follow(ev.clientX, ev.clientY)) as EventListener],
          [window, "pointerup", (() => finish(true)) as EventListener],
          [window, "pointercancel", (() => finish(false)) as EventListener],
        ];
    for (const [target, type, fn, options] of listeners) target.addEventListener(type, fn, options);
    cleanup.current = () => {
      for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
    };
  }

  /**
   * A tap on an empty slot, read from touch events. Safari on iPhone/iPad does not reliably turn a tap on a plain
   * `div` inside a scrolling box into a click, and a tap that only stops a fling should not open a new visit.
   */
  const tap = useRef<{ x: number; y: number; at: number } | null>(null);
  const lastScroll = useRef(0);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => (lastScroll.current = Date.now());
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [scrollerRef]);

  function onSlotTouchStart(e: React.TouchEvent) {
    const onSomething = (e.target as Element).closest("button") !== null;
    const flinging = Date.now() - lastScroll.current < 120;
    tap.current =
      e.touches.length === 1 && !onSomething && !flinging
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now() }
        : null;
  }

  function onSlotTouchMove(e: React.TouchEvent) {
    const t = tap.current;
    if (t && Math.hypot(e.touches[0].clientX - t.x, e.touches[0].clientY - t.y) > 10) tap.current = null;
  }

  function onSlotTouchEnd(e: React.TouchEvent, column: GridColumn) {
    const t = tap.current;
    tap.current = null;
    if (!t || dragRef.current || Date.now() - t.at > 700) return;
    e.preventDefault(); // no click after it, so the slot doesn't open twice
    const touch = e.changedTouches[0];
    const y = touch.clientY - e.currentTarget.getBoundingClientRect().top;
    onEmpty(column, snapMinutes(top + y / PX, STAFF_START_STEP));
  }

  const gridColumns = `${GUTTER}px repeat(${Math.max(columns.length, 1)}, minmax(9.5rem, 1fr))`;

  return (
    <div
      className="grid min-w-full touch-manipulation select-none [-webkit-touch-callout:none]"
      style={{ gridTemplateColumns: gridColumns }}
    >
      {/* Column titles stay on top while scrolling down. */}
      <div className="sticky top-0 left-0 z-20 border-b border-neutral-200 bg-white" />
      {columns.map((c) => {
        return (
          <div
            key={c.key}
            role={c.onTitleClick ? "button" : undefined}
            onClick={c.onTitleClick}
            className={`sticky top-0 z-10 truncate border-b border-l px-2 py-2 text-center text-sm font-semibold ${
              c.onTitleClick ? "cursor-pointer" : ""
            } ${
              c.titleStyle === "color"
                ? "border-white text-white"
                : c.highlight
                  ? "border-neutral-200 bg-[var(--staff)] text-white"
                  : "border-neutral-200 bg-white text-neutral-800"
            }`}
            style={c.titleStyle === "color" ? { background: c.color } : undefined}
            title={c.badge ? `${c.title} · ${c.badge}` : c.title}
          >
            {c.title}
            {c.badge && (
              <span className="mx-auto mt-0.5 block w-fit max-w-full truncate rounded bg-red-600 px-1.5 text-[10px] leading-4 font-semibold text-white">
                {c.badge}
              </span>
            )}
          </div>
        );
      })}

      {/* Hours on the left stay visible while scrolling sideways. */}
      <div className="sticky left-0 z-10 bg-white" style={{ height }}>
        {Array.from({ length: hours.to - hours.from }, (_, i) => (
          <span
            key={i}
            className="absolute right-1.5 left-0 -translate-y-1/2 text-right text-xs text-neutral-600 first:translate-y-0"
            style={{ top: i * 60 * PX }}
          >
            {clockLabel((hours.from + i) * 60)}
          </span>
        ))}
      </div>

      {columns.map((c, index) => (
        <div
          key={c.key}
          ref={(el) => {
            columnRefs.current[index] = el;
          }}
          data-testid={`column-${c.key}`}
          className="relative cursor-pointer border-l border-neutral-200 bg-neutral-100"
          style={{ height }}
          onTouchStart={onSlotTouchStart}
          onTouchMove={onSlotTouchMove}
          onTouchEnd={(e) => onSlotTouchEnd(e, c)}
          onClick={(e) => {
            if (suppressClick.current) return; // the click that ends a drag
            const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
            onEmpty(c, snapMinutes(top + y / PX, STAFF_START_STEP));
          }}
        >
          {/* Working time is white, the rest stays grey. */}
          {c.working.map((w) => (
            <div
              key={w.start}
              className="absolute inset-x-0 bg-white"
              style={{
                top: (minutesInDay(w.start, c.date) - top) * PX,
                height: (minutesInDay(w.end, c.date) - minutesInDay(w.start, c.date)) * PX,
              }}
            />
          ))}
          {c.timeOff.map((t) => (
            <button
              key={t.id}
              onClick={(e) => {
                e.stopPropagation();
                onOpenTimeOff(t, c);
              }}
              className="absolute inset-x-0 overflow-hidden px-2 py-1 text-left text-xs text-neutral-600"
              style={{
                top: (minutesInDay(t.start, c.date) - top) * PX,
                height: (minutesInDay(t.end, c.date) - minutesInDay(t.start, c.date)) * PX,
                background: "repeating-linear-gradient(135deg, #e5e5e5 0 6px, #f5f5f5 6px 12px)",
              }}
            >
              {t.reason || "Блокирано"}
            </button>
          ))}
          {/* Hour and half-hour lines. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `repeating-linear-gradient(to bottom, #d4d4d4 0 1px, transparent 1px ${30 * PX}px, #ececec ${30 * PX}px ${30 * PX + 1}px, transparent ${30 * PX + 1}px ${60 * PX}px)`,
            }}
          />
          {now.date === c.date && now.minutes >= top && now.minutes <= hours.to * 60 && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-red-500"
              style={{ top: (now.minutes - top) * PX }}
            />
          )}
          {c.blocks.map((block) => (
            <BookingBlock
              key={block.key}
              block={block}
              color={c.color}
              top={(block.start - top) * PX}
              height={(block.end - block.start) * PX}
              dragging={drag?.block.key === block.key || resize?.block.key === block.key}
              onPointerDown={(e) => onBlockPointerDown(e, block, index)}
              onResizePointerDown={onResize && block.resizable ? (e) => onResizePointerDown(e, block, index) : undefined}
              onResizeTouchStart={onResize && block.resizable ? (e) => onResizeTouchStart(e, block, index) : undefined}
              onOpen={() => {
                if (!suppressClick.current) onOpenBooking(block.booking.id);
              }}
            />
          ))}
          {resize && resize.column === index && (
            <div
              aria-hidden
              data-testid="resize-preview"
              className="pointer-events-none absolute inset-x-0.5 z-20 rounded-[3px] border-2 border-dashed border-neutral-900 px-1.5 py-1 text-white opacity-90 shadow-lg"
              style={{
                top: (resize.block.start - top) * PX,
                height: (resize.end - resize.block.start) * PX,
                background: c.color,
              }}
            >
              <span className="block text-[13px] font-semibold">
                {clockLabel(resize.block.start)} - {clockLabel(resize.end)}
              </span>
              <span className="block truncate text-[14px] font-bold">{resize.block.booking.client.name}</span>
            </div>
          )}
          {drag && drag.target === index && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0.5 z-20 rounded-[3px] border-2 border-dashed border-neutral-900 px-1.5 py-1 text-white opacity-90 shadow-lg"
              style={{
                top: (drag.start - top) * PX,
                height: (drag.block.end - drag.block.start) * PX,
                background: c.color,
              }}
            >
              <span className="block text-[13px] font-semibold">
                {clockLabel(drag.start)} - {clockLabel(drag.start + drag.block.end - drag.block.start)}
              </span>
              <span className="block truncate text-[14px] font-bold">{drag.block.booking.client.name}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function BookingBlock({
  block,
  color,
  top,
  height,
  dragging,
  onPointerDown,
  onResizePointerDown,
  onResizeTouchStart,
  onOpen,
}: {
  block: Block;
  color: string;
  top: number;
  height: number;
  dragging: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onResizePointerDown?: (e: React.PointerEvent) => void;
  onResizeTouchStart?: (e: TouchEvent) => void;
  onOpen: () => void;
}) {
  const { booking } = block;
  const width = 100 / block.lanes;
  const noShow = booking.status === "no_show";
  const boxHeight = Math.max(height - 2, 18);
  // The bar at the bottom edge must never cross the name: that looks like the struck-through name of a no-show.
  // A half-hour visit gets a thin bar in the bottom right corner, a shorter one none (its edge can still be dragged).
  const short = boxHeight < 56;
  const showBar = boxHeight >= 38;
  const serviceLines = Math.floor((boxHeight - 49) / 16.25);
  const edge = useRef<HTMLSpanElement | null>(null);
  const onEdgeTouch = useRef(onResizeTouchStart);
  useEffect(() => {
    onEdgeTouch.current = onResizeTouchStart;
  });
  const hasEdge = !!onResizeTouchStart && booking.status === "confirmed";
  useEffect(() => {
    const el = edge.current;
    if (!el || !hasEdge) return;
    // React listens to touchstart passively, so its preventDefault would be ignored: listen natively.
    const handler = (e: TouchEvent) => onEdgeTouch.current?.(e);
    el.addEventListener("touchstart", handler, { passive: false });
    return () => el.removeEventListener("touchstart", handler);
  }, [hasEdge]);
  return (
    <button
      onPointerDown={onPointerDown}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`absolute flex flex-col items-stretch justify-start overflow-hidden rounded-[3px] border border-black/10 px-1.5 text-left ${short ? "py-px" : "py-1"} text-white shadow-sm [-webkit-touch-callout:none] ${
        noShow || dragging ? "opacity-40" : ""
      }`}
      style={{
        top: top + 1,
        height: boxHeight,
        left: `calc(${block.lane * width}% + 2px)`,
        width: `calc(${width}% - 4px)`,
        background: color,
      }}
    >
      <span className="flex items-center gap-1 text-[13px] leading-tight">
        <span className="truncate">
          {clockLabel(block.start)} - {clockLabel(block.end)}
        </span>
        {booking.source === "online" && <Globe size={12} className="shrink-0" aria-label="онлайн" />}
        {booking.status === "completed" && <Check size={14} className="ml-auto shrink-0" aria-label="изпълнена" />}
      </span>
      <span className={`block shrink-0 truncate text-[14px] font-bold ${short ? "leading-tight" : "leading-snug"} ${noShow ? "line-through" : ""}`}>
        {booking.client.name}
      </span>
      {serviceLines > 0 && (
        <span className="line-clamp-(--lines) shrink-0 text-[13px] leading-tight" style={{ "--lines": serviceLines } as React.CSSProperties}>
          {block.services.join(", ")}
        </span>
      )}
      {onResizePointerDown && booking.status === "confirmed" && (
        <span
          ref={edge}
          role="presentation"
          data-testid={`resize-${block.key}`}
          title="Плъзнете, за да смените края на часа"
          onPointerDown={onResizePointerDown}
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 flex h-5 cursor-ns-resize touch-none items-end ${short ? "justify-end pr-1.5" : "justify-center"}`}
        >
          {showBar && <span className={`w-8 rounded-full bg-white/70 ${short ? "mb-px h-0.5" : "mb-1 h-1"}`} />}
        </span>
      )}
    </button>
  );
}
