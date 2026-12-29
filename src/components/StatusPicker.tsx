import { useState } from "react";
import { STATUS, STATUSES, type Status } from "@/domain/media";
import { cn } from "@/lib/cn";
import { DropArrow, trigger } from "./ui/Field";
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
          "inline-flex items-center",
          compact
            ? "h-9 min-w-9 justify-center gap-1.5 rounded-control px-2 text-sm text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            : cn(trigger, "justify-between gap-3"),
          className,
        )}
      >
        <span className="flex items-center gap-2">
          <Icon key={stamps} className={cn("size-4 shrink-0", stamps > 0 && "animate-stamp")} aria-hidden />
          {!compact && label}
        </span>
        {!compact && <DropArrow />}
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
