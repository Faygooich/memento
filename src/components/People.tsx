import type { ReactNode } from "react";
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

/** Квадратный клочок цвета человека: в таблице на нём оценка, в тесной шапке — первая буква имени. */
export const PersonScrap = ({
  color,
  className = "size-8 text-sm",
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

/** Оценки друзей под карточкой произведения. Без оценок не занимает места. */
export function FriendMarks({ marks, className }: { marks: FriendMark[] | undefined; className?: string }) {
  const rated = marks?.filter((m) => m.rating !== null) ?? [];
  if (!rated.length) return null;
  const shown = rated.length > MAX_ON_CARD ? rated.slice(0, MAX_ON_CARD - 1) : rated;
  return (
    <ul aria-label="Оценки друзей" className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {shown.map((mark) => (
        <li key={mark.user_id} title={`${nameOf(mark)}: ${formatRating(mark.rating!)}`}>
          <PersonScrap color={mark.color} className="size-6.5 text-xs">
            <span>
              <span className="sr-only">{nameOf(mark)}: </span>
              {formatRating(mark.rating!)}
            </span>
          </PersonScrap>
        </li>
      ))}
      {rated.length > shown.length && <li className="text-sm text-ink-2">и ещё {rated.length - shown.length}</li>}
    </ul>
  );
}

/** Статус без оценки: в общей таблице и под сравнением. */
export function StatusMark({ status }: { status: FriendMark["status"] }) {
  const { icon: Icon, label } = STATUS[status];
  return (
    <span title={label} className="inline-grid h-8 w-full max-w-8 place-items-center text-ink-2">
      <Icon className="size-4" aria-label={label} />
    </span>
  );
}

const COLUMNS = 5;

/** Выбор цвета: клочки бумаги, занятые в компании подписаны именем и не нажимаются. */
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
  return (
    <div
      role="group"
      aria-label="Мой цвет"
      onKeyDown={gridKeys(COLUMNS)}
      className="grid max-w-md grid-cols-5 gap-x-2 gap-y-3"
    >
      {COLORS.map((color) => {
        const owner = taken.get(color);
        const on = value === color;
        return (
          <button
            key={color}
            type="button"
            aria-pressed={on}
            // Не disabled: стрелки должны проходить сквозь занятые, а программа чтения — называть, кем занято.
            aria-disabled={owner || disabled ? true : undefined}
            onClick={() => !owner && !disabled && !on && onChange(color)}
            className="group flex min-w-0 flex-col items-center gap-1 rounded-control text-xs aria-disabled:cursor-not-allowed"
          >
            <span
              data-person={color}
              className={cn(
                paper,
                "chip grid h-12 w-full max-w-14 place-items-center transition-[scale] duration-150",
                owner ? "opacity-45" : "group-active:scale-90",
              )}
            >
              {on && <CircleCheck className="size-6 animate-stamp" aria-hidden />}
            </span>
            <span className={cn("max-w-full truncate", owner && "text-ink-2")}>
              {owner ? (
                <>
                  <span className="sr-only">{COLOR_LABELS[color]}, занят: </span>
                  {owner}
                </>
              ) : (
                COLOR_LABELS[color]
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
