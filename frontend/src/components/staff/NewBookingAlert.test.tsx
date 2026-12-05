import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NEW_BOOKINGS_REFRESH_MS, NewBookingAlert } from "./NewBookingAlert";

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const booking = {
  id: 7,
  client: "Мария Иванова",
  date: "2026-12-12",
  start: "2026-12-12T10:00:00+02:00",
  summary: "сб 12.12 в 10:00 · Боядисване · Поли Ботева",
  created_at: "2026-12-05T18:00:00+02:00",
};

describe("NewBookingAlert", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("first only remembers the time, then shows a new online booking until tapped", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const seen: string[] = [];
    fetchMock.mockImplementation((url: string) => {
      seen.push(url);
      if (url === "/api/staff/new-bookings")
        return json({ now: "2026-12-05T18:00:00+02:00", bookings: [] });
      return json({ now: "2026-12-05T18:00:30+02:00", bookings: [booking] });
    });
    const onShow = vi.fn();
    const onNew = vi.fn();
    render(<NewBookingAlert onShow={onShow} onNew={onNew} />);

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(window.localStorage.getItem("staff.newBookingsSince")).toBe(
      "2026-12-05T18:00:00+02:00",
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NEW_BOOKINGS_REFRESH_MS);
    });
    expect(seen[1]).toBe(
      `/api/staff/new-bookings?since=${encodeURIComponent("2026-12-05T18:00:00+02:00")}`,
    );
    expect(await screen.findByText("Мария Иванова")).toBeInTheDocument();
    expect(screen.getByText(/Боядисване/)).toBeInTheDocument();
    expect(onNew).toHaveBeenCalled();

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(
      screen.getByRole("button", { name: "Покажи в календара" }),
    );
    expect(onShow).toHaveBeenCalledWith("2026-12-12");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
