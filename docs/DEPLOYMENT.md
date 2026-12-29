# Выкладка

Нужны проект Supabase и хостинг статических файлов. Инструкция составлена по документации; в облако проект ещё не выкладывался.

## 1. Supabase

Создайте проект на [supabase.com](https://supabase.com), затем:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref ВАШ_REF
```

```bash
npx supabase db push
```

`db push` применяет миграции. `config push` не используйте: он перенесёт в облако локальные адреса.

## 2. Каталоги

Скопируйте `supabase/functions/.env.example` в `supabase/functions/.env.production` (файл не попадёт в Git) и заполните. Обязательно укажите `ALLOWED_ORIGINS` — адрес сайта без косой черты в конце. Ненужные строки удалите.

```bash
npx supabase secrets set --env-file supabase/functions/.env.production
```

```bash
npx supabase functions deploy catalog
```

В рабочем проекте первая версия `catalog` развёрнута через подключение Supabase: её точка входа импортирует `supabase/functions/catalog/index.ts` из этого репозитория по адресу с хешем коммита. Поэтому пуш в `main` функцию не обновляет — после правок в `supabase/functions` выполните команду выше.

Проверка JWT на шлюзе для `catalog` выключена в `supabase/config.jsonc` намеренно: функция сама сверяет сессию с сервером Auth и без неё отвечает 401.

## 3. Сайт

Сборка — `npm run build`, папка — `dist`. Переменные сборки из Supabase → Project Settings → API Keys:

| Переменная | Значение |
|---|---|
| `VITE_SUPABASE_URL` | `https://ВАШ_REF.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | ключ `sb_publishable_…` |

Ключ `sb_secret_…` или `service_role` сюда вписывать нельзя: всё с префиксом `VITE_` видно каждому посетителю.

Netlify и Cloudflare Pages берут заголовки безопасности и переадресацию из `public/_headers` и `public/_redirects`. На другом хостинге настройте вручную:

- неизвестные пути отдают `index.html` с кодом 200;
- заголовки повторяют `public/_headers`.

Если у Supabase свой домен, впишите его в `connect-src` в `public/_headers`.

### GitHub Pages

Сборка и выкладка описаны в `.github/workflows/pages.yml` и запускаются при каждом пуше в `main`.

1. Settings → Pages → Source: **GitHub Actions**. С вариантом «Deploy from a branch» GitHub раздаёт исходники, и вместо сайта видна пустая страница.
2. Settings → Secrets and variables → Actions → **Variables**: добавьте `VITE_SUPABASE_URL` и `VITE_SUPABASE_PUBLISHABLE_KEY` из таблицы выше.
3. Actions → «Сайт» → Run workflow: сборка подхватит новые значения.

Сайт откроется по адресу `https://ИМЯ.github.io/memento/`. В `ALLOWED_ORIGINS` впишите его без папки (`https://ИМЯ.github.io`), а в Supabase Site URL и Redirect URLs — с папкой.

Своих заголовков Pages не позволяет, поэтому CSP вписывается в страницу при сборке, а запрета встраивать сайт в чужой фрейм (`frame-ancestors`) нет. Прямые ссылки открываются через `404.html`: страница работает, хотя код ответа — 404. Если это важно, выберите Netlify или Cloudflare Pages.

### Установка как приложение

Сайт ставится из браузера: на это отвечают `public/manifest.webmanifest` и иконки `public/icon-*.png`, `public/apple-touch-icon.png`. Пути в манифесте относительные, поэтому он работает и в корне домена, и в папке GitHub Pages. Нужен HTTPS. Service worker не используется намеренно: без сети данные всё равно недоступны, а после выкладки никто не застревает на старой версии.

## 4. Вход

Supabase → Authentication:

1. **URL Configuration:** Site URL — адрес сайта, Redirect URLs — `https://адрес/**`. Без этого ссылка сброса пароля приведёт на localhost.
2. **SMTP:** подключите свою почту. Встроенная отправляет считаные письма в час и только на адреса участников проекта Supabase, поэтому друзьям письма с подтверждением не придут.
3. Зарегистрируйтесь на сайте и [позовите друзей](FRIENDS.md) на любое произведение: пришлите ссылку.
4. **Закройте регистрацию,** когда все зарегистрировались: отключите Allow new users to sign up. Иначе завести библиотеку сможет любой, кто найдёт адрес. Ваши данные он не увидит, но израсходует лимиты каталогов.

## 5. Проверка после выкладки

- «Настройки» показывают нужные каталоги подключёнными, полосы «Тестовый режим» нет.
- Поиск находит фильм, игру, книгу и мангу; обложки видны.
- Адрес `/library`, открытый напрямую, работает.
- Во вкладке «Консоль» браузера нет ошибок CSP.
- Сброс пароля приходит на почту и возвращает на сайт.

## Обслуживание

- **Пауза.** Бесплатный проект Supabase засыпает примерно после недели без обращений; разбудить его можно в панели.
- **Копии.** На бесплатном тарифе нет автоматических копий. Время от времени скачивайте библиотеку в «Настройках». Обратного импорта пока нет, поэтому для полного восстановления сохраняйте и дамп:

```bash
npx supabase db dump --data-only -f backup.sql
```

- **Обновление базы.** Новые миграции — `npm run db:new имя`, проверка `npm run db:reset` локально (стирает локальные данные), затем `db push`.
- **Журнал.** Supabase → Edge Functions → catalog → Logs. В нём только коды сбоев и имена каталогов: ни запросов, ни заметок.
