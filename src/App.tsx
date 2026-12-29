import { createBrowserRouter, isRouteErrorResponse, Navigate, useLocation, useRouteError } from "react-router";
import { AppShell } from "@/components/AppShell";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Loading } from "@/components/ui/States";
import { useAuth } from "@/lib/auth";
import { ForgotPage, LoginPage, ResetPage, SignupPage } from "@/pages/AuthPages";
import { HomePage } from "@/pages/HomePage";
import { LibraryPage } from "@/pages/LibraryPage";

function Protected() {
  const { session, loading, recovering } = useAuth();
  const location = useLocation();
  if (loading) return <Loading className="px-6" />;
  if (!session) {
    const next = location.pathname + location.search;
    // По приглашению приходят те, у кого аккаунта ещё нет.
    const page = next.startsWith("/join/") ? "/signup" : "/login";
    return <Navigate to={next === "/" ? page : `${page}?${new URLSearchParams({ next })}`} replace />;
  }
  if (recovering) return <Navigate to="/reset" replace />;
  return <AppShell />;
}

const NotFound = () => <EmptyState title="Такой страницы нет" actions={<ButtonLink to="/">На главную</ButtonLink>} />;

function RouteError() {
  const error = useRouteError();
  console.error(isRouteErrorResponse(error) ? error.status : error);
  return (
    <div className="mx-auto max-w-2xl p-6">
      <ErrorState title="Страница сломалась" error={null} onRetry={() => window.location.reload()} />
    </div>
  );
}

export const router = createBrowserRouter(
  [
    {
      errorElement: <RouteError />,
      hydrateFallbackElement: <Loading className="px-6" />,
      children: [
        { path: "/login", element: <LoginPage /> },
        { path: "/signup", element: <SignupPage /> },
        { path: "/forgot", element: <ForgotPage /> },
        { path: "/reset", element: <ResetPage /> },
        {
          element: <Protected />,
          children: [
            {
              errorElement: <RouteError />,
              children: [
                { path: "/", element: <HomePage /> },
                { path: "/library", element: <LibraryPage /> },
                {
                  path: "/join/:code",
                  lazy: async () => ({ Component: (await import("@/pages/JoinPage")).JoinPage }),
                },
                {
                  path: "/join/collection/:code",
                  lazy: async () => ({ Component: (await import("@/pages/JoinPage")).JoinCollectionPage }),
                },
                { path: "/add", lazy: async () => ({ Component: (await import("@/pages/AddPage")).AddPage }) },
                {
                  path: "/add/manual",
                  lazy: async () => ({ Component: (await import("@/pages/AddPage")).ManualAddPage }),
                },
                { path: "/work/:id", lazy: async () => ({ Component: (await import("@/pages/WorkPage")).WorkPage }) },
                {
                  path: "/work/:id/match",
                  lazy: async () => ({ Component: (await import("@/pages/WorkPage")).MatchPage }),
                },
                {
                  path: "/collections",
                  lazy: async () => ({ Component: (await import("@/pages/CollectionsPage")).CollectionsPage }),
                },
                {
                  path: "/collections/:id",
                  lazy: async () => ({ Component: (await import("@/pages/CollectionsPage")).CollectionPage }),
                },
                { path: "/stats", lazy: async () => ({ Component: (await import("@/pages/StatsPage")).StatsPage }) },
                {
                  path: "/settings",
                  lazy: async () => ({ Component: (await import("@/pages/SettingsPage")).SettingsPage }),
                },
                { path: "*", element: <NotFound /> },
              ],
            },
          ],
        },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL },
);
