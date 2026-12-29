-- Коллекцией делятся целиком: одна ссылка или одно приглашение вместо десятка.
-- Правило видимости прежнее: чужие статус и оценка видны, только если вы оба на одном произведении. Коллекция —
-- способ позвать сразу на много произведений, сама она ничьих оценок не открывает.

-- ---------------------------------------------------------------------------
-- Таблицы
-- ---------------------------------------------------------------------------

-- Коллекция, на которую кого-то позвали. Название берётся у главного, состав — из shared_collection_titles.
create table public.shared_collections (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

-- Главный — тот, кто дольше всех. collection_id — собственная коллекция участника: удалил её, значит, вышел.
-- seen_at — когда человек последний раз отвечал на приглашение: предлагают только добавленное позже.
create table public.shared_collection_members (
  share_id uuid not null references public.shared_collections (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  collection_id uuid not null unique,
  joined_at timestamptz not null default clock_timestamp(),
  seen_at timestamptz not null default clock_timestamp(),
  primary key (share_id, user_id),
  foreign key (collection_id, user_id) references public.collections (id, user_id) on delete cascade
);
create index shared_collection_members_user_idx on public.shared_collection_members (user_id);

-- Состав записан, а не вычисляется: добавленное в коллекцию позже не уходит друзьям само.
create table public.shared_collection_titles (
  share_id uuid not null references public.shared_collections (id) on delete cascade,
  title_id uuid not null references public.shared_titles (id) on delete cascade,
  position integer not null,
  added_at timestamptz not null default clock_timestamp(),
  primary key (share_id, title_id)
);
create index shared_collection_titles_title_idx on public.shared_collection_titles (title_id);

create table public.shared_collection_invites (
  share_id uuid not null references public.shared_collections (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (share_id, user_id)
);
create index shared_collection_invites_user_idx on public.shared_collection_invites (user_id);
create index shared_collection_invites_by_idx on public.shared_collection_invites (invited_by);

alter table public.shared_collections enable row level security;
alter table public.shared_collection_members enable row level security;
alter table public.shared_collection_titles enable row level security;
alter table public.shared_collection_invites enable row level security;
revoke all on public.shared_collections, public.shared_collection_members, public.shared_collection_titles,
  public.shared_collection_invites from anon, authenticated;
grant all on public.shared_collections, public.shared_collection_members, public.shared_collection_titles,
  public.shared_collection_invites to service_role;

create function app_private.drop_empty_share() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Очередь — как в drop_empty_title.
  perform 1 from public.shared_collections s where s.id = old.share_id for update;
  delete from public.shared_collections s where s.id = old.share_id
    and not exists (select 1 from public.shared_collection_members m where m.share_id = s.id);
  return null;
end;
$$;
create trigger drop_empty_share after delete on public.shared_collection_members
  for each row execute function app_private.drop_empty_share();

-- ---------------------------------------------------------------------------
-- Прежние функции: общее для одного произведения и для коллекции вынесено
-- ---------------------------------------------------------------------------

-- Прежняя claim_identity, но вступают сразу в несколько произведений.
drop function app_private.claim_identity(uuid, text, text, uuid);
create function app_private.claim_identity(p_me uuid, p_name text, p_color text, p_titles uuid[] default null) returns void
language plpgsql set search_path = ''
as $$
declare
  v_old text;
  v_taken text[];
begin
  -- Двое, одновременно выбирающие один цвет, встают в очередь.
  perform 1 from public.shared_titles t
  where t.id = any (p_titles) or t.id in (select m.title_id from public.shared_title_members m where m.user_id = p_me)
  order by t.id for update;

  select p.color into v_old from public.profiles p where p.id = p_me;
  p_color := coalesce(p_color, v_old);
  if p_color is null then
    raise exception 'identity_required' using errcode = 'invalid_parameter_value';
  end if;
  if p_titles is not null or p_color is distinct from v_old then
    select array_agg(distinct p.color) into v_taken from public.profiles p
    where p.color is not null and p.id <> p_me
      and (p.id = any (app_private.friends_of(p_me))
        or p.id in (select m.user_id from public.shared_title_members m where m.title_id = any (p_titles)));
    if p_color = any (v_taken) and cardinality(v_taken) < 20 then
      raise exception 'color_taken' using errcode = 'unique_violation';
    end if;
  end if;
  update public.profiles set display_name = coalesce(nullif(trim(p_name), ''), display_name), color = p_color
  where id = p_me;
end;
$$;

create or replace function app_private.enter_title(p_code text, p_work_id uuid, p_name text, p_color text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
begin
  -- Блокировка держит число участников: двое не займут последнее место вместе.
  select t.id into v_id from public.shared_titles t where t.invite_code = p_code for update;
  if v_id is null then
    raise exception 'invite_not_found' using errcode = 'PT404';
  end if;
  if (select count(*) from public.shared_title_members m where m.title_id = v_id) >= 8 then
    raise exception 'title_full' using errcode = 'check_violation';
  end if;
  perform app_private.claim_identity(v_me, p_name, p_color, array[v_id]);
  perform app_private.require_name(v_me);
  -- Чужую карточку сюда не подставить: внешний ключ требует, чтобы она была в библиотеке самого человека.
  insert into public.shared_title_members (title_id, user_id, work_id) values (v_id, v_me, p_work_id);
  delete from public.shared_title_invites i where i.title_id = v_id and i.user_id = v_me;
end;
$$;

-- Сведения, чтобы завести свою карточку. Внесённое человеком вручную не переходит.
create function app_private.title_work(p_title uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'media_type', w.media_type, 'display_title', w.display_title, 'original_title', w.original_title,
    'description', w.description, 'release_date', w.release_date, 'release_year', w.release_year,
    'cover_url', w.cover_url, 'metadata', w.metadata,
    'alt_titles', coalesce((select jsonb_agg(a.title order by a.title) from public.work_titles a where a.work_id = w.id), '[]'),
    'genres', coalesce((select jsonb_agg(g.name order by g.name) from public.work_genres wg
      join public.genres g on g.id = wg.genre_id where wg.work_id = w.id), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'role', p.role,
      'character_name', p.character_name, 'external_person_id', p.external_person_id) order by p.position, p.name)
      from public.work_people p where p.work_id = w.id), '[]'),
    'external', (select jsonb_build_object('provider', x.provider, 'external_id', x.external_id, 'source_url', x.source_url)
      from public.work_external_ids x where x.work_id = w.id order by x.provider limit 1),
    'ratings', coalesce((select jsonb_agg(jsonb_build_object('provider', r.provider, 'source_name', r.source_name,
      'kind', r.kind, 'score', r.score, 'scale_max', r.scale_max, 'vote_count', r.vote_count, 'source_url', r.source_url))
      from public.work_ratings r where r.work_id = w.id and r.provider <> 'manual'), '[]')
  )
  from public.works w where w.id = app_private.title_face(p_title);
$$;

create or replace function app_private.invited_work(p_code text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_work jsonb;
begin
  select app_private.title_work(t.id) || jsonb_build_object('mine',
    (select m.work_id from public.shared_title_members m where m.title_id = t.id and m.user_id = v_me)) into v_work
  from public.shared_titles t where t.invite_code = p_code;
  if v_work is null then
    raise exception 'invite_not_found' using errcode = 'PT404';
  end if;
  return v_work;
end;
$$;

-- Своя карточка того же произведения; если её нет, появляется в планах. Работает с правами самого человека.
create function app_private.adopt_work(p_work jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select array_agg(x.work_id) into v_ids from public.work_external_ids x
  where x.provider = p_work #>> '{external,provider}' and x.external_id = p_work #>> '{external,external_id}';
  if v_ids is null then
    -- Занесённое вручную узнаём по категории, названию и году, если подходит ровно одна карточка.
    select array_agg(w.id) into v_ids from public.works w
    where w.media_type = p_work ->> 'media_type'
      and w.release_year is not distinct from (p_work ->> 'release_year')::smallint
      and app_private.normalize_text(w.display_title) = app_private.normalize_text(p_work ->> 'display_title')
      and (jsonb_typeof(p_work -> 'external') <> 'object'
        or not exists (select 1 from public.work_external_ids x where x.work_id = w.id));
  end if;
  return case when cardinality(v_ids) = 1 then v_ids[1] else (public.save_work(p_work) ->> 'work_id')::uuid end;
end;
$$;

create or replace function public.join_title(p_code text, p_name text default null, p_color text default null) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_work jsonb := app_private.invited_work(p_code);
  v_id uuid := (v_work ->> 'mine')::uuid;
begin
  if v_id is not null then
    return v_id;
  end if;
  v_id := app_private.adopt_work(v_work - 'mine');
  perform app_private.enter_title(p_code, v_id, p_name, p_color);
  return v_id;
end;
$$;

-- Убранный с произведения не должен вернуться по ссылке на коллекцию, где оно есть: из неё он тоже выходит, и ссылка
-- меняется. Остальные произведения той коллекции у него остаются.
create or replace function public.leave_title(p_title uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  perform app_private.require_member(p_title, v_me);
  delete from public.shared_title_invites i where i.title_id = p_title and i.user_id = p_user
    and (i.invited_by = v_me or app_private.title_head(p_title) = v_me);
  if found then
    return;
  end if;
  if p_user <> v_me then
    perform public.reset_title_link(p_title);
    update public.shared_collections s set invite_code = replace(gen_random_uuid()::text, '-', '')
    where s.id in (select c.share_id from public.shared_collection_titles c where c.title_id = p_title);
    delete from public.shared_collection_invites i where i.user_id = p_user
      and i.share_id in (select c.share_id from public.shared_collection_titles c where c.title_id = p_title);
    delete from public.shared_collection_members m where m.user_id = p_user
      and m.share_id in (select c.share_id from public.shared_collection_titles c where c.title_id = p_title);
  end if;
  delete from public.shared_title_members m where m.title_id = p_title and m.user_id = p_user;
end;
$$;

-- ---------------------------------------------------------------------------
-- Кто и на что
-- ---------------------------------------------------------------------------

create function app_private.share_head(p_share uuid) returns uuid
language sql stable set search_path = ''
as $$
  select m.user_id from public.shared_collection_members m where m.share_id = p_share
  order by m.joined_at, m.user_id limit 1;
$$;

create function app_private.share_name(p_share uuid) returns text
language sql stable set search_path = ''
as $$
  select c.name from public.shared_collection_members m join public.collections c on c.id = m.collection_id
  where m.share_id = p_share order by m.joined_at, m.user_id limit 1;
$$;

-- Чужое и несуществующее неотличимы.
create function app_private.require_share_member(p_share uuid, p_me uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not exists (select 1 from public.shared_collection_members m where m.share_id = p_share and m.user_id = p_me) then
    raise exception 'collection_share_not_found' using errcode = 'PT404';
  end if;
end;
$$;

-- Что человеку предлагают. Новичку — всё; участнику — только добавленное после его последнего ответа, чтобы то, откуда
-- он вышел, не возвращалось. work_id — своя карточка, если на этом произведении он уже есть.
-- Произведение, где не осталось никого из этой коллекции, не предлагается: там были бы одни незнакомые.
create function app_private.share_offer(p_share uuid, p_me uuid)
returns table (title_id uuid, work_id uuid, "position" integer)
language sql stable set search_path = ''
as $$
  select c.title_id, mine.work_id, c.position
  from public.shared_collection_titles c
  left join public.shared_collection_members me on me.share_id = c.share_id and me.user_id = p_me
  left join public.shared_title_members mine on mine.title_id = c.title_id and mine.user_id = p_me
  where c.share_id = p_share
    and (me.user_id is null or (c.added_at > me.seen_at and mine.work_id is null))
    and (mine.work_id is not null
      or (select count(*) from public.shared_title_members m where m.title_id = c.title_id) < 8)
    and exists (select 1 from public.shared_title_members m
      join public.shared_collection_members s on s.share_id = c.share_id and s.user_id = m.user_id
      where m.title_id = c.title_id);
$$;

-- Состав коллекции с правами самого человека: своя и умная одинаково. Порядок не выдаёт оценок: из своей — как
-- разложено, из умной — по названию.
create function app_private.collection_works(p_collection uuid) returns uuid[]
language plpgsql stable set search_path = ''
as $$
declare
  v_type text;
begin
  select c.collection_type into v_type from public.collections c where c.id = p_collection;
  return (
    select coalesce(array_agg((i.item ->> 'work_id')::uuid order by i.n), '{}')
    from jsonb_array_elements(public.search_library(p_collection => p_collection,
      p_sort => case v_type when 'manual' then 'position' else 'title' end, p_dir => 'asc', p_limit => 500) -> 'items')
      with ordinality i(item, n)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Позвать
-- ---------------------------------------------------------------------------

-- Записать состав: произведения, которыми ещё не делились, открываются для друзей.
create function app_private.fill_share(p_share uuid, p_me uuid, p_works uuid[]) returns void
language plpgsql set search_path = ''
as $$
declare
  v_titles uuid[];
begin
  if cardinality(p_works) = 0 then
    raise exception 'collection_empty' using errcode = 'check_violation';
  elsif cardinality(p_works) > 200 then
    raise exception 'collection_too_big' using errcode = 'check_violation';
  end if;
  -- Блокировка карточек — как в share_title: на одну не заведутся две записи.
  perform 1 from public.user_library l where l.user_id = p_me and l.work_id = any (p_works) order by l.work_id for update;
  with fresh as materialized (
    select l.work_id, gen_random_uuid() as title_id from public.user_library l
    where l.user_id = p_me and l.work_id = any (p_works)
      and not exists (select 1 from public.shared_title_members m where m.work_id = l.work_id and m.user_id = p_me)
  ), titles as (
    insert into public.shared_titles (id) select f.title_id from fresh f
  )
  insert into public.shared_title_members (title_id, user_id, work_id) select f.title_id, p_me, f.work_id from fresh f;

  select array_agg(x.title_id order by x.n) into v_titles from (
    select distinct on (w.n) w.n, m.title_id from unnest(p_works) with ordinality w(work_id, n)
    join public.shared_title_members m on m.work_id = w.work_id and m.user_id = p_me
    order by w.n, m.joined_at
  ) x;
  delete from public.shared_collection_titles c where c.share_id = p_share and c.title_id <> all (v_titles);
  insert into public.shared_collection_titles (share_id, title_id, position)
  select p_share, x.title_id, x.n from unnest(v_titles) with ordinality x(title_id, n)
  on conflict (share_id, title_id) do update set position = excluded.position;
end;
$$;

create function app_private.open_share(p_collection uuid, p_works uuid[], p_name text, p_color text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
begin
  -- Блокировка коллекции: два вызова подряд не заведут две записи.
  perform 1 from public.collections c where c.id = p_collection and c.user_id = v_me for update;
  if not found then
    raise exception 'collection_not_found' using errcode = 'PT404';
  end if;
  perform app_private.claim_identity(v_me, p_name, p_color);
  perform app_private.require_name(v_me);
  select m.share_id into v_id from public.shared_collection_members m where m.collection_id = p_collection;
  if v_id is null then
    insert into public.shared_collections default values returning id into v_id;
    insert into public.shared_collection_members (share_id, user_id, collection_id) values (v_id, v_me, p_collection);
    perform app_private.fill_share(v_id, v_me, p_works);
  end if;
  return v_id;
end;
$$;

-- Поделиться коллекцией. Повторный вызов возвращает то же самое и состав не меняет.
create function public.share_collection(p_collection uuid, p_name text default null, p_color text default null) returns uuid
language sql set search_path = ''
as $$
  select app_private.open_share(p_collection, app_private.collection_works(p_collection), p_name, p_color);
$$;

create function app_private.refill_share(p_collection uuid, p_works uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
begin
  select m.share_id into v_id from public.shared_collection_members m
  where m.collection_id = p_collection and m.user_id = v_me;
  if v_id is null then
    raise exception 'collection_share_not_found' using errcode = 'PT404';
  end if;
  perform 1 from public.shared_collections s where s.id = v_id for update;
  if app_private.share_head(v_id) <> v_me then
    raise exception 'only_head' using errcode = 'insufficient_privilege';
  end if;
  perform app_private.fill_share(v_id, v_me, p_works);
  insert into public.shared_collection_invites (share_id, user_id, invited_by)
  select v_id, m.user_id, v_me from public.shared_collection_members m
  where m.share_id = v_id and m.user_id <> v_me and exists (select 1 from app_private.share_offer(v_id, m.user_id))
  on conflict do nothing;
end;
$$;

-- Коллекция изменилась: обновить состав и позвать на новое тех, кто уже здесь.
create function public.refresh_shared_collection(p_collection uuid) returns void
language sql set search_path = ''
as $$
  select app_private.refill_share(p_collection, app_private.collection_works(p_collection));
$$;

create function public.invite_to_collection(p_share uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  perform app_private.require_share_member(p_share, v_me);
  perform 1 from public.shared_collections s where s.id = p_share for update;
  -- Незнакомому — только ссылкой, как и на одно произведение.
  if p_user <> all (app_private.friends_of(v_me)) then
    raise exception 'friend_not_found' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.shared_collection_members m where m.share_id = p_share and m.user_id = p_user) then
    return;
  end if;
  if (select count(*) from (
      select m.user_id from public.shared_collection_members m where m.share_id = p_share
      union select i.user_id from public.shared_collection_invites i where i.share_id = p_share and i.user_id <> p_user
    ) x) >= 8 then
    raise exception 'collection_full' using errcode = 'check_violation';
  end if;
  insert into public.shared_collection_invites (share_id, user_id, invited_by) values (p_share, p_user, v_me)
  on conflict do nothing;
end;
$$;

create function public.reset_collection_link(p_share uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  perform app_private.require_share_member(p_share, v_me);
  if app_private.share_head(p_share) <> v_me then
    raise exception 'only_head' using errcode = 'insufficient_privilege';
  end if;
  update public.shared_collections set invite_code = replace(gen_random_uuid()::text, '-', '') where id = p_share;
end;
$$;

-- Себя — выйти со всех произведений коллекции. Другого убирает главный: со всех, где он главный и на самих
-- произведениях, и там тоже меняются ссылки. Приглашение без ответа отменяет ещё и тот, кто звал.
create function public.leave_collection(p_share uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_titles uuid[];
begin
  perform app_private.require_share_member(p_share, v_me);
  if not exists (select 1 from public.shared_collection_members m where m.share_id = p_share and m.user_id = p_user) then
    delete from public.shared_collection_invites i where i.share_id = p_share and i.user_id = p_user
      and (i.invited_by = v_me or app_private.share_head(p_share) = v_me);
    return;
  end if;
  if p_user <> v_me then
    perform public.reset_collection_link(p_share);
  end if;
  -- Порядок блокировки тот же, что в claim_identity.
  perform 1 from public.shared_titles t
  where t.id in (select c.title_id from public.shared_collection_titles c where c.share_id = p_share)
  order by t.id for update;
  select array_agg(m.title_id) into v_titles from public.shared_title_members m
  join public.shared_collection_titles c on c.title_id = m.title_id and c.share_id = p_share
  where m.user_id = p_user and (p_user = v_me or app_private.title_head(m.title_id) = v_me);
  if p_user <> v_me then
    update public.shared_titles set invite_code = replace(gen_random_uuid()::text, '-', '') where id = any (v_titles);
  end if;
  delete from public.shared_collection_invites i where i.share_id = p_share and i.user_id = p_user;
  delete from public.shared_collection_members m where m.share_id = p_share and m.user_id = p_user;
  delete from public.shared_title_members m where m.title_id = any (v_titles) and m.user_id = p_user;
end;
$$;

create function app_private.my_share(p_collection uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select jsonb_build_object(
      'id', s.id, 'invite_code', s.invite_code, 'is_head', app_private.share_head(s.id) = v_me,
      'members', (select jsonb_agg(app_private.person(m.user_id, v_me) order by m.user_id = v_me desc, m.joined_at, m.user_id)
        from public.shared_collection_members m where m.share_id = s.id),
      -- Участник, которого позвали на новое, остаётся участником.
      'invited', (select coalesce(jsonb_agg(app_private.person(i.user_id, v_me)
          || jsonb_build_object('by_me', i.invited_by = v_me) order by i.created_at, i.user_id), '[]')
        from public.shared_collection_invites i where i.share_id = s.id
          and not exists (select 1 from public.shared_collection_members m where m.share_id = s.id and m.user_id = i.user_id)),
      'works', (select coalesce(jsonb_agg(m.work_id), '[]') from public.shared_collection_titles c
        join public.shared_title_members m on m.title_id = c.title_id and m.user_id = v_me where c.share_id = s.id))
    from public.shared_collection_members mine join public.shared_collections s on s.id = mine.share_id
    where mine.user_id = v_me and mine.collection_id = p_collection
  );
end;
$$;

-- Кто на моей коллекции; null — ею ещё не делились. changed — у главного состав разошёлся с тем, на что позвали.
create function public.collection_share(p_collection uuid) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_share jsonb := app_private.my_share(p_collection);
  v_works uuid[];
begin
  if v_share is null then
    return null;
  end if;
  if (v_share ->> 'is_head')::boolean then
    v_works := app_private.collection_works(p_collection);
  end if;
  return v_share - 'works' || jsonb_build_object('changed', v_works is not null and (
    cardinality(v_works) <> jsonb_array_length(v_share -> 'works')
    or exists (select 1 from unnest(v_works) w where not v_share -> 'works' ? w::text)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Принять
-- ---------------------------------------------------------------------------

-- Что видит приглашённый до согласия: произведения и люди, без единой оценки. people — все, чьи цвета заняты:
-- на отдельных произведениях могут быть и другие друзья.
create function public.preview_shared_collection(p_code text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
  v_titles uuid[];
begin
  select s.id into v_id from public.shared_collections s where s.invite_code = p_code;
  select coalesce(array_agg(o.title_id order by o.position), '{}') into v_titles from app_private.share_offer(v_id, v_me) o;
  return (
    select jsonb_build_object(
      'name', app_private.share_name(v_id),
      'collection_id', (select m.collection_id from public.shared_collection_members m where m.share_id = v_id and m.user_id = v_me),
      'titles', (select coalesce(jsonb_agg(app_private.title_card(x.id) || jsonb_build_object('title_id', x.id) order by x.n), '[]')
        from unnest(v_titles) with ordinality x(id, n)),
      'members', (select jsonb_agg(app_private.person(m.user_id, v_me) order by m.joined_at, m.user_id)
        from public.shared_collection_members m where m.share_id = v_id),
      'people', (select coalesce(jsonb_agg(app_private.person(p.user_id, v_me) order by p.user_id), '[]') from (
        select m.user_id from public.shared_collection_members m where m.share_id = v_id
        union select m.user_id from public.shared_title_members m where m.title_id = any (v_titles)) p))
    where v_id is not null
  );
end;
$$;

create function public.list_collection_invites() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'share_id', s.id, 'invite_code', s.invite_code, 'name', app_private.share_name(s.id),
      'count', cardinality(o.titles),
      'is_update', exists (select 1 from public.shared_collection_members m where m.share_id = s.id and m.user_id = v_me),
      'cover', app_private.title_card(o.titles[1]),
      'from', app_private.person(i.invited_by, v_me)) order by i.created_at desc, s.id), '[]')
    from public.shared_collection_invites i join public.shared_collections s on s.id = i.share_id
    cross join lateral (select array_agg(x.title_id order by x.position) as titles
      from app_private.share_offer(s.id, v_me) x) o
    where i.user_id = v_me and cardinality(o.titles) > 0
  );
end;
$$;

create function public.decline_collection_invite(p_share uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  delete from public.shared_collection_invites i where i.share_id = p_share and i.user_id = v_me;
  if found then
    -- Участник отказался от нового: больше его не предлагаем.
    update public.shared_collection_members m set seen_at = clock_timestamp() where m.share_id = p_share and m.user_id = v_me;
  end if;
end;
$$;

-- Сведения обо всём, что предлагают, чтобы завести свои карточки.
create function app_private.offered_works(p_code text) returns table (title_id uuid, mine uuid, work jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return query select o.title_id, o.work_id, case when o.work_id is null then app_private.title_work(o.title_id) end
    from public.shared_collections s cross join lateral app_private.share_offer(s.id, v_me) o
    where s.invite_code = p_code order by o.position;
end;
$$;

create function app_private.enter_share(p_code text, p_titles uuid[], p_works uuid[], p_name text, p_color text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
  v_collection uuid;
  v_titles uuid[];
begin
  select s.id into v_id from public.shared_collections s where s.invite_code = p_code for update;
  if v_id is null then
    raise exception 'invite_not_found' using errcode = 'PT404';
  end if;
  select m.collection_id into v_collection from public.shared_collection_members m where m.share_id = v_id and m.user_id = v_me;
  if v_collection is null and (select count(*) from public.shared_collection_members m where m.share_id = v_id) >= 8 then
    raise exception 'collection_full' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(c.title_id), '{}') into v_titles from public.shared_collection_titles c
  where c.share_id = v_id and c.title_id = any (p_titles);
  -- Она же блокирует произведения: дальше число участников на каждом не изменится.
  perform app_private.claim_identity(v_me, p_name, p_color, v_titles);
  perform app_private.require_name(v_me);
  if v_collection is null then
    insert into public.collections (user_id, name, collection_type, sort_config)
    values (v_me, app_private.share_name(v_id), 'manual', '{"by": "position", "dir": "asc"}') returning id into v_collection;
  end if;
  -- Чужие карточки сюда не подставить: внешние ключи требуют, чтобы они были в библиотеке самого человека.
  insert into public.collection_items (collection_id, user_id, work_id, position)
  select v_collection, v_me, x.work_id, x.n + coalesce(
    (select max(ci.position) from public.collection_items ci where ci.collection_id = v_collection), 0)
  from unnest(p_titles, p_works) with ordinality x(title_id, work_id, n)
  where x.title_id = any (v_titles) order by x.n
  on conflict (collection_id, work_id) do nothing;
  insert into public.shared_title_members (title_id, user_id, work_id)
  select o.title_id, v_me, x.work_id from unnest(p_titles, p_works) x(title_id, work_id)
  join app_private.share_offer(v_id, v_me) o on o.title_id = x.title_id and o.work_id is null;
  delete from public.shared_title_invites i where i.user_id = v_me and i.title_id in (
    select m.title_id from public.shared_title_members m where m.user_id = v_me and m.title_id = any (v_titles));
  insert into public.shared_collection_members (share_id, user_id, collection_id) values (v_id, v_me, v_collection)
  on conflict (share_id, user_id) do update set seen_at = clock_timestamp();
  delete from public.shared_collection_invites i where i.share_id = v_id and i.user_id = v_me;
  return v_collection;
end;
$$;

-- Принять приглашение; возвращает свою коллекцию с теми же произведениями. Чего в библиотеке не было, появляется в планах.
create function public.join_collection(p_code text, p_name text default null, p_color text default null) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_titles uuid[] := '{}';
  v_works uuid[] := '{}';
  v_row record;
  v_id uuid;
begin
  for v_row in select * from app_private.offered_works(p_code) loop
    v_titles := v_titles || v_row.title_id;
    v_works := v_works || coalesce(v_row.mine, app_private.adopt_work(v_row.work));
  end loop;
  if cardinality(v_titles) = 0 then
    -- Уже принято, и нового нет.
    v_id := (public.preview_shared_collection(p_code) ->> 'collection_id')::uuid;
    if v_id is null then
      raise exception 'invite_not_found' using errcode = 'PT404';
    end if;
    return v_id;
  end if;
  return app_private.enter_share(p_code, v_titles, v_works, p_name, p_color);
end;
$$;

-- ---------------------------------------------------------------------------
-- Права: по умолчанию никому, дальше — поимённо
-- ---------------------------------------------------------------------------

revoke execute on function
  public.share_collection, public.refresh_shared_collection, public.invite_to_collection, public.reset_collection_link,
  public.leave_collection, public.collection_share, public.preview_shared_collection, public.list_collection_invites,
  public.decline_collection_invite, public.join_collection,
  app_private.drop_empty_share, app_private.claim_identity, app_private.title_work, app_private.adopt_work,
  app_private.share_head, app_private.share_name, app_private.require_share_member, app_private.share_offer,
  app_private.collection_works, app_private.fill_share, app_private.open_share, app_private.refill_share,
  app_private.my_share, app_private.offered_works, app_private.enter_share
from public, anon, authenticated;

grant execute on function
  public.share_collection, public.refresh_shared_collection, public.invite_to_collection, public.reset_collection_link,
  public.leave_collection, public.collection_share, public.preview_shared_collection, public.list_collection_invites,
  public.decline_collection_invite, public.join_collection,
  -- Их вызывают функции, работающие с правами человека. Первые две и сами работают с его правами, остальные сверяют, кто он.
  app_private.adopt_work, app_private.collection_works,
  app_private.open_share, app_private.refill_share, app_private.my_share, app_private.offered_works, app_private.enter_share
to authenticated;
