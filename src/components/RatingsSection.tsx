import { ExternalLink, Plus, Trash2 } from "@/components/icons";
import { useState } from "react";
import { z } from "zod";
import { addManualRating, deleteRating } from "@/api/library";
import { useLibraryMutation } from "@/api/queries";
import { countOf, formatDate, formatRating } from "@/domain/format";
import type { Work, WorkRating } from "@/domain/schemas";
import { COMPATIBLE_SCALES, MIN_CRITIC_REVIEWS, summarizeCritics } from "@shared/ratings.ts";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Field, Input, Select } from "./ui/Field";
import { Section } from "./ui/States";
import { useToast } from "./ui/Toast";

const REVIEWS = ["рецензия", "рецензии", "рецензий"] as const;
const VOTES = ["оценка", "оценки", "оценок"] as const;
const SOURCES = ["источник", "источника", "источников"] as const;

export function RatingsSection({ work }: { work: Work }) {
  const [adding, setAdding] = useState(false);
  const critics = work.ratings.filter((r) => r.kind === "critics");
  const audience = work.ratings.filter((r) => r.kind === "audience");
  const summary = summarizeCritics(work.ratings);

  return (
    <Section
      title="Оценки"
      action={
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden /> Добавить оценку
        </Button>
      }
    >
      {summary ? (
        <p className="mb-4 flex items-baseline gap-3">
          <span className="font-display text-7xl leading-none text-accent">{summary.score}</span>
          <span>
            из 100 у критиков
            <span className="block text-sm text-ink-2">
              {countOf(summary.reviews, REVIEWS)}, {countOf(summary.sources, SOURCES)}
            </span>
          </span>
        </p>
      ) : critics.length > 0 ? (
        <p className="mb-4 text-ink-2">
          Для сводного балла критиков мало данных: нужно хотя бы {countOf(MIN_CRITIC_REVIEWS, REVIEWS)}.
        </p>
      ) : (
        <p className="mb-4 text-ink-2">
          Оценок критиков нет{audience.length > 0 ? ", ниже — оценки зрителей, читателей и игроков" : ""}.
        </p>
      )}
      {work.ratings.length > 0 && (
        <ul className="max-w-prose">
          {[...critics, ...audience].map((rating) => (
            <RatingRow key={rating.id} rating={rating} />
          ))}
        </ul>
      )}
      <AddRatingDialog key={String(adding)} workId={work.id} open={adding} onOpenChange={setAdding} />
    </Section>
  );
}

function RatingRow({ rating }: { rating: WorkRating }) {
  const toast = useToast();
  const remove = useLibraryMutation(deleteRating);
  const count =
    rating.vote_count === null
      ? "число оценок неизвестно"
      : countOf(rating.vote_count, rating.kind === "critics" ? REVIEWS : VOTES);
  return (
    <li className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
      <span className="min-w-0 flex-1">
        {rating.source_url ? (
          <a
            href={rating.source_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-2"
          >
            {rating.source_name} <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : (
          rating.source_name
        )}
        <span className="block text-sm text-ink-2">
          {count}, {rating.provider === "manual" ? "внесено вами" : "получено"} {formatDate(rating.retrieved_at)}
        </span>
      </span>
      <span className="tabular-nums">
        <span className="text-lg font-semibold">{formatRating(rating.score)}</span>
        <span className="text-ink-2"> из {formatRating(rating.scale_max)}</span>
      </span>
      {rating.provider === "manual" && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Удалить оценку ${rating.source_name}`}
          busy={remove.isPending}
          onClick={() => remove.mutate(rating.id, { onError: toast.error })}
        >
          {!remove.isPending && <Trash2 aria-hidden />}
        </Button>
      )}
    </li>
  );
}

const optionalUrl = z
  .string()
  .trim()
  .transform((v) => v || null)
  .refine((v) => v === null || /^https:\/\/\S+$/.test(v), "Нужна ссылка, начинающаяся с https://");
const decimal = z
  .string()
  .trim()
  .min(1, "Введите оценку")
  .transform((v) => Number(v.replace(",", ".")))
  .pipe(z.number("Введите число").min(0, "Не меньше нуля"));
const ratingForm = z
  .object({
    source_name: z.string().trim().min(1, "Укажите источник").max(100),
    kind: z.enum(["critics", "audience"]),
    score: decimal,
    scale_max: z.coerce.number(),
    vote_count: z
      .string()
      .trim()
      .transform((v) => (v ? Number(v) : null))
      .pipe(z.number("Введите целое число").int("Введите целое число").min(0).max(2_000_000_000).nullable()),
    source_url: optionalUrl,
  })
  .refine((v) => v.score <= v.scale_max, { path: ["score"], message: "Оценка больше максимума шкалы" });

function AddRatingDialog({
  workId,
  open,
  onOpenChange,
}: {
  workId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const toast = useToast();
  const [values, setValues] = useState({
    source_name: "",
    kind: "critics",
    score: "",
    scale_max: "100",
    vote_count: "",
    source_url: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const add = useLibraryMutation((rating: z.infer<typeof ratingForm>) => addManualRating(workId, rating));
  const bind = (key: keyof typeof values) => ({
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
  });

  function submit() {
    const parsed = ratingForm.safeParse(values);
    if (!parsed.success)
      return setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
    setErrors({});
    add.mutate(parsed.data, {
      onSuccess: () => {
        toast.success("Оценка добавлена");
        onOpenChange(false);
      },
      onError: toast.error,
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Добавить оценку"
      description="Средняя оценка из рецензий или голосов. Процент положительных отзывов, как у Tomatometer, сюда не подходит."
    >
      <form
        noValidate
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Источник" error={errors.source_name} className="sm:col-span-2">
          {(p) => <Input {...p} {...bind("source_name")} maxLength={100} placeholder="Например, Metacritic" />}
        </Field>
        <Field label="Кто оценивал">
          {(p) => (
            <Select {...p} {...bind("kind")}>
              <option value="critics">Критики</option>
              <option value="audience">Зрители, читатели, игроки</option>
            </Select>
          )}
        </Field>
        <Field label="Шкала">
          {(p) => (
            <Select {...p} {...bind("scale_max")}>
              {[...COMPATIBLE_SCALES].reverse().map((s) => (
                <option key={s} value={s}>
                  до {s}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Оценка" error={errors.score}>
          {(p) => <Input {...p} {...bind("score")} inputMode="decimal" />}
        </Field>
        <Field label="Число рецензий или голосов" error={errors.vote_count}>
          {(p) => <Input {...p} {...bind("vote_count")} inputMode="numeric" />}
        </Field>
        <Field label="Ссылка" error={errors.source_url} className="sm:col-span-2">
          {(p) => <Input {...p} {...bind("source_url")} inputMode="url" placeholder="https://" />}
        </Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button type="submit" variant="primary" busy={add.isPending}>
            Добавить
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
