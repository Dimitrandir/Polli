// Typed client for the Django booking API (see the backend README).

export type SpecialistOffer = {
  id: number;
  name: string;
  price: string;
  duration_minutes: number;
};

export type Service = {
  id: number;
  name: string;
  /** Variant of the service, e.g. "на дълга коса"; "" when it has none. */
  option: string;
  description: string;
  price: string;
  duration_minutes: number;
  is_online_bookable: boolean;
  group: number;
  category: string;
  specialists: SpecialistOffer[];
};

export type ServiceGroup = {
  id: number;
  name: string;
  description: string;
  services: Service[];
};
export type Category = {
  id: number;
  name: string;
  slug: string;
  groups: ServiceGroup[];
};

export type ItemRequest = { service: number; specialist: number | null };

export type PlannedItem = {
  service: number;
  service_name: string;
  specialist: number;
  specialist_name: string;
  start: string;
  end: string;
  price: string;
};

export type Slot = {
  start: string;
  end: string;
  total_price: string;
  items: PlannedItem[];
};
export type AvailabilityDay = {
  date: string;
  slots: Slot[];
  /** The salon's text when this day cannot be booked online (only by phone); null otherwise. */
  blocked?: string | null;
};
export type Availability = {
  timezone: string;
  /** The salon's phone, for the call button on a day closed for online booking. */
  phone?: string;
  days: AvailabilityDay[];
};

export type BookingItem = {
  service: number;
  service_name: string;
  specialist: number;
  specialist_name: string;
  start: string;
  end: string;
  price: string;
};

export type BookingStatus = "confirmed" | "completed" | "no_show" | "cancelled";

export type Booking = {
  id: number;
  status: BookingStatus;
  start: string;
  end: string;
  note: string;
  items: BookingItem[];
  total_price: string;
  can_cancel: boolean;
  /** Set when the salon moved the visit: the time the client knew before, and whether they have seen the change. */
  moved?: { from: string; at: string; seen: boolean } | null;
  created_at: string;
  cancel_token: string;
};

export type ClientDetails = {
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
};

export type NewBooking = {
  start: string;
  parallel: boolean;
  items: ItemRequest[];
  note: string;
  client: ClientDetails;
  consent: boolean;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "/api";
const FALLBACK = "Нещо се обърка. Моля, опитайте отново след малко.";

/** Django's own English security messages, said in Bulgarian. */
function readableDetail(detail: string): string {
  const origin = detail.match(/Origin checking failed - (\S+) does not match/);
  if (origin) {
    return `Сървърът не приема заявки от адрес ${origin[1]}. Добавете го в DJANGO_CSRF_TRUSTED_ORIGINS и рестартирайте сървъра.`;
  }
  if (detail.startsWith("CSRF Failed"))
    return "Сесията изтече. Презаредете страницата и опитайте отново.";
  return detail;
}

/** Turn a DRF error body into one readable Bulgarian sentence. */
function messageFrom(body: unknown): string {
  if (!body || typeof body !== "object") return FALLBACK;
  const record = body as Record<string, unknown>;
  if (typeof record.detail === "string") return readableDetail(record.detail);
  for (const value of Object.values(record)) {
    if (Array.isArray(value) && typeof value[0] === "string") return value[0];
    if (value && typeof value === "object") {
      const nested = messageFrom(value);
      if (nested !== FALLBACK) return nested;
    }
  }
  return FALLBACK;
}

/** Django's CSRF cookie. It exists when someone (e.g. salon staff) is logged in to the admin in this browser. */
export function csrfToken(
  cookie: string = typeof document === "undefined" ? "" : document.cookie,
): string | null {
  const match = cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = init?.method && init.method !== "GET" ? csrfToken() : null;
  // A file upload (FormData) sets its own multipart Content-Type.
  const upload =
    typeof FormData !== "undefined" && init?.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(upload ? {} : { "Content-Type": "application/json" }),
        Accept: "application/json",
        ...(token ? { "X-CSRFToken": token } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Няма връзка със сървъра. Проверете интернет връзката си.",
      0,
    );
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      messageFrom(body),
      response.status,
      (body ?? {}) as Record<string, unknown>,
    );
  }
  return body as T;
}

export const api = {
  categories: () => request<Category[]>("/categories"),
  availability: (payload: {
    date: string;
    days: number;
    parallel: boolean;
    items: ItemRequest[];
  }) =>
    request<Availability>("/availability", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createBooking: (payload: NewBooking) =>
    request<Booking>("/bookings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  booking: (token: string) =>
    request<Booking>(`/bookings/${encodeURIComponent(token)}`),
  cancelBooking: (token: string, reason = "") =>
    request<Booking>(`/bookings/${encodeURIComponent(token)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
};
