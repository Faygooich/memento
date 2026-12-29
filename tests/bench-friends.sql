-- Замер общей таблицы: восемь человек по 2000 записей, половина названий общая. Всё откатывается в конце.
begin;
insert into auth.users (id, email)
select ('00000000-0000-4000-8000-0000000000a' || i)::uuid, 'bench' || i || '@example.test' from generate_series(1, 8) i;
insert into public.works (owner_id, display_title, original_title, media_type, release_year)
select ('00000000-0000-4000-8000-0000000000a' || u)::uuid, 'Произведение ' || t.n, 'Work ' || t.n,
  (array['movie','series','anime','game','book','manga'])[1 + t.n % 6], 1950 + t.n % 75
from generate_series(1, 8) u
cross join lateral (select case when i <= 1000 then i else u * 10000 + i end n from generate_series(1, 2000) i) t;
insert into public.user_library (work_id, user_id, personal_rating, status)
select id, owner_id, case when random() < 0.7 then 1 + floor(random() * 19) / 2 end, 'completed' from public.works
where owner_id::text like '00000000-0000-4000-8000-0000000000a_';
insert into public.work_external_ids (work_id, owner_id, provider, external_id)
select id, owner_id, 'tmdb', 'bench/' || substring(display_title from '\d+') from public.works
where owner_id::text like '00000000-0000-4000-8000-0000000000a_';
insert into public.work_ratings (work_id, owner_id, provider, source_name, kind, score, scale_max, vote_count)
select id, owner_id, 'tmdb', 'TMDB', 'audience', 5 + random() * 4, 10, 100 from public.works
where owner_id::text like '00000000-0000-4000-8000-0000000000a_';
insert into public.companies (id, name) values ('00000000-0000-4000-8000-0000000000c1', 'Замер');
insert into public.company_members (company_id, user_id)
select '00000000-0000-4000-8000-0000000000c1', ('00000000-0000-4000-8000-0000000000a' || i)::uuid from generate_series(1, 8) i;
analyze public.works, public.user_library, public.work_external_ids, public.work_ratings, public.company_members;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
\timing on
select 'table', length(public.company_table('00000000-0000-4000-8000-0000000000c1')::text);
select 'table: спорное, общее', length(public.company_table('00000000-0000-4000-8000-0000000000c1', p_show => 'common', p_sort => 'spread')::text);
select 'people', length(public.company_people('00000000-0000-4000-8000-0000000000c1')::text);
select 'friend_marks: страница библиотеки', length(public.friend_marks(array(select work_id from public.user_library limit 60))::text);
\timing off
rollback;
