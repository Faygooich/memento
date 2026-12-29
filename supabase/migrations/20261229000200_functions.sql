-- Серверные функции. Все, кроме delete_own_account и служебных, выполняются с правами
-- вызывающего (security invoker), то есть под RLS.

-- ---------------------------------------------------------------------------
-- Умные правила
-- ---------------------------------------------------------------------------

-- Один раз приводит значения правил к виду, с которым сравниваются записи,
-- чтобы не нормализовать текст заново для каждой строки библиотеки.
create function app_private.prepare_rules(r jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select r || jsonb_build_object('conditions', (
    select jsonb_agg(case c ->> 'field'
      when 'title' then c || jsonb_build_object('value', app_private.normalize_text(c ->> 'value'))
      when 'genre' then c || jsonb_build_object('value', (
        select jsonb_agg(app_private.normalize_text(g)) from jsonb_array_elements_text(c -> 'value') g))
      else c
    end order by n)
    from jsonb_array_elements(r -> 'conditions') with ordinality x(c, n)
  ))
  where r is not null;
$$;

-- Вызывается на каждую запись, поэтому без вложенных запросов и без SET: так на два порядка
-- быстрее (замер — docs/TESTING.md). Обращается только к встроенным операторам pg_catalog.
-- r — результат prepare_rules.
create function app_private.rules_match(
  r jsonb,
  p_media_type text, p_status text, p_genres text[], p_rating numeric,
  p_year integer, p_added_at timestamptz, p_search_text text
) returns boolean
language plpgsql stable parallel safe
as $$
declare
  any_mode boolean := r ->> 'match' = 'any';
  conditions jsonb := r -> 'conditions';
  c jsonb;
  op text;
  actual numeric;
  ok boolean;
begin
  for i in 0 .. jsonb_array_length(conditions) - 1 loop
    c := conditions -> i;
    op := c ->> 'op';
    case c ->> 'field'
      when 'media_type' then ok := ((c -> 'value') ? p_media_type) = (op = 'in');
      when 'status' then ok := ((c -> 'value') ? p_status) = (op = 'in');
      when 'genre' then ok := ((c -> 'value') ?| p_genres) = (op = 'in');
      when 'personal_rating', 'release_year' then
        actual := case c ->> 'field' when 'release_year' then p_year else p_rating end;
        ok := case op
          when 'is_empty' then actual is null
          when 'is_not_empty' then actual is not null
          when 'eq' then actual = (c ->> 'value')::numeric
          when 'gt' then actual > (c ->> 'value')::numeric
          when 'gte' then actual >= (c ->> 'value')::numeric
          when 'lt' then actual < (c ->> 'value')::numeric
          when 'lte' then actual <= (c ->> 'value')::numeric
        end;
      when 'added_at' then
        ok := (p_added_at >= now() - make_interval(days => (c ->> 'value')::integer)) = (op = 'within_days');
      when 'title' then
        ok := (strpos(p_search_text, c ->> 'value') > 0) = (op = 'contains');
      else ok := false;
    end case;
    -- Сравнение с незаполненным полем даёт null и считается несовпадением.
    ok := coalesce(ok, false);
    if ok = any_mode then
      return any_mode;
    end if;
  end loop;
  return not any_mode;
end;
$$;

-- ---------------------------------------------------------------------------
-- Чтение
-- ---------------------------------------------------------------------------

create view public.library_entries with (security_invoker = true) as
select
  l.user_id, l.work_id, w.media_type, w.display_title, w.original_title, w.cover_url,
  w.release_year, l.status, l.personal_rating, l.added_at, l.updated_at,
  l.notes <> '' as has_notes,
  coalesce(g.names, '{}') as genres,
  coalesce(g.normalized, '{}') as genres_normalized,
  w.search_text
from public.user_library l
join public.works w on w.id = l.work_id
left join lateral (
  select array_agg(g.name order by g.name) as names, array_agg(g.normalized_name) as normalized
  from public.work_genres wg join public.genres g on g.id = wg.genre_id
  where wg.work_id = w.id
) g on true;

revoke all on public.library_entries from anon, authenticated;
grant select on public.library_entries to authenticated;

create function public.search_library(
  p_query text default null,
  p_types text[] default null,
  p_statuses text[] default null,
  p_genres text[] default null,
  p_year_from integer default null,
  p_year_to integer default null,
  p_rating_min numeric default null,
  p_rating_max numeric default null,
  p_unrated boolean default false,
  p_collection uuid default null,
  p_rules jsonb default null,
  p_sort text default 'added_at',
  p_dir text default 'desc',
  p_limit integer default 48,
  p_offset integer default 0
) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_type text;
  v_rules jsonb := p_rules;
  v_words text[] := string_to_array(nullif(app_private.normalize_text(p_query), ''), ' ');
  v_genres text[] := (select array_agg(app_private.normalize_text(x)) from unnest(p_genres) x);
  v_limit integer := least(greatest(coalesce(p_limit, 48), 1), 500);
begin
  if p_sort not in ('position', 'title', 'added_at', 'updated_at', 'year', 'rating') or p_dir not in ('asc', 'desc') then
    raise exception 'invalid_sort' using errcode = 'invalid_parameter_value';
  end if;
  if p_collection is not null then
    select c.collection_type, c.rules into v_type, v_rules from public.collections c where c.id = p_collection;
    if v_type is null then
      raise exception 'collection_not_found' using errcode = 'PT404';
    end if;
  elsif v_rules is not null and not app_private.is_valid_rules(v_rules) then
    raise exception 'invalid_rules' using errcode = 'invalid_parameter_value';
  end if;
  v_rules := app_private.prepare_rules(v_rules);

  return (
    with filtered as materialized (
      select e.*, ci.position,
        case p_sort
          when 'added_at' then extract(epoch from e.added_at)
          when 'updated_at' then extract(epoch from e.updated_at)
          when 'year' then e.release_year
          when 'rating' then e.personal_rating
          when 'position' then ci.position
        end as sort_number,
        case when p_sort = 'title' then e.display_title end as sort_title
      from public.library_entries e
      left join public.collection_items ci on ci.work_id = e.work_id and ci.collection_id = p_collection
      where e.user_id = (select auth.uid())
        and (v_type is distinct from 'manual' or ci.work_id is not null)
        and (p_types is null or e.media_type = any (p_types))
        and (p_statuses is null or e.status = any (p_statuses))
        and (v_genres is null or e.genres_normalized && v_genres)
        and (p_year_from is null or e.release_year >= p_year_from)
        and (p_year_to is null or e.release_year <= p_year_to)
        and (p_rating_min is null or e.personal_rating >= p_rating_min)
        and (p_rating_max is null or e.personal_rating <= p_rating_max)
        and (not coalesce(p_unrated, false) or e.personal_rating is null)
        and (v_words is null or not exists (select 1 from unnest(v_words) q where strpos(e.search_text, q) = 0))
        and (v_rules is null or app_private.rules_match(v_rules, e.media_type, e.status, e.genres_normalized,
              e.personal_rating, e.release_year, e.added_at, e.search_text))
    ), page as (
      select row_number() over (
        order by
          case when p_dir = 'asc' then f.sort_number end asc nulls last,
          case when p_dir = 'desc' then f.sort_number end desc nulls last,
          case when p_dir = 'asc' then f.sort_title end collate "und-x-icu" asc nulls last,
          case when p_dir = 'desc' then f.sort_title end collate "und-x-icu" desc nulls last,
          f.display_title collate "und-x-icu", f.work_id
      ) as n, f.*
      from filtered f
      order by n
      limit v_limit offset greatest(coalesce(p_offset, 0), 0)
    )
    select jsonb_build_object(
      'total', (select count(*) from filtered),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'work_id', p.work_id, 'media_type', p.media_type, 'display_title', p.display_title,
        'original_title', p.original_title, 'cover_url', p.cover_url, 'release_year', p.release_year,
        'status', p.status, 'personal_rating', p.personal_rating, 'has_notes', p.has_notes,
        'genres', p.genres, 'added_at', p.added_at, 'updated_at', p.updated_at
      ) order by p.n) from page p), '[]')
    )
  );
end;
$$;

create function public.library_facets() returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'total', (select count(*) from public.user_library),
    'genres', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.name, 'count', x.n) order by x.n desc, x.name)
      from (
        select g.name, count(*) as n from public.work_genres wg
        join public.genres g on g.id = wg.genre_id group by g.id, g.name
      ) x), '[]'),
    'year_min', (select min(release_year) from public.works),
    'year_max', (select max(release_year) from public.works)
  );
$$;

create function public.get_work(p_work_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', w.id, 'media_type', w.media_type, 'display_title', w.display_title,
    'original_title', w.original_title, 'description', w.description,
    'release_date', w.release_date, 'release_year', w.release_year, 'cover_url', w.cover_url,
    'metadata', w.metadata, 'locked_fields', w.locked_fields,
    'alt_titles', coalesce((select jsonb_agg(t.title order by t.title) from public.work_titles t where t.work_id = w.id), '[]'),
    'genres', coalesce((select jsonb_agg(g.name order by g.name) from public.work_genres wg
      join public.genres g on g.id = wg.genre_id where wg.work_id = w.id), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role,
      'character_name', p.character_name, 'external_person_id', p.external_person_id) order by p.position, p.name)
      from public.work_people p where p.work_id = w.id), '[]'),
    'external_ids', coalesce((select jsonb_agg(jsonb_build_object('provider', x.provider, 'external_id', x.external_id,
      'source_url', x.source_url, 'last_synced_at', x.last_synced_at) order by x.provider)
      from public.work_external_ids x where x.work_id = w.id), '[]'),
    'ratings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'provider', r.provider, 'source_name', r.source_name,
      'kind', r.kind, 'score', r.score, 'scale_max', r.scale_max, 'vote_count', r.vote_count,
      'source_url', r.source_url, 'retrieved_at', r.retrieved_at) order by r.kind desc, r.source_name)
      from public.work_ratings r where r.work_id = w.id), '[]'),
    'soundtracks', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'artist', s.artist,
      'url', s.url, 'link_type', s.link_type, 'source_provider', s.source_provider) order by s.created_at)
      from public.soundtrack_links s where s.work_id = w.id), '[]'),
    'collections', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
      from public.collection_items ci join public.collections c on c.id = ci.collection_id where ci.work_id = w.id), '[]'),
    'status', l.status, 'personal_rating', l.personal_rating, 'notes', l.notes,
    'added_at', l.added_at, 'updated_at', l.updated_at
  )
  from public.works w join public.user_library l on l.work_id = w.id
  where w.id = p_work_id;
$$;

create function public.list_collections() returns jsonb
language sql stable set search_path = ''
as $$
  with entries as materialized (select * from public.library_entries),
  prepared as materialized (select c.*, app_private.prepare_rules(c.rules) as ready_rules from public.collections c)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'description', c.description, 'collection_type', c.collection_type,
    'rules', c.rules, 'sort_config', c.sort_config, 'is_pinned', c.is_pinned,
    'count', s.n, 'previews', s.previews
  ) order by c.is_pinned desc, c.created_at desc), '[]')
  from prepared c
  cross join lateral (
    select count(*) as n,
      coalesce(jsonb_agg(jsonb_build_object('work_id', m.work_id, 'display_title', m.display_title,
        'media_type', m.media_type, 'cover_url', m.cover_url) order by m.rn) filter (where m.rn <= 4), '[]') as previews
    from (
      select e.*, row_number() over (order by ci.position nulls last, e.added_at desc, e.work_id) as rn
      from entries e
      left join public.collection_items ci on ci.collection_id = c.id and ci.work_id = e.work_id
      where case c.collection_type
        when 'manual' then ci.work_id is not null
        else app_private.rules_match(c.ready_rules, e.media_type, e.status, e.genres_normalized,
          e.personal_rating, e.release_year, e.added_at, e.search_text)
      end
    ) m
  ) s;
$$;

create function public.library_stats(p_timezone text default 'UTC') returns jsonb
language sql stable set search_path = ''
as $$
  with e as materialized (select * from public.library_entries)
  select jsonb_build_object(
    'total', (select count(*) from e),
    'rated', (select count(*) from e where personal_rating is not null),
    'average_rating', (select round(avg(personal_rating), 1) from e),
    'by_type', coalesce((select jsonb_object_agg(media_type, n) from (select media_type, count(*) n from e group by 1) x), '{}'),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from e group by 1) x), '{}'),
    'by_rating', coalesce((select jsonb_object_agg(r, n) from (
      select floor(personal_rating)::int r, count(*) n from e where personal_rating is not null group by 1) x), '{}'),
    'top_genres', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc, name) from (
      select g name, count(*) n from e, unnest(e.genres) g group by 1 order by 2 desc, 1 limit 10) x), '[]'),
    'by_month', coalesce((select jsonb_object_agg(m, n) from (
      select to_char(added_at at time zone p_timezone, 'YYYY-MM') m, count(*) n from e group by 1) x), '{}')
  );
$$;

-- Похожие записи: предупреждение при ручном добавлении.
create function public.find_similar(p_title text, p_media_type text) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('work_id', w.id, 'display_title', w.display_title,
    'release_year', w.release_year, 'media_type', w.media_type)), '[]')
  from (
    select w.* from public.works w
    where w.media_type = p_media_type and app_private.normalize_text(p_title) <> '' and (
      app_private.normalize_text(w.display_title) = app_private.normalize_text(p_title)
      or app_private.normalize_text(w.original_title) = app_private.normalize_text(p_title)
      or exists (select 1 from public.work_titles t where t.work_id = w.id
        and app_private.normalize_text(t.title) = app_private.normalize_text(p_title)))
    order by w.created_at limit 5
  ) w;
$$;

create function public.export_library() returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'format', 'memento-export', 'version', 1, 'exported_at', now(),
    'profile', (select jsonb_build_object('display_name', p.display_name) from public.profiles p where p.id = (select auth.uid())),
    'works', coalesce((select jsonb_agg(public.get_work(l.work_id) order by l.added_at) from public.user_library l), '[]'),
    'collections', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'description', c.description, 'collection_type', c.collection_type,
      'rules', c.rules, 'sort_config', c.sort_config, 'is_pinned', c.is_pinned,
      'items', coalesce((select jsonb_agg(ci.work_id order by ci.position) from public.collection_items ci
        where ci.collection_id = c.id), '[]')) order by c.created_at) from public.collections c), '[]')
  );
$$;

-- ---------------------------------------------------------------------------
-- Запись
-- ---------------------------------------------------------------------------

create function app_private.require_user() returns uuid
language plpgsql stable set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  return auth.uid();
end;
$$;

create function app_private.json_texts(p jsonb, p_max integer) returns text[]
language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(v order by o), '{}') from (
    select v, min(o) as o from (
      select trim(x.v) as v, x.o
      from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]' end) with ordinality x(v, o)
    ) y where v <> '' group by v order by min(o) limit p_max
  ) z;
$$;

create function app_private.set_genres(p_work uuid, p_names text[]) returns void
language plpgsql set search_path = ''
as $$
begin
  insert into public.genres (name, normalized_name)
  select distinct on (app_private.normalize_text(n)) n, app_private.normalize_text(n)
  from unnest(p_names) n where app_private.normalize_text(n) <> ''
  on conflict (owner_id, normalized_name) do nothing;

  delete from public.work_genres where work_id = p_work;
  insert into public.work_genres (work_id, genre_id)
  select distinct p_work, g.id from unnest(p_names) n
  join public.genres g on g.normalized_name = app_private.normalize_text(n);
end;
$$;

create function app_private.set_titles(p_work uuid, p_titles text[]) returns void
language plpgsql set search_path = ''
as $$
begin
  delete from public.work_titles where work_id = p_work;
  insert into public.work_titles (work_id, title) select p_work, t from unnest(p_titles) t;
  -- Триггер works_derive пересоберёт поисковую строку.
  update public.works set search_text = '' where id = p_work;
end;
$$;

create function app_private.set_people(p_work uuid, p_people jsonb) returns void
language sql set search_path = ''
as $$
  delete from public.work_people where work_id = p_work;
  insert into public.work_people (work_id, name, role, character_name, external_person_id, position)
  select p_work, trim(x.v ->> 'name'), x.v ->> 'role', nullif(trim(x.v ->> 'character_name'), ''),
    x.v ->> 'external_person_id', x.o
  from jsonb_array_elements(case when jsonb_typeof(p_people) = 'array' then p_people else '[]' end) with ordinality x(v, o)
  where x.o <= 100;
$$;

-- Привязка к источнику и оценки из него. Ручные оценки (provider = 'manual') не трогаем.
create function app_private.set_source(p_work uuid, p jsonb) returns void
language plpgsql set search_path = ''
as $$
begin
  if jsonb_typeof(p -> 'external') = 'object' then
    delete from public.work_external_ids where work_id = p_work;
    insert into public.work_external_ids (work_id, provider, external_id, source_url)
    values (p_work, p #>> '{external,provider}', p #>> '{external,external_id}', p #>> '{external,source_url}');
  end if;

  delete from public.work_ratings where work_id = p_work and provider <> 'manual';
  insert into public.work_ratings (work_id, provider, source_name, kind, score, scale_max, vote_count, source_url)
  select p_work, r ->> 'provider', r ->> 'source_name', r ->> 'kind', (r ->> 'score')::numeric,
    (r ->> 'scale_max')::numeric, (r ->> 'vote_count')::integer, r ->> 'source_url'
  from jsonb_array_elements(case when jsonb_typeof(p -> 'ratings') = 'array' then p -> 'ratings' else '[]' end) r
  where r ->> 'provider' <> 'manual';
end;
$$;

create function public.add_to_collection(p_collection_id uuid, p_work_id uuid) returns void
language sql set search_path = ''
as $$
  insert into public.collection_items (collection_id, work_id, position)
  select p_collection_id, p_work_id, coalesce(max(ci.position), 0) + 1
  from public.collection_items ci where ci.collection_id = p_collection_id
  on conflict (collection_id, work_id) do nothing;
$$;

create function public.set_collection_order(p_collection_id uuid, p_work_ids uuid[]) returns void
language sql set search_path = ''
as $$
  update public.collection_items ci set position = o.n
  from unnest(p_work_ids) with ordinality o(work_id, n)
  where ci.collection_id = p_collection_id and ci.work_id = o.work_id;
$$;

-- Создание произведения целиком, одной транзакцией. Повторный вызов с тем же id
-- или тем же внешним идентификатором возвращает существующую запись.
create function public.save_work(p jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_user uuid := app_private.require_user();
  v_id uuid := coalesce((p ->> 'id')::uuid, gen_random_uuid());
  v_existing uuid;
begin
  select w.id into v_existing from public.works w where w.id = v_id;
  if v_existing is null then
    select x.work_id into v_existing from public.work_external_ids x
    where x.owner_id = v_user and x.provider = p #>> '{external,provider}' and x.external_id = p #>> '{external,external_id}';
  end if;
  if v_existing is not null then
    return jsonb_build_object('work_id', v_existing, 'created', false);
  end if;

  begin
    insert into public.works (id, media_type, display_title, original_title, description, release_date,
      release_year, cover_url, metadata, locked_fields)
    values (v_id, p ->> 'media_type', trim(p ->> 'display_title'), nullif(trim(p ->> 'original_title'), ''),
      nullif(trim(p ->> 'description'), ''), (p ->> 'release_date')::date, (p ->> 'release_year')::smallint,
      nullif(p ->> 'cover_url', ''), coalesce(p -> 'metadata', '{}'),
      app_private.json_texts(p -> 'locked_fields', 20));

    perform app_private.set_titles(v_id, app_private.json_texts(p -> 'alt_titles', 50));
    perform app_private.set_genres(v_id, app_private.json_texts(p -> 'genres', 30));
    perform app_private.set_people(v_id, p -> 'people');
    perform app_private.set_source(v_id, p);

    insert into public.user_library (work_id, status, personal_rating, notes)
    values (v_id, coalesce(p ->> 'status', 'planned'), (p ->> 'personal_rating')::numeric, coalesce(p ->> 'notes', ''));

    perform public.add_to_collection(c::uuid, v_id) from unnest(app_private.json_texts(p -> 'collection_ids', 100)) c;
  exception when unique_violation then
    -- Параллельное сохранение того же произведения: возвращаем победителя.
    select coalesce(
      (select w.id from public.works w where w.id = v_id),
      (select x.work_id from public.work_external_ids x where x.owner_id = v_user
        and x.provider = p #>> '{external,provider}' and x.external_id = p #>> '{external,external_id}')
    ) into v_existing;
    if v_existing is null then
      raise;
    end if;
    return jsonb_build_object('work_id', v_existing, 'created', false);
  end;

  return jsonb_build_object('work_id', v_id, 'created', true);
end;
$$;

-- Правка пользователем: изменённые поля защищаются от перезаписи источником.
create function public.update_work(p_work_id uuid, p_patch jsonb) returns void
language plpgsql set search_path = ''
as $$
declare
  v_keys text[] := array(select jsonb_object_keys(p_patch));
  v_allowed text[] := array['media_type', 'display_title', 'original_title', 'description', 'release_date',
    'release_year', 'cover_url', 'genres', 'alt_titles', 'people'];
begin
  perform app_private.require_user();
  if not v_keys <@ v_allowed then
    raise exception 'unknown_field' using errcode = 'invalid_parameter_value';
  end if;

  update public.works w set
    media_type = case when p_patch ? 'media_type' then p_patch ->> 'media_type' else w.media_type end,
    display_title = case when p_patch ? 'display_title' then trim(p_patch ->> 'display_title') else w.display_title end,
    original_title = case when p_patch ? 'original_title' then nullif(trim(p_patch ->> 'original_title'), '') else w.original_title end,
    description = case when p_patch ? 'description' then nullif(trim(p_patch ->> 'description'), '') else w.description end,
    release_date = case when p_patch ? 'release_date' then (p_patch ->> 'release_date')::date else w.release_date end,
    release_year = case when p_patch ? 'release_year' then (p_patch ->> 'release_year')::smallint else w.release_year end,
    cover_url = case when p_patch ? 'cover_url' then nullif(p_patch ->> 'cover_url', '') else w.cover_url end,
    locked_fields = array(select distinct unnest(w.locked_fields || v_keys))
  where w.id = p_work_id;
  if not found then
    raise exception 'work_not_found' using errcode = 'PT404';
  end if;

  if p_patch ? 'genres' then
    perform app_private.set_genres(p_work_id, app_private.json_texts(p_patch -> 'genres', 30));
  end if;
  if p_patch ? 'alt_titles' then
    perform app_private.set_titles(p_work_id, app_private.json_texts(p_patch -> 'alt_titles', 50));
  end if;
  if p_patch ? 'people' then
    perform app_private.set_people(p_work_id, p_patch -> 'people');
  end if;

  update public.user_library set updated_at = now() where work_id = p_work_id;
end;
$$;

-- Обновление из источника. p_relink = true — смена совпадения: правки сбрасываются,
-- метаданные заменяются полностью. Таблица user_library здесь не упоминается намеренно.
create function public.apply_metadata(p_work_id uuid, p jsonb, p_relink boolean default false) returns void
language plpgsql set search_path = ''
as $$
declare
  v_locked text[];
begin
  perform app_private.require_user();
  select w.locked_fields into v_locked from public.works w where w.id = p_work_id for update;
  if not found then
    raise exception 'work_not_found' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.work_external_ids x where x.provider = p #>> '{external,provider}'
      and x.external_id = p #>> '{external,external_id}' and x.work_id <> p_work_id) then
    raise exception 'already_in_library' using errcode = 'unique_violation';
  end if;

  if p_relink then
    v_locked := '{}';
  elsif not exists (select 1 from public.work_external_ids x where x.work_id = p_work_id
      and x.provider = p #>> '{external,provider}' and x.external_id = p #>> '{external,external_id}') then
    raise exception 'source_mismatch' using errcode = 'invalid_parameter_value';
  end if;

  update public.works w set
    media_type = case when p_relink then p ->> 'media_type' else w.media_type end,
    display_title = case when 'display_title' = any (v_locked) then w.display_title
      else coalesce(nullif(trim(p ->> 'display_title'), ''), w.display_title) end,
    original_title = case when 'original_title' = any (v_locked) then w.original_title
      when p_relink then nullif(trim(p ->> 'original_title'), '')
      else coalesce(nullif(trim(p ->> 'original_title'), ''), w.original_title) end,
    description = case when 'description' = any (v_locked) then w.description
      when p_relink then nullif(trim(p ->> 'description'), '')
      else coalesce(nullif(trim(p ->> 'description'), ''), w.description) end,
    release_date = case when v_locked && array['release_date', 'release_year'] then w.release_date
      when p_relink then (p ->> 'release_date')::date
      else coalesce((p ->> 'release_date')::date, w.release_date) end,
    release_year = case when v_locked && array['release_date', 'release_year'] then w.release_year
      when p_relink then (p ->> 'release_year')::smallint
      else coalesce((p ->> 'release_year')::smallint, w.release_year) end,
    cover_url = case when 'cover_url' = any (v_locked) then w.cover_url
      when p_relink then nullif(p ->> 'cover_url', '')
      else coalesce(nullif(p ->> 'cover_url', ''), w.cover_url) end,
    metadata = coalesce(p -> 'metadata', '{}'),
    locked_fields = v_locked
  where w.id = p_work_id;

  if not 'genres' = any (v_locked) then
    perform app_private.set_genres(p_work_id, app_private.json_texts(p -> 'genres', 30));
  end if;
  if not 'alt_titles' = any (v_locked) then
    perform app_private.set_titles(p_work_id, app_private.json_texts(p -> 'alt_titles', 50));
  end if;
  if not 'people' = any (v_locked) then
    perform app_private.set_people(p_work_id, p -> 'people');
  end if;
  perform app_private.set_source(p_work_id, p);
end;
$$;

create function public.delete_library_data() returns void
language plpgsql set search_path = ''
as $$
declare
  v_user uuid := app_private.require_user();
begin
  delete from public.collections where user_id = v_user;
  delete from public.works where owner_id = v_user;
  delete from public.genres where owner_id = v_user;
end;
$$;

-- Единственная пользовательская функция с повышенными правами: удаляет ровно auth.uid().
-- Остальное стирается каскадом.
create function public.delete_own_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := app_private.require_user();
begin
  delete from auth.users where id = v_user;
end;
$$;

-- ---------------------------------------------------------------------------
-- Служебные функции для catalog
-- ---------------------------------------------------------------------------

create function public.consume_api_quota(p_user_id uuid, p_limit integer) returns boolean
language plpgsql set search_path = ''
as $$
declare
  v_window timestamptz := date_trunc('minute', now());
  v_count integer;
begin
  insert into public.api_usage as u (user_id, window_start, request_count) values (p_user_id, v_window, 1)
  on conflict (user_id, window_start) do update set request_count = u.request_count + 1
  returning request_count into v_count;
  delete from public.api_usage where user_id = p_user_id and window_start < v_window - interval '1 hour';
  -- Заодно чистим просроченный кэш, чтобы не заводить планировщик.
  delete from public.provider_cache where cache_key in (
    select cache_key from public.provider_cache where expires_at < now() limit 50);
  return v_count <= p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- Права на выполнение: по умолчанию никому, дальше — поимённо
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema public, app_private from public, anon, authenticated;

grant execute on function
  public.search_library, public.library_facets, public.get_work, public.list_collections, public.library_stats,
  public.find_similar, public.export_library, public.add_to_collection, public.set_collection_order,
  public.save_work, public.update_work, public.apply_metadata, public.delete_library_data, public.delete_own_account
to authenticated;

grant execute on function
  app_private.normalize_text, app_private.is_valid_condition, app_private.is_valid_rules, app_private.is_valid_sort,
  app_private.prepare_rules, app_private.rules_match, app_private.require_user, app_private.json_texts,
  app_private.set_genres, app_private.set_titles, app_private.set_people, app_private.set_source
to authenticated;

grant execute on function public.consume_api_quota to service_role;
