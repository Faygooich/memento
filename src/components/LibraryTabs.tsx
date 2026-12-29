import { NavLink } from "react-router";
import { cn } from "@/lib/cn";

const TABS = [
  { to: "/library", label: "Моя" },
  { to: "/library/shared", label: "Общая" },
];

/** Своя библиотека или общая таблица. Те же клочки, что у Toggle, но это ссылки. */
export function LibraryTabs() {
  return (
    <nav aria-label="Чья библиотека" className="flex items-center gap-2">
      {TABS.map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          end
          viewTransition
          className={({ isActive }) =>
            cn(
              "strip inline-flex h-10 items-center rounded-control px-3.5 font-medium transition-colors odd:-rotate-1 even:rotate-1",
              isActive
                ? "text-bg [--strip:var(--ink)]"
                : "text-ink [--strip:var(--surface-2)] hover:[--strip:var(--kraft)]",
            )
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
