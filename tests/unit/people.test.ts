import { describe, expect, it } from "vitest";
import { compareOpinions } from "@/domain/compare";
import { nextQuery } from "@/domain/navigation";
import { COLORS, freeColor, takenColors, type FriendMark } from "@/domain/people";
import type { WorkRating } from "@/domain/schemas";

const friend = (name: string, rating: number | null): FriendMark => ({
  user_id: name,
  name,
  color: "sea",
  is_me: false,
  status: "completed",
  rating,
});
const site = (over: Partial<WorkRating>) =>
  ({
    id: "r",
    source_name: "TMDB",
    kind: "audience",
    score: 7.84,
    scale_max: 10,
    vote_count: 900,
    ...over,
  }) as WorkRating;

describe("сравнение оценок", () => {
  it("приводит людей и сайты к одной шкале и ставит высокие первыми", () => {
    const { rows, people, sites } = compareOpinions(
      { rating: 9, color: "rose" },
      [friend("Аня", 6.5), friend("Борис", null)],
      [site({}), site({ id: "c", source_name: "IGDB", kind: "critics", score: 84, scale_max: 100, vote_count: 30 })],
    );
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Вы", 9],
      ["Критики", 8.4],
      ["TMDB", 7.8],
      ["Аня", 6.5],
    ]);
    expect(rows.map((r) => r.color)).toEqual(["rose", undefined, undefined, "sea"]);
    expect(people).toBe(7.8);
    expect(sites).toBe(8.1);
  });

  it("без оценок не выдумывает среднее, а при равенстве вы первые", () => {
    expect(compareOpinions({ rating: null, color: null }, [friend("Аня", null)], [])).toEqual({
      rows: [],
      people: null,
      sites: null,
    });
    const tie = compareOpinions({ rating: 8, color: null }, [friend("Аня", 8)], [site({ score: 8 })]);
    expect(tie.rows.map((r) => r.label)).toEqual(["Вы", "Аня", "TMDB"]);
  });
});

describe("цвета друзей", () => {
  const member = (color: (typeof COLORS)[number], is_me = false) => ({ user_id: color, name: color, color, is_me });
  it("свой цвет не считается занятым", () => {
    const taken = takenColors([member("rose", true), member("sea")]);
    expect([...taken.keys()]).toEqual(["sea"]);
  });
  it("предлагает свободный и обходит все по одному разу", () => {
    const taken = new Map<(typeof COLORS)[number], string>();
    while (taken.size < COLORS.length) taken.set(freeColor(taken), "Аня");
    expect([...taken.keys()].slice(0, 3)).toEqual(["poppy", "pine", "violet"]);
  });
});

it("ссылка между входом и регистрацией не теряет приглашение и не уводит с сайта", () => {
  expect(nextQuery("/join/abc")).toBe("?next=%2Fjoin%2Fabc");
  expect(nextQuery("https://evil.example")).toBe("");
  expect(nextQuery(null)).toBe("");
});
