import { describe, expect, it } from "vitest";
import { parseSearchQuery, rankCandidates, titleSimilarity } from "@shared/matching.ts";
import type { Candidate } from "@shared/types.ts";

const now = new Date("2026-12-29T00:00:00Z");
let counter = 0;
const candidate = (patch: Partial<Candidate>): Candidate => ({
  provider: "tmdb",
  external_id: `movie/${++counter}`,
  media_type: "movie",
  title: "Дюна",
  original_title: "Dune",
  alt_titles: [],
  year: 2021,
  cover_url: null,
  description: null,
  creators: [],
  source_url: "https://example.com",
  note: null,
  ...patch,
});

describe("разбор запроса", () => {
  it("выделяет год в конце", () => {
    expect(parseSearchQuery("Дюна 2021", null, now)).toMatchObject({ title: "Дюна", year: 2021 });
    expect(parseSearchQuery("Дюна (1984)", null, now)).toMatchObject({ title: "Дюна", year: 1984 });
  });
  it("не принимает за год число, которое им быть не может", () => {
    expect(parseSearchQuery("1984", null, now)).toMatchObject({ title: "1984", year: null });
    expect(parseSearchQuery("Blade Runner 2049", null, now).year).toBeNull();
  });
});

describe("сходство названий", () => {
  it("точное, близкое и чужое", () => {
    expect(titleSimilarity("Унесенные призраками", "Унесённые призраками")).toBe(1);
    expect(titleSimilarity("Унесеные призраками", "Унесённые призраками")).toBeGreaterThan(0.85);
    expect(titleSimilarity("Дюна", "Берсерк")).toBeLessThan(0.3);
  });
});

describe("сопоставление", () => {
  const rank = (text: string, type: Candidate["media_type"] | null, ...lists: Candidate[][]) =>
    rankCandidates(parseSearchQuery(text, type, now), lists);

  it("год решает между экранизациями и объясняется", () => {
    const [first, second] = rank("Дюна 1984", null, [candidate({ year: 2021 }), candidate({ year: 1984 })]);
    expect(first).toMatchObject({ year: 1984, is_best: true });
    expect(first!.reasons).toContain("Совпадает год: 1984");
    expect(second!.reasons).toContain("Другой год: 2021");
  });
  it("не выбирает между книгой и фильмом, если тип не указан", () => {
    const result = rank("Дюна", null, [candidate({})], [candidate({ provider: "openlibrary", media_type: "book" })]);
    expect(result.some((r) => r.is_best)).toBe(false);
  });
  it("находит по альтернативному названию и говорит, по какому", () => {
    const [first] = rank("Ведьмак 3: Дикая Охота", "game", [
      candidate({
        media_type: "game",
        title: "The Witcher 3: Wild Hunt",
        original_title: null,
        alt_titles: ["Ведьмак 3: Дикая Охота"],
      }),
    ]);
    expect(first!.is_best).toBe(true);
    expect(first!.title).toBe("Ведьмак 3: Дикая Охота");
    expect(first!.reasons).toContain("В каталоге основное: «The Witcher 3: Wild Hunt»");
    const [latin] = rank("Wild Hunt 3", "game", [
      candidate({ media_type: "game", title: "The Witcher 3", original_title: null, alt_titles: ["Wild Hunt 3"] }),
    ]);
    expect(latin!.reasons[0]).toBe("Совпадает другое название: «Wild Hunt 3»");
  });
  it("учитывает автора в запросе", () => {
    const [first] = rank("Дюна Герберт", "book", [
      candidate({ media_type: "book", creators: ["Кевин Андерсон"] }),
      candidate({ media_type: "book", creators: ["Фрэнк Герберт"] }),
    ]);
    expect(first!.creators).toEqual(["Фрэнк Герберт"]);
    expect(first!.reasons).toContain("Совпадают название и автор");
  });
  it("число в названии не штрафуется как год", () => {
    const [first] = rank("Wonder Woman 1984", "movie", [
      candidate({ title: "Чудо-женщина: 1984", original_title: "Wonder Woman 1984", year: 2020 }),
    ]);
    expect(first!.is_best).toBe(true);
    expect(first!.reasons.join()).not.toContain("Другой год");
  });
  it("не объединяет ремейк с оригиналом", () => {
    expect(rank("Дюна", "movie", [candidate({ year: 2021 }), candidate({ year: 1984 })])).toHaveLength(2);
  });
  it("слабое совпадение не помечается вероятным", () => {
    expect(rank("Солярис", "movie", [candidate({})])[0]!.is_best).toBe(false);
  });
  it("предупреждает о другом типе", () => {
    expect(rank("Дюна", "book", [candidate({})])[0]!.reasons).toContain("В каталоге это фильм");
  });

  it("показывает русское название, если искали по нему и каталог его знает", () => {
    const manga = candidate({ title: "Berserk", original_title: "ベルセルク", alt_titles: ["Берсерк", "Kenpuu"] });
    const [first] = rank("берсерк", null, [manga]);
    expect(first).toMatchObject({ title: "Берсерк", alt_titles: ["Berserk", "Kenpuu"] });
    expect(rank("berserk", null, [manga])[0]!.title).toBe("Berserk");
  });
});
