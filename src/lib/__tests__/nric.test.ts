import { describe, expect, it } from "vitest";
import { isMaskedNric, maskNric, nricFor } from "@/lib/nric";

// Only an admin sees a full NRIC (Alfred, 17 Dec 2026): S1234567D → S****567D.
describe("NRIC masking", () => {
  it("hides the first four digits after the letter", () => {
    expect(maskNric("S1234567D")).toBe("S****567D");
    expect(maskNric("T0123456A")).toBe("T****456A");
    expect(maskNric("G1234567X")).toBe("G****567X");
  });

  it("leaves nothing readable in an odd value and keeps blanks", () => {
    expect(maskNric("ABCDEFGH")).toBe("A****FGH");
    expect(maskNric("X")).toBe("*");
    expect(maskNric(null)).toBeNull();
    expect(maskNric(undefined)).toBeNull();
    expect(maskNric("")).toBeNull();
  });

  it("shows the full NRIC to an admin only", () => {
    expect(nricFor("ADMIN", "S1234567D")).toBe("S1234567D");
    for (const role of ["HR", "MANAGER", "STAFF", "INTERN", "ACCOUNTANT", undefined]) {
      expect(nricFor(role, "S1234567D")).toBe("S****567D");
    }
  });

  it("knows a masked value sent back by a form", () => {
    expect(isMaskedNric("S****567D")).toBe(true);
    expect(isMaskedNric("S1234567D")).toBe(false);
    expect(isMaskedNric(null)).toBe(false);
  });
});
