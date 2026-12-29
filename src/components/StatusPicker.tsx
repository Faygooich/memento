import { useState } from "react";
import { ChevronDown } from "@/components/icons";
import { STATUS, STATUSES, type Status } from "@/domain/media";
import { cn } from "@/lib/cn";
import { MenuContent, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from "./ui/Menu";

interface Props {
  value: Status;
  onChange: (status: Status) => void;
  /** К какому произведению относится — для программ чтения с экрана. */
  context: string;
  compact?: boolean;
  className?: string;
}

export function StatusPicker({ value, onChange, context, compact, className }: Props) {
  const { label, icon: Icon } = STATUS[value];
  const [stamps, setStamps] = useState(0);

  function choose(next: string) {
    if (next === value) return;
    setStamps((n) => n + 1);
    onChange(next as Status);
  }

  return (
    <MenuRoot>
      <MenuTrigger
        aria-label={`Статус «${context}»: ${label.toLowerCase()}`}
        title={compact ? label : undefined}
        className={cn(
          "group/trigger inline-flex items-center rounded-control transition-colors",
          compact
            ? "h-9 min-w-9 justify-center gap-1.5 px-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink"
            : "h-11 justify-between gap-2 border border-line-strong bg-surface px-3 hover:border-ink-2",
          className,
        )}
      >
        <span className="flex items-center gap-2">
          <Icon key={stamps} className={cn("size-4 shrink-0", stamps > 0 && "animate-stamp")} aria-hidden />
          {!compact && label}
        </span>
        {!compact && (
          <ChevronDown
            className="size-4 text-ink-2 transition-[rotate] duration-200 group-data-[state=open]/trigger:rotate-180"
            aria-hidden
          />
        )}
      </MenuTrigger>
      <MenuContent align="start">
        <MenuRadioGroup value={value} onValueChange={choose}>
          {STATUSES.map((status) => {
            const Item = STATUS[status].icon;
            return (
              <MenuRadioItem key={status} value={status}>
                <Item aria-hidden /> {STATUS[status].label}
              </MenuRadioItem>
            );
          })}
        </MenuRadioGroup>
      </MenuContent>
    </MenuRoot>
  );
}
