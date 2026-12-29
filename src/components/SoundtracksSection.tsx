import { Disc3, ExternalLink, Plus, Search, Trash2 } from "@/components/icons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { addSoundtrack, deleteSoundtrack, type NewSoundtrack } from "@/api/library";
import { queries, useLibraryMutation } from "@/api/queries";
import type { Work } from "@/domain/schemas";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Field, Input, Select } from "./ui/Field";
import { ErrorState, Loading, Section } from "./ui/States";
import { useToast } from "./ui/Toast";

const LINK_TYPES = { album: "Альбом", track: "Композиция", playlist: "Плейлист", other: "Другое" } as const;
const SOURCES: Record<string, string> = { musicbrainz: "MusicBrainz", manual: "добавлено вами" };

export function SoundtracksSection({ work }: { work: Work }) {
  const toast = useToast();
  const [dialog, setDialog] = useState<"search" | "manual" | null>(null);
  const add = useLibraryMutation((item: NewSoundtrack) => addSoundtrack(work.id, item));
  const remove = useLibraryMutation(deleteSoundtrack);
  const save = (item: NewSoundtrack) =>
    add.mutate(item, {
      onSuccess: () => {
        toast.success("Саундтрек добавлен");
        setDialog(null);
      },
      onError: toast.error,
    });
  const close = (open: boolean) => !open && setDialog(null);

  return (
    <Section
      title="Саундтрек"
      action={
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setDialog("search")}>
            <Search aria-hidden /> Найти
          </Button>
          <Button size="sm" onClick={() => setDialog("manual")}>
            <Plus aria-hidden /> Своя ссылка
          </Button>
        </div>
      }
    >
      {work.soundtracks.length === 0 ? (
        <p className="text-ink-2">Ссылок пока нет.</p>
      ) : (
        <ul className="max-w-prose">
          {work.soundtracks.map((s) => (
            <li key={s.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
              <Disc3 className="size-5 shrink-0 text-ink-2" aria-hidden />
              <span className="min-w-0 flex-1">
                <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 break-words">
                  {s.title} <ExternalLink className="inline size-3.5" aria-hidden />
                </a>
                <span className="block text-sm text-ink-2">
                  {[s.artist, LINK_TYPES[s.link_type], SOURCES[s.source_provider]].filter(Boolean).join(", ")}
                </span>
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Удалить саундтрек ${s.title}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(s.id, { onError: toast.error })}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={dialog === "search"}
        onOpenChange={close}
        title="Найти саундтрек"
        description="Альбомы с пометкой «саундтрек» в открытом каталоге MusicBrainz."
      >
        <SoundtrackSearch work={work} busy={add.isPending} onPick={save} />
      </Dialog>
      <Dialog open={dialog === "manual"} onOpenChange={close} title="Своя ссылка">
        <SoundtrackForm busy={add.isPending} onSave={save} />
      </Dialog>
    </Section>
  );
}

function SoundtrackSearch({
  work,
  busy,
  onPick,
}: {
  work: Work;
  busy: boolean;
  onPick: (item: NewSoundtrack) => void;
}) {
  // Альбомы чаще подписаны латиницей, поэтому начинаем с такого названия, если оно есть.
  const latin = [work.original_title, work.display_title, ...work.alt_titles].find(
    (t) => t && /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u.test(t),
  );
  const [draft, setDraft] = useState(latin ?? work.display_title);
  const [query, setQuery] = useState(draft);
  const results = useQuery(queries.soundtracks(query));
  return (
    <div className="flex flex-col gap-4">
      <form
        role="search"
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) setQuery(draft.trim());
        }}
      >
        <Field label="Название" className="flex-1">
          {(p) => (
            <Input {...p} type="search" value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} />
          )}
        </Field>
        <Button type="submit">Найти</Button>
      </form>
      {results.isFetching ? (
        <Loading label="Ищем…" className="py-3" />
      ) : results.isError ? (
        <ErrorState title="Поиск не сработал" error={results.error} onRetry={results.refetch} />
      ) : results.data?.length === 0 ? (
        <p className="text-ink-2">Ничего не нашлось. Попробуйте оригинальное название.</p>
      ) : (
        <ul>
          {results.data?.map((item) => {
            const added = work.soundtracks.some((s) => s.url === item.url);
            return (
              <li key={item.url} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
                <span className="min-w-0 flex-1 break-words">
                  {item.title}
                  <span className="block text-sm text-ink-2">
                    {[item.artist, item.year].filter(Boolean).join(", ")}
                  </span>
                </span>
                <Button
                  size="sm"
                  disabled={busy || added}
                  aria-label={`Добавить: ${item.title}`}
                  onClick={() =>
                    onPick({
                      title: item.title.slice(0, 300),
                      artist: item.artist?.slice(0, 300) ?? null,
                      url: item.url,
                      link_type: item.link_type,
                      source_provider: item.source_provider,
                    })
                  }
                >
                  {added ? "Добавлено" : "Добавить"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const linkForm = z.object({
  title: z.string().trim().min(1, "Введите название").max(300),
  artist: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null),
  url: z
    .string()
    .trim()
    .max(2000)
    .regex(/^https:\/\/\S+$/, "Нужна ссылка, начинающаяся с https://"),
  link_type: z.enum(["album", "track", "playlist", "other"]),
});

function SoundtrackForm({ busy, onSave }: { busy: boolean; onSave: (item: NewSoundtrack) => void }) {
  const [values, setValues] = useState({ title: "", artist: "", url: "", link_type: "album" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const bind = (key: keyof typeof values) => ({
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = linkForm.safeParse(values);
        if (!parsed.success)
          return setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
        setErrors({});
        onSave({ ...parsed.data, source_provider: "manual" });
      }}
    >
      <Field label="Ссылка" error={errors.url}>
        {(p) => <Input {...p} {...bind("url")} inputMode="url" placeholder="https://" />}
      </Field>
      <Field label="Название" error={errors.title}>
        {(p) => <Input {...p} {...bind("title")} />}
      </Field>
      <Field label="Исполнитель" error={errors.artist}>
        {(p) => <Input {...p} {...bind("artist")} />}
      </Field>
      <Field label="Что по ссылке">
        {(p) => (
          <Select {...p} {...bind("link_type")}>
            {Object.entries(LINK_TYPES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button type="submit" variant="primary" busy={busy} className="self-end">
        Добавить
      </Button>
    </form>
  );
}
