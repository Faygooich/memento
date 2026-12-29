import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface Props<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; icon?: ReactNode }[];
}

/** Переключатель из двух-трёх клочков бумаги: выбранный — чёрный, как вырезанный из заголовка. */
export function Toggle<T extends string>({ label, value, onChange, options }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-label={option.icon ? option.label : undefined}
          title={option.icon ? option.label : undefined}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "strip rounded-control font-medium transition-colors odd:-rotate-1 even:rotate-1",
            option.icon ? "chip grid size-10 place-items-center [&_.icon]:size-4.5" : "h-9 px-3 text-sm",
            option.value === value
              ? "text-bg [--strip:var(--ink)]"
              : "text-ink [--strip:var(--surface-2)] hover:[--strip:var(--kraft)]",
          )}
        >
          {option.icon ?? option.label}
        </button>
      ))}
    </div>
  );
}
