import { describe, expect, it } from "vitest";
import { changeOperator, describeRules, newCondition, RULE_FIELDS, smartRules, type RuleField } from "@/domain/rules";
import { personalRating } from "@/domain/rating";

const valid = (condition: object) => smartRules.safeParse({ match: "all", conditions: [condition] }).success;

describe("правила умной коллекции", () => {
  it("проверяют тип значения и набор операторов", () => {
    expect(valid({ field: "personal_rating", op: "gte", value: 8 })).toBe(true);
    expect(valid({ field: "personal_rating", op: "gte", value: "8" })).toBe(false);
    expect(valid({ field: "personal_rating", op: "in", value: [8] })).toBe(false);
    expect(valid({ field: "status", op: "in", value: ["completed", "'; drop table works; --"] })).toBe(false);
    expect(valid({ field: "notes", op: "contains", value: "x" })).toBe(false);
    expect(valid({ field: "title", op: "contains", value: "  !" })).toBe(false);
    expect(valid({ field: "release_year", op: "is_empty" })).toBe(true);
  });

  it("не бывают пустыми или бесконечными", () => {
    expect(smartRules.safeParse({ match: "all", conditions: [] }).success).toBe(false);
    const many = Array.from({ length: 21 }, () => ({ field: "release_year", op: "is_empty" }));
    expect(smartRules.safeParse({ match: "any", conditions: many }).success).toBe(false);
  });

  it("каждый оператор конструктора понятен схеме, когда значение заполнено", () => {
    const samples: Record<RuleField, unknown> = {
      media_type: ["movie"],
      status: ["planned"],
      genre: ["драма"],
      personal_rating: 8,
      release_year: 2000,
      added_at: 7,
      title: "дюна",
    };
    for (const field of Object.keys(RULE_FIELDS) as RuleField[])
      for (const [op] of RULE_FIELDS[field].ops) {
        const changed = changeOperator({ ...newCondition(field), value: samples[field] as never }, op);
        expect(valid(changed), `${field} ${op}`).toBe(true);
      }
  });

  it("читаются обычным языком", () => {
    const text = describeRules(
      smartRules.parse({
        match: "any",
        conditions: [
          { field: "genre", op: "in", value: ["драма", "комедия"] },
          { field: "release_year", op: "lt", value: 2010 },
          { field: "added_at", op: "within_days", value: 21 },
        ],
      }),
    );
    expect(text).toBe("Жанр: драма, комедия или год выпуска меньше 2010 или добавлено за 21 день");
  });
});

describe("личная оценка", () => {
  it.each([
    [1, true],
    [7.5, true],
    [10, true],
    [null, true],
    [0.5, false],
    [10.5, false],
    [7.3, false],
    [Number.NaN, false],
    ["8", false],
  ])("%s → %s", (value, ok) => {
    expect(personalRating.safeParse(value).success).toBe(ok);
  });
});
