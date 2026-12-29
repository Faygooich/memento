import { Plus, X } from "@/components/icons";
import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { MEDIA, MEDIA_TYPES, ROLE_CODES, ROLES, type MediaType } from "@/domain/media";
import type { FieldErrors, WorkFormValues } from "@/domain/work-form";
import { Button } from "./ui/Button";
import { cn } from "@/lib/cn";
import { DropArrow, Field, Input, Select, Textarea, trigger } from "./ui/Field";
import { Cover } from "./Cover";

interface Props {
  values: WorkFormValues;
  errors: FieldErrors;
  onChange: (patch: Partial<WorkFormValues>) => void;
}

export function GenreInput({
  value,
  onChange,
  id,
  ...aria
}: {
  value: string[];
  onChange: (genres: string[]) => void;
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}) {
  const facets = useQuery(queries.facets);
  const [draft, setDraft] = useState("");
  const listId = useId();
  const known = new Set(value.map((g) => g.toLowerCase()));

  function add(text: string) {
    const names = text
      .split(",")
      .map((n) => n.trim())
      .filter((n) => n && !known.has(n.toLowerCase()));
    if (names.length) onChange([...value, ...new Set(names)]);
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((genre) => (
            <li key={genre} className="flex items-center rounded-control bg-surface-2 pl-2.5 text-sm">
              {genre}
              <button
                type="button"
                aria-label={`Убрать жанр ${genre}`}
                onClick={() => onChange(value.filter((g) => g !== genre))}
                className="grid size-8 place-items-center rounded-control text-ink-2 hover:text-ink"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          {...aria}
          id={id}
          list={listId}
          value={draft}
          placeholder="Например: драма"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => add(draft)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== ",") return;
            event.preventDefault();
            add(draft);
          }}
        />
        <Button size="icon" aria-label="Добавить жанр" disabled={!draft.trim()} onClick={() => add(draft)}>
          <Plus aria-hidden />
        </Button>
      </div>
      <datalist id={listId}>
        {facets.data?.genres
          .filter((g) => !known.has(g.name.toLowerCase()))
          .map((g) => (
            <option key={g.name} value={g.name} />
          ))}
      </datalist>
    </div>
  );
}

function PeopleEditor({
  value,
  onChange,
}: {
  value: WorkFormValues["people"];
  onChange: (people: WorkFormValues["people"]) => void;
}) {
  const update = (index: number, patch: Partial<WorkFormValues["people"][number]>) =>
    onChange(value.map((person, i) => (i === index ? { ...person, ...patch } : person)));
  return (
    <div className="flex flex-col gap-2">
      {value.map((person, i) => (
        <div
          key={i}
          className="grid grid-cols-[1fr_auto] gap-2 border-b border-line pb-2 last:border-0 sm:grid-cols-[1fr_11rem_1fr_auto]"
        >
          <Input
            aria-label={`Имя, участник ${i + 1}`}
            placeholder="Имя"
            value={person.name}
            onChange={(e) => update(i, { name: e.target.value })}
          />
          <Select
            aria-label={`Роль, участник ${i + 1}`}
            value={person.role}
            onChange={(e) => update(i, { role: e.target.value })}
            className="max-sm:col-start-1 max-sm:w-full"
          >
            {ROLE_CODES.map((role) => (
              <option key={role} value={role}>
                {ROLES[role].label}
              </option>
            ))}
          </Select>
          <Input
            aria-label={`Персонаж, участник ${i + 1}`}
            placeholder="Персонаж, если есть"
            value={person.character_name}
            onChange={(e) => update(i, { character_name: e.target.value })}
            className="max-sm:col-start-1"
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Убрать: ${person.name || `участник ${i + 1}`}`}
            onClick={() => onChange(value.filter((_, index) => index !== i))}
            className="max-sm:col-start-2 max-sm:row-start-1"
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        className="self-start"
        onClick={() => onChange([...value, { name: "", role: "author", character_name: "", external_person_id: null }])}
      >
        <Plus aria-hidden /> Добавить участника
      </Button>
    </div>
  );
}

/** Поля метаданных: общие для ручного добавления, проверки перед сохранением и правки. */
export function WorkFormFields({ values, errors, onChange }: Props) {
  const text = (
    key:
      "display_title" | "original_title" | "description" | "alt_titles" | "release_date" | "release_year" | "cover_url",
  ) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => onChange({ [key]: event.target.value }),
  });
  const validCover = /^https:\/\/\S+$/.test(values.cover_url.trim()) ? values.cover_url.trim() : null;

  return (
    <div className="grid gap-4 sm:grid-cols-[8.5rem_1fr] sm:gap-6">
      <div className="max-sm:w-28">
        <Cover title={values.display_title || "Без названия"} mediaType={values.media_type} url={validCover} />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Field label="Название" error={errors.display_title}>
          {(p) => <Input {...p} {...text("display_title")} required maxLength={500} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Категория" error={errors.media_type}>
            {(p) => (
              <Select
                {...p}
                value={values.media_type}
                onChange={(e) => onChange({ media_type: e.target.value as MediaType })}
              >
                {MEDIA_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {MEDIA[type].label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Оригинальное название" error={errors.original_title}>
            {(p) => <Input {...p} {...text("original_title")} />}
          </Field>
          <Field
            label="Год выпуска"
            error={errors.release_year}
            hint={values.release_date ? "Берётся из точной даты" : undefined}
          >
            {(p) => (
              <Input
                {...p}
                {...text("release_year")}
                inputMode="numeric"
                value={values.release_date ? values.release_date.slice(0, 4) : values.release_year}
                disabled={!!values.release_date}
              />
            )}
          </Field>
          <Field label="Точная дата" error={errors.release_date}>
            {(p) => <Input {...p} {...text("release_date")} type="date" />}
          </Field>
        </div>
        <Field label="Жанры" error={errors.genres}>
          {(p) => <GenreInput {...p} value={values.genres} onChange={(genres) => onChange({ genres })} />}
        </Field>
        <Field label="Описание" error={errors.description}>
          {(p) => <Textarea {...p} {...text("description")} rows={4} />}
        </Field>
        <details
          className="group/more"
          open={errors.cover_url || errors.alt_titles || errors.people ? true : undefined}
        >
          <summary
            className={cn(trigger, "flex cursor-pointer list-none items-center justify-between gap-3 font-medium")}
          >
            Обложка, другие названия, участники
            <DropArrow className="group-open/more:[&_.icon]:rotate-180" />
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            <Field label="Ссылка на обложку" error={errors.cover_url} hint="Адрес картинки, начинающийся с https://">
              {(p) => <Input {...p} {...text("cover_url")} inputMode="url" />}
            </Field>
            <Field
              label="Другие названия"
              error={errors.alt_titles}
              hint="По одному в строке. По ним тоже работает поиск."
            >
              {(p) => <Textarea {...p} {...text("alt_titles")} rows={3} />}
            </Field>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Участники</legend>
              {errors.people && (
                <p role="alert" className="mb-2 text-sm text-danger">
                  {errors.people}
                </p>
              )}
              <PeopleEditor value={values.people} onChange={(people) => onChange({ people })} />
            </fieldset>
          </div>
        </details>
      </div>
    </div>
  );
}
