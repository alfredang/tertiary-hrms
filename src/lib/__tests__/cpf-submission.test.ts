import { describe, it, expect } from "vitest";
import { describeClaudeAuthError, matchEmployee, normaliseName } from "@/lib/cpf-submission";

// Made-up people and NRICs (the check letters are not valid). Never use real ones: this repository is public.
const candidates = [
  { id: "e1", name: "BENJAMIN LIM KOK WAI", nric: "S0000001A" },
  { id: "e2", name: "LEE JUN HAO", nric: "T0000002B" },
  { id: "e3", name: "ROSALIND WEE CHOOK KHIM", nric: null },
  { id: "e4", name: "DEVARAJ PRIYANKA", nric: null },
  { id: "e5", name: "ANITA MEHRA", nric: "S0000005E" },
  { id: "e6", name: "ANG SEE TIONG", nric: null },
];

describe("normaliseName", () => {
  it("uppercases and strips punctuation", () => {
    expect(normaliseName("Sandra Tan  Mei-Lin")).toBe("SANDRA TAN MEI LIN");
  });
});

describe("matchEmployee", () => {
  it("matches on CPF account number (NRIC) first", () => {
    // Name differs from the HRMS record, but the NRIC is authoritative.
    const m = matchEmployee({ cpfAccountNo: "S0000001A", name: "LIM KOK WAI" }, candidates);
    expect(m.employeeId).toBe("e1");
    expect(m.method).toBe("nric");
  });

  it("matches on an exact normalised name when there is no NRIC", () => {
    const m = matchEmployee(
      { cpfAccountNo: "T0000004D", name: "Devaraj Priyanka" },
      candidates,
    );
    expect(m.employeeId).toBe("e4");
    expect(m.method).toBe("exact");
  });

  it("falls back to token overlap for CPF name variants", () => {
    // CPF prints "WEE CHOON KIM"; the HRMS record is "ROSALIND WEE CHOOK KHIM".
    const m = matchEmployee({ cpfAccountNo: "S0000003C", name: "WEE CHOON KIM" }, candidates);
    expect(m.employeeId).toBe("e3");
    expect(m.method).toBe("tokens");
  });

  it("returns no match rather than guessing on a single shared token", () => {
    const m = matchEmployee({ cpfAccountNo: "X0000000X", name: "TAN HOCK SENG" }, candidates);
    expect(m.employeeId).toBeNull();
    expect(m.ambiguous).toBe(false);
  });

  it("flags ambiguity instead of picking one of two equal candidates", () => {
    const dupes = [
      { id: "a", name: "LEE JUN HAO", nric: null },
      { id: "b", name: "LEE JUN HAO", nric: null },
    ];
    const m = matchEmployee({ cpfAccountNo: "T0000002B", name: "LEE JUN HAO" }, dupes);
    expect(m.employeeId).toBeNull();
    expect(m.ambiguous).toBe(true);
  });

  it("does not fuzzily merge two distinct short names", () => {
    // TAN vs TAM / ANG differ by one letter but are different families; short
    // tokens must match exactly, so this must not resolve to anyone.
    const m = matchEmployee({ cpfAccountNo: "Y1111111Y", name: "TAM SEE TIONG" }, [
      { id: "x", name: "ANG SEE TIONG", nric: null },
      { id: "y", name: "TAN SEE TIONG", nric: null },
    ]);
    expect(m.employeeId).toBeNull();
    expect(m.ambiguous).toBe(true);
  });

  it("prefers the exactly-matching candidate over a near one", () => {
    const m = matchEmployee({ cpfAccountNo: "Q0000000Q", name: "ANITA MEHRA" }, [
      { id: "near", name: "ANITA MEHRAA", nric: null },
      { id: "exact", name: "ANITA MEHRA", nric: null },
    ]);
    expect(m.employeeId).toBe("exact");
    expect(m.method).toBe("exact");
  });

  it("does not match an unrelated name", () => {
    const m = matchEmployee(
      { cpfAccountNo: "Z9999999Z", name: "NUR AISYAH RAHMAN" },
      candidates,
    );
    expect(m.employeeId).toBeNull();
  });
});

describe("describeClaudeAuthError", () => {
  it("flags an organization that has disabled subscription access (CLI wording)", () => {
    const msg = describeClaudeAuthError(
      "Claude Code returned an error result: Your organization has disabled Claude subscription access for Claude Code · Use an Anthropic API key instead, or ask your admin to enable access",
    );
    expect(msg).toMatch(/organization it was issued under has disabled subscription access/);
    expect(msg).not.toMatch(/expired/);
  });

  it("flags the same condition from the raw API 403 body", () => {
    const msg = describeClaudeAuthError(
      '{"type":"permission_error","message":"OAuth authentication is currently not allowed for this organization.","details":{"error_code":"oauth_not_allowed_for_organization"}}',
      403,
    );
    expect(msg).toMatch(/disabled subscription access/);
  });

  it("reports an expired or invalid token", () => {
    expect(describeClaudeAuthError("OAuth token has expired")).toMatch(/rejected or has expired/);
    expect(describeClaudeAuthError("", 401)).toMatch(/rejected or has expired/);
  });

  it("leaves non-auth failures alone", () => {
    expect(describeClaudeAuthError("Claude Code process exited with code 1")).toBeNull();
    expect(describeClaudeAuthError("Overloaded", 529)).toBeNull();
  });
});
