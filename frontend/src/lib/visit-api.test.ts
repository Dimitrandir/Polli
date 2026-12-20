import { describe, expect, it } from "vitest";

import { googleCalendarUrl, visitIcsUrl, type Visit } from "./visit-api";

const visit: Visit = {
  id: 7,
  status: "confirmed",
  start: "2026-12-21T10:00:00+02:00",
  end: "2026-12-21T11:30:00+02:00",
  items: [
    {
      service: 1,
      service_name: "Боядисване",
      specialist: 2,
      specialist_name: "Поли",
      start: "2026-12-21T10:00:00+02:00",
      end: "2026-12-21T11:30:00+02:00",
      price: "80.00",
    },
  ],
  total_price: "80.00",
  created_at: "2026-12-20T09:00:00+02:00",
  link: "free",
  salon: { name: "SIS Esthetics Hair", address: "ул. Примерна 1, София", phone: "" },
};

describe("visit calendar links", () => {
  it("fills in Google Calendar with the visit in UTC", () => {
    const url = new URL(googleCalendarUrl(visit));
    expect(url.hostname).toBe("calendar.google.com");
    expect(url.searchParams.get("dates")).toBe("20261221T080000Z/20261221T093000Z");
    expect(url.searchParams.get("text")).toContain("Боядисване");
    expect(url.searchParams.get("location")).toBe("ул. Примерна 1, София");
  });

  it("points the calendar file at the API", () => {
    expect(visitIcsUrl("a:b")).toBe("/api/visit/a%3Ab/ics");
  });
});
