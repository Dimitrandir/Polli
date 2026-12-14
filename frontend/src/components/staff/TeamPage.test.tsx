import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { TeamMember } from "@/lib/staff-api";

import { ProfileTab } from "./TeamPage";

const member: TeamMember = {
  id: 3,
  name: "Фани",
  title: "",
  bio: "",
  photo: null,
  color: "",
  order: 0,
  is_active: true,
  is_online_bookable: true,
  working_hours: [],
  login: null,
  is_me: true,
  can_edit: true,
};

describe("ProfileTab colour", () => {
  it("always shows the save button and marks a tapped swatch as chosen", async () => {
    const user = userEvent.setup();
    const run = vi.fn().mockResolvedValue(true);
    render(<ProfileTab member={member} busy={false} run={run} />);

    expect(screen.getByRole("button", { name: "Няма промени" })).toBeDisabled();
    expect(screen.getByText("Автоматичен цвят")).toBeInTheDocument();

    const swatch = screen.getByRole("button", { name: "Цвят #ab1fa8" });
    await user.click(swatch);
    expect(swatch).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Избран цвят")).toBeInTheDocument();
    expect(screen.getByText(/не е запазен/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Запази" }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("picks up a shade from the native picker even if it only reports on blur", () => {
    render(<ProfileTab member={member} busy={false} run={vi.fn()} />);
    const input = screen.getByLabelText("Друг цвят") as HTMLInputElement;
    input.value = "#123456";
    fireEvent.blur(input);
    expect(screen.getByRole("button", { name: "Запази" })).toBeEnabled();
  });
});
