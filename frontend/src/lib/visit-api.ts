// The page a client opens by scanning the QR code from the salon's tablet.

import { request, type BookingItem, type BookingStatus } from "./api";
import { icsStamp } from "./format";

/** "mine": already in this client's profile; "other": in someone else's; "free": not attached to any account; "expired": too late to attach. */
export type VisitLink = "mine" | "other" | "free" | "expired";

export type Visit = {
  id: number;
  status: BookingStatus;
  start: string;
  end: string;
  items: BookingItem[];
  total_price: string;
  created_at: string;
  link: VisitLink;
  salon: { name: string; address: string; phone: string };
};

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "/api";
const SALON = "SIS Esthetics Hair";

export const visitApi = {
  get: (token: string) => request<Visit>(`/visit/${encodeURIComponent(token)}`),
  link: (token: string) => request<Visit>(`/visit/${encodeURIComponent(token)}/link`, { method: "POST", body: "{}" }),
};

/** The calendar file: Apple's Calendar (and most others) opens it straight from the link. */
export function visitIcsUrl(token: string) {
  return `${BASE}/visit/${encodeURIComponent(token)}/ics`;
}

/** Google Calendar's "add event" page, filled in with the visit. */
export function googleCalendarUrl(visit: Visit) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${SALON}: ${visit.items.map((i) => i.service_name).join(", ")}`,
    dates: `${icsStamp(visit.start)}/${icsStamp(visit.end)}`,
    details: visit.items.map((i) => `${i.service_name} – ${i.specialist_name}`).join("\n"),
    location: visit.salon.address || visit.salon.name || SALON,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
