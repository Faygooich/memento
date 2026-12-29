import { useId, type ComponentProps, type ReactNode } from "react";
import { ChevronDown, CircleCheck, CircleDashed } from "@/components/icons";
import { cn } from "@/lib/cn";

const control =
  "slip w-full bg-transparent px-3.5 text-ink [--slip:var(--field)] aria-invalid:[--slip:var(--tag-on)] " +
  "disabled:opacity-60";

/** Кнопка, которая открывает список или панель выбора. */
export const trigger = "group/trigger slip h-11 px-3.5 text-ink [--slip:var(--tag)]";

/** Стрелка на вырванном клочке: по ней видно, что дальше будет выбор. */
export const DropArrow = ({ className }: { className?: string }) => (
  <span
    aria-hidden
    className={cn(
      "strip chip pointer-events-none grid size-6 shrink-0 -rotate-4 place-items-center text-bg [--strip:var(--ink)]",
      className,
    )}
  >
    <ChevronDown className="size-4 transition-[rotate] duration-200 group-data-[state=open]/trigger:rotate-180" />
  </span>
);

interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (props: {
    id: string;
    "aria-describedby": string | undefined;
    "aria-invalid": true | undefined;
  }) => ReactNode;
}

/** Подпись, подсказка и ошибка, связанные с полем для программ чтения с экрана. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink-2">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = ({ className, ...props }: ComponentProps<"input">) => (
  <input {...props} className={cn(control, "h-11", className)} />
);

export const Textarea = ({ className, ...props }: ComponentProps<"textarea">) => (
  <textarea {...props} className={cn(control, "min-h-24 py-2.5", className)} />
);

export const Select = ({ className, children, ...props }: ComponentProps<"select">) => (
  <span className={cn("relative inline-flex min-w-0", className ?? "w-full")}>
    <select {...props} className={cn(control, "picker h-11 truncate pr-11 [--slip:var(--tag)]")}>
      {children}
    </select>
    <DropArrow className="absolute top-1/2 right-3 -translate-y-1/2" />
  </span>
);

/** Отметка на карточке выбора: пустой кружок или штамп. Сам переключатель прозрачный и лежит поверх карточки. */
export const ChoiceMark = ({ selected }: { selected: boolean }) =>
  selected ? (
    <CircleCheck className="size-5 animate-stamp text-accent" />
  ) : (
    <CircleDashed className="size-5 text-ink-2" />
  );
