import { LoaderCircle, RefreshCw, TriangleAlert } from "@/components/icons";
import type { ReactNode } from "react";
import cat from "@/assets/art/cat.webp";
import { errorMessage } from "@/lib/errors";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

export function EmptyState({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col-reverse items-start gap-6 py-4 sm:flex-row sm:items-center sm:gap-10">
      <div className="flex max-w-xl flex-col items-start gap-3">
        <h2 className="font-display text-4xl leading-none text-balance uppercase">{title}</h2>
        {children && <div className="max-w-prose text-ink-2">{children}</div>}
        {actions && <div className="mt-1 flex flex-wrap gap-2">{actions}</div>}
      </div>
      <img src={cat} alt="" width={640} height={342} className="w-56 -rotate-3 animate-land drop-shadow-lg sm:w-72" />
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = "Не удалось загрузить",
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border-l-4 border-danger bg-danger-soft px-6 py-5">
      <p className="flex items-center gap-2 font-medium">
        <TriangleAlert className="size-5 text-danger" aria-hidden /> {title}
      </p>
      <p>{errorMessage(error)}</p>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden /> Повторить
        </Button>
      )}
    </div>
  );
}

export function Loading({ label = "Загружаем…", className }: { label?: string; className?: string }) {
  return (
    <p role="status" className={cn("flex animate-appear items-center gap-2.5 py-10 text-ink-2", className)}>
      <LoaderCircle className="size-5 animate-spin" aria-hidden /> {label}
    </p>
  );
}

export function PageHeader({ title, meta, actions }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-display uppercase text-balance break-words">{title}</h1>
        {meta && <div className="mt-1.5 text-ink-2">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-10 border-t-3 border-double border-line-strong pt-3">
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h2 className="font-headline text-heading">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
