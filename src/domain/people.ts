import { z } from "zod";
import { MEDIA_TYPES, STATUSES } from "./media.ts";

/**
 * Цвета людей: сорта цветной бумаги. Сами цвета — в src/index.css ([data-person]), одинаковые в обеих темах.
 * Порядок — по кругу оттенков: в выборе это два ряда по десять.
 * Тот же список стоит в ограничении profiles.color.
 */
export const COLORS = [
  "poppy",
  "cherry",
  "orange",
  "ochre",
  "mustard",
  "lime",
  "grass",
  "pine",
  "mint",
  "teal",
  "sea",
  "sky",
  "denim",
  "ink",
  "violet",
  "lilac",
  "plum",
  "fuchsia",
  "rose",
  "coffee",
] as const;
export type Color = (typeof COLORS)[number];
export const COLOR_LABELS: Record<Color, string> = {
  poppy: "Мак",
  cherry: "Вишня",
  orange: "Апельсин",
  ochre: "Охра",
  mustard: "Горчица",
  lime: "Лайм",
  grass: "Трава",
  pine: "Хвоя",
  mint: "Мята",
  teal: "Бирюза",
  sea: "Море",
  sky: "Небо",
  denim: "Джинс",
  ink: "Чернила",
  violet: "Фиалка",
  lilac: "Сирень",
  plum: "Слива",
  fuchsia: "Фуксия",
  rose: "Роза",
  coffee: "Кофе",
};

/** Столько же проверяет join_company. */
export const MAX_MEMBERS = 8;

const color = z.enum(COLORS).nullable();
const status = z.enum(STATUSES);

const member = z.object({ user_id: z.string(), name: z.string(), color, is_me: z.boolean() });
export type Member = z.infer<typeof member>;

export const company = z.object({
  id: z.string(),
  name: z.string(),
  invite_code: z.string(),
  is_head: z.boolean(),
  members: z.array(member),
});
export type Company = z.infer<typeof company>;

export const companyPreview = z.object({
  id: z.string(),
  name: z.string(),
  is_member: z.boolean(),
  members: z.array(member),
});

const friendMark = z.object({
  user_id: z.string(),
  name: z.string(),
  color,
  status,
  rating: z.number().nullable(),
});
export type FriendMark = z.infer<typeof friendMark>;
/** Произведение → оценки друзей. */
export const friendMarks = z.record(z.string(), z.array(friendMark));

const cell = z.object({
  user_id: z.string(),
  status,
  rating: z.number().nullable(),
  is_private: z.boolean(),
});
export type TableMark = z.infer<typeof cell>;

const row = z.object({
  key: z.string(),
  /** Своя карточка, если is_mine, иначе карточка друга, с которой можно снять копию. */
  work_id: z.string(),
  is_mine: z.boolean(),
  media_type: z.enum(MEDIA_TYPES),
  display_title: z.string(),
  cover_url: z.string().nullable(),
  release_year: z.number().nullable(),
  average: z.number().nullable(),
  spread: z.number().nullable(),
  audience: z.number().nullable(),
  critics: z.array(
    z.object({
      kind: z.literal("critics"),
      score: z.number(),
      scale_max: z.number(),
      vote_count: z.number().nullable(),
    }),
  ),
  marks: z.array(cell),
});
export type TableRow = z.infer<typeof row>;
export const companyTable = z.object({ total: z.number(), items: z.array(row) });

export const companyPeople = z.record(
  z.string(),
  z.object({
    rated: z.number(),
    average: z.number().nullable(),
    common: z.number(),
    distance: z.number().nullable(),
    sites_common: z.number(),
    sites_lean: z.number().nullable(),
  }),
);
export type PersonStats = z.infer<typeof companyPeople>[string];

export const nameOf = (person: { name: string; is_me?: boolean }) =>
  person.is_me ? "Вы" : person.name.trim() || "Без имени";

/** Цвет → имя того, кем он занят. Когда заняты все, повтор разрешён, и список пуст. */
export function takenColors(members: readonly Member[]): Map<Color, string> {
  const taken = new Map(members.filter((m) => !m.is_me && m.color).map((m) => [m.color!, nameOf(m)]));
  return taken.size < COLORS.length ? taken : new Map();
}
/** Предложение по умолчанию. Шаг 7 по кругу из 20 обходит все цвета так, чтобы соседям по компании достались непохожие. */
export const freeColor = (taken: Map<Color, string>): Color =>
  COLORS.map((_, i) => COLORS[(i * 7) % COLORS.length]!).find((c) => !taken.has(c)) ?? COLORS[0];
