-- MeMento: таблицы, ограничения, индексы, RLS.
-- Принцип: каждая строка принадлежит одному пользователю, а составные внешние
-- ключи не дают связать свои данные с чужими даже в обход политик.

create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Вспомогательные функции, нужные ограничениям и триггерам
-- ---------------------------------------------------------------------------

-- Приведение текста к виду для поиска: регистр, ё/е, пунктуация.
create function app_private.normalize_text(p_text text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select trim(regexp_replace(translate(lower(coalesce(p_text, '')), 'ё', 'е'), '[^[:alnum:]]+', ' ', 'g'));
$$;

create function app_private.set_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Проверка правил умной коллекции. Значения здесь только сверяются по типу;
-- в текст запроса они не попадают нигде.
create function app_private.is_valid_condition(c jsonb) returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  f text := c ->> 'field';
  o text := c ->> 'op';
  v jsonb := c -> 'value';
begin
  if jsonb_typeof(c) is distinct from 'object' or f is null or o is null then
    return false;
  end if;

  if f in ('media_type', 'status', 'genre') then
    if o not in ('in', 'not_in') or jsonb_typeof(v) is distinct from 'array' then
      return false;
    end if;
    return jsonb_array_length(v) between 1 and 50
      and not exists (
        select 1 from jsonb_array_elements(v) x
        where jsonb_typeof(x) <> 'string' or length(x #>> '{}') not between 1 and 200
      );
  elsif f in ('personal_rating', 'release_year') then
    if o in ('is_empty', 'is_not_empty') then
      return true;
    end if;
    if o not in ('eq', 'gt', 'gte', 'lt', 'lte') or jsonb_typeof(v) is distinct from 'number' then
      return false;
    end if;
    return case f
      when 'personal_rating' then (v #>> '{}')::numeric between 1 and 10
      else (v #>> '{}')::numeric between -3000 and 2200
    end;
  elsif f = 'added_at' then
    if o in ('within_days', 'older_than_days') then
      return jsonb_typeof(v) is not distinct from 'number'
        and (v #>> '{}')::numeric between 1 and 36500
        and (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric);
    end if;
    return false;
  elsif f = 'title' then
    return o in ('contains', 'not_contains')
      and jsonb_typeof(v) is not distinct from 'string'
      and app_private.normalize_text(v #>> '{}') <> ''
      and length(v #>> '{}') <= 200;
  end if;

  return false;
end;
$$;

create function app_private.is_valid_rules(r jsonb) returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if jsonb_typeof(r) is distinct from 'object'
     or coalesce(r ->> 'match', '') not in ('all', 'any')
     or jsonb_typeof(r -> 'conditions') is distinct from 'array' then
    return false;
  end if;
  if jsonb_array_length(r -> 'conditions') not between 1 and 20 then
    return false;
  end if;
  return not exists (
    select 1 from jsonb_array_elements(r -> 'conditions') c
    where not app_private.is_valid_condition(c)
  );
end;
$$;

create function app_private.is_valid_sort(s jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(s) = 'object'
    and coalesce(s ->> 'by', '') in ('position', 'title', 'added_at', 'updated_at', 'year', 'rating')
    and coalesce(s ->> 'dir', '') in ('asc', 'desc');
$$;

-- ---------------------------------------------------------------------------
-- Справочники
-- ---------------------------------------------------------------------------

create table public.media_types (
  code text primary key check (code ~ '^[a-z_]{2,40}$'),
  label text not null,
  position smallint not null
);

insert into public.media_types (code, label, position) values
  ('movie', 'Фильм', 1),
  ('series', 'Сериал', 2),
  ('anime', 'Аниме', 3),
  ('cartoon', 'Мультфильм', 4),
  ('animated_series', 'Мультсериал', 5),
  ('game', 'Видеоигра', 6),
  ('book', 'Книга', 7),
  ('manga', 'Манга', 8);

create table public.library_statuses (
  code text primary key check (code ~ '^[a-z_]{2,40}$'),
  label text not null,
  position smallint not null
);

insert into public.library_statuses (code, label, position) values
  ('planned', 'Запланировано', 1),
  ('in_progress', 'В процессе', 2),
  ('completed', 'Завершено', 3),
  ('dropped', 'Заброшено', 4);

-- ---------------------------------------------------------------------------
-- Пользователь
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Произведение и сведения о нём
-- ---------------------------------------------------------------------------

create table public.works (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  media_type text not null references public.media_types (code),
  original_title text check (length(original_title) <= 500),
  display_title text not null check (length(trim(display_title)) between 1 and 500),
  description text check (length(description) <= 20000),
  release_date date,
  release_year smallint check (release_year between -3000 and 2200),
  cover_url text check (cover_url ~ '^https://[^\s]+$' and length(cover_url) <= 2000),
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata) = 'object'),
  locked_fields text[] not null default '{}' check (
    locked_fields <@ array['media_type', 'display_title', 'original_title', 'description',
      'release_date', 'release_year', 'cover_url', 'genres', 'alt_titles', 'people']
  ),
  search_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.work_titles (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  title text not null check (length(trim(title)) between 1 and 500),
  unique (work_id, title),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);

create table public.work_external_ids (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  provider text not null check (provider ~ '^[a-z_]{2,40}$'),
  external_id text not null check (length(external_id) between 1 and 200),
  source_url text check (source_url ~ '^https://[^\s]+$' and length(source_url) <= 2000),
  last_synced_at timestamptz not null default now(),
  unique (owner_id, provider, external_id),
  unique (work_id, provider),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);

create table public.genres (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  normalized_name text not null check (normalized_name <> ''),
  unique (owner_id, normalized_name),
  unique (id, owner_id)
);

create table public.work_genres (
  work_id uuid not null,
  genre_id uuid not null,
  owner_id uuid not null default auth.uid(),
  primary key (work_id, genre_id),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (genre_id, owner_id) references public.genres (id, owner_id) on delete cascade
);

create table public.work_people (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  name text not null check (length(trim(name)) between 1 and 300),
  role text not null check (role in ('author', 'artist', 'director', 'creator', 'writer', 'composer',
    'developer', 'publisher', 'studio', 'actor', 'voice_actor', 'other')),
  character_name text check (length(character_name) <= 300),
  external_person_id text check (length(external_person_id) <= 200),
  position smallint not null default 0,
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);

create table public.work_ratings (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  provider text not null check (provider ~ '^[a-z_]{2,40}$'),
  source_name text not null check (length(trim(source_name)) between 1 and 100),
  kind text not null check (kind in ('critics', 'audience')),
  score numeric(6, 2) not null check (score >= 0),
  scale_max numeric(6, 2) not null check (scale_max > 0),
  vote_count integer check (vote_count >= 0),
  source_url text check (source_url ~ '^https://[^\s]+$' and length(source_url) <= 2000),
  retrieved_at timestamptz not null default now(),
  check (score <= scale_max),
  unique (work_id, provider, kind, source_name),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);

create table public.soundtrack_links (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  title text not null check (length(trim(title)) between 1 and 300),
  artist text check (length(artist) <= 300),
  url text not null check (url ~ '^https://[^\s]+$' and length(url) <= 2000),
  link_type text not null default 'album' check (link_type in ('album', 'track', 'playlist', 'other')),
  source_provider text not null default 'manual' check (source_provider ~ '^[a-z_]{2,40}$'),
  created_at timestamptz not null default now(),
  unique (work_id, url),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Личные данные
-- ---------------------------------------------------------------------------

create table public.user_library (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  work_id uuid not null,
  personal_rating numeric(3, 1) check (
    personal_rating between 1 and 10 and personal_rating * 2 = trunc(personal_rating * 2)
  ),
  status text not null default 'planned' references public.library_statuses (code),
  notes text not null default '' check (length(notes) <= 20000),
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (work_id, user_id),
  foreign key (work_id, user_id) references public.works (id, owner_id) on delete cascade
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  collection_type text not null check (collection_type in ('manual', 'smart')),
  rules jsonb,
  sort_config jsonb not null check (app_private.is_valid_sort(sort_config)),
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check ((collection_type = 'smart') = (rules is not null)),
  check (rules is null or app_private.is_valid_rules(rules)),
  check (collection_type = 'manual' or sort_config ->> 'by' <> 'position')
);

create table public.collection_items (
  collection_id uuid not null,
  user_id uuid not null default auth.uid(),
  work_id uuid not null,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (collection_id, work_id),
  foreign key (collection_id, user_id) references public.collections (id, user_id) on delete cascade,
  foreign key (work_id, user_id) references public.user_library (work_id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Служебное: кэш источников и счётчик запросов. Доступно только функции catalog.
-- ---------------------------------------------------------------------------

create table public.provider_cache (
  cache_key text primary key,
  provider text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table public.api_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (user_id, window_start)
);

-- ---------------------------------------------------------------------------
-- Индексы. Все запросы начинаются с владельца, поэтому он стоит первым.
-- ---------------------------------------------------------------------------

create index works_owner_type_idx on public.works (owner_id, media_type);
create index works_owner_year_idx on public.works (owner_id, release_year);
create index work_titles_work_idx on public.work_titles (work_id, owner_id);
create index work_genres_genre_idx on public.work_genres (genre_id, owner_id);
create index work_people_work_idx on public.work_people (work_id, owner_id, position);
create index user_library_added_idx on public.user_library (user_id, added_at desc);
create index user_library_updated_idx on public.user_library (user_id, updated_at desc);
create index user_library_status_idx on public.user_library (user_id, status);
create index collections_user_idx on public.collections (user_id, created_at desc);
create index collection_items_work_idx on public.collection_items (work_id, user_id);
create index provider_cache_expires_idx on public.provider_cache (expires_at);

-- ---------------------------------------------------------------------------
-- Триггеры
-- ---------------------------------------------------------------------------

create trigger profiles_updated_at before update on public.profiles
  for each row execute function app_private.set_updated_at();
create trigger works_updated_at before update on public.works
  for each row execute function app_private.set_updated_at();
create trigger user_library_updated_at before update on public.user_library
  for each row execute function app_private.set_updated_at();
create trigger collections_updated_at before update on public.collections
  for each row execute function app_private.set_updated_at();

-- Год всегда согласован с точной датой; поисковая строка включает все названия.
create function app_private.works_derive() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.release_date is not null then
    new.release_year := extract(year from new.release_date)::smallint;
  end if;
  new.search_text := app_private.normalize_text(concat_ws(' ', new.display_title, new.original_title,
    (select string_agg(t.title, ' ') from public.work_titles t where t.work_id = new.id)));
  return new;
end;
$$;

create trigger works_derive before insert or update on public.works
  for each row execute function app_private.works_derive();

create function app_private.collection_items_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from public.collections c where c.id = new.collection_id and c.collection_type = 'smart') then
    raise exception 'smart_collection_is_computed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger collection_items_guard before insert or update of collection_id on public.collection_items
  for each row execute function app_private.collection_items_guard();

-- Тип коллекции не меняется: иначе остались бы ручные элементы у умной коллекции.
create function app_private.collections_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.collection_type <> old.collection_type then
    raise exception 'collection_type_is_immutable' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger collections_guard before update on public.collections
  for each row execute function app_private.collections_guard();

-- ---------------------------------------------------------------------------
-- RLS и права
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  -- По умолчанию Supabase раздаёт права на новые таблицы anon и authenticated. Забираем всё.
  foreach t in array array['media_types', 'library_statuses', 'profiles', 'works', 'work_titles',
    'work_external_ids', 'genres', 'work_genres', 'work_people', 'work_ratings', 'soundtrack_links',
    'user_library', 'collections', 'collection_items', 'provider_cache', 'api_usage']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;

  foreach t in array array['works', 'work_titles', 'work_external_ids', 'genres', 'work_genres',
    'work_people', 'work_ratings', 'soundtrack_links']
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy owner_all on public.%I for all to authenticated
      using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
  end loop;

  foreach t in array array['user_library', 'collections', 'collection_items']
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy owner_all on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

grant select on public.media_types, public.library_statuses to authenticated;
create policy read_all on public.media_types for select to authenticated using (true);
create policy read_all on public.library_statuses for select to authenticated using (true);

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy own_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- provider_cache и api_usage: RLS включён, политик нет — обычному пользователю недоступны.
