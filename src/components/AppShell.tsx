import { ChartColumn, FolderHeart, House, LibraryBig, Plus, Settings } from "@/components/icons";
import logo from "@/assets/art/logo.webp";
import { Suspense } from "react";
import { Link, NavLink, Outlet, ScrollRestoration } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { cn } from "@/lib/cn";
import { useStaleRefresh } from "@/lib/stale-refresh";
import { ButtonLink } from "./ui/Button";
import { Loading } from "./ui/States";

const NAV = [
  { to: "/", label: "Главная", icon: House },
  { to: "/library", label: "Библиотека", icon: LibraryBig },
  { to: "/collections", label: "Коллекции", icon: FolderHeart },
  { to: "/stats", label: "Статистика", icon: ChartColumn },
];

export function Logo({ className = "h-12 w-auto" }: { className?: string }) {
  return <img src={logo} alt="MeMento" width={720} height={191} className={className} />;
}

const desktopLink = ({ isActive }: { isActive: boolean }) =>
  cn("paste-on rounded-control px-2 py-2 font-medium lg:px-3 transition-colors", isActive ? "text-accent" : "text-ink");
const mobileLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    "paste-on flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium transition-colors [&_.icon]:transition-[scale] [&_.icon]:duration-150 active:[&_.icon]:scale-85",
    isActive ? "text-accent" : "text-ink-2",
  );

function TestModeBanner() {
  const providers = useQuery(queries.providers);
  if (!providers.data?.test_mode) return null;
  return (
    <p role="note" className="bg-ink px-4 py-1.5 text-center text-sm text-bg">
      Тестовый режим: вместо настоящих каталогов отвечает тестовый сервер.
    </p>
  );
}

export function AppShell() {
  useStaleRefresh();
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-60 rounded-control bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        К содержимому
      </a>
      <TestModeBanner />
      <header className="torn-below sticky top-0 z-30 [view-transition-name:masthead]">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
          <Link
            to="/"
            viewTransition
            aria-label="MeMento, на главную"
            className="mr-2 shrink-0 rounded-control lg:mr-4"
          >
            <Logo />
          </Link>
          <nav aria-label="Разделы" className="hidden gap-1 md:flex">
            {NAV.map(({ to, label }) => (
              <NavLink key={to} to={to} viewTransition end={to === "/"} className={desktopLink}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <ButtonLink to="/add" variant="primary" className="max-md:hidden">
              <Plus aria-hidden /> <span className="max-lg:sr-only">Добавить произведение</span>
            </ButtonLink>
            <ButtonLink
              to="/settings"
              variant="ghost"
              size="icon"
              aria-label="Настройки"
              className="[&_.icon]:transition-[rotate] [&_.icon]:duration-300 [&_.icon]:ease-settle hover:[&_.icon]:rotate-60"
            >
              <Settings aria-hidden />
            </ButtonLink>
          </div>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-28 outline-none sm:px-6 md:pb-16"
      >
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>

      <nav
        aria-label="Разделы"
        className="fixed inset-x-0 bottom-0 z-30 flex torn-above [view-transition-name:tabbar] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {NAV.slice(0, 2).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} viewTransition end={to === "/"} className={mobileLink}>
            <Icon className="size-5" aria-hidden /> {label}
          </NavLink>
        ))}
        <Link to="/add" viewTransition aria-label="Добавить произведение" className="grid flex-1 place-items-center">
          <span className="strip grid size-12 place-items-center transition-[scale] duration-150 active:scale-90 text-on-accent [--strip:var(--accent)]">
            <Plus className="size-6" aria-hidden />
          </span>
        </Link>
        {NAV.slice(2).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} viewTransition className={mobileLink}>
            <Icon className="size-5" aria-hidden /> {label}
          </NavLink>
        ))}
      </nav>
      <ScrollRestoration />
    </div>
  );
}
