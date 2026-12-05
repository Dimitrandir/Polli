// A logged-in client's own history, for the personal greeting on the booking page.

import type { Booking, Category, Service } from "./api";

export type RecentService = {
  service: Service;
  /** Start of the last visit with this service. */
  lastVisit: string;
  /** Who did it last time, when they still offer the service online; null otherwise. */
  specialist: { id: number; name: string } | null;
};

const VISITED = new Set(["confirmed", "completed"]);

/**
 * The services of the client's last visits, newest first and each only once, that can still be booked online.
 * Bookings are the client's own (/me/bookings), in any order.
 */
export function recentServices(
  bookings: Booking[],
  categories: Category[],
  now: Date = new Date(),
  limit = 3,
): RecentService[] {
  const bookable = new Map<number, Service>();
  for (const c of categories)
    for (const g of c.groups)
      for (const s of g.services)
        if (s.is_online_bookable && s.specialists.length) bookable.set(s.id, s);

  const past = bookings
    .filter((b) => VISITED.has(b.status) && new Date(b.start) < now)
    .sort((a, b) => b.start.localeCompare(a.start));

  const result: RecentService[] = [];
  const seen = new Set<number>();
  for (const booking of past) {
    for (const item of booking.items) {
      const service = bookable.get(item.service);
      if (!service || seen.has(service.id)) continue;
      seen.add(service.id);
      const offer = service.specialists.find((o) => o.id === item.specialist);
      result.push({
        service,
        lastVisit: item.start,
        specialist: offer ? { id: offer.id, name: offer.name } : null,
      });
      if (result.length >= limit) return result;
    }
  }
  return result;
}

/** The client's next visit that is still on, if any. */
export function nextVisit(
  bookings: Booking[],
  now: Date = new Date(),
): Booking | null {
  const upcoming = bookings
    .filter((b) => b.status === "confirmed" && new Date(b.start) > now)
    .sort((a, b) => a.start.localeCompare(b.start));
  return upcoming[0] ?? null;
}
