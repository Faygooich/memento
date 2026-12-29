import { z } from "zod";
import { MEDIA, MEDIA_TYPES, STATUS, STATUSES } from "./media.ts";
import { formatRating, plural } from "./format.ts";

// Правила умной коллекции. Эта схема и is_valid_condition() в базе описывают одно и то же;
// решающее слово за базой. Состав коллекции вычисляет только база.

const texts = z.array(z.string().trim().min(1).max(200)).min(1, "Выберите хотя бы одно значение").max(50);
const compare = z.enum(["eq", "gt", "gte", "lt", "lte"]);
const presence = z.enum(["is_empty", "is_not_empty"]);
const membership = z.enum(["in", "not_in"]);

const condition = z.union([
  z.object({
    field: z.literal("media_type"),
    op: membership,
    value: z.array(z.enum(MEDIA_TYPES)).min(1, "Выберите категорию"),
  }),
  z.object({ field: z.literal("status"), op: membership, value: z.array(z.enum(STATUSES)).min(1, "Выберите статус") }),
  z.object({ field: z.literal("genre"), op: membership, value: texts }),
  z.object({ field: z.literal("personal_rating"), op: compare, value: z.number().min(1).max(10) }),
  z.object({ field: z.literal("release_year"), op: compare, value: z.number().int().min(-3000).max(2200) }),
  z.object({ field: z.enum(["personal_rating", "release_year"]), op: presence }),
  z.object({
    field: z.literal("added_at"),
    op: z.enum(["within_days", "older_than_days"]),
    value: z.number().int().min(1).max(36500),
  }),
  z.object({
    field: z.literal("title"),
    op: z.enum(["contains", "not_contains"]),
    value: z
      .string()
      .max(200)
      .refine((v) => /[\p{L}\p{N}]/u.test(v), "Введите слово или его часть"),
  }),
]);

export const smartRules = z.object({
  match: z.enum(["all", "any"]),
  conditions: z.array(condition).min(1, "Добавьте хотя бы одно условие").max(20, "Не больше 20 условий"),
});
export type SmartRules = z.infer<typeof smartRules>;

export type RuleField = "media_type" | "status" | "genre" | "personal_rating" | "release_year" | "added_at" | "title";

/** Черновик в конструкторе: поле может быть ещё не заполнено. */
export interface DraftCondition {
  field: RuleField;
  op: string;
  value?: string[] | number | string | null;
}
export interface DraftRules {
  match: "all" | "any";
  conditions: DraftCondition[];
}

const COMPARE_OPS = [
  ["gte", "не меньше"],
  ["gt", "больше"],
  ["eq", "равно"],
  ["lt", "меньше"],
  ["lte", "не больше"],
  ["is_empty", "не указано"],
  ["is_not_empty", "указано"],
] as const;

export const RULE_FIELDS: Record<
  RuleField,
  { label: string; ops: readonly (readonly [string, string])[]; initial: DraftCondition["value"] }
> = {
  media_type: {
    label: "Категория",
    ops: [
      ["in", "одна из"],
      ["not_in", "кроме"],
    ],
    initial: [],
  },
  status: {
    label: "Статус",
    ops: [
      ["in", "один из"],
      ["not_in", "кроме"],
    ],
    initial: [],
  },
  genre: {
    label: "Жанр",
    ops: [
      ["in", "один из"],
      ["not_in", "кроме"],
    ],
    initial: [],
  },
  personal_rating: { label: "Моя оценка", ops: COMPARE_OPS, initial: 8 },
  release_year: { label: "Год выпуска", ops: COMPARE_OPS, initial: null },
  added_at: {
    label: "Добавлено",
    ops: [
      ["within_days", "за последние (дней)"],
      ["older_than_days", "раньше чем (дней назад)"],
    ],
    initial: 30,
  },
  title: {
    label: "Название",
    ops: [
      ["contains", "содержит"],
      ["not_contains", "не содержит"],
    ],
    initial: "",
  },
};

export const needsValue = (op: string) => op !== "is_empty" && op !== "is_not_empty";

export function newCondition(field: RuleField): DraftCondition {
  const info = RULE_FIELDS[field];
  return { field, op: info.ops[0]![0], value: info.initial };
}

/** Смена оператора сохраняет значение, если оно ещё имеет смысл. */
export function changeOperator(condition: DraftCondition, op: string): DraftCondition {
  if (!needsValue(op)) return { field: condition.field, op };
  return { ...condition, op, value: condition.value ?? RULE_FIELDS[condition.field].initial };
}

function valueText(condition: DraftCondition): string {
  const { field, value } = condition;
  if (field === "media_type" && Array.isArray(value))
    return value.map((v) => MEDIA[v as keyof typeof MEDIA].label.toLowerCase()).join(", ");
  if (field === "status" && Array.isArray(value))
    return value.map((v) => STATUS[v as keyof typeof STATUS].label.toLowerCase()).join(", ");
  if (Array.isArray(value)) return value.join(", ");
  if (field === "title") return `«${value}»`;
  return typeof value === "number" ? formatRating(value) : String(value ?? "");
}

/** Правила обычным языком — для карточки коллекции. */
export function describeRules(rules: SmartRules): string {
  const parts = (rules.conditions as DraftCondition[]).map((c) => {
    if (c.field === "added_at") {
      const days = Number(c.value);
      const text = `${days} ${plural(days, ["день", "дня", "дней"])}`;
      return c.op === "within_days" ? `добавлено за ${text}` : `добавлено больше чем ${text} назад`;
    }
    const info = RULE_FIELDS[c.field];
    if (c.op === "in") return `${info.label.toLowerCase()}: ${valueText(c)}`;
    if (c.op === "not_in") return `${info.label.toLowerCase()}: кроме ${valueText(c)}`;
    const op = info.ops.find(([code]) => code === c.op)?.[1] ?? c.op;
    return `${info.label.toLowerCase()} ${op}${needsValue(c.op) ? ` ${valueText(c)}` : ""}`;
  });
  const text = parts.join(rules.match === "all" ? "; " : " или ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
