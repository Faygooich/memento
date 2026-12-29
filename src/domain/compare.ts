import { summarizeCritics, toHundred } from "@shared/ratings.ts";
import { nameOf, type Color, type FriendMark } from "./people.ts";
import type { WorkRating } from "./schemas.ts";

/** Строка сравнения. Всё приведено к шкале до 10 с одним знаком: в ней ставят свои оценки люди. */
export interface Opinion {
  key: string;
  label: string;
  value: number;
  /** undefined — это сайт, null — человек без выбранного цвета. */
  color?: Color | null;
}

const tenth = (value: number) => Math.round(value * 10) / 10;
/** Балл сайта по шкале до 10 или null, если шкалу к ней не привести. */
export function ofTen(score: number, scaleMax: number): number | null {
  const value = toHundred(score, scaleMax);
  return value === null ? null : tenth(value / 10);
}
const mean = (values: number[]) => tenth(values.reduce((sum, v) => sum + v, 0) / values.length);

/** Сводный балл критиков по шкале до 10 или null, если данных мало. */
function criticsOfTen(ratings: Parameters<typeof summarizeCritics>[0]): number | null {
  const summary = summarizeCritics(ratings);
  return summary && summary.score / 10;
}

export interface Comparison {
  rows: Opinion[];
  people: number | null;
  sites: number | null;
}

/** Свои, дружеские и сайтовые оценки одного произведения, от высокой к низкой. */
export function compareOpinions(
  mine: { rating: number | null; color: Color | null },
  friends: readonly FriendMark[],
  ratings: readonly WorkRating[],
): Comparison {
  const people: Opinion[] = [];
  if (mine.rating !== null) people.push({ key: "me", label: "Вы", value: mine.rating, color: mine.color });
  for (const f of friends)
    if (f.rating !== null) people.push({ key: f.user_id, label: nameOf(f), value: f.rating, color: f.color });

  const sites: Opinion[] = [];
  const critics = criticsOfTen(ratings);
  if (critics !== null) sites.push({ key: "critics", label: "Критики", value: critics });
  for (const r of ratings) {
    const value = r.kind === "audience" ? ofTen(r.score, r.scale_max) : null;
    if (value !== null) sites.push({ key: r.id, label: r.source_name, value });
  }
  return {
    // Сортировка устойчивая: при равенстве люди выше сайтов, а вы — выше друзей.
    rows: [...people, ...sites].sort((a, b) => b.value - a.value),
    people: people.length ? mean(people.map((o) => o.value)) : null,
    sites: sites.length ? mean(sites.map((o) => o.value)) : null,
  };
}
