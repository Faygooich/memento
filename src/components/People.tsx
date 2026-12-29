import { useState, type ReactNode } from "react";
import { CircleCheck } from "@/components/icons";
import { formatRating } from "@/domain/format";
import { STATUS } from "@/domain/media";
import { COLOR_LABELS, COLORS, nameOf, type Color, type FriendMark } from "@/domain/people";
import { cn } from "@/lib/cn";
import { gridKeys } from "@/lib/grid-keys";

const paper = "strip text-(--on-person) [--strip:var(--person)]";

/** Имя на полоске своего цвета. */
export const PersonTag = ({
  person,
  className,
}: {
  person: { name: string; color: Color | null; is_me?: boolean };
  className?: string;
}) => (
  <span
    data-person={person.color ?? ""}
    className={cn(paper, "inline-flex h-7 min-w-0 max-w-full items-center px-2.5 text-sm font-medium", className)}
  >
    <span className="truncate">{nameOf(person)}</span>
  </span>
);

/** Квадратный клочок цвета человека: на нём его оценка или статус. */
const PersonScrap = ({
  color,
  className,
  children,
}: {
  color: Color | null;
  className?: string;
  children: ReactNode;
}) => (
  <span
    data-person={color ?? ""}
    className={cn(paper, "chip inline-grid place-items-center font-semibold tabular-nums", className)}
  >
    {children}
  </span>
);

const MAX_ON_CARD = 5;
const describeMark = ({ rating, status }: FriendMark) =>
  rating !== null ? formatRating(rating) : STATUS[status].label.toLowerCase();

/** Друзья на произведении: оценка на клочке своего цвета, а без оценки — значок статуса. */
export function FriendMarks({ marks, className }: { marks: FriendMark[] | undefined; className?: string }) {
  if (!marks?.length) return null;
  const shown = marks.length > MAX_ON_CARD ? marks.slice(0, MAX_ON_CARD - 1) : marks;
  return (
    <ul aria-label="Друзья" className={cn("flex flex-wrap items-center gap-2.5", className)}>
      {shown.map((mark) => {
        const { icon: Icon } = STATUS[mark.status];
        return (
          <li key={mark.user_id} title={`${nameOf(mark)}: ${describeMark(mark)}`}>
            <PersonScrap color={mark.color} className="size-6.5 text-xs">
              <span className="sr-only">
                {nameOf(mark)}: {describeMark(mark)}
              </span>
              {mark.rating !== null ? (
                <span aria-hidden>{formatRating(mark.rating)}</span>
              ) : (
                <Icon className="size-4" aria-hidden />
              )}
            </PersonScrap>
          </li>
        );
      })}
      {marks.length > shown.length && <li className="text-sm text-ink-2">и ещё {marks.length - shown.length}</li>}
    </ul>
  );
}

const COLUMNS = 10;

/** Выбор цвета: два ряда клочков. На занятом — первая буква того, чей он, и он не нажимается. */
export function ColorPicker({
  value,
  onChange,
  taken,
  disabled,
}: {
  value: Color | null;
  onChange: (color: Color) => void;
  taken: Map<Color, string>;
  disabled?: boolean;
}) {
  // Подпись одна на всех: называет цвет под курсором или в фокусе, а без них — выбранный.
  const [looked, setLooked] = useState<Color | null>(null);
  const named = looked ?? value;
  const describe = (color: Color) => COLOR_LABELS[color] + (taken.has(color) ? `, занят: ${taken.get(color)}` : "");
  return (
    <div className="max-w-sm">
      <div
        role="group"
        aria-label="Мой цвет"
        onKeyDown={gridKeys(COLUMNS)}
        onPointerLeave={() => setLooked(null)}
        onBlur={() => setLooked(null)}
        className="grid grid-cols-10 gap-1 sm:gap-1.5"
      >
        {COLORS.map((color) => {
          const owner = taken.get(color);
          const on = value === color;
          return (
            <button
              key={color}
              type="button"
              aria-label={describe(color)}
              aria-pressed={on}
              // Не disabled: стрелки должны проходить сквозь занятые, а программа чтения — называть, кем занято.
              aria-disabled={owner || disabled ? true : undefined}
              onPointerEnter={() => setLooked(color)}
              onFocus={() => setLooked(color)}
              onClick={() => !owner && !disabled && !on && onChange(color)}
              className="group grid h-8 place-items-center rounded-control aria-disabled:cursor-not-allowed"
            >
              <span
                data-person={color}
                className={cn(
                  paper,
                  "chip col-start-1 row-start-1 grid size-full place-items-center transition-[scale] duration-150",
                  owner ? "opacity-45" : "group-active:scale-90",
                )}
              >
                {on && <CircleCheck className="size-5 animate-stamp" aria-hidden />}
              </span>
              {/* Поверх бумаги, а не на ней: вместе с занятым клочком буква выцветала бы до нечитаемой. */}
              {owner && <span className="z-1 col-start-1 row-start-1 text-sm font-semibold">{[...owner][0]}</span>}
            </button>
          );
        })}
      </div>
      <p aria-hidden className="mt-1.5 min-h-5 truncate text-sm">
        {named && describe(named)}
      </p>
    </div>
  );
}
