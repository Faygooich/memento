/** Приводит название к виду для сравнения: регистр, диакритика, ё/е, пунктуация. */
export function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  laquo: "«",
  raquo: "»",
};

function codePoint(code: number): string {
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
}

/** Описание из внешнего источника → обычный текст. HTML не сохраняется и не рендерится. */
export function toPlainText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, name: string) => {
      if (/^#x/i.test(name)) return codePoint(parseInt(name.slice(2), 16));
      if (name.startsWith("#")) return codePoint(parseInt(name.slice(1), 10));
      return ENTITIES[name.toLowerCase()] ?? all;
    })
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text ? text.slice(0, 20000) : null;
}

/** То же для источников, где описания пишут в Markdown (Open Library, MangaUpdates). */
export function markdownToPlainText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(/\r\n?/g, "\n")
    .replace(/\\([[\]()*_#>~`.!-])/g, "$1")
    .replace(/\[\d+\]\([^)\s]*\)|\[\d+\](?!\()/g, "") // сноски
    .replace(/!?\[([^\]]+)\]\((?:https?:|\/)[^)\s]*(?:\s+"[^"]*")?\)/g, "$1")
    .replace(/^\[[^\]]+\]:\s*\S+.*$/gm, "") // адреса ссылок отдельным списком
    .replace(/^ {0,3}(?:[-*_] ?){3,}$/gm, "")
    .replace(/^ {0,3}(?:#{1,6}|>)\s+/gm, "")
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/(?<![\p{L}\p{N}*_])([*_])(?=\S)([^*_\n]*?\S)\1(?![\p{L}\p{N}*_])/gu, "$2");
  return toPlainText(text);
}

/** Только https; остальное (http, javascript:, data:) отбрасывается. */
export function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.replace(/^http:\/\//i, "https://"));
    return url.protocol === "https:" && url.href.length <= 2000 ? url.href : null;
  } catch {
    return null;
  }
}

/** Уникальные непустые строки с сохранением порядка; сравнение — по нормализованному виду. */
export function uniqueTitles(values: Iterable<unknown>, exclude: Iterable<unknown> = []): string[] {
  const seen = new Set<string>();
  for (const value of exclude) if (typeof value === "string") seen.add(normalizeTitle(value));
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const title = value.trim().slice(0, 500);
    const key = normalizeTitle(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(title);
  }
  return result;
}

/** Год из «1999», «1999-05-01» или числа. */
export function parseYear(value: unknown): number | null {
  const match = /^-?\d{1,4}/.exec(String(value ?? "").trim());
  const year = match ? Number(match[0]) : NaN;
  return Number.isInteger(year) && year !== 0 && year >= -3000 && year <= 2200 ? year : null;
}

/** Полная дата ISO или null: «1999» и «1999-05» точной датой не считаются. */
export function parseDate(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
}
