import { ArrowDownUp, LayoutGrid, List, Search, X } from "@/components/icons";
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { Button, ButtonLink } from "@/components/ui/Button";
import { DropArrow, Field, Input, Select, trigger } from "@/components/ui/Field";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "@/components/ui/Menu";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/States";
import { Invites } from "@/components/Invites";
import { WorkItems, WorkItemsSkeleton, type View } from "@/components/WorkItems";
import { STATUS, STATUSES } from "@/domain/media";
import { CategoryGrid, categoryPanel } from "@/components/CategoryPicker";
import { Toggle } from "@/components/ui/Toggle";
import { countOf, formatRating, WORKS } from "@/domain/format";
import {
  clearFilters,
  countActive,
  PAGE_SIZE,
  parseFilters,
  serializeFilters,
  SORT_LABELS,
  type LibraryFilters,
} from "@/domain/filters";
import { RATING_VALUES } from "@/domain/rating";
import type { SortConfig } from "@/domain/schemas";
import { cn } from "@/lib/cn";
import { usePreference } from "@/lib/hooks";

type Update = (patch: Partial<LibraryFilters>, options?: { replace?: boolean }) => void;

const toggle = <T,>(values: T[], value: T) =>
  values.includes(value) ? values.filter((v) => v !== value) : [...values, value];

export function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const filters = parseFilters(params);
  const [view, setView] = usePreference<View>("library-view", ["grid", "list"], "grid");
  const library = useQuery(queries.library(filters));

  // Любое изменение фильтра возвращает на первую страницу, если страница не задана явно.
  const update: Update = (patch, options) =>
    setParams(serializeFilters({ ...filters, page: 1, ...patch }), {
      replace: options?.replace,
      // Сразу, а не переходом: иначе галочки в фильтрах на миг откатываются.
      flushSync: true,
      preventScrollReset: patch.page === undefined,
    });

  const active = countActive(filters);
  const total = library.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Библиотека"
        meta={
          library.data && (
            <span role="status">
              {active > 0 ? "Подходит: " : ""}
              {countOf(total, WORKS)}
            </span>
          )
        }
        actions={<ViewToggle view={view} onChange={setView} />}
      />
      <Invites />
      <FilterBar filters={filters} update={update} active={active} />
      {library.isPending ? (
        <WorkItemsSkeleton view={view} />
      ) : library.isError ? (
        <ErrorState error={library.error} onRetry={library.refetch} />
      ) : library.data.items.length > 0 ? (
        <>
          <WorkItems
            items={library.data.items}
            view={view}
            label="Произведения"
            stale={library.isPlaceholderData}
            addable={filters.page === 1}
          />
          {pages > 1 && <Pagination page={filters.page} pages={pages} onChange={(page) => update({ page })} />}
        </>
      ) : total > 0 ? (
        <EmptyState
          title="Такой страницы нет"
          actions={<Button onClick={() => update({ page: 1 })}>На первую</Button>}
        />
      ) : active > 0 ? (
        <EmptyState
          title="Под эти фильтры ничего не подходит"
          actions={<Button onClick={() => update(clearFilters(filters))}>Сбросить фильтры</Button>}
        />
      ) : (
        <EmptyState
          title="Здесь будет ваша библиотека"
          actions={
            <ButtonLink to="/add" variant="primary">
              Добавить произведение
            </ButtonLink>
          }
        >
          Фильмы, сериалы, аниме, игры, книги и манга в одном месте. Достаточно ввести название.
        </EmptyState>
      )}
    </>
  );
}

export function ViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <Toggle
      label="Вид"
      value={view}
      onChange={onChange}
      options={[
        { value: "grid", label: "Сетка обложек", icon: <LayoutGrid aria-hidden /> },
        { value: "list", label: "Список", icon: <List aria-hidden /> },
      ]}
    />
  );
}

function SearchInput({ value, onChange }: { value: string; onChange: (query: string) => void }) {
  const [draft, setDraft] = useState(value);
  // Внешнее изменение (сброс, «Назад») важнее черновика; собственное эхо черновик не трогает.
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    if (value !== draft.trim()) setDraft(value);
  }
  useEffect(() => {
    if (draft.trim() === value) return;
    const timer = setTimeout(() => onChange(draft.trim()), 300);
    return () => clearTimeout(timer);
  }, [draft, value, onChange]);
  return (
    <div className="relative min-w-0 flex-1 basis-60">
      <Search
        aria-hidden
        className="pointer-events-none absolute z-1 top-1/2 left-3 size-4.5 -translate-y-1/2 text-ink-2"
      />
      <Input
        type="search"
        aria-label="Поиск по библиотеке"
        placeholder="Найти в библиотеке"
        maxLength={200}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="pl-10"
      />
    </div>
  );
}

interface FilterButtonProps {
  label: string;
  count: number;
  /** Ширина панели, если обычной мало. */
  className?: string;
  children: ReactNode;
}

function FilterButton({ label, count, className = "w-72", children }: FilterButtonProps) {
  return (
    <PopoverRoot>
      <PopoverTrigger
        className={cn(
          trigger,
          "inline-flex items-center gap-2 font-medium",
          count > 0 && "text-accent [--slip:var(--tag-on)]",
        )}
      >
        {label}
        {count > 0 && <span className="tabular-nums">{count}</span>}
        <DropArrow />
      </PopoverTrigger>
      <PopoverContent aria-label={`Фильтр: ${label.toLowerCase()}`} className={className}>
        {children}
      </PopoverContent>
    </PopoverRoot>
  );
}

function CheckList({
  options,
  selected,
  onToggle,
}: {
  options: { value: string; label: string; count?: number }[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div className="-m-1.5 max-h-72 overflow-x-hidden overflow-y-auto px-1">
      {options.map((o) => (
        <label key={o.value} className="paste-on flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-2">
          <input
            type="checkbox"
            className="tick"
            checked={selected.includes(o.value)}
            onChange={() => onToggle(o.value)}
          />
          <span className="min-w-0 flex-1 break-words">{o.label}</span>
          {o.count !== undefined && <span className="text-sm text-ink-2 tabular-nums">{o.count}</span>}
        </label>
      ))}
    </div>
  );
}

function YearRange({ filters, update }: { filters: LibraryFilters; update: Update }) {
  const [from, setFrom] = useState(filters.yearFrom?.toString() ?? "");
  const [to, setTo] = useState(filters.yearTo?.toString() ?? "");
  const parse = (value: string) => (/^-?\d{1,4}$/.test(value.trim()) ? Number(value) : null);
  const swapped = parse(from) !== null && parse(to) !== null && parse(from)! > parse(to)!;
  return (
    <form
      className="grid grid-cols-2 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        update(swapped ? { yearFrom: parse(to), yearTo: parse(from) } : { yearFrom: parse(from), yearTo: parse(to) });
      }}
    >
      <Field label="С года">
        {(p) => <Input {...p} inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} />}
      </Field>
      <Field label="По год">
        {(p) => <Input {...p} inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} />}
      </Field>
      <Button type="submit" size="sm" className="col-span-2">
        Применить
      </Button>
    </form>
  );
}

function RatingRange({ filters, update }: { filters: LibraryFilters; update: Update }) {
  const select = (label: string, key: "ratingMin" | "ratingMax") => (
    <Field label={label}>
      {(p) => (
        <Select
          {...p}
          disabled={filters.unrated}
          value={filters[key] ?? ""}
          onChange={(e) => update({ [key]: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Любая</option>
          {RATING_VALUES.map((v) => (
            <option key={v} value={v}>
              {formatRating(v)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
  return (
    <div className="grid grid-cols-2 gap-3">
      {select("От", "ratingMin")}
      {select("До", "ratingMax")}
      <label className="col-span-2 flex min-h-10 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="tick"
          checked={filters.unrated}
          onChange={(e) => update({ unrated: e.target.checked, ratingMin: null, ratingMax: null })}
        />
        Только без оценки
      </label>
    </div>
  );
}

export function SortSelect({
  sort,
  onChange,
  allowed,
}: {
  sort: SortConfig;
  onChange: (sort: SortConfig) => void;
  allowed: SortConfig["by"][];
}) {
  const info = SORT_LABELS[sort.by];
  const next = sort.dir === "asc" ? "desc" : "asc";
  return (
    <div className="flex gap-1.5">
      <Select
        aria-label="Сортировка"
        value={sort.by}
        className="w-52"
        onChange={(e) => {
          const by = e.target.value as SortConfig["by"];
          onChange({ by, dir: SORT_LABELS[by].first });
        }}
      >
        {allowed.map((by) => (
          <option key={by} value={by}>
            {SORT_LABELS[by].label}
          </option>
        ))}
      </Select>
      <Button
        size="icon"
        aria-label={`Порядок: ${info[sort.dir]}. Сменить на: ${info[next]}`}
        title={info[sort.dir]}
        onClick={() => onChange({ by: sort.by, dir: next })}
      >
        <ArrowDownUp
          aria-hidden
          className={cn("transition-[scale] duration-300 ease-settle", sort.dir === "asc" && "-scale-y-100")}
        />
      </Button>
    </div>
  );
}

function FilterBar({ filters, update, active }: { filters: LibraryFilters; update: Update; active: number }) {
  const facets = useQuery(queries.facets);
  const friends = useQuery(queries.friends);
  // Выбранный жанр остаётся в списке, даже если таких произведений больше нет.
  const known = facets.data?.genres ?? [];
  const genres = [
    ...known,
    ...filters.genres.filter((g) => !known.some((k) => k.name === g)).map((name) => ({ name, count: 0 })),
  ];
  const setQuery = (query: string) => update({ query }, { replace: true });

  return (
    <div className="mb-7 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <SearchInput value={filters.query} onChange={setQuery} />
        <SortSelect
          sort={filters.sort}
          onChange={(sort) => update({ sort })}
          allowed={["added_at", "updated_at", "title", "year", "rating"]}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <FilterButton label="Категория" count={filters.types.length} className={categoryPanel}>
          <CategoryGrid
            selected={filters.types}
            onPick={(type) => update({ types: toggle(filters.types, type) })}
            onAny={() => update({ types: [] })}
          />
        </FilterButton>
        <FilterButton label="Статус" count={filters.statuses.length}>
          <CheckList
            options={STATUSES.map((s) => ({ value: s, label: STATUS[s].label }))}
            selected={filters.statuses}
            onToggle={(s) => update({ statuses: toggle(filters.statuses, s as (typeof STATUSES)[number]) })}
          />
        </FilterButton>
        <FilterButton label="Жанр" count={filters.genres.length}>
          {genres.length ? (
            <CheckList
              options={genres.map((g) => ({ value: g.name, label: g.name, count: g.count }))}
              selected={filters.genres}
              onToggle={(g) => update({ genres: toggle(filters.genres, g) })}
            />
          ) : (
            <p className="text-ink-2">
              {facets.isError ? "Не удалось загрузить жанры." : "Жанры появятся вместе с произведениями."}
            </p>
          )}
        </FilterButton>
        <FilterButton label="Год" count={Number(filters.yearFrom !== null || filters.yearTo !== null)}>
          <YearRange key={`${filters.yearFrom}:${filters.yearTo}`} filters={filters} update={update} />
        </FilterButton>
        <FilterButton
          label="Моя оценка"
          count={Number(filters.ratingMin !== null || filters.ratingMax !== null || filters.unrated)}
        >
          <RatingRange filters={filters} update={update} />
        </FilterButton>
        {(filters.shared || (friends.data?.length ?? 0) > 0) && (
          <button
            type="button"
            aria-pressed={filters.shared}
            onClick={() => update({ shared: !filters.shared })}
            className={cn(trigger, "font-medium", filters.shared && "text-accent [--slip:var(--tag-on)]")}
          >
            С друзьями
          </button>
        )}
        {active > 0 && (
          <Button variant="ghost" onClick={() => update(clearFilters(filters))}>
            <X aria-hidden /> Сбросить
          </Button>
        )}
      </div>
    </div>
  );
}

function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  return (
    <nav aria-label="Страницы" className="mt-10 flex items-center justify-center gap-4">
      <Button disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Назад
      </Button>
      <span className="tabular-nums">
        {page} из {pages}
      </span>
      <Button disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Дальше
      </Button>
    </nav>
  );
}
