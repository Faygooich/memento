import { STATUS, STATUSES } from "./media.ts";
import type { SmartRules } from "./rules.ts";
import type { Collection, SortConfig } from "./schemas.ts";

// Заготовки — обычные умные коллекции с готовыми условиями: после создания их можно менять как угодно.

type Condition = SmartRules["conditions"][number];

export interface Preset {
  name: string;
  /** Уточнение к названию: какие годы или оценки внутри. */
  hint?: string;
  rules: SmartRules;
  sort_config: SortConfig;
}

const all = (...conditions: Condition[]): SmartRules => ({ match: "all", conditions });

const years = (name: string, from: number, to: number): Preset => ({
  name,
  hint: `${from}–${to}`,
  rules: all({ field: "release_year", op: "gte", value: from }, { field: "release_year", op: "lte", value: to }),
  sort_config: { by: "year", dir: "desc" },
});

const ratings = (name: string, hint: string, ...conditions: Condition[]): Preset => ({
  name,
  hint,
  rules: all(...conditions),
  sort_config: { by: "rating", dir: "desc" },
});

const rating = (op: "gte" | "lt", value: number): Condition => ({ field: "personal_rating", op, value });

export const PRESET_GROUPS: { title: string; presets: Preset[] }[] = [
  {
    title: "По годам",
    presets: [
      // 2000 год относится к «2000-м», чтобы одно произведение не попадало в две соседние заготовки.
      years("20 век", 1900, 1999),
      years("2000-е", 2000, 2009),
      years("2010-е", 2010, 2019),
      years("2020-е", 2020, 2029),
    ],
  },
  {
    title: "По оценкам",
    presets: [
      ratings("Отличное", "от 9 до 10", rating("gte", 9)),
      ratings("Хорошее", "от 7 до 8,5", rating("gte", 7), rating("lt", 9)),
      ratings("Среднее", "от 5 до 6,5", rating("gte", 5), rating("lt", 7)),
      ratings("Слабое", "ниже 5", rating("lt", 5)),
      {
        name: "Без оценки",
        rules: all({ field: "personal_rating", op: "is_empty" }),
        sort_config: { by: "added_at", dir: "desc" },
      },
    ],
  },
  {
    title: "По статусам",
    presets: STATUSES.map((status) => ({
      name: STATUS[status].label,
      rules: all({ field: "status", op: "in", value: [status] }),
      sort_config: { by: "updated_at", dir: "desc" },
    })),
  },
];

export const PRESETS = PRESET_GROUPS.flatMap((group) => group.presets);

/** Порядок ключей и условий не важен: база хранит jsonb и возвращает ключи по-своему. */
const signature = (rules: SmartRules) =>
  [
    rules.match,
    ...rules.conditions.map((c) => JSON.stringify([c.field, c.op, "value" in c ? c.value : null])).sort(),
  ].join();

/** Такая коллекция уже есть: совпало название или сами условия (её могли переименовать). */
export function isPresetTaken(preset: Preset, collections: Pick<Collection, "name" | "rules">[]): boolean {
  const name = preset.name.toLowerCase();
  const rules = signature(preset.rules);
  return collections.some((c) => c.name.trim().toLowerCase() === name || (c.rules && signature(c.rules) === rules));
}
