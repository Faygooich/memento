import { z } from "zod";

export const RATING_MIN = 1;
export const RATING_MAX = 10;
export const RATING_STEP = 0.5;

/** Личная оценка: от 1 до 10 с шагом 0,5 либо отсутствует. То же ограничение стоит в базе. */
export const personalRating = z.number().min(RATING_MIN).max(RATING_MAX).multipleOf(RATING_STEP).nullable();

export const RATING_VALUES = Array.from(
  { length: (RATING_MAX - RATING_MIN) / RATING_STEP + 1 },
  (_, i) => RATING_MIN + i * RATING_STEP,
);
