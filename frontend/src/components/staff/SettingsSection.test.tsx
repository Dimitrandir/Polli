import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SettingsSection } from "./SettingsSection";

describe("SettingsSection", () => {
  it("starts closed and opens and closes on a tap of its title", async () => {
    const user = userEvent.setup();
    render(
      <SettingsSection title="Онлайн записване">
        <p>Съдържание</p>
      </SettingsSection>,
    );
    const title = screen.getByRole("button", { name: "Онлайн записване" });
    expect(title).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Съдържание")).not.toBeInTheDocument();

    await user.click(title);
    expect(title).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Съдържание")).toBeInTheDocument();

    await user.click(title);
    expect(title).toHaveAttribute("aria-expanded", "false");
  });
});
