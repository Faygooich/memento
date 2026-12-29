import { Star, StarFilled } from "@/components/icons";
import { useRef, useState, type KeyboardEvent } from "react";
import { formatRating } from "@/domain/format";
import { RATING_VALUES } from "@/domain/rating";
import { cn } from "@/lib/cn";
import { Button } from "./ui/Button";
import { DropArrow, trigger } from "./ui/Field";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "./ui/Menu";

interface Props {
  value: number | null;
  onChange: (rating: number | null) => void;
  context: string;
  compact?: boolean;
  className?: string;
}

const COLUMNS = 5;
const wholes = RATING_VALUES.filter(Number.isInteger);
const halves = RATING_VALUES.filter((v) => !Number.isInteger(v));

export function RatingPicker({ value, onChange, context, compact, className }: Props) {
  const [open, setOpen] = useState(false);
  // Растёт с каждой новой оценкой: сменившийся key заново проигрывает удар штампа.
  const [stamps, setStamps] = useState(0);
  const grid = useRef<HTMLDivElement>(null);

  function choose(next: number | null) {
    setOpen(false);
    if (next === value) return;
    setStamps((n) => n + 1);
    onChange(next);
  }

  // Стрелки ходят по сетке, чтобы не нажимать Tab 19 раз.
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[event.key];
    if (!step) return;
    const buttons = [...grid.current!.querySelectorAll("button")];
    const next = buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + step];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  }

  const cell = (rating: number) => (
    <button
      key={rating}
      type="button"
      onClick={() => choose(rating)}
      aria-pressed={rating === value}
      className={cn(
        "strip chip rounded-control tabular-nums transition-[scale] duration-100 active:scale-90",
        // Целые — крупные цифры, вырезанные из заголовков; половинки — клочки помельче.
        Number.isInteger(rating)
          ? "h-12 font-display text-3xl leading-none odd:-rotate-2 even:rotate-2"
          : "h-9 font-medium odd:rotate-1 even:-rotate-1",
        rating === value
          ? "text-on-accent [--strip:var(--accent)]"
          : cn(
              "text-ink hover:[--strip:var(--kraft-hover)]",
              Number.isInteger(rating) ? "[--strip:var(--kraft)]" : "[--strip:var(--surface-2)]",
            ),
      )}
    >
      {formatRating(rating)}
    </button>
  );

  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Моя оценка «${context}»: ${value === null ? (compact ? "нет" : "поставить оценку") : `${formatRating(value)}${compact ? "" : " из 10"}`}`}
        className={cn(
          "inline-flex items-center",
          compact
            ? "paste-on chip h-9 min-w-9 justify-center gap-1 rounded-control px-2 text-sm tabular-nums"
            : cn(trigger, "justify-between gap-2"),
          className,
        )}
      >
        <span key={stamps} className={cn("grid", stamps > 0 && value !== null && "animate-stamp")}>
          {value === null ? <Star className="size-4 text-ink-2" /> : <StarFilled className="size-4 text-star" />}
        </span>
        {value !== null && <span className={cn("font-semibold", !compact && "text-lg")}>{formatRating(value)}</span>}
        {/* Пробел нужен, чтобы видимый текст читался как «9 из 10» и совпадал с подписью. */ " "}
        {!compact && <span className="mr-auto text-ink-2">{value === null ? "Поставить оценку" : "из 10"}</span>}
        {!compact && <DropArrow />}
      </PopoverTrigger>
      <PopoverContent aria-label={`Оценка «${context}»`} className="w-72">
        <div ref={grid} onKeyDown={onKeyDown} className="grid grid-cols-5 gap-x-2 gap-y-1.5">
          {wholes.map(cell)}
          <p className="col-span-5 mt-2 font-headline text-lg leading-tight">Точнее, с половинкой</p>
          {halves.map(cell)}
        </div>
        {value !== null && (
          <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={() => choose(null)}>
            Убрать оценку
          </Button>
        )}
      </PopoverContent>
    </PopoverRoot>
  );
}
