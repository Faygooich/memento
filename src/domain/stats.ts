export interface Bucket {
  key: string;
  /** Подпись под столбцом. */
  label: string;
  /** Полная подпись для подсказки и таблицы. */
  title: string;
  value: number;
}

const SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const full = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" });

/** Последние 12 месяцев подряд: пустые месяцы видны как пустые, а не пропадают с оси. */
export function addedByMonth(byMonth: Record<string, number>, now: Date): Bucket[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    return { key, label: SHORT[month.getMonth()]!, title: full.format(month), value: byMonth[key] ?? 0 };
  });
}

/** От первого года с данными до последнего, без пропусков. */
export function addedByYear(byMonth: Record<string, number>): Bucket[] {
  const totals = new Map<number, number>();
  for (const [month, count] of Object.entries(byMonth)) {
    const year = Number(month.slice(0, 4));
    totals.set(year, (totals.get(year) ?? 0) + count);
  }
  if (!totals.size) return [];
  const first = Math.min(...totals.keys());
  const last = Math.max(...totals.keys());
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const year = String(first + i);
    return { key: year, label: year, title: `${year} год`, value: totals.get(first + i) ?? 0 };
  });
}
