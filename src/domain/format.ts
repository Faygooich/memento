export function plural(count: number, forms: readonly [one: string, few: string, many: string]): string {
  const tens = Math.abs(count) % 100;
  const ones = tens % 10;
  if (tens > 10 && tens < 20) return forms[2];
  if (ones === 1) return forms[0];
  return ones >= 2 && ones <= 4 ? forms[1] : forms[2];
}

const integer = new Intl.NumberFormat("ru-RU");
export const formatCount = (value: number) => integer.format(value);
export const countOf = (count: number, forms: readonly [string, string, string]) =>
  `${formatCount(count)} ${plural(count, forms)}`;
export const WORKS = ["произведение", "произведения", "произведений"] as const;
export const COLLECTIONS = ["коллекция", "коллекции", "коллекций"] as const;

/** 8.5 → «8,5»; 8 → «8». */
export const formatRating = (value: number) => String(value).replace(".", ",");

const dateFormat = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" });
/** «2026 г.» не должно разрываться переносом. */
const glue = (date: string) => date.replace(" г.", "\u00a0г.");
export const formatDate = (iso: string) => glue(dateFormat.format(new Date(iso)));
/** Дата выпуска хранится без времени: разбираем как UTC, чтобы день не съехал. */
export const formatDay = (day: string) =>
  glue(
    new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(`${day}T00:00:00Z`),
    ),
  );
export const formatYear = (year: number) => (year < 0 ? `${-year} до н. э.` : String(year));
