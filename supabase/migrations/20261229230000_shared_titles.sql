-- Друзей зовут на отдельные произведения. Общая таблица на всю библиотеку и компании убраны: владелец
-- попробовал их и отказался.
-- Правило одно: чужие статус и оценка видны, только если вы оба на одном произведении. RLS прежних таблиц не
-- меняется, наружу ведут функции этого файла с поимённым списком полей. Заметок среди них нет.

-- ---------------------------------------------------------------------------
-- Прежнее устройство. Имя и цвет человека (profiles.color, claim_identity, set_color) остаются.
-- ---------------------------------------------------------------------------

drop function public.list_companies, public.preview_company, public.create_company, public.join_company,
  public.rename_company, public.reset_invite, public.remove_member, public.company_table, public.company_people,
  public.friend_marks, public.shared_work, public.set_color;
drop table public.company_members, public.companies;
drop function app_private.drop_empty_company, app_private.company_head, app_private.members_of, app_private.circle_of,
  app_private.claim_identity, app_private.add_member, app_private.require_head, app_private.shared_entries,
  app_private.audience_score;

do $$
declare
  v_source text := pg_get_functiondef('public.get_work(uuid)'::regprocedure);
  v_new text := replace(v_source, ' ''is_private'', l.is_private,', '');
begin
  if v_new = v_source then
    raise exception 'get_work изменилась: уберите is_private вручную';
  end if;
  execute v_new;
end;
$$;
-- Скрывать больше нечего: без приглашения и так ничего не видно.
alter table public.user_library drop column is_private;

-- ---------------------------------------------------------------------------
-- Таблицы
-- ---------------------------------------------------------------------------

-- Произведение, на которое кого-то позвали. Само по себе ничего не хранит: сведения — в карточках участников.
create table public.shared_titles (
  id uuid primary key default gen_random_uuid(),
  -- 122 случайных бита: ссылку нельзя подобрать.
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

-- Главный — тот, кто дольше всех. work_id — собственная карточка участника: удалил её, значит, вышел.
create table public.shared_title_members (
  title_id uuid not null references public.shared_titles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_id uuid not null,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (title_id, user_id),
  foreign key (work_id, user_id) references public.user_library (work_id, user_id) on delete cascade
);
create index shared_title_members_work_idx on public.shared_title_members (work_id, user_id);
create index shared_title_members_user_idx on public.shared_title_members (user_id);

-- Знакомых зовут без ссылки: приглашение появляется у них на сайте.
create table public.shared_title_invites (
  title_id uuid not null references public.shared_titles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (title_id, user_id)
);
create index shared_title_invites_user_idx on public.shared_title_invites (user_id);
create index shared_title_invites_by_idx on public.shared_title_invites (invited_by);

alter table public.shared_titles enable row level security;
alter table public.shared_title_members enable row level security;
alter table public.shared_title_invites enable row level security;
revoke all on public.shared_titles, public.shared_title_members, public.shared_title_invites from anon, authenticated;
grant all on public.shared_titles, public.shared_title_members, public.shared_title_invites to service_role;

create function app_private.drop_empty_title() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Двое уходят одновременно: без очереди каждый увидел бы другого на месте, и пустая запись осталась бы.
  perform 1 from public.shared_titles t where t.id = old.title_id for update;
  delete from public.shared_titles t where t.id = old.title_id
    and not exists (select 1 from public.shared_title_members m where m.title_id = t.id);
  return null;
end;
$$;
create trigger drop_empty_title after delete on public.shared_title_members
  for each row execute function app_private.drop_empty_title();

-- ---------------------------------------------------------------------------
-- Кто с кем
-- ---------------------------------------------------------------------------

create function app_private.title_head(p_title uuid) returns uuid
language sql stable set search_path = ''
as $$
  select m.user_id from public.shared_title_members m where m.title_id = p_title
  order by m.joined_at, m.user_id limit 1;
$$;

-- Чужое и несуществующее неотличимы.
create function app_private.require_member(p_title uuid, p_me uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not exists (select 1 from public.shared_title_members m where m.title_id = p_title and m.user_id = p_me) then
    raise exception 'share_not_found' using errcode = 'PT404';
  end if;
end;
$$;

-- Все, с кем у человека есть хотя бы одно общее произведение. Его самого в списке нет.
create function app_private.friends_of(p_me uuid) returns uuid[]
language sql stable set search_path = ''
as $$
  select coalesce(array_agg(distinct o.user_id), '{}') from public.shared_title_members m
  join public.shared_title_members o on o.title_id = m.title_id and o.user_id <> p_me
  where m.user_id = p_me;
$$;

create function app_private.person(p_user uuid, p_me uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('user_id', p.id, 'name', p.display_name, 'color', p.color, 'is_me', p.id = p_me)
  from public.profiles p where p.id = p_user;
$$;

-- Имя и цвет; null — оставить прежнее. На одном произведении цвета не повторяются: новый цвет сверяется со всеми, с кем
-- у человека есть общее, и с участниками p_title, куда он вступает. Свободных не осталось — повтор разрешён.
create function app_private.claim_identity(p_me uuid, p_name text, p_color text, p_title uuid default null) returns void
language plpgsql set search_path = ''
as $$
declare
  v_old text;
  v_taken text[];
begin
  -- Двое, одновременно выбирающие один цвет, встают в очередь.
  perform 1 from public.shared_titles t
  where t.id = p_title or t.id in (select m.title_id from public.shared_title_members m where m.user_id = p_me)
  order by t.id for update;

  select p.color into v_old from public.profiles p where p.id = p_me;
  p_color := coalesce(p_color, v_old);
  if p_color is null then
    raise exception 'identity_required' using errcode = 'invalid_parameter_value';
  end if;
  if p_title is not null or p_color is distinct from v_old then
    select array_agg(distinct p.color) into v_taken from public.profiles p
    where p.color is not null and p.id <> p_me
      and (p.id = any (app_private.friends_of(p_me))
        or p.id in (select m.user_id from public.shared_title_members m where m.title_id = p_title));
    if p_color = any (v_taken) and cardinality(v_taken) < 20 then
      raise exception 'color_taken' using errcode = 'unique_violation';
    end if;
  end if;
  update public.profiles set display_name = coalesce(nullif(trim(p_name), ''), display_name), color = p_color
  where id = p_me;
end;
$$;

-- Без имени друзья не поймут, чья это оценка.
create function app_private.require_name(p_me uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if (select trim(p.display_name) from public.profiles p where p.id = p_me) = '' then
    raise exception 'identity_required' using errcode = 'invalid_parameter_value';
  end if;
end;
$$;

create function public.set_color(p_color text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app_private.claim_identity(app_private.require_user(), null, p_color);
end;
$$;

-- С кем уже есть общее: их можно позвать без ссылки.
create function public.list_friends() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select coalesce(jsonb_agg(app_private.person(p.id, v_me) order by p.display_name, p.id), '[]')
    from public.profiles p where p.id = any (app_private.friends_of(v_me))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Позвать
-- ---------------------------------------------------------------------------

-- Кто на моём произведении. Обычно запись одна; две бывают, если человека позвали две разные компании: друг друга
-- они не видят.
create function public.title_shares(p_work_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'invite_code', t.invite_code, 'is_head', app_private.title_head(t.id) = v_me,
      'members', (select jsonb_agg(app_private.person(m.user_id, v_me) order by m.user_id = v_me desc, m.joined_at, m.user_id)
        from public.shared_title_members m where m.title_id = t.id),
      'invited', (select coalesce(jsonb_agg(app_private.person(i.user_id, v_me)
          || jsonb_build_object('by_me', i.invited_by = v_me) order by i.created_at, i.user_id), '[]')
        from public.shared_title_invites i where i.title_id = t.id)
    ) order by mine.joined_at, t.id), '[]')
    from public.shared_title_members mine join public.shared_titles t on t.id = mine.title_id
    where mine.user_id = v_me and mine.work_id = p_work_id
  );
end;
$$;

-- Открыть своё произведение для друзей. Повторный вызов возвращает то же самое.
create function public.share_title(p_work_id uuid, p_name text default null, p_color text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
begin
  -- Блокировка карточки: два вызова подряд не заведут две записи.
  perform 1 from public.user_library l where l.work_id = p_work_id and l.user_id = v_me for update;
  if not found then
    raise exception 'work_not_found' using errcode = 'PT404';
  end if;
  perform app_private.claim_identity(v_me, p_name, p_color);
  perform app_private.require_name(v_me);
  select m.title_id into v_id from public.shared_title_members m
  where m.user_id = v_me and m.work_id = p_work_id order by m.joined_at limit 1;
  if v_id is null then
    insert into public.shared_titles default values returning id into v_id;
    insert into public.shared_title_members (title_id, user_id, work_id) values (v_id, v_me, p_work_id);
  end if;
  return v_id;
end;
$$;

create function public.invite_friend(p_title uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  perform app_private.require_member(p_title, v_me);
  perform 1 from public.shared_titles t where t.id = p_title for update;
  -- Незнакомому приглашение не отправить: иначе им можно было бы надоедать любому.
  if p_user <> all (app_private.friends_of(v_me)) then
    raise exception 'friend_not_found' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.shared_title_members m where m.title_id = p_title and m.user_id = p_user) then
    return;
  end if;
  if (select count(*) from public.shared_title_members m where m.title_id = p_title)
    + (select count(*) from public.shared_title_invites i where i.title_id = p_title and i.user_id <> p_user) >= 8 then
    raise exception 'title_full' using errcode = 'check_violation';
  end if;
  insert into public.shared_title_invites (title_id, user_id, invited_by) values (p_title, p_user, v_me)
  on conflict do nothing;
end;
$$;

create function public.reset_title_link(p_title uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  perform app_private.require_member(p_title, v_me);
  if app_private.title_head(p_title) <> v_me then
    raise exception 'only_head' using errcode = 'insufficient_privilege';
  end if;
  update public.shared_titles set invite_code = replace(gen_random_uuid()::text, '-', '') where id = p_title;
end;
$$;

-- Себя — выйти. Другого убирает главный, и ссылка сразу меняется. Приглашение без ответа отменяет ещё и тот, кто звал.
create function public.leave_title(p_title uuid, p_user uuid) returns void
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
  end if;
  delete from public.shared_title_members m where m.title_id = p_title and m.user_id = p_user;
end;
$$;

-- ---------------------------------------------------------------------------
-- Принять
-- ---------------------------------------------------------------------------

-- Карточка, по которой узнают произведение: чья связана с каталогом, а среди них — кто дольше.
create function app_private.title_face(p_title uuid) returns uuid
language sql stable set search_path = ''
as $$
  select m.work_id from public.shared_title_members m where m.title_id = p_title
  order by exists (select 1 from public.work_external_ids x where x.work_id = m.work_id) desc, m.joined_at, m.user_id
  limit 1;
$$;

create function app_private.title_card(p_title uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('media_type', w.media_type, 'display_title', w.display_title, 'cover_url', w.cover_url,
    'release_year', w.release_year)
  from public.works w where w.id = app_private.title_face(p_title);
$$;

-- Что видит приглашённый до согласия: произведение и люди, без единой оценки.
create function public.preview_invite(p_code text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select app_private.title_card(t.id) || jsonb_build_object(
      'work_id', (select m.work_id from public.shared_title_members m where m.title_id = t.id and m.user_id = v_me),
      'members', (select jsonb_agg(app_private.person(m.user_id, v_me) order by m.joined_at, m.user_id)
        from public.shared_title_members m where m.title_id = t.id))
    from public.shared_titles t where t.invite_code = p_code
  );
end;
$$;

create function public.list_invites() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select coalesce(jsonb_agg(app_private.title_card(t.id) || jsonb_build_object(
      'title_id', t.id, 'invite_code', t.invite_code, 'from', app_private.person(i.invited_by, v_me))
      order by i.created_at desc, t.id), '[]')
    from public.shared_title_invites i join public.shared_titles t on t.id = i.title_id
    where i.user_id = v_me
  );
end;
$$;

create function public.decline_invite(p_title uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.shared_title_invites where title_id = p_title and user_id = app_private.require_user();
end;
$$;

-- Сведения о произведении по ссылке, чтобы завести свою карточку. Внесённое человеком вручную не переходит.
create function app_private.invited_work(p_code text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_work jsonb;
begin
  select jsonb_build_object(
    'mine', (select m.work_id from public.shared_title_members m where m.title_id = t.id and m.user_id = v_me),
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
  ) into v_work
  from public.shared_titles t join public.works w on w.id = app_private.title_face(t.id)
  where t.invite_code = p_code;
  if v_work is null then
    raise exception 'invite_not_found' using errcode = 'PT404';
  end if;
  return v_work;
end;
$$;

create function app_private.enter_title(p_code text, p_work_id uuid, p_name text, p_color text) returns void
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
  perform app_private.claim_identity(v_me, p_name, p_color, v_id);
  perform app_private.require_name(v_me);
  -- Чужую карточку сюда не подставить: внешний ключ требует, чтобы она была в библиотеке самого человека.
  insert into public.shared_title_members (title_id, user_id, work_id) values (v_id, v_me, p_work_id);
  delete from public.shared_title_invites i where i.title_id = v_id and i.user_id = v_me;
end;
$$;

-- Принять приглашение; возвращает свою карточку. Если произведения в библиотеке нет, оно появляется в планах.
-- Работает с правами самого человека: карточку заводит обычная save_work под RLS.
create function public.join_title(p_code text, p_name text default null, p_color text default null) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_work jsonb := app_private.invited_work(p_code);
  v_ids uuid[];
  v_id uuid := (v_work ->> 'mine')::uuid;
begin
  if v_id is not null then
    return v_id;
  end if;
  select array_agg(x.work_id) into v_ids from public.work_external_ids x
  where x.provider = v_work #>> '{external,provider}' and x.external_id = v_work #>> '{external,external_id}';
  if v_ids is null then
    -- Занесённое вручную узнаём по категории, названию и году, если подходит ровно одна карточка.
    select array_agg(w.id) into v_ids from public.works w
    where w.media_type = v_work ->> 'media_type'
      and w.release_year is not distinct from (v_work ->> 'release_year')::smallint
      and app_private.normalize_text(w.display_title) = app_private.normalize_text(v_work ->> 'display_title')
      and (jsonb_typeof(v_work -> 'external') <> 'object'
        or not exists (select 1 from public.work_external_ids x where x.work_id = w.id));
  end if;
  v_id := case when cardinality(v_ids) = 1 then v_ids[1]
    else (public.save_work(v_work - 'mine') ->> 'work_id')::uuid end;
  perform app_private.enter_title(p_code, v_id, p_name, p_color);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Увидеть
-- ---------------------------------------------------------------------------

-- Статус и оценка друзей у моих произведений, на которые мы позвали друг друга.
create function public.friend_marks(p_work_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select coalesce(jsonb_object_agg(x.work_id, x.marks), '{}') from (
      select r.work_id, jsonb_agg(app_private.person(r.user_id, v_me)
        || jsonb_build_object('status', r.status, 'rating', r.rating) order by r.rating desc nulls last, r.joined_at, r.user_id) as marks
      from (
        select distinct on (mine.work_id, o.user_id) mine.work_id, o.user_id, o.joined_at, l.status, l.personal_rating as rating
        from public.shared_title_members mine
        join public.shared_title_members o on o.title_id = mine.title_id and o.user_id <> v_me
        join public.user_library l on l.work_id = o.work_id and l.user_id = o.user_id
        where mine.user_id = v_me and mine.work_id = any (p_work_ids[1:500])
        order by mine.work_id, o.user_id, o.joined_at
      ) r group by r.work_id
    ) x
  );
end;
$$;

-- Для фильтра «С друзьями».
create function app_private.my_shared_works() returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct m.work_id), '{}') from public.shared_title_members m
  where m.user_id = auth.uid() and exists (
    select 1 from public.shared_title_members o where o.title_id = m.title_id and o.user_id <> m.user_id);
$$;

-- Прежняя search_library с ещё одним необязательным условием.
do $$
declare
  v_source text := pg_get_functiondef(
    'public.search_library(text,text[],text[],text[],integer,integer,numeric,numeric,boolean,uuid,jsonb,text,text,integer,integer)'::regprocedure);
  v_new text := v_source;
begin
  v_new := replace(v_new, 'p_offset integer DEFAULT 0)', 'p_offset integer DEFAULT 0, p_shared boolean DEFAULT false)');
  v_new := replace(v_new, '  v_limit integer :=',
    '  v_shared uuid[] := case when p_shared then app_private.my_shared_works() end;' || chr(10) || '  v_limit integer :=');
  v_new := replace(v_new, 'and (not coalesce(p_unrated, false) or e.personal_rating is null)',
    'and (not coalesce(p_unrated, false) or e.personal_rating is null)' || chr(10)
    || '        and (v_shared is null or e.work_id = any (v_shared))');
  if (length(v_new) - length(replace(v_new, '_shared', ''))) / 7 <> 6 then
    raise exception 'search_library изменилась: добавьте p_shared вручную';
  end if;
  drop function public.search_library(text,text[],text[],text[],integer,integer,numeric,numeric,boolean,uuid,jsonb,text,text,integer,integer);
  execute v_new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Права: по умолчанию никому, дальше — поимённо
-- ---------------------------------------------------------------------------

revoke execute on function
  public.search_library, public.set_color, public.list_friends, public.title_shares, public.share_title,
  public.invite_friend, public.reset_title_link, public.leave_title, public.preview_invite, public.list_invites,
  public.decline_invite, public.join_title, public.friend_marks,
  app_private.drop_empty_title, app_private.title_head, app_private.require_member, app_private.friends_of,
  app_private.person, app_private.claim_identity, app_private.require_name, app_private.title_face,
  app_private.title_card, app_private.invited_work, app_private.enter_title, app_private.my_shared_works
from public, anon, authenticated;

grant execute on function
  public.search_library, public.set_color, public.list_friends, public.title_shares, public.share_title,
  public.invite_friend, public.reset_title_link, public.leave_title, public.preview_invite, public.list_invites,
  public.decline_invite, public.join_title, public.friend_marks,
  -- Эти три вызывают join_title и search_library, работающие с правами человека; каждая сама сверяет, кто он.
  app_private.invited_work, app_private.enter_title, app_private.my_shared_works
to authenticated;
