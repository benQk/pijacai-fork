// — oblikovanje datumov v časovnem pasu Europe/Ljubljana.
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/dates";

describe("formatDateTime", () => {
  it("prikaže datum in uro v pasu Europe/Ljubljana", () => {
    expect(formatDateTime("2026-01-01T23:30:00Z")).toBe("02. 01. 2026, 00:30");
  });

  it("upošteva poletni čas", () => {
    expect(formatDateTime("2026-07-01T22:30:00Z")).toBe("02. 07. 2026, 00:30");
  });

  it("neveljaven datum vrne nespremenjen", () => {
    expect(formatDateTime("ni-datum")).toBe("ni-datum");
  });
});
