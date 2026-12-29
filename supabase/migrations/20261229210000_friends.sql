-- Компании друзей: общая таблица, цвет человека, сравнение оценок.
-- Политики RLS прежних таблиц не меняются: чужая библиотека по-прежнему закрыта. Наружу ведут
-- только функции этого файла. Они работают с повышенными правами, поэтому каждая сначала
-- проверяет, что люди состоят в одной компании, и отдаёт поимённый список полей.
-- Заметки, коллекции и скрытые произведения не отдаёт ни одна.

-- ---------------------------------------------------------------------------
-- Таблицы
-- ---------------------------------------------------------------------------

-- Названия цветов — в src/domain/people.ts, сами цвета — в src/index.css.
alter table public.profiles add column color text check (
  color in ('rose', 'ochre', 'mustard', 'grass', 'pine', 'sea', 'sky', 'ink', 'lilac', 'plum')
);

alter table public.user_library add column is_private boolean not null default false;

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  -- 122 случайных бита: ссылку нельзя подобрать.
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

-- Главный в компании — тот, кто в ней дольше всех. Отдельного поля нет, поэтому и передавать нечего.
create table public.company_members (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (company_id, user_id)
);
create index company_members_user_idx on public.company_members (user_id);

-- Таблицы закрыты полностью, даже для чтения своих строк: всё идёт через функции.
alter table public.companies enable row level security;
alter table public.company_members enable row level security;
revoke all on public.companies, public.company_members from anon, authenticated;
grant all on public.companies, public.company_members to service_role;

-- Последний вышел или удалил аккаунт — компании больше нет.
create function app_private.drop_empty_company() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.companies c where c.id = old.company_id
    and not exists (select 1 from public.company_members m where m.company_id = c.id);
  return null;
end;
$$;
create trigger drop_empty_company after delete on public.company_members
  for each row execute function app_private.drop_empty_company();

-- ---------------------------------------------------------------------------
-- Кто с кем
-- ---------------------------------------------------------------------------

create function app_private.company_head(p_company uuid) returns uuid
language sql stable set search_path = ''
as $$
  select m.user_id from public.company_members m where m.company_id = p_company
  order by m.joined_at, m.user_id limit 1;
$$;

-- Участники компании; чужая и несуществующая неотличимы.
create function app_private.members_of(p_company uuid, p_me uuid) returns uuid[]
language plpgsql stable set search_path = ''
as $$
declare
  v_members uuid[] := (select array_agg(m.user_id) from public.company_members m where m.company_id = p_company);
begin
  if p_me = any (v_members) then
    return v_members;
  end if;
  raise exception 'company_not_found' using errcode = 'PT404';
end;
$$;

-- Все, с кем человек состоит хотя бы в одной компании, и он сам.
create function app_private.circle_of(p_me uuid) returns uuid[]
language sql stable set search_path = ''
as $$
  select array_agg(distinct x.user_id) from (
    select p_me as user_id
    union all
    select o.user_id from public.company_members m
    join public.company_members o on o.company_id = m.company_id
    where m.user_id = p_me
  ) x;
$$;

-- Имя и цвет человека; имя null — оставить прежнее. Цвет внутри компании не повторяется; если за человеком несколько
-- компаний и свободных цветов не осталось, повтор разрешён. p_company — куда вступают.
create function app_private.claim_identity(p_me uuid, p_name text, p_color text, p_company uuid default null) returns void
language plpgsql set search_path = ''
as $$
declare
  v_taken text[];
begin
  if p_color is null or trim(p_name) = '' then
    raise exception 'identity_required' using errcode = 'invalid_parameter_value';
  end if;
  -- Двое, одновременно выбирающие один цвет, встают в очередь.
  perform 1 from public.companies c
  where c.id = p_company or c.id in (select m.company_id from public.company_members m where m.user_id = p_me)
  order by c.id for update;

  select array_agg(distinct p.color) into v_taken
  from public.company_members m join public.profiles p on p.id = m.user_id
  where m.user_id <> p_me and p.color is not null
    and (m.company_id = p_company or m.company_id in (select x.company_id from public.company_members x where x.user_id = p_me));
  if p_color = any (v_taken) and cardinality(v_taken) < 10 then
    raise exception 'color_taken' using errcode = 'unique_violation';
  end if;

  update public.profiles set display_name = coalesce(trim(p_name), display_name), color = p_color where id = p_me;
end;
$$;

create function public.list_companies() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'invite_code', c.invite_code,
      'is_head', app_private.company_head(c.id) = v_me,
      'members', (select jsonb_agg(jsonb_build_object('user_id', p.id, 'name', p.display_name, 'color', p.color,
          'is_me', p.id = v_me) order by p.id = v_me desc, m.joined_at, p.id)
        from public.company_members m join public.profiles p on p.id = m.user_id where m.company_id = c.id)
    ) order by mine.joined_at), '[]')
    from public.company_members mine join public.companies c on c.id = mine.company_id
    where mine.user_id = v_me
  );
end;
$$;

-- Что видит приглашённый до вступления: название и люди, без единой оценки.
create function public.preview_company(p_code text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  return (
    select jsonb_build_object('id', c.id, 'name', c.name,
      'is_member', exists (select 1 from public.company_members m where m.company_id = c.id and m.user_id = v_me),
      'members', (select jsonb_agg(jsonb_build_object('user_id', p.id, 'name', p.display_name, 'color', p.color,
          'is_me', p.id = v_me) order by m.joined_at, p.id)
        from public.company_members m join public.profiles p on p.id = m.user_id where m.company_id = c.id))
    from public.companies c where c.invite_code = p_code
  );
end;
$$;

create function app_private.add_member(p_company uuid, p_me uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  if (select count(*) from public.company_members m where m.user_id = p_me) >= 10 then
    raise exception 'too_many_companies' using errcode = 'check_violation';
  end if;
  insert into public.company_members (company_id, user_id) values (p_company, p_me);
end;
$$;

create function public.create_company(p_title text, p_name text, p_color text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
begin
  perform app_private.claim_identity(v_me, coalesce(p_name, ''), p_color);
  insert into public.companies (name) values (trim(p_title)) returning id into v_id;
  perform app_private.add_member(v_id, v_me);
  return v_id;
end;
$$;

create function public.join_company(p_code text, p_name text, p_color text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_id uuid;
begin
  -- Блокировка держит число участников: двое не займут последнее место вместе.
  select c.id into v_id from public.companies c where c.invite_code = p_code for update;
  if v_id is null then
    raise exception 'invite_not_found' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.company_members m where m.company_id = v_id and m.user_id = v_me) then
    return v_id;
  end if;
  if (select count(*) from public.company_members m where m.company_id = v_id) >= 8 then
    raise exception 'company_full' using errcode = 'check_violation';
  end if;
  perform app_private.claim_identity(v_me, coalesce(p_name, ''), p_color, v_id);
  perform app_private.add_member(v_id, v_me);
  return v_id;
end;
$$;

create function public.set_color(p_color text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app_private.claim_identity(app_private.require_user(), null, p_color);
end;
$$;

create function app_private.require_head(p_company uuid, p_me uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  perform app_private.members_of(p_company, p_me);
  if app_private.company_head(p_company) <> p_me then
    raise exception 'only_head' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

create function public.rename_company(p_company uuid, p_title text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app_private.require_head(p_company, app_private.require_user());
  update public.companies set name = trim(p_title) where id = p_company;
end;
$$;

-- Старая ссылка перестаёт работать.
create function public.reset_invite(p_company uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app_private.require_head(p_company, app_private.require_user());
  update public.companies set invite_code = replace(gen_random_uuid()::text, '-', '') where id = p_company;
end;
$$;

-- Себя — выйти, другого — убрать: это может только главный, и ссылка сразу меняется.
create function public.remove_member(p_company uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
begin
  if p_user = v_me then
    perform app_private.members_of(p_company, v_me);
  else
    perform public.reset_invite(p_company);
  end if;
  delete from public.company_members where company_id = p_company and user_id = p_user;
end;
$$;

-- ---------------------------------------------------------------------------
-- Общие произведения
-- ---------------------------------------------------------------------------

-- Записи нескольких людей с общим ключом. Одно и то же — это одна запись каталога; ручная карточка
-- примыкает к ней по категории, названию и году, если подходит ровно одна. Право на просмотр
-- проверяет вызывающая функция. Свои скрытые записи человек видит с пометкой, чужих нет вовсе.
create function app_private.shared_entries(p_users uuid[], p_me uuid) returns table (
  key text, user_id uuid, work_id uuid, linked boolean, media_type text, display_title text, cover_url text,
  release_year smallint, status text, rating numeric, is_private boolean, updated_at timestamptz, search_text text
)
language sql stable set search_path = ''
as $$
  with base as materialized (
    select l.user_id, l.work_id, x.ext, w.media_type, w.display_title, w.cover_url, w.release_year, l.status,
      l.personal_rating, l.is_private, l.updated_at, w.search_text,
      app_private.normalize_text(w.display_title) as title
    from public.user_library l
    join public.works w on w.id = l.work_id
    left join lateral (
      select e.provider || ':' || e.external_id as ext from public.work_external_ids e
      where e.work_id = w.id order by e.provider limit 1
    ) x on true
    where l.user_id = any (p_users) and (not l.is_private or l.user_id = p_me)
  ), twins as (
    select b.work_id, min(k.ext) as ext
    from base b
    join (select distinct media_type, title, release_year, ext from base where ext is not null) k
      on k.media_type = b.media_type and k.title = b.title
      and coalesce(k.release_year = b.release_year, true)
    where b.ext is null
    group by b.work_id having count(distinct k.ext) = 1
  )
  select coalesce(b.ext, t.ext, concat_ws(':', 'title', b.media_type, b.title, b.release_year)),
    b.user_id, b.work_id, b.ext is not null, b.media_type, b.display_title, b.cover_url, b.release_year,
    b.status, b.personal_rating, b.is_private, b.updated_at, b.search_text
  from base b left join twins t on t.work_id = b.work_id;
$$;

-- Средняя зрителей, читателей и игроков по шкале до 10. Шкалы те же, что в _shared/ratings.ts.
create function app_private.audience_score(p_work uuid) returns numeric
language sql stable set search_path = ''
as $$
  select round(avg(r.score / r.scale_max * 10), 1) from public.work_ratings r
  where r.work_id = p_work and r.kind = 'audience' and r.scale_max in (5, 10, 20, 100);
$$;

create function public.company_table(
  p_company uuid,
  p_query text default null,
  p_types text[] default null,
  p_show text default 'all',
  p_sort text default 'recent',
  p_dir text default 'desc',
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_members uuid[] := app_private.members_of(p_company, v_me);
  v_words text[] := string_to_array(nullif(app_private.normalize_text(p_query), ''), ' ');
begin
  if p_sort not in ('recent', 'title', 'year', 'average', 'spread', 'mine') or p_dir not in ('asc', 'desc')
    or p_show not in ('all', 'common', 'new') then
    raise exception 'invalid_sort' using errcode = 'invalid_parameter_value';
  end if;

  return (
    with marks as materialized (
      -- Дважды записанное одним человеком считается один раз.
      select distinct on (e.key, e.user_id) e.*,
        e.status <> 'planned' or e.rating is not null as seen
      from app_private.shared_entries(v_members, v_me) e
      order by e.key, e.user_id, e.linked desc, e.updated_at desc
    ), summary as (
      select m.key,
        round(avg(m.rating) filter (where not m.is_private), 1) as average,
        case when count(m.rating) filter (where not m.is_private) > 1 then
          max(m.rating) filter (where not m.is_private) - min(m.rating) filter (where not m.is_private) end as spread,
        max(m.updated_at) filter (where not m.is_private) as recent,
        max(m.rating) filter (where m.user_id = v_me) as mine,
        coalesce(bool_or(m.seen) filter (where m.user_id = v_me), false) as i_saw,
        coalesce(bool_or(m.seen) filter (where m.user_id <> v_me), false) as others_saw,
        bool_or(v_words is null or not exists (select 1 from unnest(v_words) q where strpos(m.search_text, q) = 0)) as found
      from marks m group by m.key
      having bool_or(not m.is_private)
    ), faces as (
      -- Лицо строки — своя карточка, если она есть: название могли исправить под себя.
      select distinct on (m.key) m.* from marks m order by m.key, m.user_id = v_me desc, m.updated_at desc
    ), filtered as materialized (
      select f.key, f.user_id, f.work_id, f.media_type, f.display_title, f.cover_url, f.release_year, s.average, s.spread,
        case p_sort
          when 'recent' then extract(epoch from s.recent)
          when 'year' then f.release_year
          when 'average' then s.average
          when 'spread' then s.spread
          when 'mine' then s.mine
        end as sort_number,
        case when p_sort = 'title' then f.display_title end as sort_title
      from summary s join faces f on f.key = s.key
      where s.found and (p_types is null or f.media_type = any (p_types))
        and case p_show when 'common' then s.i_saw and s.others_saw when 'new' then not s.i_saw and s.others_saw else true end
    ), page as (
      select row_number() over (
        order by
          case when p_dir = 'asc' then f.sort_number end asc nulls last,
          case when p_dir = 'desc' then f.sort_number end desc nulls last,
          case when p_dir = 'asc' then f.sort_title end collate "und-x-icu" asc nulls last,
          case when p_dir = 'desc' then f.sort_title end collate "und-x-icu" desc nulls last,
          f.display_title collate "und-x-icu", f.key
      ) as n, f.*
      from filtered f
      order by n
      limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
    )
    select jsonb_build_object(
      'total', (select count(*) from filtered),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'key', p.key, 'work_id', p.work_id, 'is_mine', p.user_id = v_me, 'media_type', p.media_type,
        'display_title', p.display_title, 'cover_url', p.cover_url, 'release_year', p.release_year,
        'average', p.average, 'spread', p.spread,
        'audience', app_private.audience_score(p.work_id),
        'critics', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'score', r.score,
            'scale_max', r.scale_max, 'vote_count', r.vote_count))
          from public.work_ratings r where r.work_id = p.work_id and r.kind = 'critics'), '[]'),
        'marks', (select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'status', m.status, 'rating', m.rating,
            'is_private', m.is_private)) from marks m where m.key = p.key)
      ) order by p.n) from page p), '[]')
    )
  );
end;
$$;

-- Насколько вкусы сходятся: каждый со мной и каждый с сайтами.
create function public.company_people(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_members uuid[] := app_private.members_of(p_company, v_me);
begin
  return (
    with marks as (
      select distinct on (e.key, e.user_id) e.key, e.user_id, e.work_id, e.rating
      from app_private.shared_entries(v_members, v_me) e
      where e.rating is not null and not e.is_private
      order by e.key, e.user_id, e.linked desc, e.updated_at desc
    ), compared as (
      -- Своя оценка подставляется окном: соединение marks с собой на больших библиотеках занимало секунды.
      select m.user_id, m.rating, app_private.audience_score(m.work_id) as score,
        case when m.user_id <> v_me then max(m.rating) filter (where m.user_id = v_me) over (partition by m.key) end as mine
      from marks m
    ), stats as (
      select c.user_id, count(*) as rated, round(avg(c.rating), 1) as average,
        count(c.mine) as common, round(avg(abs(c.rating - c.mine)), 1) as distance,
        count(c.score) as sites_common, round(avg(c.rating - c.score), 1) as sites_lean
      from compared c group by c.user_id
    )
    select jsonb_object_agg(u.id, jsonb_build_object(
      'rated', coalesce(s.rated, 0), 'average', s.average, 'common', coalesce(s.common, 0), 'distance', s.distance,
      'sites_common', coalesce(s.sites_common, 0), 'sites_lean', s.sites_lean))
    from unnest(v_members) u(id) left join stats s on s.user_id = u.id
  );
end;
$$;

-- Оценки друзей к моим произведениям: для карточек библиотеки и страницы произведения.
create function public.friend_marks(p_work_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app_private.require_user();
  v_circle uuid[] := app_private.circle_of(v_me);
begin
  if cardinality(v_circle) < 2 then
    return '{}';
  end if;
  return (
    with entries as materialized (select * from app_private.shared_entries(v_circle, v_me)),
    pairs as (
      select distinct on (mine.work_id, e.user_id) mine.work_id, e.user_id, e.status, e.rating
      from entries mine join entries e on e.key = mine.key and e.user_id <> v_me
      where mine.user_id = v_me and mine.work_id = any (p_work_ids[1:500])
      order by mine.work_id, e.user_id, e.linked desc, e.updated_at desc
    )
    select coalesce(jsonb_object_agg(x.work_id, x.marks), '{}') from (
      select r.work_id, jsonb_agg(jsonb_build_object('user_id', p.id, 'name', p.display_name, 'color', p.color,
        'status', r.status, 'rating', r.rating) order by r.rating desc nulls last, p.display_name, p.id) as marks
      from pairs r join public.profiles p on p.id = r.user_id group by r.work_id
    ) x
  );
end;
$$;

-- Карточка друга, чтобы сохранить её себе через save_work. Только сведения о произведении.
create function public.shared_work(p_work_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_circle uuid[] := app_private.circle_of(app_private.require_user());
  v_work jsonb;
begin
  select jsonb_build_object(
    'media_type', w.media_type, 'display_title', w.display_title, 'original_title', w.original_title,
    'description', w.description, 'release_date', w.release_date, 'release_year', w.release_year,
    'cover_url', w.cover_url, 'metadata', w.metadata,
    'alt_titles', coalesce((select jsonb_agg(t.title order by t.title) from public.work_titles t where t.work_id = w.id), '[]'),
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
  from public.works w join public.user_library l on l.work_id = w.id
  where w.id = p_work_id and w.owner_id = any (v_circle) and not l.is_private;
  if v_work is null then
    raise exception 'work_not_found' using errcode = 'PT404';
  end if;
  return v_work;
end;
$$;

-- Прежняя get_work плюс отметка «скрыто от друзей».
do $$
declare
  v_source text := pg_get_functiondef('public.get_work(uuid)'::regprocedure);
  v_new text := replace(v_source, '''notes'', l.notes,', '''notes'', l.notes, ''is_private'', l.is_private,');
begin
  if v_new = v_source then
    raise exception 'get_work изменилась: добавьте is_private вручную';
  end if;
  execute v_new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Права: по умолчанию никому, дальше — поимённо. Служебные функции вызываются только отсюда,
-- поэтому пользователям они не нужны.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.list_companies, public.preview_company, public.create_company, public.join_company, public.set_color,
  public.rename_company, public.reset_invite, public.remove_member, public.company_table, public.company_people,
  public.friend_marks, public.shared_work,
  app_private.drop_empty_company, app_private.company_head, app_private.members_of, app_private.circle_of,
  app_private.claim_identity, app_private.add_member, app_private.require_head, app_private.shared_entries,
  app_private.audience_score
from public, anon, authenticated;

grant execute on function
  public.list_companies, public.preview_company, public.create_company, public.join_company, public.set_color,
  public.rename_company, public.reset_invite, public.remove_member, public.company_table, public.company_people,
  public.friend_marks, public.shared_work
to authenticated;
