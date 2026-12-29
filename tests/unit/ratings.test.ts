import { describe, expect, it } from "vitest";
import { summarizeCritics, toHundred } from "@shared/ratings.ts";

const critics = (score: number, scale_max: number, vote_count: number | null) => ({
  kind: "critics" as const,
  score,
  scale_max,
  vote_count,
});

describe("шкалы оценок", () => {
  it("приводит к 100", () => {
    expect(toHundred(4, 5)).toBe(80);
    expect(toHundred(7.5, 10)).toBe(75);
    expect(toHundred(0, 100)).toBe(0);
  });
  it("отвергает несовместимые шкалы и значения вне шкалы", () => {
    expect(toHundred(3, 7)).toBeNull();
    expect(toHundred(11, 10)).toBeNull();
    expect(toHundred(NaN, 10)).toBeNull();
  });
});

describe("сводная оценка критиков", () => {
  it("взвешивает по числу рецензий с потолком", () => {
    // 80 × 40 (потолок вместо 400) и 60 × 10
    expect(summarizeCritics([critics(80, 100, 400), critics(6, 10, 10)])).toEqual({
      score: 76,
      sources: 2,
      reviews: 410,
    });
  });
  it("не смешивает критиков и зрителей", () => {
    expect(summarizeCritics([{ kind: "audience", score: 9, scale_max: 10, vote_count: 9999 }])).toBeNull();
  });
  it("не строит балл по недостаточным данным", () => {
    expect(summarizeCritics([])).toBeNull();
    expect(summarizeCritics([critics(95, 100, 3)])).toBeNull();
    expect(summarizeCritics([critics(95, 100, null)])).toBeNull();
  });
  it("не считает источник без числа рецензий нулём", () => {
    expect(summarizeCritics([critics(90, 100, 10), critics(10, 100, null)])?.score).toBe(90);
  });
});
