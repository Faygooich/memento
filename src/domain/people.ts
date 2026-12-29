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

/** Столько же проверяют функции приглашений в базе. */
export const MAX_MEMBERS = 8;

export const person = z.object({
  user_id: z.string(),
  name: z.string(),
  color: z.enum(COLORS).nullable(),
  is_me: z.boolean(),
});
export type Person = z.infer<typeof person>;

/** Моё произведение, открытое друзьям: ссылка, кто уже здесь и кого позвали. */
export const share = z.object({
  id: z.string(),
  invite_code: z.string(),
  is_head: z.boolean(),
  members: z.array(person),
  invited: z.array(person.extend({ by_me: z.boolean() })),
});
export type Share = z.infer<typeof share>;
/** Моя коллекция, открытая друзьям. changed — состав разошёлся с тем, на что позвали; бывает только у главного. */
export const collectionShare = share.extend({ changed: z.boolean() });

/** Столько же проверяет fill_share: больше за раз не принять, не упершись в предел времени запроса. */
export const MAX_SHARED_WORKS = 200;

const card = z.object({
  media_type: z.enum(MEDIA_TYPES),
  display_title: z.string(),
  cover_url: z.string().nullable(),
  release_year: z.number().nullable(),
});
export const invite = card.extend({ title_id: z.string(), invite_code: z.string(), from: person });
export type Invite = z.infer<typeof invite>;
/** work_id — своя карточка, если приглашение уже принято. */
export const invitePreview = card.extend({ work_id: z.string().nullable(), members: z.array(person) });

/** Приглашение на коллекцию. is_update — я уже там, зовут на добавленное. */
export const collectionInvite = z.object({
  share_id: z.string(),
  invite_code: z.string(),
  name: z.string(),
  count: z.number(),
  is_update: z.boolean(),
  cover: card,
  from: person,
});
export type CollectionInvite = z.infer<typeof collectionInvite>;
/** collection_id — своя коллекция, если уже принято; тогда titles — только новое. people — все, чьи цвета заняты. */
export const collectionPreview = z.object({
  name: z.string(),
  collection_id: z.string().nullable(),
  titles: z.array(card.extend({ title_id: z.string() })),
  members: z.array(person),
  people: z.array(person),
});

const friendMark = person.extend({ status: z.enum(STATUSES), rating: z.number().nullable() });
export type FriendMark = z.infer<typeof friendMark>;
/** Произведение → что у друзей. */
export const friendMarks = z.record(z.string(), z.array(friendMark));

export const nameOf = (person: { name: string; is_me?: boolean }) =>
  person.is_me ? "Вы" : person.name.trim() || "Без имени";

/** Цвет → имя того, кем он занят. Когда заняты все, повтор разрешён, и список пуст. */
export function takenColors(people: readonly Person[]): Map<Color, string> {
  const taken = new Map(people.filter((p) => !p.is_me && p.color).map((p) => [p.color!, nameOf(p)]));
  return taken.size < COLORS.length ? taken : new Map();
}
/** Предложение по умолчанию. Шаг 7 по кругу из 20 обходит все цвета так, чтобы друзьям достались непохожие. */
export const freeColor = (taken: Map<Color, string>): Color =>
  COLORS.map((_, i) => COLORS[(i * 7) % COLORS.length]!).find((c) => !taken.has(c)) ?? COLORS[0];
