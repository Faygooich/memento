import type { ExternalRating } from "./types.ts";

/** Шкалы, которые линейно приводятся к 100. */
export const COMPATIBLE_SCALES = [5, 10, 20, 100] as const;
/** Меньше рецензий — сводного балла нет. */
export const MIN_CRITIC_REVIEWS = 4;
/** Больше этого числа рецензий источник веса не набирает, чтобы один агрегатор не заглушал остальные. */
export const MAX_SOURCE_WEIGHT = 40;

type RatingLike = Pick<ExternalRating, "kind" | "score" | "scale_max" | "vote_count">;

/** Балл по шкале 0–100 или null, если шкала несовместима либо значение вне её. */
export function toHundred(score: number, scaleMax: number): number | null {
  if (!COMPATIBLE_SCALES.some((scale) => scale === scaleMax)) return null;
  if (!Number.isFinite(score) || score < 0 || score > scaleMax) return null;
  return (score / scaleMax) * 100;
}

export interface CriticsSummary {
  score: number;
  sources: number;
  reviews: number;
}

/**
 * Сводная оценка критиков. Учитываются только источники kind = critics с известным числом
 * рецензий. Вес — число рецензий, но не больше MAX_SOURCE_WEIGHT. Отсутствующие не считаются нулём.
 */
export function summarizeCritics(ratings: readonly RatingLike[]): CriticsSummary | null {
  let weighted = 0;
  let weights = 0;
  let reviews = 0;
  let sources = 0;
  for (const rating of ratings) {
    if (rating.kind !== "critics" || !rating.vote_count) continue;
    const value = toHundred(rating.score, rating.scale_max);
    if (value === null) continue;
    const weight = Math.min(rating.vote_count, MAX_SOURCE_WEIGHT);
    weighted += value * weight;
    weights += weight;
    reviews += rating.vote_count;
    sources += 1;
  }
  if (reviews < MIN_CRITIC_REVIEWS || weights === 0) return null;
  return { score: Math.round(weighted / weights), sources, reviews };
}
