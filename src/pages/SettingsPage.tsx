import { CircleCheck, CircleDashed, Download, LogOut } from "@/components/icons";
import { useState, type ReactNode } from "react";
import paperDark from "@/assets/art/paper-dark.webp";
import paperLight from "@/assets/art/paper.webp";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteAccount, deleteLibraryData, exportLibrary, updateProfile } from "@/api/library";
import { queries, useLibraryMutation } from "@/api/queries";
import { setColor } from "@/api/company";
import { ColorPicker } from "@/components/People";
import { takenColors, type Color } from "@/domain/people";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { ChoiceMark, Field, Input } from "@/components/ui/Field";
import { ErrorState, Loading, PageHeader, Section } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { MEDIA } from "@/domain/media";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { usePreference } from "@/lib/hooks";
import { PHOTOS } from "@/domain/credits";
import { useInstall } from "@/lib/install";
import { supabase } from "@/lib/supabase";

export function SettingsPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Настройки" />
      <Account />
      <Theme />
      <Install />
      <Sources />
      <Data />
    </div>
  );
}

function Account() {
  const { session } = useAuth();
  const toast = useToast();
  const profile = useQuery(queries.profile);
  if (profile.isPending) return <Loading />;
  if (profile.isError) return <ErrorState error={profile.error} onRetry={profile.refetch} />;
  return (
    <section>
      <h2 className="mb-3 font-display text-heading uppercase">Аккаунт</h2>
      <p className="mb-4 text-ink-2">{session?.user.email}</p>
      <ProfileForm key={profile.data.display_name} initial={profile.data.display_name} userId={session!.user.id} />
      <MyColor color={profile.data.color} />
      <PasswordForm />
      <Button
        className="mt-5"
        onClick={async () => {
          const { error } = await supabase.auth.signOut({ scope: "local" });
          if (error) toast.error(error);
        }}
      >
        <LogOut aria-hidden /> Выйти
      </Button>
    </section>
  );
}

function ProfileForm({ initial, userId }: { initial: string; userId: string }) {
  const toast = useToast();
  const client = useQueryClient();
  const [name, setName] = useState(initial);
  const save = useMutation({
    mutationFn: () => updateProfile(userId, name.trim()),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.profile.queryKey }),
  });
  return (
    <form
      className="flex max-w-md items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(undefined, { onSuccess: () => toast.success("Имя сохранено"), onError: toast.error });
      }}
    >
      <Field label="Имя" className="flex-1">
        {(p) => (
          <Input {...p} value={name} maxLength={80} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Button type="submit" busy={save.isPending} disabled={name.trim() === initial}>
        Сохранить
      </Button>
    </form>
  );
}

function MyColor({ color }: { color: Color | null }) {
  const toast = useToast();
  const client = useQueryClient();
  const companies = useQuery(queries.companies);
  const save = useLibraryMutation(async (next: Color) => {
    await setColor(next);
    await client.invalidateQueries({ queryKey: queries.profile.queryKey });
  });
  return (
    <div className="mt-6">
      <h3 className="text-sm font-medium">Мой цвет</h3>
      <p className="mb-3 text-sm text-ink-2">
        На бумаге этого цвета ваши оценки видят друзья. В одной компании цвета не повторяются.
      </p>
      <ColorPicker
        value={save.isPending ? save.variables : color}
        taken={takenColors(companies.data?.flatMap((c) => c.members) ?? [])}
        disabled={save.isPending}
        onChange={(next) => save.mutate(next, { onError: toast.error })}
      />
    </div>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [password, setPassword] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    },
  });
  const short = password.length > 0 && password.length < 8;
  return (
    <form
      className="mt-6 flex max-w-md items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(undefined, {
          onSuccess: () => {
            setPassword("");
            toast.success("Пароль изменён");
          },
          onError: toast.error,
        });
      }}
    >
      <Field label="Новый пароль" className="flex-1" error={short ? "Не меньше 8 символов" : undefined}>
        {(p) => (
          <Input
            {...p}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit" className="mt-[1.6875rem]" busy={save.isPending} disabled={password.length < 8}>
        Сменить
      </Button>
    </form>
  );
}

const THEMES = ["system", "light", "dark"] as const;
const THEME_LABELS = { system: "Как в системе", light: "Светлая", dark: "Тёмная" };

function Theme() {
  const [theme, setTheme] = usePreference("theme", THEMES, "system");
  return (
    <Section title="Оформление">
      <div role="radiogroup" aria-label="Тема" className="grid max-w-xl grid-cols-3 gap-2 sm:gap-4">
        {THEMES.map((t) => (
          <label
            key={t}
            className={cn(
              "group slip relative flex cursor-pointer flex-col gap-2.5 p-3 forced-colors:has-focus-visible:outline-2",
              theme === t ? "[--slip:var(--tag-on)]" : "[--slip:var(--tag)]",
            )}
          >
            <input
              type="radio"
              name="theme"
              className="absolute inset-0 z-1 size-full cursor-pointer opacity-0"
              checked={theme === t}
              onChange={() => {
                setTheme(t);
                if (t === "system") delete document.documentElement.dataset.theme;
                else document.documentElement.dataset.theme = t;
              }}
            />
            <ThemeSample theme={t} />
            <span className="flex items-center gap-2 text-sm leading-tight font-medium sm:text-base">
              <ChoiceMark selected={theme === t} />
              {THEME_LABELS[t]}
            </span>
          </label>
        ))}
      </div>
    </Section>
  );
}

/** Образец бумаги: как будет выглядеть стол. Цвета постоянные, от текущей темы не зависят. */
function ThemeSample({ theme }: { theme: (typeof THEMES)[number] }) {
  const sheet = (dark: boolean, className?: string) => (
    <span
      className={cn("absolute inset-0 flex items-center justify-between px-1.5 sm:px-3", className)}
      style={
        dark
          ? { background: `#1d140d url(${paperDark})`, color: "#f3e8d3" }
          : { background: `#efe5d0 url(${paperLight})`, color: "#21160e" }
      }
    >
      <span className="font-display text-3xl leading-none sm:text-5xl">МЕ</span>
      <span className="font-display text-3xl leading-none sm:text-5xl" style={{ color: dark ? "#f0896b" : "#a12a18" }}>
        МО
      </span>
    </span>
  );
  return (
    <span
      aria-hidden
      className="photo relative block h-18 -rotate-1 overflow-hidden shadow-raised transition-[rotate] duration-300 ease-settle group-hover:rotate-0 sm:h-24"
    >
      {sheet(theme === "dark")}
      {theme === "system" &&
        sheet(true, "[clip-path:polygon(56%_0,100%_0,100%_100%,44%_100%,49%_82%,45%_64%,53%_45%,48%_27%,55%_12%)]")}
    </span>
  );
}

function Install() {
  const install = useInstall();
  return (
    <Section title="Приложение">
      {install.state === "installed" ? (
        <p>MeMento уже стоит на этом устройстве.</p>
      ) : install.state === "ready" ? (
        <>
          <p className="mb-3 max-w-prose">MeMento можно поставить на устройство: своя иконка и отдельное окно.</p>
          <Button onClick={install.prompt}>
            <Download aria-hidden /> Установить
          </Button>
        </>
      ) : (
        <ul className="flex max-w-prose flex-col gap-1.5">
          <li>iPhone и iPad: «Поделиться» → «На экран „Домой“».</li>
          <li>Android: меню браузера → «Установить приложение» или «Добавить на главный экран».</li>
          <li>Компьютер: значок установки в адресной строке Chrome или Edge; в Safari — «Файл» → «Добавить в Dock».</li>
        </ul>
      )}
      <p className="mt-3 text-sm text-ink-2">Без интернета не работает: библиотека хранится в облаке.</p>
    </Section>
  );
}

const SETUP: Record<string, string> = {
  tmdb: "Нужен бесплатный токен TMDB (TMDB_API_TOKEN).",
  igdb: "Нужно приложение Twitch (IGDB_CLIENT_ID и IGDB_CLIENT_SECRET).",
  googlebooks: "Необязателен. Помогает с русскими книгами, нужен ключ Google (GOOGLE_BOOKS_API_KEY).",
};
const ATTRIBUTION: Record<string, ReactNode> = {
  tmdb: (
    <>
      This product uses the <Out href="https://www.themoviedb.org">TMDB</Out> API but is not endorsed or certified by
      TMDB.
    </>
  ),
  igdb: (
    <>
      Данные об играх предоставлены <Out href="https://www.igdb.com">IGDB.com</Out>.
    </>
  ),
  openlibrary: (
    <>
      Данные и обложки книг: <Out href="https://openlibrary.org">Open Library</Out>, проект Internet Archive.
    </>
  ),
  googlebooks: (
    <>
      Часть сведений о книгах: <Out href="https://books.google.com">Google Books</Out>.
    </>
  ),
  mangaupdates: (
    <>
      Данные о манге: <Out href="https://www.mangaupdates.com">MangaUpdates</Out>.
    </>
  ),
};
function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {children}
    </a>
  );
}

function Sources() {
  const providers = useQuery(queries.providers);
  return (
    <div id="sources" className="scroll-mt-20">
      <Section title="Источники сведений">
        {providers.isPending ? (
          <Loading className="py-3" />
        ) : providers.isError ? (
          <ErrorState title="Сервис поиска не отвечает" error={providers.error} onRetry={providers.refetch} />
        ) : (
          <ul>
            {providers.data.providers.map((p) => (
              <li key={p.id} className="flex gap-3 border-b border-line py-3 last:border-0">
                {p.configured ? (
                  <CircleCheck className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                ) : (
                  <CircleDashed className="mt-0.5 size-5 shrink-0 text-ink-2" aria-hidden />
                )}
                <div>
                  <p className="font-medium">
                    {p.name}
                    <span className="font-normal text-ink-2">, {p.configured ? "подключён" : "не подключён"}</span>
                  </p>
                  <p className="text-sm text-ink-2">
                    {p.media_types.map((t) => MEDIA[t].plural.toLowerCase()).join(", ")}
                  </p>
                  {!p.configured && SETUP[p.id] && (
                    <p className="text-sm">{SETUP[p.id]} Инструкция: docs/INTEGRATIONS.md.</p>
                  )}
                  <p className="mt-1 text-sm text-ink-2">{ATTRIBUTION[p.id]}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-ink-2">
          Саундтреки: <Out href="https://musicbrainz.org">MusicBrainz</Out>, данные CC0.
        </p>
        <details className="mt-1 text-sm text-ink-2">
          <summary className="cursor-pointer">Авторы снимков в вырезках</summary>
          <p className="mt-2">
            Все снимки — <Out href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</Out>, вырезаны и
            пропечатаны точками.
          </p>
          <ul className="mt-1 flex flex-col gap-1">
            {PHOTOS.map((photo) => (
              <li key={photo.page}>
                <Out href={photo.page}>«{photo.title}»</Out>, {photo.author}
              </li>
            ))}
          </ul>
        </details>
      </Section>
    </div>
  );
}

function download(data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `memento-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

const CONFIRM_WORD = "удалить";

function Data() {
  const toast = useToast();
  const [dialog, setDialog] = useState<"library" | "account" | null>(null);
  const [typed, setTyped] = useState("");
  const exporting = useMutation({ mutationFn: exportLibrary, onSuccess: download });
  const clear = useLibraryMutation(deleteLibraryData);
  const close = (open: boolean) => {
    if (!open) {
      setDialog(null);
      setTyped("");
    }
  };
  const confirmed = typed.trim().toLowerCase() === CONFIRM_WORD;
  const field = (
    <Field label={`Чтобы подтвердить, введите «${CONFIRM_WORD}»`}>
      {(p) => <Input {...p} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />}
    </Field>
  );

  return (
    <Section title="Мои данные">
      <p className="mb-3 text-ink-2">Файл JSON со всеми произведениями, оценками, заметками и коллекциями.</p>
      <Button busy={exporting.isPending} onClick={() => exporting.mutate(undefined, { onError: toast.error })}>
        {!exporting.isPending && <Download aria-hidden />} Скачать библиотеку
      </Button>
      <div className="struck mt-8">
        <h3 className="font-semibold">Удаление</h3>
        <p className="mb-4 text-ink-2">Необратимо. Сначала скачайте копию.</p>
        <div className="flex flex-wrap gap-2">
          <Button className="text-danger!" onClick={() => setDialog("library")}>
            Очистить библиотеку
          </Button>
          <Button className="text-danger!" onClick={() => setDialog("account")}>
            Удалить аккаунт
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={dialog === "library"}
        onOpenChange={close}
        title="Очистить библиотеку?"
        description="Удалятся все произведения, оценки, заметки и коллекции. Аккаунт останется."
        confirmLabel="Очистить"
        disabled={!confirmed}
        onConfirm={async () => {
          await clear.mutateAsync(undefined);
          toast.success("Библиотека очищена");
        }}
      >
        {field}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "account"}
        onOpenChange={close}
        title="Удалить аккаунт?"
        description="Удалится аккаунт и вся библиотека вместе с ним."
        confirmLabel="Удалить аккаунт"
        disabled={!confirmed}
        onConfirm={async () => {
          await deleteAccount();
          await supabase.auth.signOut({ scope: "local" });
        }}
      >
        {field}
      </ConfirmDialog>
    </Section>
  );
}
