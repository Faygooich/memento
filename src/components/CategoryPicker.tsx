import { useState, type ReactNode } from "react";
import logo from "@/assets/art/logo.webp";
import { CircleCheck } from "@/components/icons";
import { MEDIA, MEDIA_TYPES, type MediaType } from "@/domain/media";
import { cn } from "@/lib/cn";
import { gridKeys } from "@/lib/grid-keys";
import { DropArrow, trigger } from "./ui/Field";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "./ui/Menu";

const COLUMNS = 3;

const Logo = ({ className }: { className: string }) => (
  <img src={logo} alt="" width={720} height={191} className={className} />
);

function Cell({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "chip flex flex-col items-center gap-1 rounded-control px-1 py-2 text-xs sm:text-sm",
        on ? "strip [--strip:var(--accent-soft)]" : "paste-on",
      )}
    >
      <span className="grid h-14 place-items-center">{icon}</span>
      {label}
      {on && <CircleCheck aria-hidden className="absolute top-1 right-1 size-4.5 animate-stamp text-accent" />}
    </button>
  );
}

interface GridProps {
  selected: readonly MediaType[];
  onPick: (type: MediaType) => void;
  /** Есть, если можно не выбирать категорию: первая клетка с логотипом. */
  onAny?: () => void;
}

/** Категории с теми же вырезками, что на «Главной». */
export function CategoryGrid({ selected, onPick, onAny }: GridProps) {
  return (
    <div role="group" aria-label="Категории" onKeyDown={gridKeys(COLUMNS)} className="grid grid-cols-3 gap-1">
      {onAny && <Cell on={selected.length === 0} onClick={onAny} icon={<Logo className="w-19" />} label="Любая" />}
      {MEDIA_TYPES.map((type) => {
        const { icon: Icon, label } = MEDIA[type];
        return (
          <Cell
            key={type}
            on={selected.includes(type)}
            onClick={() => onPick(type)}
            icon={<Icon className="size-13" aria-hidden />}
            label={label}
          />
        );
      })}
    </div>
  );
}

/** Ширина панели под три клетки; на узком телефоне сжимается до экрана. */
export const categoryPanel = "w-88 max-w-[calc(100vw-1.5rem)]";

type PickerProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
} & (
  | { any: true; value: MediaType | null; onChange: (type: MediaType | null) => void }
  | { any?: false; value: MediaType; onChange: (type: MediaType) => void }
);

/** Выбор одной категории: поле-бланк, под которым раскрывается сетка вырезок. */
export function CategoryPicker({ any, value, onChange, ...field }: PickerProps) {
  const [open, setOpen] = useState(false);
  const Icon = value && MEDIA[value].icon;
  const label = value ? MEDIA[value].label : "Любая";
  const pick = (type: MediaType) => {
    setOpen(false);
    onChange(type);
  };
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        {...field}
        aria-label={`Категория: ${label.toLowerCase()}`}
        className={cn(trigger, "flex w-full items-center gap-2.5 aria-invalid:[--slip:var(--tag-on)]")}
      >
        {Icon ? <Icon className="size-8" aria-hidden /> : <Logo className="w-15" />}
        <span className="mr-auto truncate">{label}</span>
        <DropArrow />
      </PopoverTrigger>
      <PopoverContent aria-label="Категория" className={categoryPanel}>
        <CategoryGrid
          selected={value ? [value] : []}
          onPick={pick}
          onAny={
            any
              ? () => {
                  setOpen(false);
                  onChange(null);
                }
              : undefined
          }
        />
      </PopoverContent>
    </PopoverRoot>
  );
}
