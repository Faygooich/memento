import { describe, expect, it } from "vitest";
import { changedFields, emptyForm, parseWorkForm } from "@/domain/work-form";
import { addedByMonth, addedByYear } from "@/domain/stats";
import { safeNext } from "@/domain/navigation";

const form = (patch = {}) => ({ ...emptyForm("movie", "Дюна"), ...patch });
const data = (patch = {}) => {
  const result = parseWorkForm(form(patch));
  if ("errors" in result) throw new Error(JSON.stringify(result.errors));
  return result.data;
};
const errors = (patch: object) => {
  const result = parseWorkForm(form(patch));
  return "errors" in result ? Object.keys(result.errors) : [];
};

describe("форма произведения", () => {
  it("пустые поля — это «нет данных», а не пустые строки", () => {
    expect(data()).toMatchObject({
      original_title: null,
      description: null,
      release_year: null,
      release_date: null,
      cover_url: null,
    });
  });
  it("называет поле с ошибкой", () => {
    expect(errors({ display_title: "  " })).toEqual(["display_title"]);
    expect(errors({ release_year: "двадцатый" })).toEqual(["release_year"]);
    expect(errors({ cover_url: "javascript:alert(1)" })).toEqual(["cover_url"]);
    expect(errors({ cover_url: "http://example.com/a.jpg" })).toEqual(["cover_url"]);
  });
  it("альтернативные названия: по строке, без повторов и пустых", () => {
    expect(data({ alt_titles: "Dune\n\n Dune \nArrakis" }).alt_titles).toEqual(["Dune", "Arrakis"]);
  });
  it("точная дата главнее года", () => {
    expect(data({ release_date: "2021-09-15", release_year: "1984" }).release_year).toBe(2021);
  });
  it("защищает от обновления только исправленные поля", () => {
    const before = form({ genres: ["драма"], release_year: "2021" });
    expect(changedFields(before, data({ genres: ["драма"], release_year: "2021" }))).toEqual({});
    expect(changedFields(before, data({ genres: ["драма"], release_year: "2020" }))).toEqual({ release_year: 2020 });
  });
});

describe("ось времени в статистике", () => {
  it("12 месяцев подряд, пустые — нули, через границу года", () => {
    const months = addedByMonth({ "2026-02": 3, "2024-01": 9 }, new Date(2026, 2, 31));
    expect(months).toHaveLength(12);
    expect(months[0]!.key).toBe("2025-04");
    expect(months.map((m) => m.value).reduce((a, b) => a + b)).toBe(3);
  });
  it("годы без пропусков", () => {
    expect(addedByYear({ "2023-05": 1, "2023-06": 1, "2025-01": 4 }).map((y) => [y.label, y.value])).toEqual([
      ["2023", 2],
      ["2024", 0],
      ["2025", 4],
    ]);
    expect(addedByYear({})).toEqual([]);
  });
});

describe("возврат после входа", () => {
  it.each([
    ["/work/1?x=2", "/work/1?x=2"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["https://evil.example", "/"],
    ["javascript:alert(1)", "/"],
    [null, "/"],
  ])("%s → %s", (next, expected) => {
    expect(safeNext(next)).toBe(expected);
  });
});
