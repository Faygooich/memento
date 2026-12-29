import {
  Lock,
  Plus,
  EllipsisVertical,
  ExternalLink,
  FolderPlus,
  Pencil,
  RefreshCw,
  Replace,
  Trash2,
} from "@/components/icons";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { queries, useKnownItem, useLibraryMutation } from "@/api/queries";
import { applyMetadata, updatePersonal, updateWork } from "@/api/library";
import { getMetadata } from "@/api/catalog";
import { Cover } from "@/components/Cover";
import { RatingPicker } from "@/components/RatingPicker";
import { PersonTag } from "@/components/People";
import { RatingsSection } from "@/components/RatingsSection";
import { SoundtracksSection } from "@/components/SoundtracksSection";
import { ShareDialog } from "@/components/ShareDialog";
import { StatusPicker } from "@/components/StatusPicker";
import { SearchForm, SearchResults, type SearchParams } from "@/components/CandidateSearch";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Textarea } from "@/components/ui/Field";
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";
import { EmptyState, ErrorState, Loading, PageHeader, Section } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useFriendMarks } from "@/lib/friends";
import { CollectionsDialog, DeleteWorkDialog, usePersonalFields } from "@/components/WorkActions";
import { WorkFormFields } from "@/components/WorkFormFields";
import { MEDIA, PROVIDERS, ROLE_CODES, ROLES } from "@/domain/media";
import { countOf, formatDate, formatDay, formatYear } from "@/domain/format";
import type { SearchCandidate, Work } from "@/domain/schemas";
import { changedFields, parseWorkForm, toForm, type FieldErrors } from "@/domain/work-form";

function WorkNotFound() {
  return (
    <EmptyState title="Такого произведения нет" actions={<ButtonLink to="/library">В библиотеку</ButtonLink>}>
      Возможно, его удалили или ссылка неверна.
    </EmptyState>
  );
}

export function WorkPage() {
  const { id = "" } = useParams();
  const work = useQuery(queries.work(id));
  const known = useKnownItem(id);
  const shown = work.data ?? known;
  if (work.isError)
    return work.error.message === "work_not_found" ? (
      <WorkNotFound />
    ) : (
      <ErrorState error={work.error} onRetry={work.refetch} />
    );
  if (!shown) return <Loading />;
  // Пока грузится карточка, видно то, что известно из списка. Обложка при этом обязана остаться тем же
  // элементом: если React заменит её посреди перелёта, браузер оборвёт весь переход.
  return (
    <article key={id} className="grid gap-x-10 gap-y-6 md:grid-cols-[15rem_1fr] lg:grid-cols-[17rem_1fr]">
      <div className="flex flex-col gap-3 max-md:grid max-md:grid-cols-[min(8rem,32vw)_1fr] max-md:gap-4">
        <Cover
          title={shown.display_title}
          mediaType={shown.media_type}
          url={shown.cover_url}
          size="large"
          morph
          className="pasted"
        />
        {work.data && <WorkControls work={work.data} />}
      </div>
      <div className="max-w-3xl min-w-0">
        {work.data ? (
          <WorkDetails work={work.data} />
        ) : (
          <>
            <h1 className="font-display text-display uppercase text-balance break-words">{shown.display_title}</h1>
            <Loading />
          </>
        )}
      </div>
    </article>
  );
}

function facts(work: Work): string[] {
  const { runtime_minutes: runtime, seasons, episodes, pages } = work.metadata as Record<string, number | undefined>;
  return [
    MEDIA[work.media_type].label,
    work.release_date ? formatDay(work.release_date) : work.release_year !== null ? formatYear(work.release_year) : "",
    runtime ? `${runtime} мин` : "",
    seasons ? countOf(seasons, ["сезон", "сезона", "сезонов"]) : "",
    episodes ? countOf(episodes, ["серия", "серии", "серий"]) : "",
    pages ? countOf(pages, ["страница", "страницы", "страниц"]) : "",
  ].filter(Boolean);
}

/** Личное: статус, оценка, коллекции и кто из друзей здесь же. */
function WorkControls({ work }: { work: Work }) {
  const [choosing, setChoosing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const friends = useFriendMarks([work.id])[work.id] ?? [];
  const personal = usePersonalFields(work.id, work);
  return (
    <div className="flex min-w-0 flex-col gap-2.5 md:mt-1">
      <StatusPicker
        value={personal.status}
        context={work.display_title}
        onChange={(status) => personal.change({ status })}
      />
      <RatingPicker
        value={personal.rating}
        context={work.display_title}
        onChange={(personal_rating) => personal.change({ personal_rating })}
      />
      <Button onClick={() => setChoosing(true)} className="justify-start">
        <FolderPlus aria-hidden /> В коллекции
      </Button>
      {work.collections.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Входит в коллекции">
          {work.collections.map((c) => (
            <li key={c.id}>
              <Link
                to={`/collections/${c.id}`}
                className="inline-flex min-h-8 items-center rounded-control bg-surface-2 px-2.5 text-sm break-words hover:bg-accent-soft"
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Button onClick={() => setInviting(true)} className="justify-start">
        <Plus aria-hidden /> Позвать друзей
      </Button>
      {friends.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Друзья на этом произведении">
          {friends.map((friend) => (
            <li key={friend.user_id} className="max-w-full">
              <PersonTag person={friend} />
            </li>
          ))}
        </ul>
      )}
      <CollectionsDialog work={{ id: work.id, title: work.display_title }} open={choosing} onOpenChange={setChoosing} />
      <ShareDialog work={{ id: work.id, title: work.display_title }} open={inviting} onOpenChange={setInviting} />
    </div>
  );
}

function WorkDetails({ work }: { work: Work }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const close = (open: boolean) => !open && setDialog(null);
  const source = work.external_ids[0];
  const refresh = useLibraryMutation(async () =>
    applyMetadata(work.id, await getMetadata(source!.provider, source!.external_id)),
  );

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-display uppercase text-balance break-words">{work.display_title}</h1>
          {work.original_title && work.original_title !== work.display_title && (
            <p className="mt-1 text-lg text-ink-2 break-words">{work.original_title}</p>
          )}
        </div>
        <MenuRoot>
          <MenuTrigger asChild>
            <Button size="icon" variant="ghost" aria-label="Действия с карточкой">
              <EllipsisVertical aria-hidden />
            </Button>
          </MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={() => setDialog("edit")}>
              <Pencil aria-hidden /> Исправить сведения
            </MenuItem>
            {source && (
              <MenuItem
                disabled={refresh.isPending}
                onSelect={() =>
                  refresh.mutate(undefined, {
                    onSuccess: () => toast.success("Сведения обновлены"),
                    onError: toast.error,
                  })
                }
              >
                <RefreshCw aria-hidden /> Обновить из {PROVIDERS[source.provider] ?? source.provider}
              </MenuItem>
            )}
            <MenuItem onSelect={() => navigate(`/work/${work.id}/match`)}>
              <Replace aria-hidden /> {source ? "Выбрать другое совпадение" : "Привязать к каталогу"}
            </MenuItem>
            <MenuSeparator />
            <MenuItem danger onSelect={() => setDialog("delete")}>
              <Trash2 aria-hidden /> Удалить из библиотеки
            </MenuItem>
          </MenuContent>
        </MenuRoot>
      </header>

      <p className="mt-3">{facts(work).join(" · ")}</p>
      {work.genres.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Жанры">
          {work.genres.map((genre) => (
            <li key={genre}>
              <Link
                to={`/library?${new URLSearchParams({ genre })}`}
                className="slip inline-flex min-h-8 items-center px-3 text-sm [--slip:var(--tag)]"
              >
                {genre}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {refresh.isPending && <Loading label="Обновляем сведения…" className="py-3" />}
      {work.description ? (
        <p className="mt-5 max-w-prose whitespace-pre-line">{work.description}</p>
      ) : (
        <p className="mt-5 text-ink-2">Описания нет.</p>
      )}

      <NotesSection key={work.notes} work={work} />
      <RatingsSection work={work} />
      <PeopleSection work={work} />
      <SoundtracksSection work={work} />
      <AboutSection work={work} />

      <Dialog open={dialog === "edit"} onOpenChange={close} title="Исправить сведения" wide>
        <EditForm work={work} onClose={() => setDialog(null)} />
      </Dialog>
      <DeleteWorkDialog
        work={{ id: work.id, title: work.display_title }}
        open={dialog === "delete"}
        onOpenChange={close}
        onDeleted={() => navigate("/library", { replace: true })}
      />
    </>
  );
}

function NotesSection({ work }: { work: Work }) {
  const toast = useToast();
  const [draft, setDraft] = useState(work.notes);
  const save = useLibraryMutation(async (notes: string) => {
    await updatePersonal(work.id, { notes });
    // Здесь, а не в onSuccess: обновлённая карточка пересоздаёт раздел, и тот вызов мог не дойти.
    toast.success("Заметка сохранена");
  });
  const dirty = draft !== work.notes;
  const submit = () => save.mutate(draft, { onError: toast.error });
  return (
    <Section title="Заметка">
      <Textarea
        aria-label="Моя заметка"
        value={draft}
        maxLength={20000}
        rows={Math.min(14, Math.max(3, draft.split("\n").length + 1))}
        placeholder="Впечатления, цитаты, на чём остановились. Видно только вам."
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && dirty) submit();
        }}
        className="max-w-prose"
      />
      {dirty && (
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="primary" busy={save.isPending} onClick={submit}>
            Сохранить заметку
          </Button>
          <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => setDraft(work.notes)}>
            Отменить
          </Button>
        </div>
      )}
    </Section>
  );
}

const VISIBLE_CAST = 8;

function PeopleSection({ work }: { work: Work }) {
  const [expanded, setExpanded] = useState(false);
  if (!work.people.length) return null;
  const groups = ROLE_CODES.map((role) => ({ role, people: work.people.filter((p) => p.role === role) })).filter(
    (g) => g.people.length,
  );
  const crew = groups.filter((g) => g.role !== "actor" && g.role !== "voice_actor");
  const cast = groups.filter((g) => g.role === "actor" || g.role === "voice_actor");
  return (
    <Section title="Создатели и персонажи">
      {crew.length > 0 && (
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr]">
          {crew.map(({ role, people }) => (
            <div key={role} className="contents">
              <dt className="text-ink-2">{people.length > 1 ? ROLES[role].plural : ROLES[role].label}</dt>
              <dd className="max-sm:mb-2">{people.map((p) => p.name).join(", ")}</dd>
            </div>
          ))}
        </dl>
      )}
      {cast.map(({ role, people }) => (
        <div key={role} className="mt-5">
          <h3 className="mb-2 font-semibold">{ROLES[role].plural}</h3>
          <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {(expanded ? people : people.slice(0, VISIBLE_CAST)).map((p) => (
              <li key={p.id} className="flex flex-col border-b border-line pb-2">
                <span>{p.name}</span>
                {p.character_name && <span className="text-sm text-ink-2">{p.character_name}</span>}
              </li>
            ))}
          </ul>
          {people.length > VISIBLE_CAST && (
            <Button size="sm" variant="ghost" className="mt-2 -ml-3" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Свернуть" : `Показать всех (${people.length})`}
            </Button>
          )}
        </div>
      ))}
    </Section>
  );
}

const FIELD_NAMES: Record<string, string> = {
  media_type: "категория",
  display_title: "название",
  original_title: "оригинальное название",
  description: "описание",
  release_date: "дата",
  release_year: "год",
  cover_url: "обложка",
  genres: "жанры",
  alt_titles: "другие названия",
  people: "участники",
};

function AboutSection({ work }: { work: Work }) {
  return (
    <Section title="Источники и названия">
      <div className="flex flex-col gap-3 text-ink-2">
        {work.external_ids.map((source) => (
          <p key={source.provider}>
            Сведения:{" "}
            {source.source_url ? (
              <a
                href={source.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-ink underline underline-offset-2"
              >
                {PROVIDERS[source.provider] ?? source.provider} <ExternalLink className="size-3.5" aria-hidden />
              </a>
            ) : (
              (PROVIDERS[source.provider] ?? source.provider)
            )}
            , обновлены {formatDate(source.last_synced_at)}
          </p>
        ))}
        {work.external_ids.length === 0 && <p>Карточка создана вручную.</p>}
        {work.external_ids.length > 0 && work.locked_fields.length > 0 && (
          <p className="flex items-start gap-1.5">
            <Lock className="mt-1 size-3.5 shrink-0" aria-hidden /> Исправлено вами и не перезаписывается:{" "}
            {work.locked_fields.map((f) => FIELD_NAMES[f] ?? f).join(", ")}
          </p>
        )}
        {work.alt_titles.length > 0 && <p className="break-words">Другие названия: {work.alt_titles.join("; ")}</p>}
        <p>В библиотеке с {formatDate(work.added_at)}</p>
      </div>
    </Section>
  );
}

function EditForm({ work, onClose }: { work: Work; onClose: () => void }) {
  const toast = useToast();
  const [initial] = useState(() => toForm(work));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const save = useLibraryMutation((patch: Parameters<typeof updateWork>[1]) => updateWork(work.id, patch));

  async function submit() {
    const parsed = parseWorkForm(values);
    if ("errors" in parsed) return setErrors(parsed.errors);
    setErrors({});
    const patch = changedFields(initial, parsed.data);
    if (Object.keys(patch).length) {
      try {
        await save.mutateAsync(patch);
        toast.success("Изменения сохранены");
      } catch (error) {
        return toast.error(error);
      }
    }
    onClose();
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <WorkFormFields values={values} errors={errors} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>Отмена</Button>
        <Button type="submit" variant="primary" busy={save.isPending}>
          Сохранить
        </Button>
      </div>
    </form>
  );
}

/** Исправление ошибочно выбранного результата. */
export function MatchPage() {
  const { id = "" } = useParams();
  const work = useQuery(queries.work(id));
  const navigate = useNavigate();
  const toast = useToast();
  const [search, setSearch] = useState<SearchParams | null>(null);
  const relink = useLibraryMutation(async (item: SearchCandidate) =>
    applyMetadata(id, await getMetadata(item.provider, item.external_id), true),
  );

  if (work.isPending) return <Loading />;
  if (work.isError)
    return work.error.message === "work_not_found" ? (
      <WorkNotFound />
    ) : (
      <ErrorState error={work.error} onRetry={work.refetch} />
    );
  const params = search ?? { query: work.data.display_title, type: work.data.media_type };

  return (
    <>
      <PageHeader
        title="Выбрать совпадение"
        meta={
          <>
            Сведения карточки «
            <Link to={`/work/${id}`} className="text-ink underline underline-offset-2">
              {work.data.display_title}
            </Link>
            » заменятся выбранными, ваши правки в них тоже. Оценка, статус, заметка и коллекции останутся.
          </>
        }
      />
      <div className="flex max-w-4xl flex-col gap-6">
        <SearchForm initial={params} busy={false} onSearch={setSearch} />
        {relink.isPending ? (
          <Loading label="Заменяем сведения…" />
        ) : (
          <SearchResults
            {...params}
            pickLabel="Заменить на это"
            onPick={(item) =>
              relink.mutate(item, {
                onSuccess: () => {
                  toast.success("Сведения заменены");
                  navigate(`/work/${id}`, { replace: true });
                },
                onError: toast.error,
              })
            }
          />
        )}
      </div>
    </>
  );
}
