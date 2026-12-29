import { CircleCheck, ExternalLink, Search } from "@/components/icons";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { MEDIA, MEDIA_TYPES, PROVIDERS, type MediaType } from "@/domain/media";
import { formatYear } from "@/domain/format";
import type { SearchCandidate, SearchResult } from "@/domain/schemas";
import { cn } from "@/lib/cn";
import { Cover } from "./Cover";
import { Button, ButtonLink } from "./ui/Button";
import { Field, Input, Select } from "./ui/Field";
import { EmptyState, ErrorState, Loading } from "./ui/States";

export interface SearchParams {
  query: string;
  type: MediaType | null;
}

export function SearchForm({
  initial,
  busy,
  onSearch,
}: {
  initial: SearchParams;
  busy: boolean;
  onSearch: (params: SearchParams) => void;
}) {
  const [query, setQuery] = useState(initial.query);
  const [type, setType] = useState<MediaType | "">(initial.type ?? "");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (query.trim()) onSearch({ query: query.trim(), type: type || null });
  }
  return (
    <form onSubmit={submit} role="search" className="grid items-end gap-3 sm:grid-cols-[1fr_14rem_auto]">
      <Field label="Название">
        {(p) => (
          <Input
            {...p}
            type="search"
            autoFocus
            maxLength={200}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Можно с годом: Дюна 2021"
          />
        )}
      </Field>
      <Field label="Категория">
        {(p) => (
          <Select {...p} value={type} onChange={(e) => setType(e.target.value as MediaType | "")}>
            <option value="">Любая</option>
            {MEDIA_TYPES.map((t) => (
              <option key={t} value={t}>
                {MEDIA[t].label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button type="submit" variant="primary" busy={busy} disabled={!query.trim()}>
        {!busy && <Search aria-hidden />} Найти
      </Button>
    </form>
  );
}

const SOURCE_PROBLEMS: Record<string, string> = {
  not_configured: "не подключён",
  rate_limited: "просит подождать минуту",
  timeout: "не ответил вовремя",
  unavailable: "недоступен",
  bad_response: "прислал непонятный ответ",
  not_found: "недоступен",
};

function SourceProblems({ sources }: { sources: SearchResult["sources"] }) {
  // Google Books лишь дополняет Open Library: без ключа поиск книг работает, напоминать об этом незачем.
  const problems = sources.filter(
    (s) => s.status !== "ok" && !(s.status === "not_configured" && s.provider === "googlebooks"),
  );
  if (!problems.length) return null;
  return (
    <p role="status" className="rounded-control bg-surface-2 px-4 py-3">
      {problems.map((s) => `${s.name} ${SOURCE_PROBLEMS[s.status] ?? "недоступен"}`).join(", ")}.{" "}
      {problems.some((s) => s.status === "not_configured") && (
        <Link to="/settings#sources" className="underline underline-offset-2">
          Как подключить
        </Link>
      )}
    </p>
  );
}

function CandidateRow({
  item,
  index,
  linkedWorkId,
  pickLabel,
  onPick,
}: {
  item: SearchCandidate;
  index: number;
  linkedWorkId: string | undefined;
  pickLabel: string;
  onPick: () => void;
}) {
  const meta = [
    MEDIA[item.media_type].label,
    item.year !== null && formatYear(item.year),
    item.creators.slice(0, 2).join(", "),
    item.note,
  ].filter(Boolean);
  return (
    <li
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      className={cn("animate-rise flex gap-4 p-3 sm:p-4", item.is_best ? "clipping" : "border-b border-line-strong/60")}
    >
      <div className="w-18 shrink-0 sm:w-22">
        <Cover title={item.title} mediaType={item.media_type} url={item.cover_url} size="small" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {item.is_best && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-accent">
            <CircleCheck className="size-4" aria-hidden /> Скорее всего, это оно
          </p>
        )}
        <h3 className="text-lg leading-snug font-semibold break-words">{item.title}</h3>
        {item.original_title && item.original_title !== item.title && (
          <p className="text-ink-2 break-words">{item.original_title}</p>
        )}
        <p className="text-sm">{meta.join(" · ")}</p>
        {item.reasons.length > 0 && <p className="text-sm text-ink-2">{item.reasons.join(". ")}.</p>}
        {item.description && <p className="line-clamp-2 text-sm text-ink-2 max-sm:hidden">{item.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {linkedWorkId ? (
            <ButtonLink size="sm" to={`/work/${linkedWorkId}`}>
              Уже в библиотеке, открыть
            </ButtonLink>
          ) : (
            <Button
              size="sm"
              variant={item.is_best ? "primary" : "secondary"}
              onClick={onPick}
              aria-label={`${pickLabel}: ${item.title}${item.year ? `, ${item.year}` : ""}, ${MEDIA[item.media_type].label.toLowerCase()}`}
            >
              {pickLabel}
            </Button>
          )}
          <a
            href={item.source_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1 px-1 text-sm text-ink-2 underline underline-offset-2 hover:text-ink"
          >
            {PROVIDERS[item.provider]} <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </li>
  );
}

interface ResultsProps extends SearchParams {
  pickLabel: string;
  onPick: (item: SearchCandidate) => void;
  /** Куда идти, если ничего не подошло. */
  manual?: { to: string; label: string };
}

export function SearchResults({ query, type, pickLabel, onPick, manual }: ResultsProps) {
  const search = useQuery(queries.catalogSearch(query, type));
  const items = search.data?.candidates ?? [];
  const linked = useQuery(queries.linked(items.map((c) => c.external_id)));
  const manualLink = manual && <ButtonLink to={manual.to}>{manual.label}</ButtonLink>;

  if (search.isFetching) return <Loading label="Ищем в каталогах…" />;
  if (search.isError) {
    return (
      <div className="flex flex-col items-start gap-4">
        <ErrorState title="Поиск не сработал" error={search.error} onRetry={search.refetch} />
        {manualLink}
      </div>
    );
  }
  if (!search.data) return null;

  const allFailed = search.data.sources.every((s) => s.status !== "ok");
  return (
    <div className="flex flex-col gap-4">
      <SourceProblems sources={search.data.sources} />
      {items.length === 0 ? (
        <EmptyState
          title={allFailed ? "Каталоги сейчас не отвечают" : "Ничего не нашлось"}
          actions={
            <>
              {manualLink}
              {allFailed && <Button onClick={() => search.refetch()}>Повторить поиск</Button>}
            </>
          }
        >
          {allFailed
            ? "Библиотека работает как обычно. Запись можно создать вручную, а к источнику привязать позже."
            : "Попробуйте оригинальное название, уберите лишние слова или выберите другую категорию."}
        </EmptyState>
      ) : (
        <>
          <ul className="flex flex-col gap-3" aria-label="Результаты поиска">
            {items.map((item, index) => (
              <CandidateRow
                key={`${item.provider}:${item.external_id}`}
                item={item}
                index={index}
                linkedWorkId={linked.data?.get(`${item.provider}:${item.external_id}`)}
                pickLabel={pickLabel}
                onPick={() => onPick(item)}
              />
            ))}
          </ul>
          {manualLink && <p className="flex flex-wrap items-center gap-3 text-ink-2">Нет подходящего? {manualLink}</p>}
        </>
      )}
    </div>
  );
}
