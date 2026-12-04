import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { HERO_PHOTOS, INSTAGRAM_LOOKS, LOOKS, pickHeroPhoto, SERVICE_TILES, STRIP_PHOTOS } from "./photos";

describe("photos", () => {
  it("picks a hero photo from the list", () => {
    expect(pickHeroPhoto(() => 0)).toBe(HERO_PHOTOS[0]);
    expect(pickHeroPhoto(() => 0.9999)).toBe(HERO_PHOTOS.at(-1));
  });

  it("points only to files that exist, each with a description", () => {
    const all = [...HERO_PHOTOS, ...INSTAGRAM_LOOKS, ...LOOKS, ...SERVICE_TILES, ...STRIP_PHOTOS];
    for (const photo of all) {
      expect(photo.alt, photo.src).not.toBe("");
      expect(existsSync(join(__dirname, "../../public", photo.src)), photo.src).toBe(true);
    }
  });
});
