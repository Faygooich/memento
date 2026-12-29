import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { adoptWork } from "@/api/company";
import { queries, useLibraryMutation } from "@/api/queries";
import { CategoryGrid, categoryPanel } from "@/components/CategoryPicker";
import { CompanyDialog, NewCompanyDialog } from "@/components/CompanyDialog";
import { Cover } from "@/components/Cover";
import { Plus, X } from "@/components/icons";
import { LibraryTabs } from "@/components/LibraryTabs";
import { PersonScrap, PersonTag, StatusMark } from "@/components/People";
import { RatingPicker } from "@/components/RatingPicker";
import { usePersonalFields } from "@/components/WorkActions";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/ui/States";
import { Toggle } from "@/components/ui/Toggle";
import { useToast } from "@/components/ui/Toast";
import { criticsOfTen } from "@/domain/compare";
import { countOf, formatRating, formatYear, WORKS } from "@/domain/format";
import { MEDIA } from "@/domain/media";
import { nameOf, type Company, type Member, type PersonStats, type TableMark, type TableRow } from "@/domain/people";
import {
  isFiltered,
  parseTable,
  serializeTable,
  TABLE_PAGE,
  TABLE_SORT_LABELS,
  TABLE_SORTS,
  type TableFilters,
} from "@/domain/table-filters";
import { cn } from "@/lib/cn";
import { FilterButton, Pagination, SearchInput, SortSelect } from "./LibraryPage";

export function SharedPage() {
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const companies = useQuery(queries.companies);
  const company = companies.data?.find((c) => c.id === params.get("company")) ?? companies.data?.[0];

  return (
    <>
      {companies.isPending || companies.isError ? (
        <>
          <PageHeader title="Общая таблица" actions={<LibraryTabs />} />
          {companies.isError ? <ErrorState error={companies.error} onRetry={companies.refetch} /> : <Loading />}
        </>
      ) : company ? (
        <CompanyTable key={company.id} company={company} all={companies.data} onNew={() => setCreating(true)} />
      ) : (
        <>
          <PageHeader title="Общая таблица" actions={<LibraryTabs />} />
          <EmptyState
            title="Соберите компанию"
            actions={
              <Button variant="primary" onClick={() => setCreating(true)}>
                Создать компанию
              </Button>
            }
          >
            Друзья вступают по одной ссылке, и ваши библиотеки складываются в таблицу: кто что посмотрел, что поставил и
            где разошёлся с сайтами. Заметки остаются личными.
          </EmptyState>
        </>
      )}
      <NewCompanyDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(id) => {
          setCreating(false);
          setParams({ company: id });
        }}
      />
    </>
  );
}

const SHOW_OPTIONS = [
  { value: "all", label: "Всё" },
  { value: "common", label: "Общее" },
  { value: "new", label: "Новое для меня" },
] as const;

function CompanyTable({ company, all, onNew }: { company: Company; all: Company[]; onNew: () => void }) {
  const [params, setParams] = useSearchParams();
  const [managing, setManaging] = useState(false);
  const filters = parseTable(params);
  const table = useQuery(queries.table(company.id, filters));
  const alone = company.members.length === 1;
  const explicit = all.length > 1 ? company.id : null;

  const update = (patch: Partial<TableFilters>, options?: { replace?: boolean }) =>
    setParams(serializeTable({ ...filters, page: 1, ...patch }, explicit), {
      replace: options?.replace,
      flushSync: true,
      preventScrollReset: patch.page === undefined,
    });
  const reset = () => update({ query: "", types: [], show: "all" });
  const total = table.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / TABLE_PAGE));

  return (
    <>
      <PageHeader
        title="Общая таблица"
        meta={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {all.length > 1 ? (
              <Select
                aria-label="Компания"
                className="w-64 max-w-full"
                value={company.id}
                onChange={(e) => setParams({ company: e.target.value })}
              >
                {all.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            ) : (
              <span className="font-semibold break-words text-ink">{company.name}</span>
            )}
            {table.data && (
              <span role="status">
                {isFiltered(filters) ? "Подходит: " : ""}
                {countOf(total, WORKS)}
              </span>
            )}
          </span>
        }
        actions={<LibraryTabs />}
      />
      <People company={company} onManage={() => setManaging(true)} />
      <div className="mt-8 mb-6 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <SearchInput
            label="Поиск по общей таблице"
            placeholder="Найти в общей таблице"
            value={filters.query}
            onChange={(query) => update({ query }, { replace: true })}
          />
          <SortSelect
            sort={filters.sort}
            onChange={(sort) => update({ sort })}
            labels={TABLE_SORT_LABELS}
            allowed={TABLE_SORTS}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <FilterButton label="Категория" count={filters.types.length} className={categoryPanel}>
            <CategoryGrid
              selected={filters.types}
              onPick={(type) =>
                update({
                  types: filters.types.includes(type)
                    ? filters.types.filter((t) => t !== type)
                    : [...filters.types, type],
                })
              }
              onAny={() => update({ types: [] })}
            />
          </FilterButton>
          {!alone && (
            <Toggle
              label="Что показать"
              value={filters.show}
              onChange={(show) => update({ show })}
              options={[...SHOW_OPTIONS]}
            />
          )}
          {isFiltered(filters) && (
            <Button variant="ghost" onClick={reset}>
              <X aria-hidden /> Сбросить
            </Button>
          )}
        </div>
      </div>

      {table.isPending ? (
        <Loading />
      ) : table.isError ? (
        <ErrorState error={table.error} onRetry={table.refetch} />
      ) : table.data.items.length > 0 ? (
        <>
          <Grid members={company.members} rows={table.data.items} stale={table.isPlaceholderData} />
          {pages > 1 && <Pagination page={filters.page} pages={pages} onChange={(page) => update({ page })} />}
        </>
      ) : total > 0 ? (
        <EmptyState
          title="Такой страницы нет"
          actions={<Button onClick={() => update({ page: 1 })}>На первую</Button>}
        />
      ) : isFiltered(filters) ? (
        <EmptyState
          title={
            filters.show === "new" && !filters.query && !filters.types.length
              ? "Вы видели всё, что видели друзья"
              : "Под эти фильтры ничего не подходит"
          }
          actions={<Button onClick={reset}>Показать всё</Button>}
        />
      ) : (
        <EmptyState
          title="Таблица пока пустая"
          actions={
            <ButtonLink to="/add" variant="primary">
              Добавить произведение
            </ButtonLink>
          }
        >
          Здесь появится всё, что есть в библиотеках компании.
        </EmptyState>
      )}
      <CompanyDialog
        company={company}
        open={managing}
        onOpenChange={setManaging}
        onNew={() => {
          setManaging(false);
          onNew();
        }}
        onLeft={() => {
          setManaging(false);
          setParams({});
        }}
      />
    </>
  );
}

// --- Люди: кто с кем сходится ---------------------------------------------------

const RATINGS = ["оценка", "оценки", "оценок"] as const;

/** «на 0,6 строже сайтов» / «как сайты». */
function leanText(lean: number): string {
  if (lean === 0) return "в среднем как сайты";
  return `на\u00a0${formatRating(Math.abs(lean))} ${lean > 0 ? "добрее" : "строже"} сайтов`;
}

function People({ company, onManage }: { company: Company; onManage: () => void }) {
  const stats = useQuery(queries.people(company.id));
  const alone = company.members.length === 1;
  // На телефоне подробности о восьмерых отодвинули бы таблицу на два экрана: там они открываются по просьбе.
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-label="Люди"
      className={cn("flex flex-wrap items-start", open ? "gap-x-8 gap-y-5" : "gap-2 md:gap-x-8 md:gap-y-5")}
    >
      <ul className="contents">
        {company.members.map((member) => (
          <li key={member.user_id} className={cn("max-w-full md:min-w-36", open && "max-md:w-full")}>
            <PersonTag person={member} />
            {stats.data?.[member.user_id] && (
              <div className={cn(!open && "max-md:hidden")}>
                <PersonFacts member={member} stats={stats.data[member.user_id]!} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {!alone && (
        <Button size="sm" className="md:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Свернуть" : "Кто с кем сходится"}
        </Button>
      )}
      <Button variant={alone ? "primary" : "secondary"} size={alone ? "md" : "sm"} onClick={onManage}>
        {alone ? (
          "Позвать друзей"
        ) : (
          <>
            <Plus aria-hidden /> Люди
          </>
        )}
      </Button>
    </section>
  );
}

function PersonFacts({ member, stats }: { member: Member; stats: PersonStats }) {
  const lines = [
    stats.rated > 0
      ? `${countOf(stats.rated, RATINGS)}, в среднем\u00a0${formatRating(stats.average!)}`
      : "Пока без оценок",
    !member.is_me &&
      stats.common > 0 &&
      (stats.distance === 0
        ? `с вами сходится во всём (${stats.common})`
        : `с вами расходится на\u00a0${formatRating(stats.distance!)}`),
    stats.sites_common > 0 && leanText(stats.sites_lean!),
  ].filter(Boolean);
  return (
    <p className="mt-1.5 text-sm text-ink-2">
      {lines.map((line, i) => (
        <span key={i} className="block">
          {line}
        </span>
      ))}
    </p>
  );
}

// --- Таблица ----------------------------------------------------------------------

/** Больше стольких столбцов имя не помещается на телефоне: остаётся первая буква. */
const ROOMY = 6;
/** Больше стольких — и планшету нужна раскладка в два этажа, а клочки на телефоне ужимаются под столбец. */
const CROWDED = 8;
/** С этой разницы строка отмечается как спорная. */
const DISPUTE = 3;

interface Extra {
  key: "average" | "critics" | "audience";
  label: string;
  short: string;
  value: (row: TableRow) => number | null;
}
const EXTRAS: Extra[] = [
  { key: "average", label: "Вместе", short: "Все", value: (row) => row.average },
  { key: "critics", label: "Критики", short: "Кр.", value: (row) => criticsOfTen(row.critics) },
  { key: "audience", label: "Зрители", short: "Зр.", value: (row) => row.audience },
];

// Роли заданы явно: display: grid отнимает у настоящей таблицы её смысл в программах чтения с экрана.
// Узко — название над оценками, широко — слева от них.
const rowBase = "grid items-center grid-cols-[repeat(var(--cols),minmax(0,1fr))] ";
interface Layout {
  row: string;
  title: string;
  corner: string;
  scrap: string;
}
const NORMAL: Layout = {
  row: rowBase + "gap-x-1 md:gap-x-2 md:grid-cols-[minmax(14rem,1fr)_repeat(var(--cols),minmax(2.75rem,5.25rem))]",
  title: "max-md:col-span-full",
  corner: "max-md:sr-only",
  scrap: "size-8 text-sm",
};
const TWO_STOREY: Layout = {
  row: rowBase + "gap-x-0.5 lg:gap-x-2 lg:grid-cols-[minmax(14rem,1fr)_repeat(var(--cols),minmax(2.75rem,5.25rem))]",
  title: "max-lg:col-span-full",
  corner: "max-lg:sr-only",
  scrap: "h-8 w-full max-w-8 text-xs sm:text-sm",
};

function Grid({ members, rows, stale }: { members: Member[]; rows: TableRow[]; stale: boolean }) {
  // Столбец сайтов без единого числа на странице только отнимал бы место.
  const extras = useMemo(
    () => EXTRAS.filter((e) => e.key === "average" || rows.some((row) => e.value(row) !== null)),
    [rows],
  );
  const cols = members.length + extras.length;
  const tight = cols > ROOMY;
  const layout = cols > CROWDED ? TWO_STOREY : NORMAL;
  return (
    <div
      role="table"
      aria-label="Оценки компании"
      aria-busy={stale || undefined}
      style={{ "--cols": cols } as CSSProperties}
      className={cn("transition-opacity", stale && "opacity-60")}
    >
      <div role="rowgroup" className="sticky top-19 z-10">
        <div role="row" className={cn(layout.row, "strip min-h-11 py-1 [--strip:var(--surface)] md:min-h-12")}>
          <span role="columnheader" className={cn("pl-3 text-sm font-medium", layout.corner)}>
            Произведение
          </span>
          {members.map((member) => (
            <span
              role="columnheader"
              key={member.user_id}
              title={nameOf(member)}
              className="grid min-w-0 justify-items-center"
            >
              {tight && (
                <PersonScrap color={member.color} className={cn(layout.scrap, "md:hidden")}>
                  <span aria-hidden>{[...nameOf(member)][0]}</span>
                </PersonScrap>
              )}
              <PersonTag person={member} className={cn("max-md:px-2 max-md:text-xs", tight && "max-md:sr-only")} />
            </span>
          ))}
          {extras.map((extra) => (
            <span
              role="columnheader"
              key={extra.key}
              title={extra.label}
              className="min-w-0 truncate text-center text-xs font-medium md:text-sm"
            >
              {tight ? (
                <>
                  <span aria-hidden className="md:hidden">
                    {extra.short}
                  </span>
                  <span className="max-md:sr-only">{extra.label}</span>
                </>
              ) : (
                extra.label
              )}
            </span>
          ))}
        </div>
      </div>
      <div role="rowgroup">
        {rows.map((row) => (
          <Row key={row.key} row={row} members={members} extras={extras} layout={layout} />
        ))}
      </div>
    </div>
  );
}

function Row({ row, members, extras, layout }: { row: TableRow; members: Member[]; extras: Extra[]; layout: Layout }) {
  const marks = new Map(row.marks.map((m) => [m.user_id, m]));
  return (
    <div role="row" className={cn(layout.row, "gap-y-1.5 border-b border-line py-2 last:border-0")}>
      <div role="rowheader" className={cn("min-w-0", layout.title)}>
        <Title row={row} />
      </div>
      {members.map((member) => (
        <div role="cell" key={member.user_id} className="grid min-h-9 min-w-0 place-items-center">
          {member.is_me ? (
            <MyCell row={row} mark={marks.get(member.user_id)} member={member} scrap={layout.scrap} />
          ) : (
            <TheirCell mark={marks.get(member.user_id)} member={member} scrap={layout.scrap} />
          )}
        </div>
      ))}
      {extras.map((extra) => {
        const value = extra.value(row);
        return (
          <div
            role="cell"
            key={extra.key}
            className={cn("text-center tabular-nums", extra.key === "average" ? "font-semibold" : "text-ink-2")}
          >
            {value === null ? <Nothing /> : formatRating(value)}
          </div>
        );
      })}
    </div>
  );
}

const Nothing = ({ children = "нет" }: { children?: ReactNode }) => (
  <span className="text-ink-2">
    <span aria-hidden>–</span>
    <span className="sr-only">{children}</span>
  </span>
);

function Title({ row }: { row: TableRow }) {
  const content = (
    <>
      <span className="w-9 shrink-0 md:w-10">
        <Cover title={row.display_title} mediaType={row.media_type} url={row.cover_url} size="small" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 leading-snug font-medium break-words" title={row.display_title}>
          {row.display_title}
        </span>
        <span className="block text-sm text-ink-2">
          {[
            MEDIA[row.media_type].label,
            row.release_year !== null && formatYear(row.release_year),
            row.spread !== null && row.spread >= DISPUTE && `разошлись на\u00a0${formatRating(row.spread)}`,
            row.marks.some((m) => m.is_private) && "скрыто от друзей",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
    </>
  );
  const className = "flex items-center gap-3 rounded-cover";
  // Чужой карточки не существует: пока произведения нет в своей библиотеке, открывать нечего.
  return row.is_mine ? (
    <Link to={`/work/${row.work_id}`} viewTransition className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

interface CellProps {
  mark: TableMark | undefined;
  member: Member;
  scrap: string;
}

function TheirCell({ mark, member, scrap }: CellProps) {
  if (!mark) return <Nothing>нет в библиотеке</Nothing>;
  if (mark.rating === null) return <StatusMark status={mark.status} />;
  return (
    <PersonScrap color={member.color} className={scrap}>
      {formatRating(mark.rating)}
    </PersonScrap>
  );
}

function MyCell({ row, mark, member, scrap }: CellProps & { row: TableRow }) {
  if (!mark) return <Adopt row={row} />;
  return <MyRating row={row} mark={mark} member={member} scrap={scrap} />;
}

function MyRating({ row, mark, member, scrap }: CellProps & { row: TableRow; mark: TableMark }) {
  const personal = usePersonalFields(row.work_id, { status: mark.status, personal_rating: mark.rating });
  return (
    <RatingPicker
      compact
      className="w-full max-w-9 min-w-0! px-0!"
      value={personal.rating}
      context={row.display_title}
      onChange={(personal_rating) => personal.change({ personal_rating })}
      face={(value) => (
        <PersonScrap color={member.color} className={scrap}>
          {formatRating(value)}
        </PersonScrap>
      )}
    />
  );
}

function Adopt({ row }: { row: TableRow }) {
  const toast = useToast();
  const adopt = useLibraryMutation(adoptWork);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="max-w-full min-w-0!"
      aria-label={`Добавить себе: ${row.display_title}`}
      title="Добавить себе в планы"
      busy={adopt.isPending}
      onClick={() =>
        adopt.mutate(row, {
          onSuccess: () => toast.success(`«${row.display_title}» у вас в планах`),
          onError: toast.error,
        })
      }
    >
      {!adopt.isPending && <Plus aria-hidden />}
    </Button>
  );
}
