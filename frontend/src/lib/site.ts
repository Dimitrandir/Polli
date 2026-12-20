// Display helpers for the public content pages. Kept free of server-only imports so they are easy to test.

import type { OpeningHours } from "./content";

/** Uploaded files are served under /media on the site's own origin (see next.config.ts). */
export function mediaPath(url: string | null): string | null {
  if (!url) return null;
  try {
    const { pathname } = new URL(url, "http://localhost");
    return pathname.startsWith("/media/") ? pathname : null;
  } catch {
    return null;
  }
}

const WEEKDAYS = [
  "Понеделник",
  "Вторник",
  "Сряда",
  "Четвъртък",
  "Петък",
  "Събота",
  "Неделя",
];

/** Opening hours as rows such as "Понеделник – Петък: 10:00 – 19:00", with days off listed too. */
export function openingHoursRows(
  hours: OpeningHours[],
): { days: string; time: string }[] {
  const byDay = WEEKDAYS.map((_, day) =>
    hours
      .filter((h) => h.weekday === day)
      .map((h) => `${h.start_time} – ${h.end_time}`)
      .join(", "),
  );
  const rows: { days: string; time: string }[] = [];
  let start = 0;
  for (let day = 1; day <= WEEKDAYS.length; day++) {
    if (day < WEEKDAYS.length && byDay[day] === byDay[start]) continue;
    const days =
      day - 1 === start
        ? WEEKDAYS[start]
        : `${WEEKDAYS[start]} – ${WEEKDAYS[day - 1]}`;
    rows.push({ days, time: byDay[start] || "почивен ден" });
    start = day;
  }
  return rows;
}

const SOFIA_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Sofia",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["понеделник", "вторник", "сряда", "четвъртък", "петък", "събота", "неделя"];

/**
 * Whether the salon is open right now, in Sofia time: "Отворено до 19:00", "Отваря днес в 10:00",
 * "Отваря утре в 10:00" or "Отваря в понеделник в 10:00". Null when no hours are known.
 */
export function openNowLabel(hours: OpeningHours[], now: Date = new Date()): { open: boolean; text: string } | null {
  if (!hours.length) return null;
  const parts = Object.fromEntries(SOFIA_TIME.formatToParts(now).map((p) => [p.type, p.value]));
  const today = SHORT_DAYS.indexOf(parts.weekday);
  const time = `${parts.hour}:${parts.minute}`;
  const sorted = (day: number) =>
    hours.filter((h) => h.weekday === day).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const current = sorted(today).find((h) => h.start_time <= time && time < h.end_time);
  if (current) return { open: true, text: `Отворено до ${current.end_time}` };
  const later = sorted(today).find((h) => time < h.start_time);
  if (later) return { open: false, text: `Отваря днес в ${later.start_time}` };
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = (today + ahead) % 7;
    const first = sorted(day)[0];
    if (first) {
      const when = ahead === 1 ? "утре" : `в ${DAY_NAMES[day]}`;
      return { open: false, text: `Отваря ${when} в ${first.start_time}` };
    }
  }
  return null;
}

const dateFormat = new Intl.DateTimeFormat("bg-BG", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Sofia",
});

export function formatArticleDate(iso: string): string {
  return dateFormat.format(new Date(iso)).replace(/\s*г\.$/, "");
}

/** One card in the article list: our own article, or an interview in another outlet that links out. */
export type FeedItem = {
  key: string;
  href: string;
  external: boolean;
  title: string;
  excerpt: string;
  cover: string;
  date: string;
  /** The outlet when the piece is an interview in the media. */
  outlet: string | null;
};

type FeedArticle = {
  slug: string;
  title: string;
  excerpt: string;
  cover_image_url: string;
  published_at: string;
};
type FeedMedia = {
  slug: string;
  title: string;
  outlet: string;
  url: string;
  published_on: string | null;
  summary: string;
  cover_image_url: string;
  article_slug: string | null;
};

/**
 * Our articles and Poli's interviews in other media as one list, newest first. An interview the salon wrote
 * up as its own article appears once, as that article, marked with the outlet. With onlyMedia, just the
 * interviews.
 */
export function articleFeed(
  articles: FeedArticle[],
  media: FeedMedia[],
  onlyMedia = false,
): FeedItem[] {
  const outletOf = new Map(
    media
      .filter((m) => m.article_slug)
      .map((m) => [m.article_slug as string, m.outlet]),
  );
  const own: FeedItem[] = articles
    .map((a) => ({
      key: a.slug,
      href: `/statii/${encodeURIComponent(a.slug)}`,
      external: false,
      title: a.title,
      excerpt: a.excerpt,
      cover: a.cover_image_url,
      date: a.published_at,
      outlet: outletOf.get(a.slug) ?? null,
    }))
    .filter((item) => !onlyMedia || item.outlet);
  const ownSlugs = new Set(articles.map((a) => a.slug));
  const outside: FeedItem[] = media
    .filter((m) => !m.article_slug || !ownSlugs.has(m.article_slug))
    .map((m) => ({
      key: `media-${m.slug}`,
      href: m.url,
      external: true,
      title: m.title,
      excerpt: m.summary,
      cover: m.cover_image_url,
      date: m.published_on ?? "",
      outlet: m.outlet,
    }));
  return [...own, ...outside].sort((a, b) => b.date.localeCompare(a.date));
}

/** Google Maps for the salon: the name with the address finds the salon's own place, not only the street. */
export function mapsHref(salon: { name?: string; address: string }): string {
  const query = [salon.name, salon.address].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Sent by the "Запази час" links when the booking page is already open, so the wizard starts again. */
export const NEW_BOOKING_EVENT = "sis:new-booking";
