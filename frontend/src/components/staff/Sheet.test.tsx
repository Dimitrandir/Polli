import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Sheet } from "./Sheet";

const outside = () => screen.getAllByRole("button", { name: "Затвори" })[0];

describe("Sheet", () => {
  it("closes at once when nothing is typed", async () => {
    const onClose = vi.fn();
    render(<Sheet title="Нов час" onClose={onClose}>…</Sheet>);
    await userEvent.click(outside());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("asks before throwing away what is typed", async () => {
    const onClose = vi.fn();
    render(<Sheet title="Нов час" unsaved onClose={onClose} footer="Запази">…</Sheet>);
    await userEvent.click(outside());
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Продължи писането" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("Запази")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Затвори без запис" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
