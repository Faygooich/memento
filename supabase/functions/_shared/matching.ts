import type { Candidate, MediaType, RankedCandidate, SearchQuery } from "./types.ts";
import { normalizeTitle } from "./text.ts";

const TYPE_LABELS: Record<MediaType, string> = {
  movie: "фильм",
  series: "сериал",
  anime: "аниме",
  cartoon: "мультфильм",
  animated_series: "мультсериал",
  game: "видеоигра",
  book: "книга",
  manga: "манга",
};

const BEST_MIN_SCORE = 0.8;
const BEST_MIN_GAP = 0.04;

/** «Дюна 2021» → название и год. «1984» и «Blade Runner 2049» годом не считаются. */
export function parseSearchQuery(text: string, mediaType: MediaType | null, now = new Date()): SearchQuery {
  const clean = text.replace(/\s+/g, " ").trim();
  const match = /^(.*\S)[\s,]+\(?(\d{4})\)?$/.exec(clean);
  if (match) {
    const year = Number(match[2]);
    if (year >= 1870 && year <= now.getUTCFullYear() + 3) {
      return { text: clean, title: match[1]!.replace(/[\s,(]+$/, ""), year, media_type: mediaType };
    }
  }
  return { text: clean, title: clean, year: null, media_type: mediaType };
}

function bigrams(value: string): Map<string, number> {
  const result = new Map<string, number>();
  const padded = ` ${value} `;
  for (let i = 0; i < padded.length - 1; i++) {
    const gram = padded.slice(i, i + 2);
    result.set(gram, (result.get(gram) ?? 0) + 1);
  }
  return result;
}

/** Сходство названий 0..1: коэффициент Дайса по биграммам нормализованных строк. */
export function titleSimilarity(a: string, b: string): number {
  const left = normalizeTitle(a);
  const right = normalizeTitle(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const x = bigrams(left);
  const y = bigrams(right);
  let common = 0;
  let total = 0;
  for (const [gram, count] of x) {
    common += Math.min(count, y.get(gram) ?? 0);
    total += count;
  }
  for (const count of y.values()) total += count;
  // Одинаковые биграммы в другом порядке не должны давать полного совпадения.
  return Math.min((2 * common) / total, 0.97);
}

interface TitleMatch {
  value: number;
  title: string;
  kind: "title" | "original" | "alternative" | "creator";
  /** Совпал весь введённый текст, включая число в конце. */
  fullText: boolean;
}

function bestTitleMatch(query: SearchQuery, candidate: Candidate): TitleMatch {
  const names: { title: string; kind: TitleMatch["kind"] }[] = [{ title: candidate.title, kind: "title" }];
  if (candidate.original_title) names.push({ title: candidate.original_title, kind: "original" });
  for (const title of candidate.alt_titles) names.push({ title, kind: "alternative" });
  // Запрос вида «Дюна Герберт».
  for (const creator of candidate.creators.slice(0, 3)) {
    for (const part of new Set([creator, creator.split(" ").at(-1)!])) {
      names.push(
        { title: `${candidate.title} ${part}`, kind: "creator" },
        { title: `${part} ${candidate.title}`, kind: "creator" },
      );
    }
  }
  let best: TitleMatch = { value: 0, title: candidate.title, kind: "title", fullText: false };
  for (const { title, kind } of names) {
    for (const [text, fullText] of [
      [query.text, true],
      [query.title, query.year === null],
    ] as const) {
      const value = titleSimilarity(text, title);
      if (value > best.value) best = { value, title, kind, fullText };
    }
  }
  return best;
}

function scoreCandidate(query: SearchQuery, candidate: Candidate, rank: number): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const match = bestTitleMatch(query, candidate);
  let score = match.value * 0.9;

  if (match.value === 1) {
    if (match.kind === "title") reasons.push("Название совпадает");
    else if (match.kind === "original") reasons.push("Совпадает оригинальное название");
    else if (match.kind === "alternative") reasons.push(`Совпадает другое название: «${match.title}»`);
    else reasons.push("Совпадают название и автор");
  } else if (match.value >= 0.7) {
    reasons.push("Похожее название");
  }

  // Год учитываем, только если число в запросе не оказалось частью названия.
  if (query.year !== null && !match.fullText) {
    if (candidate.year === query.year) {
      score += 0.08;
      reasons.push(`Совпадает год: ${query.year}`);
    } else if (candidate.year === null) {
      score -= 0.1;
      reasons.push("Год в каталоге не указан");
    } else if (Math.abs(candidate.year - query.year) === 1) {
      // Премьера и прокат в разных странах часто расходятся на год.
      reasons.push(`Год рядом: ${candidate.year}`);
    } else {
      score -= 0.3;
      reasons.push(`Другой год: ${candidate.year}`);
    }
  }

  if (query.media_type && candidate.media_type !== query.media_type) {
    score -= 0.25;
    reasons.push(`В каталоге это ${TYPE_LABELS[candidate.media_type]}`);
  }
  // Порядок выдачи источника отражает популярность: слабая подсказка при равных прочих.
  score += 0.1 / (1 + rank);
  return { score: Math.max(0, Math.min(1, score)), reasons };
}

/**
 * Упорядочивает варианты и помечает самый вероятный. Если тип не указан, а одинаково
 * подходят разные произведения (книга, фильм и игра), не помечается ни один.
 */
/**
 * Искали «Берсерк», а в каталоге главное название — «Berserk». Русское берём из самого каталога,
 * поэтому это не перевод, а его же запись; прежнее название остаётся среди других.
 */
function preferRussianTitle(query: SearchQuery, candidate: Candidate): Candidate {
  const cyrillic = /\p{Script=Cyrillic}/u;
  const match = bestTitleMatch(query, candidate);
  if (match.value < 1 || match.kind !== "alternative") return candidate;
  if (!cyrillic.test(match.title) || cyrillic.test(candidate.title)) return candidate;
  const others = candidate.alt_titles.filter((title) => title !== match.title);
  return { ...candidate, title: match.title, alt_titles: [candidate.title, ...others] };
}

export function rankCandidates(query: SearchQuery, lists: readonly (readonly Candidate[])[]): RankedCandidate[] {
  const ranked = lists
    .flatMap((list) =>
      list.map((found, rank) => {
        const candidate = preferRussianTitle(query, found);
        const { score, reasons } = scoreCandidate(query, candidate, rank);
        if (candidate !== found) reasons.push(`В каталоге основное: «${found.title}»`);
        return { ...candidate, score, reasons, is_best: false };
      }),
    )
    .sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  if (first && first.score >= BEST_MIN_SCORE && (!second || first.score - second.score >= BEST_MIN_GAP)) {
    first.is_best = true;
  }
  return ranked;
}
