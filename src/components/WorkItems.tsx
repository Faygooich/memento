import { Plus, StickyNote } from "@/components/icons";
import { useRef } from "react";
import { Link, useViewTransitionState } from "react-router";
import { ofTen } from "@/domain/compare";
import { MEDIA, PROVIDERS } from "@/domain/media";
import { formatRating, formatYear } from "@/domain/format";
import type { LibraryItem } from "@/domain/schemas";
import { cn } from "@/lib/cn";
import { useFriendMarks } from "@/lib/friends";
import { useSettlingList } from "@/lib/motion";
import type { FriendMark } from "@/domain/people";
import { Cover } from "./Cover";
import { FriendMarks } from "./People";
import { RatingPicker } from "./RatingPicker";
import { StatusPicker } from "./StatusPicker";
import { usePersonalFields, WorkMenu } from "./WorkActions";

export type View = "grid" | "list";

interface ItemProps {
  item: LibraryItem;
  friends?: FriendMark[];
  onRemoveFromCollection?: () => void;
}

const subtitle = (item: LibraryItem) =>
  [MEDIA[item.media_type].label, item.release_year !== null && formatYear(item.release_year)]
    .filter(Boolean)
    .join(", ");

/** Оценка каталога, откуда взято произведение: тихое число за своей оценкой. Чьё оно — в подсказке. */
function SiteRating({ rating, className }: { rating: LibraryItem["site_rating"]; className?: string }) {
  const value = rating && ofTen(rating.score, rating.scale_max);
  if (!rating || value === null) return null;
  const name = `${PROVIDERS[rating.provider] ?? rating.provider}: ${formatRating(value)} из 10`;
  return (
    <span title={name} className={cn("text-sm text-ink-2 tabular-nums", className)}>
      <span className="sr-only">{name}</span>
      <span aria-hidden>{formatRating(value)}</span>
    </span>
  );
}

export const gridClass =
  "grid grid-cols-[repeat(auto-fill,minmax(min(10rem,28vw),1fr))] gap-x-4 gap-y-6 max-sm:gap-x-3";

function WorkCard({ item, friends, onRemoveFromCollection }: ItemProps) {
  const personal = usePersonalFields(item.work_id, item);
  const href = `/work/${item.work_id}`;
  const morph = useViewTransitionState(href);
  return (
    <li className="group relative flex min-w-0 flex-col">
      <Link to={href} viewTransition className="flex flex-col rounded-cover">
        <Cover
          title={item.display_title}
          mediaType={item.media_type}
          url={item.cover_url}
          morph={morph}
          className="pasted"
        />
        <span className="mt-2 line-clamp-2 leading-snug font-medium break-words" title={item.display_title}>
          {item.display_title}
        </span>
        <span className="truncate text-sm text-ink-2">{subtitle(item)}</span>
      </Link>
      <div className="mt-0.5 -ml-2 flex items-center">
        <StatusPicker
          compact
          value={personal.status}
          context={item.display_title}
          onChange={(status) => personal.change({ status })}
        />
        <RatingPicker
          compact
          value={personal.rating}
          context={item.display_title}
          onChange={(personal_rating) => personal.change({ personal_rating })}
        />
        <SiteRating rating={item.site_rating} className="ml-1" />
      </div>
      <FriendMarks marks={friends} className="mt-1" />
      <WorkMenu
        item={item}
        onRemoveFromCollection={onRemoveFromCollection}
        className="strip chip absolute! top-1.5 right-1.5 rotate-3 drop-shadow-sm [--strip:#f8efdc] text-[#21160e] opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:[--strip:#dac497] data-[state=open]:[--strip:#dac497] data-[state=open]:opacity-100 pointer-coarse:opacity-100"
      />
    </li>
  );
}

function WorkRow({ item, friends, onRemoveFromCollection }: ItemProps) {
  const personal = usePersonalFields(item.work_id, item);
  const href = `/work/${item.work_id}`;
  const morph = useViewTransitionState(href);
  return (
    <li className="flex items-center gap-x-3 gap-y-1.5 max-[22rem]:gap-x-2 border-b border-line py-2 last:border-0 max-sm:flex-wrap">
      <Link to={href} viewTransition className="flex min-w-0 flex-1 items-center gap-3 rounded-cover max-[22rem]:gap-2">
        <span className="w-10 shrink-0">
          <Cover
            title={item.display_title}
            mediaType={item.media_type}
            url={item.cover_url}
            size="small"
            morph={morph}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 leading-snug font-medium break-words">{item.display_title}</span>
          <span className="block truncate text-sm text-ink-2">
            {subtitle(item)}
            {item.genres.length > 0 && <span className="max-sm:hidden"> · {item.genres.slice(0, 3).join(", ")}</span>}
          </span>
        </span>
        {item.has_notes && (
          <StickyNote className="size-4 shrink-0 text-ink-2 max-sm:hidden" aria-label="Есть заметка" />
        )}
      </Link>
      <FriendMarks
        marks={friends}
        className="shrink-0 max-sm:order-1 max-sm:basis-full max-sm:pl-13 max-[22rem]:pl-12"
      />
      <div className="flex shrink-0 items-center">
        <StatusPicker
          compact
          value={personal.status}
          context={item.display_title}
          onChange={(status) => personal.change({ status })}
        />
        <RatingPicker
          compact
          className="w-14 max-[22rem]:w-12 max-[22rem]:px-1"
          value={personal.rating}
          context={item.display_title}
          onChange={(personal_rating) => personal.change({ personal_rating })}
        />
        {/* Место занято и без оценки: иначе столбцы соседних строк не совпадут. */}
        <span className="w-7 text-right">
          <SiteRating rating={item.site_rating} />
        </span>
        <WorkMenu
          item={item}
          onRemoveFromCollection={onRemoveFromCollection}
          className="paste-on chip text-ink-2 hover:text-ink"
        />
      </div>
    </li>
  );
}

/** Купон на месте первой карточки: ведёт в поиск по каталогам. */
function AddCard() {
  return (
    <li
      data-add
      className="@container relative coupon flex aspect-2/3 min-w-0 flex-col items-center justify-between paste-on chip p-[10%] text-center has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-accent"
    >
      <Link
        to="/add"
        viewTransition
        aria-label="Добавить произведение"
        className="flex flex-1 flex-col items-center self-stretch outline-none before:absolute before:inset-0"
      >
        <span className="font-display text-[max(1rem,19cqw)] leading-[0.9] uppercase">Добавить</span>
        <Plus className="my-auto size-[36cqw] text-(--coupon-ink)" aria-hidden />
      </Link>
    </li>
  );
}

function AddRow() {
  return (
    <li data-add className="flex items-center gap-3 border-b border-line py-2">
      <Link to="/add" viewTransition className="paste-on flex min-w-0 flex-1 items-center gap-3">
        <span className="coupon grid aspect-2/3 w-10 shrink-0 place-items-center [--coupon-edge:10px]">
          <Plus className="size-5 text-(--coupon-ink)" aria-hidden />
        </span>
        <span className="font-medium">Добавить произведение</span>
      </Link>
    </li>
  );
}

interface ListProps {
  items: LibraryItem[];
  view: View;
  label: string;
  /** Данные обновляются: старые остаются на месте, но приглушаются. */
  stale?: boolean;
  onRemoveFromCollection?: (workId: string) => void;
  /** Первым в списке — место для нового произведения. */
  addable?: boolean;
}

export function WorkItems({ items, view, label, stale, onRemoveFromCollection, addable }: ListProps) {
  const Item = view === "grid" ? WorkCard : WorkRow;
  const list = useRef<HTMLUListElement>(null);
  const friends = useFriendMarks(items.map((item) => item.work_id));
  useSettlingList(list, items, view === "grid" ? "cards" : "rows");
  return (
    <ul
      ref={list}
      aria-label={label}
      aria-busy={stale || undefined}
      className={cn("transition-opacity", view === "grid" && gridClass, stale && "opacity-60")}
    >
      {addable && (view === "grid" ? <AddCard /> : <AddRow />)}
      {items.map((item) => (
        <Item
          key={item.work_id}
          item={item}
          friends={friends[item.work_id]}
          onRemoveFromCollection={onRemoveFromCollection && (() => onRemoveFromCollection(item.work_id))}
        />
      ))}
    </ul>
  );
}

/** Место под сетку на время первой загрузки: столько же, сколько займут карточки, без ложного прогресса. */
export function WorkItemsSkeleton({ view, count = 12 }: { view: View; count?: number }) {
  return (
    <div role="status">
      <span className="sr-only">Загружаем…</span>
      <div aria-hidden className={cn("animate-drying", view === "grid" && gridClass)}>
        {Array.from({ length: count }, (_, i) =>
          view === "grid" ? (
            <div key={i}>
              <div className="aspect-2/3 bg-surface-2" />
              <div className="mt-2 h-4 w-3/4 rounded bg-surface-2" />
              <div className="mt-2 h-3 w-1/2 rounded bg-surface-2" />
            </div>
          ) : (
            <div key={i} className="flex items-center gap-3 border-b border-line py-2">
              <div className="h-15 w-10 rounded-cover bg-surface-2" />
              <div className="h-4 w-1/3 rounded bg-surface-2" />
            </div>
          ),
        )}
      </div>
    </div>
  );
}
