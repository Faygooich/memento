import { describe, expect, it } from "vitest";
import { isPresetTaken, PRESETS } from "@/domain/presets";
import { smartRules, type SmartRules } from "@/domain/rules";

const preset = (name: string) => PRESETS.find((p) => p.name === name)!;

/** Подходит ли число под условия заготовки: границы проверяем без базы. */
const fits = (rules: SmartRules, value: number) =>
  rules.conditions.every((c) => {
    const limit = "value" in c ? Number(c.value) : NaN;
    return { gte: value >= limit, lte: value <= limit, lt: value < limit }[c.op as "gte" | "lte" | "lt"] ?? false;
  });
const matching = (field: string, value: number) =>
  PRESETS.filter((p) => p.rules.conditions[0]!.field === field && fits(p.rules, value)).map((p) => p.name);

describe("заготовки коллекций", () => {
  it("проходят проверку правил, названия не повторяются", () => {
    for (const p of PRESETS) expect(smartRules.safeParse(p.rules).success, p.name).toBe(true);
    expect(new Set(PRESETS.map((p) => p.name)).size).toBe(PRESETS.length);
  });

  it("не оставляют дыр и не пересекаются", () => {
    for (let year = 1900; year <= 2029; year++) expect(matching("release_year", year), `${year}`).toHaveLength(1);
    for (let r = 1; r <= 10; r += 0.5) expect(matching("personal_rating", r), `${r}`).toHaveLength(1);
    expect(matching("release_year", 1999)).toEqual(["20 век"]);
    expect(matching("release_year", 2000)).toEqual(["2000-е"]);
    expect(matching("personal_rating", 8.5)).toEqual(["Хорошее"]);
  });

  it("узнают уже созданную по названию или по условиям", () => {
    const decade = preset("2010-е");
    expect(isPresetTaken(decade, [])).toBe(false);
    expect(isPresetTaken(decade, [{ name: " 2010-Е ", rules: null }])).toBe(true);
    // Переименована, а база вернула ключи и условия в другом порядке.
    const rules = {
      conditions: [
        { value: 2019, op: "lte", field: "release_year" },
        { value: 2010, op: "gte", field: "release_year" },
      ],
      match: "all",
    } as SmartRules;
    expect(isPresetTaken(decade, [{ name: "Десятые", rules }])).toBe(true);
    expect(isPresetTaken(preset("2020-е"), [{ name: "Десятые", rules }])).toBe(false);
  });
});
