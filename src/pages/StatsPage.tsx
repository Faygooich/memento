import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/ui/States";
import { countOf, formatCount, formatRating, WORKS } from "@/domain/format";
import { MEDIA, MEDIA_TYPES, STATUS, STATUSES } from "@/domain/media";
import { addedByMonth, addedByYear, type Bucket } from "@/domain/stats";
import { cn } from "@/lib/cn";
import { usePageTitle } from "@/lib/hooks";

export function StatsPage() {
  usePageTitle("Статистика");
  const stats = useQuery(queries.stats);
  if (stats.isPending)
    return (
      <>
        <PageHeader title="Статистика" />
        <Loading />
      </>
    );
  if (stats.isError)
    return (
      <>
        <PageHeader title="Статистика" />
        <ErrorState error={stats.error} onRetry={stats.refetch} />
      </>
    );
  const s = stats.data;
  if (s.total === 0) {
    return (
      <>
        <PageHeader title="Статистика" />
        <EmptyState
          title="Пока нечего считать"
          actions={
            <ButtonLink variant="primary" to="/add">
              Добавить произведение
            </ButtonLink>
          }
        >
          Графики появятся вместе с первыми произведениями.
        </EmptyState>
      </>
    );
  }
  const link = (params: Record<string, string>) => `/library?${new URLSearchParams(params)}`;
  return (
    <>
      <PageHeader title="Статистика" />
      <dl className="mb-10 flex flex-wrap gap-x-14 gap-y-5">
        <Figure label="Всего в библиотеке" value={formatCount(s.total)} />
        <Figure label="С моей оценкой" value={formatCount(s.rated)} />
        <Figure label="Средняя моя оценка" value={s.average_rating === null ? "—" : formatRating(s.average_rating)} />
      </dl>
      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <Chart title="По категориям">
          <BarList
            rows={MEDIA_TYPES.map((t) => ({ label: MEDIA[t].plural, value: s.by_type[t] ?? 0, to: link({ type: t }) }))
              .filter((r) => r.value)
              .sort((a, b) => b.value - a.value)}
          />
        </Chart>
        <Chart title="По статусам">
          <BarList
            rows={STATUSES.map((x) => ({
              label: STATUS[x].label,
              value: s.by_status[x] ?? 0,
              to: link({ status: x }),
            }))}
          />
        </Chart>
        <Chart
          title="Мои оценки"
          note={s.rated > 0 ? "Половинки отнесены к целому: 8,5 считается в столбце 8." : undefined}
        >
          {s.rated > 0 ? (
            <Columns
              unit={WORKS}
              buckets={Array.from({ length: 10 }, (_, i) => ({
                key: String(i + 1),
                label: String(i + 1),
                title: `Оценка ${i + 1}`,
                value: s.by_rating[i + 1] ?? 0,
              }))}
            />
          ) : (
            <p className="text-ink-2">Вы ещё ничего не оценили.</p>
          )}
        </Chart>
        <Chart title="Частые жанры">
          {s.top_genres.length > 0 ? (
            <BarList rows={s.top_genres.map((g) => ({ label: g.name, value: g.count, to: link({ genre: g.name }) }))} />
          ) : (
            <p className="text-ink-2">Ни у одного произведения не указан жанр.</p>
          )}
        </Chart>
        <AddedChart byMonth={s.by_month} />
      </div>
    </>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-ink-2">{label}</dt>
      <dd className="font-display text-7xl leading-none">{value}</dd>
    </div>
  );
}
function Chart({
  title,
  note,
  action,
  children,
}: {
  title: string;
  note?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 border-t-3 border-double border-line-strong pt-3">
      <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h2 className="font-headline text-heading">{title}</h2>
        {action}
      </div>
      {children}
      {note && <p className="mt-3 text-sm text-ink-2">{note}</p>}
    </section>
  );
}

/** Горизонтальные полосы: величина одна, поэтому и цвет один. Строка ведёт в отфильтрованную библиотеку. */
function BarList({ rows }: { rows: { label: string; value: number; to: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col">
      {rows.map((r, i) => (
        <li key={r.label}>
          <Link
            to={r.to}
            className="group paste-on grid min-h-9 grid-cols-[8.5rem_1fr] items-center gap-3 rounded-control [--tilt:0deg]"
          >
            <span className="truncate pl-1" title={r.label}>
              {r.label}
            </span>
            <span className="flex items-center gap-2 pr-1">
              <span
                aria-hidden
                className="h-4 inked animate-ink-right bg-accent"
                style={{ animationDelay: `${i * 45}ms`, width: `calc((100% - 3rem) * ${r.value / max})` }}
              />
              <span className="text-sm tabular-nums">{formatCount(r.value)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Столбцы для упорядоченной оси. Значение — над столбцом при наведении и фокусе, и всегда в таблице для чтения с экрана. */
function Columns({ buckets, unit }: { buckets: Bucket[]; unit: typeof WORKS }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(1, ...buckets.map((b) => b.value));
  const current = buckets.find((b) => b.key === active);
  return (
    <div>
      <p aria-hidden className="mb-1 h-6 text-sm text-ink-2">
        {current ? `${current.title}: ${countOf(current.value, unit)}` : ""}
      </p>
      <div
        aria-hidden
        className="flex h-44 items-end gap-0.5 border-b border-line-strong/50"
        onMouseLeave={() => setActive(null)}
      >
        {buckets.map((b, i) => (
          <div
            key={b.key}
            onMouseEnter={() => setActive(b.key)}
            onClick={() => setActive(b.key)}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
          >
            {b.value === max && active === null && <span className="text-sm tabular-nums">{formatCount(b.value)}</span>}
            <div
              className={cn(
                "w-full max-w-6 inked animate-ink-up bg-accent transition-opacity",
                active !== null && active !== b.key && "opacity-45",
              )}
              style={{
                animationDelay: `${Math.min(i * 30, 360)}ms`,
                height: `${(b.value / max) * 86}%`,
                minHeight: b.value ? 3 : 0,
              }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1.5 flex gap-0.5 text-center text-xs text-ink-2 sm:text-sm">
        {buckets.map((b) => (
          <span key={b.key} className="min-w-0 flex-1 truncate">
            {b.label}
          </span>
        ))}
      </div>
      {/* Скрывает обёртка: сама таблица не сжимается и удлиняла бы страницу. */}
      <div className="sr-only">
        <table>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.key}>
                <th scope="row">{b.title}</th>
                <td>{b.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AddedChart({ byMonth }: { byMonth: Record<string, number> }) {
  const [mode, setMode] = useState<"month" | "year">("month");
  const button = (value: typeof mode, label: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => setMode(value)}
      className={cn(
        "h-9 rounded-control px-3 text-sm font-medium transition-colors",
        mode === value ? "bg-surface text-accent shadow-sm" : "text-ink-2 hover:text-ink",
      )}
    >
      {label}
    </button>
  );
  return (
    <Chart
      title="Когда добавлено"
      note={mode === "month" ? "Последние 12 месяцев." : undefined}
      action={
        <div role="group" aria-label="Период" className="flex rounded-control bg-surface-2 p-0.5">
          {button("month", "По месяцам")}
          {button("year", "По годам")}
        </div>
      }
    >
      <Columns
        key={mode}
        unit={WORKS}
        buckets={mode === "month" ? addedByMonth(byMonth, new Date()) : addedByYear(byMonth)}
      />
    </Chart>
  );
}
