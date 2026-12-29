import { MEDIA_TYPES, type MediaType } from "./media.ts";

export const TABLE_PAGE = 50;
export const SHOWS = ["all", "common", "new"] as const;
export const TABLE_SORTS = ["recent", "average", "spread", "mine", "title", "year"] as const;
export type TableSort = (typeof TABLE_SORTS)[number];

export interface TableFilters {
  query: string;
  types: MediaType[];
  show: (typeof SHOWS)[number];
  sort: { by: TableSort; dir: "asc" | "desc" };
  page: number;
}

export const TABLE_SORT_LABELS: Record<TableSort, { label: string; asc: string; desc: string; first: "asc" | "desc" }> =
  {
    recent: { label: "Недавние", asc: "сначала старые", desc: "сначала новые", first: "desc" },
    average: { label: "Общая оценка", asc: "сначала низкие", desc: "сначала высокие", first: "desc" },
    spread: { label: "Где разошлись", asc: "сначала согласие", desc: "сначала споры", first: "desc" },
    mine: { label: "Моя оценка", asc: "сначала низкие", desc: "сначала высокие", first: "desc" },
    title: { label: "Название", asc: "А → Я", desc: "Я → А", first: "asc" },
    year: { label: "Год выпуска", asc: "сначала старые", desc: "сначала новые", first: "desc" },
  };

/** Адрес → фильтры общей таблицы. Непонятное отбрасывается. */
export function parseTable(params: URLSearchParams): TableFilters {
  const by = TABLE_SORTS.find((s) => s === params.get("sort")) ?? "recent";
  const dir = params.get("dir");
  const types = new Set((params.get("type") ?? "").split(","));
  return {
    query: (params.get("q") ?? "").slice(0, 200),
    types: MEDIA_TYPES.filter((t) => types.has(t)),
    show: SHOWS.find((s) => s === params.get("show")) ?? "all",
    sort: { by, dir: dir === "asc" || dir === "desc" ? dir : TABLE_SORT_LABELS[by].first },
    page: Math.min(100_000, Math.max(1, Math.floor(Number(params.get("page")) || 1))),
  };
}

export function serializeTable(filters: TableFilters, companyId: string | null): URLSearchParams {
  const params = new URLSearchParams();
  if (companyId) params.set("company", companyId);
  if (filters.query) params.set("q", filters.query);
  if (filters.types.length) params.set("type", filters.types.join(","));
  if (filters.show !== "all") params.set("show", filters.show);
  if (filters.sort.by !== "recent" || filters.sort.dir !== "desc") {
    params.set("sort", filters.sort.by);
    params.set("dir", filters.sort.dir);
  }
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}

export const isFiltered = (f: TableFilters) => f.query !== "" || f.types.length > 0 || f.show !== "all";

export const toTableArgs = (f: TableFilters) => ({
  p_query: f.query || null,
  p_types: f.types.length ? f.types : null,
  p_show: f.show,
  p_sort: f.sort.by,
  p_dir: f.sort.dir,
  p_limit: TABLE_PAGE,
  p_offset: (f.page - 1) * TABLE_PAGE,
});
