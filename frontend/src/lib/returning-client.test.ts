import { describe, expect, it } from "vitest";

import { categories } from "@/test/fixtures";

import type { Booking, BookingStatus } from "./api";
import { nextVisit, recentServices } from "./returning-client";

function visit(
  id: number,
  start: string,
  items: [number, number][],
  status: BookingStatus = "completed",
): Booking {
  return {
    id,
    status,
    start,
    end: start,
    note: "",
    total_price: "0",
    can_cancel: false,
    created_at: start,
    cancel_token: "",
    items: items.map(([service, specialist]) => ({
      service,
      service_name: "",
      specialist,
      specialist_name: "",
      start,
      end: start,
      price: "0",
    })),
  };
}

const now = new Date("2026-12-05T12:00:00Z");

describe("recentServices", () => {
  it("lists the last services once each, newest first, with who did them", () => {
    const bookings = [
      visit(1, "2026-09-01T09:00:00Z", [[1, 2]]),
      visit(2, "2026-11-20T09:00:00Z", [
        [1, 1],
        [2, 3],
      ]),
    ];
    const recent = recentServices(bookings, categories, now);
    expect(
      recent.map((r) => [r.service.id, r.lastVisit, r.specialist?.name]),
    ).toEqual([
      [1, "2026-11-20T09:00:00Z", "Поли"],
      [2, "2026-11-20T09:00:00Z", "Надя"],
    ]);
  });

  it("skips cancelled and future visits and services no longer booked online", () => {
    const bookings = [
      visit(1, "2026-11-01T09:00:00Z", [[1, 1]], "cancelled"),
      visit(2, "2026-12-10T09:00:00Z", [[2, 3]], "confirmed"),
      visit(3, "2026-10-01T09:00:00Z", [[99, 1]]),
    ];
    expect(recentServices(bookings, categories, now)).toEqual([]);
  });

  it("drops a specialist who no longer offers the service", () => {
    const [recent] = recentServices(
      [visit(1, "2026-11-01T09:00:00Z", [[1, 7]])],
      categories,
      now,
    );
    expect(recent.specialist).toBeNull();
  });
});

describe("nextVisit", () => {
  it("is the earliest confirmed visit still ahead", () => {
    const bookings = [
      visit(1, "2026-12-20T09:00:00Z", [[1, 1]], "confirmed"),
      visit(2, "2026-12-08T09:00:00Z", [[1, 1]], "cancelled"),
      visit(3, "2026-12-12T09:00:00Z", [[1, 1]], "confirmed"),
    ];
    expect(nextVisit(bookings, now)?.id).toBe(3);
    expect(nextVisit([], now)).toBeNull();
  });
});
