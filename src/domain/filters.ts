import { MEDIA_TYPES, STATUSES, type MediaType, type Status } from "./media.ts";
import { SORT_FIELDS, type SortConfig } from "./schemas.ts";

export const PAGE_SIZE = 48;

export interface LibraryFilters {
  query: string;
  types: MediaType[];
  statuses: Status[];
  genres: string[];
  yearFrom: number | null;
  yearTo: number | null;
  ratingMin: number | null;
  ratingMax: number | null;
  unrated: boolean;
  /** Только то, на что мы с друзьями позвали друг друга. */
  shared: boolean;
  sort: SortConfig;
  page: number;
}

export const DEFAULT_SORT: SortConfig = { by: "added_at", dir: "desc" };

export const SORT_LABELS: Record<
  SortConfig["by"],
  { label: string; asc: string; desc: string; first: "asc" | "desc" }
> = {
  position: { label: "Свой порядок", asc: "с начала", desc: "с конца", first: "asc" },
  added_at: { label: "Дата добавления", asc: "сначала старые", desc: "сначала новые", first: "desc" },
  updated_at: { label: "Дата изменения", asc: "сначала старые", desc: "сначала новые", first: "desc" },
  title: { label: "Название", asc: "А → Я", desc: "Я → А", first: "asc" },
  year: { label: "Год выпуска", asc: "сначала старые", desc: "сначала новые", first: "desc" },
  rating: { label: "Моя оценка", asc: "сначала низкие", desc: "сначала высокие", first: "desc" },
};

function list<T extends string>(value: string | null, allowed: readonly T[]): T[] {
  const parts = new Set((value ?? "").split(","));
  return allowed.filter((item) => parts.has(item));
}

function number(value: string | null, min: number, max: number): number | null {
  if (!value?.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

/** Адрес страницы → фильтры. Всё непонятное отбрасывается: адрес мог быть исправлен руками. */
export function parseFilters(params: URLSearchParams): LibraryFilters {
  const by = SORT_FIELDS.find((field) => field === params.get("sort") && field !== "position");
  const dir = params.get("dir");
  const unrated = params.get("unrated") === "1";
  return {
    query: (params.get("q") ?? "").slice(0, 200),
    types: list(params.get("type"), MEDIA_TYPES),
    statuses: list(params.get("status"), STATUSES),
    genres: [...new Set(params.getAll("genre").filter(Boolean))].slice(0, 30),
    yearFrom: number(params.get("from"), -3000, 2200),
    yearTo: number(params.get("to"), -3000, 2200),
    ratingMin: unrated ? null : number(params.get("rmin"), 1, 10),
    ratingMax: unrated ? null : number(params.get("rmax"), 1, 10),
    unrated,
    shared: params.get("friends") === "1",
    sort: by ? { by, dir: dir === "asc" || dir === "desc" ? dir : SORT_LABELS[by].first } : DEFAULT_SORT,
    page: Math.max(1, Math.floor(number(params.get("page"), 1, 100000) ?? 1)),
  };
}

/** Фильтры → адрес. Значения по умолчанию не пишутся, чтобы ссылка оставалась короткой. */
export function serializeFilters(filters: LibraryFilters): URLSearchParams {
  const params = new URLSearchParams();
  const set = (key: string, value: string | number | null) =>
    value !== null && value !== "" && params.set(key, String(value));
  set("q", filters.query);
  set("type", filters.types.join(","));
  set("status", filters.statuses.join(","));
  for (const genre of filters.genres) params.append("genre", genre);
  set("from", filters.yearFrom);
  set("to", filters.yearTo);
  set("rmin", filters.ratingMin);
  set("rmax", filters.ratingMax);
  if (filters.unrated) params.set("unrated", "1");
  if (filters.shared) params.set("friends", "1");
  if (filters.sort.by !== DEFAULT_SORT.by || filters.sort.dir !== DEFAULT_SORT.dir) {
    params.set("sort", filters.sort.by);
    params.set("dir", filters.sort.dir);
  }
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}

export function countActive(filters: LibraryFilters): number {
  return (
    Number(filters.query !== "") +
    Number(filters.types.length > 0) +
    Number(filters.statuses.length > 0) +
    Number(filters.genres.length > 0) +
    Number(filters.yearFrom !== null || filters.yearTo !== null) +
    Number(filters.ratingMin !== null || filters.ratingMax !== null || filters.unrated) +
    Number(filters.shared)
  );
}

export const clearFilters = (filters: LibraryFilters): LibraryFilters => ({
  ...parseFilters(new URLSearchParams()),
  sort: filters.sort,
});

/** Аргументы SQL-функции search_library. */
export function toSearchArgs(filters: LibraryFilters) {
  const nullable = <T>(values: T[]) => (values.length ? values : null);
  return {
    p_query: filters.query || null,
    p_types: nullable(filters.types),
    p_statuses: nullable(filters.statuses),
    p_genres: nullable(filters.genres),
    p_year_from: filters.yearFrom,
    p_year_to: filters.yearTo,
    p_rating_min: filters.ratingMin,
    p_rating_max: filters.ratingMax,
    p_unrated: filters.unrated,
    p_shared: filters.shared,
    p_sort: filters.sort.by,
    p_dir: filters.sort.dir,
    p_limit: PAGE_SIZE,
    p_offset: (filters.page - 1) * PAGE_SIZE,
  };
}
