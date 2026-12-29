import { LoaderCircle } from "@/components/icons";
import type { ComponentProps } from "react";
import { Link, type LinkProps } from "react-router";
import { cn } from "@/lib/cn";

const VARIANTS = {
  primary: "strip text-on-accent [--strip:var(--accent)] hover:[--strip:var(--accent-hover)]",
  secondary: "strip text-ink [--strip:var(--kraft)] hover:[--strip:var(--kraft-hover)]",
  ghost: "text-ink hover:bg-surface-2",
  danger: "strip text-on-accent [--strip:var(--danger-strip)] hover:[--strip:var(--accent-hover)]",
} as const;
const SIZES = {
  sm: "h-9 px-3 text-sm gap-1.5",
  md: "h-11 px-4 gap-2",
  icon: "size-11",
  "icon-sm": "size-9",
} as const;

interface Style {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

const buttonClass = ({ variant = "secondary", size = "md" }: Style, className?: string) =>
  cn(
    "inline-flex shrink-0 items-center justify-center rounded-control font-medium whitespace-nowrap",
    "transition-[color,background-color,scale,translate] duration-150 active:translate-y-px active:scale-[0.97]",
    "disabled:opacity-55 disabled:pointer-events-none [&_.icon]:size-[1.15em]",
    VARIANTS[variant],
    SIZES[size],
    className,
  );

type ButtonProps = ComponentProps<"button"> & Style & { busy?: boolean };

export function Button({ variant, size, busy, className, children, disabled, type = "button", ...props }: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass({ variant, size }, className)}
    >
      {busy && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, className, ...props }: LinkProps & Style) {
  return <Link viewTransition {...props} className={buttonClass({ variant, size }, className)} />;
}
