import { describe, expect, it } from "vitest";
import { buildGlucoseRows, buildWeightRows, guessColumns, parseDateTime, parseGlucoseContext, parseNumber } from "./csv";

describe("parseDateTime (Seoul wall clock)", () => {
  it("parses common formats", () => {
    expect(parseDateTime("2026-12-19 07:12")).toBe("2026-12-18T22:12:00.000Z");
    expect(parseDateTime("2026.12.19 07:12:30")).toBe("2026-12-18T22:12:30.000Z");
    expect(parseDateTime("2026/12/19")).toBe("2026-12-18T22:00:00.000Z"); // default 07:00
    expect(parseDateTime("2026. 12. 19. 오후 9:05")).toBe("2026-12-19T12:05:00.000Z");
    expect(parseDateTime("2026. 12. 19. 오전 12:30")).toBe("2026-12-18T15:30:00.000Z");
    expect(parseDateTime("2026-12-19T07:12:00+09:00")).toBe("2026-12-18T22:12:00.000Z");
    expect(parseDateTime("2026-12-19 01:00")).toBe("2026-12-18T16:00:00.000Z");
  });
  it("rejects junk", () => {
    expect(parseDateTime("")).toBeNull();
    expect(parseDateTime("어제")).toBeNull();
    expect(parseDateTime("2026-13-01")).toBeNull();
    expect(parseDateTime("2026-12-19 25:00")).toBeNull();
  });
});

describe("parsers", () => {
  it("parseNumber", () => {
    expect(parseNumber("88.4kg")).toBe(88.4);
    expect(parseNumber("88,4")).toBe(88.4);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber(undefined)).toBeNull();
  });
  it("parseGlucoseContext", () => {
    expect(parseGlucoseContext("공복")).toBe("fasting");
    expect(parseGlucoseContext("식후 2시간")).toBe("after_meal_2h");
    expect(parseGlucoseContext("뭔가")).toBe("other");
    expect(parseGlucoseContext("")).toBeNull();
  });
  it("guessColumns", () => {
    const g = guessColumns(["측정일시", "체중(kg)", "체지방률(%)", "골격근률(%)", "체수분(%)", "골질량(kg)"]);
    expect(g).toMatchObject({ date: "측정일시", weight: "체중(kg)", body_fat: "체지방률(%)", muscle: "골격근률(%)", water: "체수분(%)", bone: "골질량(kg)" });
  });
});

describe("buildWeightRows", () => {
  const cols = { date: "날짜", weight: "체중", body_fat: "체지방률", muscle: null, water: null, bone: null };
  it("builds rows, skips duplicates and reports errors", () => {
    const r = buildWeightRows(
      [
        { 날짜: "2026-12-19 06:50", 체중: "88.4", 체지방률: "31.2" },
        { 날짜: "2026-12-19 06:50", 체중: "88.4", 체지방률: "31.2" }, // dup within file
        { 날짜: "2026-12-18 06:40", 체중: "88.6", 체지방률: "" }, // dup of existing
        { 날짜: "2026-12-17 21:30", 체중: "89.5", 체지방률: "" },
        { 날짜: "nope", 체중: "88" },
        { 날짜: "2026-12-16", 체중: "500" },
      ],
      cols,
      { condition: "auto", existing: [{ measured_at: "2026-12-17T21:40:00Z", weight_kg: 88.6 }] },
    );
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ weight_kg: 88.4, body_fat_pct: 31.2, condition: "morning_fasting", source: "csv" });
    expect(r.rows[1].condition).toBe("evening");
    expect(r.duplicates).toBe(2);
    expect(r.errors.map((e) => e.line)).toEqual([6, 7]);
  });
});

describe("buildGlucoseRows", () => {
  it("uses the context column when present, else the default", () => {
    const r = buildGlucoseRows(
      [
        { when: "2026-12-19 07:00", mg: "84", ctx: "공복" },
        { when: "2026-12-19 14:00", mg: "142", ctx: "" },
      ],
      { date: "when", glucose: "mg", context: "ctx" },
      { context: "other", existing: [] },
    );
    expect(r.rows.map((x) => x.context)).toEqual(["fasting", "other"]);
  });
});
