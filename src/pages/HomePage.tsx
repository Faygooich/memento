import { Search } from "@/components/icons";
import { useState } from "react";
import collage from "@/assets/art/collage.webp";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { CollectionCard, collectionGrid } from "@/components/CollectionCard";
import { Cover } from "@/components/Cover";
import { Invites } from "@/components/Invites";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { EmptyState, ErrorState, Section } from "@/components/ui/States";
import { WorkItems, WorkItemsSkeleton } from "@/components/WorkItems";
import { formatRating } from "@/domain/format";
import { MEDIA, MEDIA_TYPES, STATUS } from "@/domain/media";
import type { LibraryItem } from "@/domain/schemas";

const RECENT = 12;
/** Правка в первые секунды — это ещё добавление, а не изменение. */
const isChanged = (item: LibraryItem) => Date.parse(item.updated_at) - Date.parse(item.added_at) > 10_000;

export function HomePage() {
  const added = useQuery(queries.entries({ p_sort: "added_at", p_dir: "desc", p_limit: RECENT }));
  const updated = useQuery(queries.entries({ p_sort: "updated_at", p_dir: "desc", p_limit: RECENT }));
  const collections = useQuery(queries.collections);
  const pinned = collections.data?.filter((c) => c.is_pinned) ?? [];
  const changes = updated.data?.items.filter(isChanged).slice(0, 6) ?? [];

  return (
    <>
      <Hero hasLibrary={(added.data?.total ?? 0) > 0} />
      <Invites />
      {added.isPending ? (
        <Section title="Недавно добавленное">
          <WorkItemsSkeleton view="grid" count={6} />
        </Section>
      ) : added.isError ? (
        <div className="mt-10">
          <ErrorState error={added.error} onRetry={added.refetch} />
        </div>
      ) : added.data.total === 0 ? (
        <Welcome />
      ) : (
        <>
          <Section
            title="Недавно добавленное"
            action={
              <ButtonLink size="sm" variant="ghost" to="/library">
                Вся библиотека
              </ButtonLink>
            }
          >
            <WorkItems items={added.data.items} view="grid" label="Недавно добавленное" addable />
          </Section>
          {pinned.length > 0 && (
            <Section
              title="Закреплённые коллекции"
              action={
                <ButtonLink size="sm" variant="ghost" to="/collections">
                  Все коллекции
                </ButtonLink>
              }
            >
              <ul className={collectionGrid}>
                {pinned.map((c) => (
                  <CollectionCard key={c.id} collection={c} />
                ))}
              </ul>
            </Section>
          )}
          {changes.length > 0 && (
            <Section title="Последние изменения">
              <ul className="grid gap-x-8 sm:grid-cols-2">
                {changes.map((item) => (
                  <ChangeRow key={item.work_id} item={item} />
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
    </>
  );
}

/** Первая полоса: заголовок, быстрый поиск и коллаж. */
function Hero({ hasLibrary }: { hasLibrary: boolean }) {
  return (
    <section className="relative grid items-center gap-x-10 gap-y-2 md:grid-cols-[1.15fr_1fr]">
      <div className="max-md:order-2">
        <h1 className="mb-5 font-display text-[min(18vw,7.25rem)] leading-[0.86] uppercase md:text-[clamp(3rem,0.4rem+8.4vw,7.25rem)]">
          Помни&nbsp;о
          <br />
          каждом
          <br />
          впечатлении
        </h1>
        <QuickSearch hasLibrary={hasLibrary} />
      </div>
      <img
        src={collage}
        alt=""
        width={1500}
        height={1000}
        className="w-full animate-land max-md:mx-auto max-md:max-w-sm"
      />
    </section>
  );
}

/** Пока библиотека пуста, искать в ней нечего: остаётся только поиск в каталогах, он же по Enter. */
function QuickSearch({ hasLibrary }: { hasLibrary: boolean }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const go = (path: string, key: string) =>
    query.trim() && navigate(`${path}?${new URLSearchParams({ [key]: query.trim() })}`);
  return (
    <form
      role="search"
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        go(hasLibrary ? "/library" : "/add", "q");
      }}
    >
      <div className="relative min-w-0 flex-1 basis-60">
        <Search
          aria-hidden
          className="pointer-events-none absolute z-1 top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-2"
        />
        <Input
          type="search"
          aria-label="Быстрый поиск"
          placeholder="Название фильма, книги, игры…"
          value={query}
          maxLength={200}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-11"
        />
      </div>
      {hasLibrary && (
        <Button type="submit" disabled={!query.trim()}>
          Найти в библиотеке
        </Button>
      )}
      <Button
        type={hasLibrary ? "button" : "submit"}
        disabled={!query.trim()}
        onClick={hasLibrary ? () => go("/add", "q") : undefined}
      >
        Найти в каталогах
      </Button>
    </form>
  );
}

const when = new Intl.RelativeTimeFormat("ru-RU", { numeric: "auto" });
function relative(iso: string): string {
  const minutes = (Date.parse(iso) - Date.now()) / 60_000;
  if (minutes > -60) return when.format(Math.min(0, Math.round(minutes)), "minute");
  if (minutes > -60 * 24) return when.format(Math.round(minutes / 60), "hour");
  return when.format(Math.round(minutes / 1440), "day");
}

function ChangeRow({ item }: { item: LibraryItem }) {
  return (
    <li className="border-b border-line">
      <Link to={`/work/${item.work_id}`} className="flex items-center gap-3 rounded-cover py-2.5 hover:text-accent">
        <span className="w-9 shrink-0">
          <Cover title={item.display_title} mediaType={item.media_type} url={item.cover_url} size="small" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 font-medium break-words">{item.display_title}</span>
          <span className="block text-sm text-ink-2">
            {STATUS[item.status].label}
            {item.personal_rating !== null && `, оценка ${formatRating(item.personal_rating)}`}
          </span>
        </span>
        <time dateTime={item.updated_at} className="text-sm text-ink-2">
          {relative(item.updated_at)}
        </time>
      </Link>
    </li>
  );
}

function Welcome() {
  return (
    <div className="mt-10 grid items-center gap-10 xl:grid-cols-[minmax(0,1fr)_auto]">
      <EmptyState
        title="Начните с того, что любите"
        actions={
          <>
            <ButtonLink variant="primary" to="/add">
              Добавить первое произведение
            </ButtonLink>
            <ButtonLink to="/add/manual">Добавить вручную</ButtonLink>
          </>
        }
      >
        Введите название, и обложка, описание и создатели подтянутся сами. Потом поставьте свою оценку, запишите мысли и
        разложите всё по коллекциям.
      </EmptyState>
      <ul
        aria-label="Найти в каталогах по категории"
        className="grid grid-cols-4 gap-1 sm:gap-2 md:grid-cols-8 xl:grid-cols-4"
      >
        {MEDIA_TYPES.map((type) => {
          const { icon: Icon, label } = MEDIA[type];
          return (
            <li key={type}>
              <Link
                to={`/add?type=${type}`}
                viewTransition
                className="flex h-full flex-col items-center gap-1.5 paste-on chip rounded-control px-1 py-3 text-center text-xs text-ink-2 transition-colors hover:text-ink sm:text-sm xl:w-27"
              >
                <Icon className="size-14" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
