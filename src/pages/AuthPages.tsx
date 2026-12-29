import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { nextQuery, safeNext } from "@/domain/navigation";
import poster from "@/assets/art/poster.webp";
import { Logo } from "@/components/AppShell";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import { siteUrl, supabase } from "@/lib/supabase";

function AuthLayout({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(26rem,1fr)_1.1fr]">
      <main className="mx-auto flex w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
        <Logo className="-ml-1 h-auto w-64" />
        <h1 className="font-display text-display uppercase">{title}</h1>
        {children}
        {footer && (
          <div className="flex flex-col gap-1.5 text-ink-2 [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-2">
            {footer}
          </div>
        )}
      </main>
      <img
        src={poster}
        alt=""
        className="size-full max-h-dvh object-cover shadow-raised max-lg:hidden lg:sticky lg:top-0"
      />
    </div>
  );
}

function useAuthForm(action: () => Promise<string | void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setNotice((await action()) ?? null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, notice, onSubmit };
}

const Message = ({ error }: { error: string | null }) =>
  error && (
    <p role="alert" className="rounded-control bg-danger-soft px-4 py-3">
      {error}
    </p>
  );

function Credentials({
  email,
  setEmail,
  password,
  setPassword,
  isNew,
}: {
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  isNew?: boolean;
}) {
  return (
    <>
      <Field label="Почта">
        {(p) => (
          <Input
            {...p}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Field>
      <Field label="Пароль" hint={isNew ? "Не меньше 8 символов" : undefined}>
        {(p) => (
          <Input
            {...p}
            type="password"
            required
            minLength={isNew ? 8 : undefined}
            autoComplete={isNew ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
    </>
  );
}

export function LoginPage() {
  const { session } = useAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const form = useAuthForm(async () => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
  });
  if (session) return <Navigate to={safeNext(params.get("next"))} replace />;
  return (
    <AuthLayout
      title="Вход"
      footer={
        <>
          <p>
            Ещё нет аккаунта? <Link to={`/signup${nextQuery(params.get("next"))}`}>Зарегистрироваться</Link>
          </p>
          <p>
            <Link to="/forgot">Забыли пароль?</Link>
          </p>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={form.onSubmit}>
        <Credentials {...{ email, setEmail, password, setPassword }} />
        <Message error={form.error} />
        <Button type="submit" variant="primary" busy={form.busy}>
          Войти
        </Button>
      </form>
    </AuthLayout>
  );
}

export function SignupPage() {
  const { session } = useAuth();
  const [params] = useSearchParams();
  // Новичка встречает «Главная», а приглашённого — его приглашение.
  const wanted = safeNext(params.get("next"));
  const invited = wanted.startsWith("/join/");
  const next = invited ? wanted : "/";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const form = useAuthForm(async () => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: name.trim() }, emailRedirectTo: siteUrl + next.slice(1) },
    });
    if (error) throw error;
    if (!data.session) return "Мы отправили письмо. Откройте ссылку из него, чтобы подтвердить почту.";
  });
  if (session) return <Navigate to={next} replace />;
  return (
    <AuthLayout
      title="Регистрация"
      footer={
        <p>
          Уже есть аккаунт? <Link to={`/login${nextQuery(wanted)}`}>Войти</Link>
        </p>
      }
    >
      {invited && !form.notice && (
        <p>Друзья зовут вас вести оценки вместе. Приглашение откроется сразу после регистрации.</p>
      )}
      {form.notice ? (
        <p role="status" className="rounded-control bg-surface-2 px-4 py-3">
          {form.notice}
        </p>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={form.onSubmit}>
          <Field label="Имя, если хотите">
            {(p) => (
              <Input
                {...p}
                autoComplete="nickname"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Credentials {...{ email, setEmail, password, setPassword }} isNew />
          <Message error={form.error} />
          <Button type="submit" variant="primary" busy={form.busy}>
            Создать аккаунт
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ForgotPage() {
  const [email, setEmail] = useState("");
  const form = useAuthForm(async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${siteUrl}reset`,
    });
    if (error) throw error;
    // Не сообщаем, существует ли аккаунт.
    return "Если такой аккаунт есть, на почту придёт ссылка для смены пароля.";
  });
  return (
    <AuthLayout
      title="Сброс пароля"
      footer={
        <p>
          <Link to="/login">Вернуться ко входу</Link>
        </p>
      }
    >
      {form.notice ? (
        <p role="status" className="rounded-control bg-surface-2 px-4 py-3">
          {form.notice}
        </p>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={form.onSubmit}>
          <Field label="Почта">
            {(p) => (
              <Input
                {...p}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </Field>
          <Message error={form.error} />
          <Button type="submit" variant="primary" busy={form.busy}>
            Отправить ссылку
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPage() {
  const { session, loading } = useAuth();
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const form = useAuthForm(async () => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    setDone(true);
  });
  if (done) return <Navigate to="/" replace />;
  if (!loading && !session) {
    return (
      <AuthLayout title="Ссылка не работает">
        <p>
          Она устарела или уже использована.{" "}
          <Link to="/forgot" className="underline underline-offset-2">
            Запросите новую
          </Link>
          .
        </p>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Новый пароль">
      <form className="flex flex-col gap-4" onSubmit={form.onSubmit}>
        <Field label="Новый пароль" hint="Не меньше 8 символов">
          {(p) => (
            <Input
              {...p}
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Message error={form.error} />
        <Button type="submit" variant="primary" busy={form.busy} disabled={loading}>
          Сохранить пароль
        </Button>
      </form>
    </AuthLayout>
  );
}
