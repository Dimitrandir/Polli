// Layout maths for the staff day calendar (Studio24 style: a column per specialist, a block per visit).

import { SALON_TZ } from "./format";
import type { DaySchedule, StaffBooking } from "./staff-api";

/** Contrast of white text on a colour (WCAG), 1–21. */
function whiteContrast(rgb: number[]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** The same colour, darkened only as much as the white text on it needs to be easy to read (4.5:1). */
export function readableColor(color: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  let rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  while (whiteContrast(rgb) < 4.5) rgb = rgb.map((v) => Math.floor(v * 0.98));
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Column colours when a specialist has none set in the admin, close to Studio24's. */
export const PALETTE = ["#7cb342", "#1565c0", "#ab1fa8", "#ef6c00", "#00897b", "#c62828", "#6d4c41", "#3949ab"].map(readableColor);

export function specialistColor(color: string, index: number): string {
  return color ? readableColor(color) : PALETTE[index % PALETTE.length];
}

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: SALON_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Date key and minutes since midnight of an instant, in salon time. */
export function salonClock(instant: string | Date): { date: string; minutes: number } {
  const parts: Record<string, string> = {};
  for (const p of partsFormat.formatToParts(typeof instant === "string" ? new Date(instant) : instant)) {
    parts[p.type] = p.value;
  }
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Minutes since midnight of `day`, clamped to the day (for visits that cross midnight). */
export function minutesInDay(instant: string, day: string): number {
  const { date, minutes } = salonClock(instant);
  if (date < day) return 0;
  if (date > day) return 24 * 60;
  return minutes;
}

/** "10:15" from minutes since midnight. */
export function clockLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "2026-10-19T10:15:00" – salon time without an offset, which the API reads as Sofia time. */
export function salonDateTime(day: string, minutes: number): string {
  return `${day}T${clockLabel(minutes)}:00`;
}

/** The staff calendar always shows 07:00–20:00, like the salon asked. */
export const GRID_HOURS = { from: 7, to: 20 } as const;

/**
 * Hours shown on the grid: always 07–20, stretched only when a visit or working hours fall outside,
 * so nothing is ever hidden.
 */
export function hourRange(spans: { date: string; start: string; end: string }[]): { from: number; to: number } {
  let from = GRID_HOURS.from * 60;
  let to = GRID_HOURS.to * 60;
  for (const span of spans) {
    from = Math.min(from, minutesInDay(span.start, span.date));
    to = Math.max(to, minutesInDay(span.end, span.date));
  }
  return { from: Math.floor(from / 60), to: Math.ceil(to / 60) };
}

export function visibleHours(schedule: DaySchedule): { from: number; to: number } {
  const date = schedule.date;
  return hourRange([
    ...schedule.specialists.flatMap((s) => s.working.map((w) => ({ date, ...w }))),
    ...schedule.bookings.flatMap((b) => b.items.map((i) => ({ date, start: i.start, end: i.end }))),
  ]);
}

export type Block = {
  key: string;
  booking: StaffBooking;
  /** The first service of the block: the one that is grabbed when dragging. */
  item: number;
  /** The service that ends the block: dragging the bottom edge changes its end. */
  lastItem: number;
  /**
   * Minutes from the start of `item` to the top of the block: the part after a pause (colouring)
   * starts later than its service. A move sends `block start - offset` as the service's new start.
   */
  offset: number;
  /** False for the part before a pause: its bottom edge is the pause, not the end of the service. */
  resizable: boolean;
  specialist: number;
  start: number;
  end: number;
  services: string[];
  /** Side-by-side placement when blocks overlap in one column. */
  lane: number;
  lanes: number;
};

/**
 * One block per visit and specialist, like Studio24: services that follow each other at the same
 * specialist are merged ("Маникюр с лак, Педикюр"). A gap between them starts a new block.
 */
export function columnBlocks(bookings: StaffBooking[], date: string, specialist: number): Block[] {
  const blocks: Block[] = [];
  for (const booking of bookings) {
    const items = booking.items
      .filter((i) => i.specialist === specialist)
      .sort((a, b) => a.start.localeCompare(b.start));
    let current: Block | null = null;
    for (const item of items) {
      const itemStart = minutesInDay(item.start, date);
      for (const part of itemParts(item, date)) {
        const { start, end, last } = part;
        if (end <= start) continue; // not on this day
        if (current && start <= current.end) {
          if (end >= current.end) {
            current.lastItem = item.id;
            current.resizable = last;
          }
          current.end = Math.max(current.end, end);
          if (!current.services.includes(item.service_name)) current.services.push(item.service_name);
        } else {
          current = {
            key: `${booking.id}-${item.id}${part.first ? "" : "-2"}`,
            booking,
            item: item.id,
            lastItem: item.id,
            offset: start - itemStart,
            resizable: last,
            specialist,
            start,
            end,
            services: [item.service_name],
            lane: 0,
            lanes: 1,
          };
          blocks.push(current);
        }
      }
    }
  }
  assignLanes(blocks);
  return blocks;
}

/** A service as the specialist is busy with it: whole, or the parts before and after its pause. */
function itemParts(item: StaffBooking["items"][number], date: string) {
  const start = minutesInDay(item.start, date);
  const end = minutesInDay(item.end, date);
  if (item.pause_start && item.pause_end) {
    const pauseStart = minutesInDay(item.pause_start, date);
    const pauseEnd = minutesInDay(item.pause_end, date);
    if (start < pauseStart && pauseStart < pauseEnd && pauseEnd < end) {
      return [
        { start, end: pauseStart, first: true, last: false },
        { start: pauseEnd, end, first: false, last: true },
      ];
    }
  }
  return [{ start, end, first: true, last: true }];
}

export function buildBlocks(schedule: DaySchedule): Map<number, Block[]> {
  return new Map(schedule.specialists.map((s) => [s.id, columnBlocks(schedule.bookings, schedule.date, s.id)]));
}

/** Put overlapping blocks next to each other (normally they never overlap, but the admin allows it). */
function assignLanes(blocks: Block[]) {
  blocks.sort((a, b) => a.start - b.start || b.end - a.end);
  let cluster: Block[] = [];
  let clusterEnd = -1;
  const close = () => {
    const lanes = Math.max(1, ...cluster.map((b) => b.lane + 1));
    for (const b of cluster) b.lanes = lanes;
    cluster = [];
  };
  for (const block of blocks) {
    if (block.start >= clusterEnd && cluster.length) close();
    const used = new Set(cluster.filter((b) => b.end > block.start).map((b) => b.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    block.lane = lane;
    cluster.push(block);
    clusterEnd = Math.max(clusterEnd, block.end);
  }
  if (cluster.length) close();
}

/** Header text for a week: "19 – 25 ОКТ" or "28 СЕП – 4 ОКТ". */
export function weekTitle(monday: string, sunday: string): string {
  const a = headerDate(monday).day.split(" ");
  const b = headerDate(sunday).day.split(" ");
  return a[1] === b[1] ? `${a[0]} – ${b[0]} ${b[1]}` : `${a[0]} ${a[1]} – ${b[0]} ${b[1]}`;
}

/** Round a tap on the grid down to the 15-minute line above it. */
/** Staff start visits only on the hour or the half hour (10:00, 10:30), at the salon's request. */
export const STAFF_START_STEP = 30;

/** The first start on the `step` grid at or after `minutes`, e.g. 14:47 → 15:00. */
export function nextStart(minutes: number, step = STAFF_START_STEP): number {
  return Math.max(0, Math.min(24 * 60 - step, Math.ceil(minutes / step) * step));
}

export function snapMinutes(minutes: number, step = 15): number {
  return Math.max(0, Math.min(24 * 60 - step, Math.floor(minutes / step) * step));
}

const MONTHS_UPPER = ["ЯНУ", "ФЕВ", "МАР", "АПР", "МАЙ", "ЮНИ", "ЮЛИ", "АВГ", "СЕП", "ОКТ", "НОЕ", "ДЕК"];
const WEEKDAYS = ["неделя", "понеделник", "вторник", "сряда", "четвъртък", "петък", "събота"];

/** Header text like Studio24: { day: "26 МАЙ", weekday: "вторник" }. */
export function headerDate(key: string): { day: string; weekday: string } {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return { day: `${d} ${MONTHS_UPPER[m - 1]}`, weekday: WEEKDAYS[date.getUTCDay()] };
}
