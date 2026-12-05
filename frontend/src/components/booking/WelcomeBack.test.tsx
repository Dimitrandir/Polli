import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { categories } from "@/test/fixtures";

import { BookingWizard } from "./BookingWizard";

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const session = {
  authenticated: true,
  google_client_id: "",
  user: { email: "petya@example.com", name: "Петя Петрова", first_name: "Петя", has_profile: true, unread_messages: 0 },
};

const lastVisit = {
  id: 5,
  status: "completed",
  start: "2026-10-12T07:00:00Z",
  end: "2026-10-12T08:30:00Z",
  note: "",
  total_price: "80.00",
  can_cancel: false,
  created_at: "2026-10-01T07:00:00Z",
  cancel_token: "",
  items: [
    {
      service: 1,
      service_name: "Боядисване на корени",
      specialist: 1,
      specialist_name: "Поли",
      start: "2026-10-12T07:00:00Z",
      end: "2026-10-12T08:30:00Z",
      price: "80.00",
    },
  ],
};

describe("WelcomeBack", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-05T10:00:00Z") });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("greets the client by name and books her last service again with the same specialist", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/auth/session") return json(session);
      if (url === "/api/me/bookings") return json([lastVisit]);
      throw new Error(`unexpected ${url}`);
    });

    render(<BookingWizard initialCategories={categories} />);

    expect(await screen.findByRole("heading", { name: "Здравей, Петя!" })).toBeInTheDocument();
    const again = screen.getByRole("button", { name: /Боядисване на корени.*Последно на 12 октомври при Поли/ });
    await user.click(again);

    expect(again).toHaveAttribute("aria-pressed", "true");
    // Poli is picked for the category, so her price is the one shown.
    expect(screen.getByRole("radio", { name: /Поли/ })).toBeChecked();
  });

  it("says nothing to a guest", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/auth/session") return json({ authenticated: false, user: null, google_client_id: "" });
      throw new Error(`unexpected ${url}`);
    });
    render(<BookingWizard initialCategories={categories} />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByText(/Здравей/)).not.toBeInTheDocument();
  });
});
