import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Booking } from "@/lib/api";

import { BookingCard } from "./BookingCard";

const future = new Date(Date.now() + 7 * 24 * 3600 * 1000);
const at = (hours: number) =>
  new Date(future.getTime() + hours * 3600 * 1000).toISOString();

const visit: Booking = {
  id: 7,
  status: "confirmed",
  start: at(3),
  end: at(4),
  note: "",
  total_price: "30.00",
  can_cancel: true,
  created_at: at(-100),
  cancel_token: "t",
  moved: null,
  items: [
    {
      service: 1,
      service_name: "Подстригване",
      specialist: 1,
      specialist_name: "Поли",
      start: at(3),
      end: at(4),
      price: "30.00",
    },
  ],
};

describe("BookingCard", () => {
  it("shows nothing extra for a visit nobody moved", () => {
    render(<BookingCard booking={visit} />);
    expect(screen.queryByText("Салонът премести този час")).toBeNull();
    expect(screen.getByText("Потвърдена")).toBeInTheDocument();
  });

  it("shows the old time and a Разбрах button for an unseen move", async () => {
    const onSeen = vi.fn();
    render(
      <BookingCard
        booking={{ ...visit, moved: { from: at(0), at: at(-1), seen: false } }}
        onMoveSeen={onSeen}
      />,
    );
    expect(screen.getByText("Салонът премести този час")).toBeInTheDocument();
    expect(screen.getByText("Преместен")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Разбрах" }));
    expect(onSeen).toHaveBeenCalledOnce();
  });

  it("keeps a quiet line once the client has seen the move", () => {
    render(
      <BookingCard
        booking={{ ...visit, moved: { from: at(0), at: at(-1), seen: true } }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Разбрах" })).toBeNull();
    expect(screen.getByText(/Преместен от салона/)).toBeInTheDocument();
  });
});
