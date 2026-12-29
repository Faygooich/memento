import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { queryClient } from "@/api/queries";
import { iconPositions } from "@/components/icons";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/lib/auth";
import "@/lib/install";
import { isConfigured } from "@/lib/supabase";
import { router } from "./App";
import "./index.css";

function SetupNotice() {
  return (
    <main className="mx-auto max-w-prose px-6 py-16">
      <h1 className="font-display text-display uppercase">MeMento не настроен</h1>
      <p className="mt-4">
        Не заданы VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY. Как их получить, написано в README.md.
      </p>
    </main>
  );
}

for (const [name, value] of Object.entries(iconPositions)) {
  document.documentElement.style.setProperty(name, String(value));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isConfigured ? (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    ) : (
      <SetupNotice />
    )}
  </StrictMode>,
);
