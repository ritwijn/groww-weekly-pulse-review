import { describe, expect, it } from "vitest";
import { neutralizeFormula, parseCsv, toCsv } from "@/lib/csv";

describe("neutralizeFormula", () => {
  it.each(["=HYPERLINK(\"x\")", "+1", "-2", "@SUM(A1)"])("prefixes %s", (value) => {
    expect(neutralizeFormula(value)).toBe(`'${value}`);
  });
  it("leaves normal text alone", () => {
    expect(neutralizeFormula("Good app")).toBe("Good app");
  });
});

describe("toCsv / parseCsv", () => {
  it("round-trips quotes, commas and newlines", () => {
    const rows = [{ id: "1", text: 'He said "hi", then\nleft', rating: 3 }];
    const csv = toCsv(rows, ["id", "text", "rating"]);
    expect(parseCsv<{ id: string; text: string; rating: string }>(csv)).toEqual([
      { id: "1", text: 'He said "hi", then\nleft', rating: "3" },
    ]);
  });

  it("writes dates as ISO strings and nulls as empty", () => {
    const csv = toCsv([{ d: new Date("2026-11-01T00:00:00Z"), v: null }], ["d", "v"]);
    expect(csv.split("\r\n")[1]).toBe("2026-11-01T00:00:00.000Z,");
  });

  it("ends with exactly one line break, with or without rows", () => {
    expect(toCsv([], ["a", "b"])).toBe("a,b\r\n");
    expect(toCsv([{ a: 1, b: 2 }], ["a", "b"])).toBe("a,b\r\n1,2\r\n");
  });

  it("neutralizes formula-looking cells", () => {
    const csv = toCsv([{ text: "=cmd()" }], ["text"]);
    expect(csv).toContain("'=cmd()");
  });
});
