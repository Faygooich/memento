import { z } from "zod";
import { MEDIA_TYPES, type MediaType } from "./media.ts";
import { personRole, type Metadata, type Work } from "./schemas.ts";

// Метаданные в виде, удобном для формы: всё — строки, как их вводит человек.
export interface WorkFormValues {
  media_type: MediaType;
  display_title: string;
  original_title: string;
  alt_titles: string;
  description: string;
  release_date: string;
  release_year: string;
  cover_url: string;
  genres: string[];
  people: { name: string; role: string; character_name: string; external_person_id: string | null }[];
}

export const emptyForm = (media_type: MediaType = "movie", display_title = ""): WorkFormValues => ({
  media_type,
  display_title,
  original_title: "",
  alt_titles: "",
  description: "",
  release_date: "",
  release_year: "",
  cover_url: "",
  genres: [],
  people: [],
});

export function toForm(source: Work | Metadata): WorkFormValues {
  return {
    media_type: source.media_type,
    display_title: source.display_title,
    original_title: source.original_title ?? "",
    alt_titles: source.alt_titles.join("\n"),
    description: source.description ?? "",
    release_date: source.release_date ?? "",
    release_year: source.release_year === null ? "" : String(source.release_year),
    cover_url: source.cover_url ?? "",
    genres: source.genres,
    people: source.people.map((p) => ({
      name: p.name,
      role: p.role,
      character_name: p.character_name ?? "",
      external_person_id: p.external_person_id ?? null,
    })),
  };
}

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Не длиннее ${max} символов`)
    .transform((value) => value || null);

export const workForm = z
  .object({
    media_type: z.enum(MEDIA_TYPES),
    display_title: z.string().trim().min(1, "Введите название").max(500, "Не длиннее 500 символов"),
    original_title: optional(500),
    alt_titles: z.string().transform((value) =>
      [
        ...new Set(
          value
            .split("\n")
            .map((t) => t.trim().slice(0, 500))
            .filter(Boolean),
        ),
      ].slice(0, 50),
    ),
    description: optional(20000),
    release_date: z
      .string()
      .transform((value) => value || null)
      .pipe(z.iso.date("Дата указана неверно").nullable()),
    release_year: z
      .string()
      .trim()
      .transform((value) => (value ? Number(value) : null))
      .pipe(
        z
          .number("Год — целое число")
          .int("Год — целое число")
          .min(-3000, "Слишком ранний год")
          .max(2200, "Слишком поздний год")
          .nullable(),
      ),
    cover_url: optional(2000).refine(
      (value) => value === null || /^https:\/\/\S+$/.test(value),
      "Нужна ссылка, начинающаяся с https://",
    ),
    genres: z.array(z.string().trim().min(1).max(100)).max(30, "Не больше 30 жанров"),
    people: z
      .array(
        z.object({
          name: z.string().trim().max(300),
          role: personRole,
          character_name: optional(300),
          external_person_id: z.string().nullable(),
        }),
      )
      .max(100, "Не больше 100 участников")
      .transform((people) => people.filter((p) => p.name)),
  })
  // Точная дата главнее года: база выводит год из неё.
  .transform((value) => ({
    ...value,
    release_year: value.release_date ? Number(value.release_date.slice(0, 4)) : value.release_year,
  }));
export type WorkFormResult = z.infer<typeof workForm>;

export type FieldErrors = Partial<Record<keyof WorkFormValues, string>>;

export function parseWorkForm(values: WorkFormValues): { data: WorkFormResult } | { errors: FieldErrors } {
  const result = workForm.safeParse(values);
  if (result.success) return { data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof WorkFormValues;
    errors[key] ??= issue.message;
  }
  return { errors };
}

/** Только изменённые поля: их и защитит от перезаписи следующее обновление из источника. */
export function changedFields(before: WorkFormValues, after: WorkFormResult): Partial<WorkFormResult> {
  const original = parseWorkForm(before);
  if ("errors" in original) return after;
  return Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(original.data[key as keyof WorkFormResult]),
    ),
  );
}
