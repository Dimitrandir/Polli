import { describe, expect, it } from "vitest";

import { FOREIGN_PHONE, INVALID_PHONE, phoneProblem } from "./phone";

describe("phoneProblem", () => {
  it("accepts Bulgarian numbers in the usual spellings", () => {
    for (const raw of [
      "0888 123 456",
      "0888-123-456",
      "(0888) 123 456",
      "+359 888 123 456",
      "00359888123456",
      "359888123456",
      "02 123 4567",
      "032 123 456",
      "0700 12 345",
    ]) {
      expect(phoneProblem(raw), raw).toBeNull();
    }
  });

  it("catches a mobile with a digit too many or too few", () => {
    for (const raw of [
      "0888 123 4567",
      "0888 12345",
      "+359 888 1234567",
      "+359 88 123 456",
    ]) {
      expect(phoneProblem(raw), raw).toBe(INVALID_PHONE);
    }
  });

  it("refuses garbage and a missing leading zero", () => {
    for (const raw of ["", "abc", "0888 12 34 5a", "888123456", "02 123 456"]) {
      expect(phoneProblem(raw), raw).toBe(INVALID_PHONE);
    }
  });

  it("refuses foreign numbers", () => {
    for (const raw of ["+44 20 7946 0958", "0049 151 2345 6789"]) {
      expect(phoneProblem(raw), raw).toBe(FOREIGN_PHONE);
    }
  });
});
