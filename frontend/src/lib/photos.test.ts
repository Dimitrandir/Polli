import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { INSTAGRAM_LOOKS, LOOKS, SERVICE_TILES, STRIP_PHOTOS } from "./photos";

describe("photos", () => {
  it("points only to files that exist, each with a description", () => {
    const all = [
      ...INSTAGRAM_LOOKS,
      ...LOOKS,
      ...SERVICE_TILES,
      ...STRIP_PHOTOS,
    ];
    for (const photo of all) {
      expect(photo.alt, photo.src).not.toBe("");
      expect(
        existsSync(join(__dirname, "../../public", photo.src)),
        photo.src,
      ).toBe(true);
    }
  });
});
