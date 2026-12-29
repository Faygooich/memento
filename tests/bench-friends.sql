-- Замер оценок друзей: восемь человек, все на одной и той же тысяче произведений. Всё откатывается в конце.
begin;
insert into auth.users (id, email)
select ('00000000-0000-4000-8000-0000000000a' || i)::uuid, 'bench' || i || '@example.test' from generate_series(1, 8) i;
insert into public.works (owner_id, display_title, original_title, media_type, release_year)
select ('00000000-0000-4000-8000-0000000000a' || u)::uuid, 'Произведение ' || t, 'Work ' || t, 'movie', 1950 + t % 75
from generate_series(1, 8) u cross join generate_series(1, 1000) t;
insert into public.user_library (work_id, user_id, personal_rating, status)
select id, owner_id, 1 + floor(random() * 19) / 2, 'completed' from public.works
where owner_id::text like '00000000-0000-4000-8000-0000000000a_';
insert into public.shared_titles (id) select md5('bench' || t)::uuid from generate_series(1, 1000) t;
insert into public.shared_title_members (title_id, user_id, work_id)
select md5('bench' || substring(display_title from '\d+'))::uuid, owner_id, id from public.works
where owner_id::text like '00000000-0000-4000-8000-0000000000a_';
analyze public.works, public.user_library, public.shared_titles, public.shared_title_members;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
\timing on
select 'друзья', length(public.list_friends()::text);
select 'оценки к странице библиотеки', length(public.friend_marks(array(select work_id from public.user_library limit 48))::text);
select 'фильтр «С друзьями»', length(public.search_library(p_shared => true)::text);
select 'кто на произведении', length(public.title_shares((select work_id from public.user_library limit 1))::text);
\timing off
rollback;
