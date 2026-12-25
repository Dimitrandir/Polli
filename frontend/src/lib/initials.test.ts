import { describe, expect, it } from "vitest";

import { initials } from "./initials";

describe("initials", () => {
  it("takes the first two names and skips what is in brackets", () => {
    expect(initials("Павлинка Ботева")).toBe("ПБ");
    expect(initials("Павлинка (Поли) Ботева")).toBe("ПБ");
    expect(initials(" бела ")).toBe("Б");
  });
});
