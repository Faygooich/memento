import type { Session } from "@supabase/supabase-js";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { queryClient } from "@/api/queries";
import { supabase } from "./supabase";

interface AuthState {
  session: Session | null;
  loading: boolean;
  /** Пользователь пришёл по ссылке из письма о сбросе пароля. */
  recovering: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, loading: true, recovering: false });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true, recovering: false });

  useEffect(() => {
    let userId: string | undefined;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Данные прошлого пользователя не должны пережить выход или смену аккаунта.
      if (userId && userId !== session?.user.id) queryClient.clear();
      userId = session?.user.id;
      setState((previous) => ({
        session,
        loading: false,
        recovering:
          event === "PASSWORD_RECOVERY" || (previous.recovering && event !== "USER_UPDATED" && session !== null),
      }));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext value={state}>{children}</AuthContext>;
}

export const useAuth = () => use(AuthContext);
