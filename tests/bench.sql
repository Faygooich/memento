-- Замер на 10 000 записей. Всё откатывается в конце.
begin;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'bench@example.test');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000aa","role":"authenticated"}', true);
set local role authenticated;
insert into public.works (display_title, original_title, media_type, release_year)
select 'Произведение ' || i, 'Work ' || md5(i::text), (array['movie','series','anime','game','book','manga'])[1 + i % 6], 1950 + i % 75
from generate_series(1, 10000) i;
insert into public.user_library (work_id, personal_rating, status, added_at)
select id, case when random() < 0.7 then 1 + floor(random() * 19) / 2 end, (array['planned','in_progress','completed','dropped'])[1 + floor(random() * 4)::int], now() - random() * interval '900 days'
from public.works;
insert into public.genres (name, normalized_name) select 'Жанр ' || i, 'жанр ' || i from generate_series(1, 30) i;
insert into public.work_genres (work_id, genre_id)
select w.id, g.id from public.works w cross join lateral (select id from public.genres where w.id is not null order by random() limit 3) g;
insert into public.collections (name, collection_type, rules, sort_config) select 'c' || i, 'smart',
 '{"match":"all","conditions":[{"field":"media_type","op":"in","value":["game"]},{"field":"personal_rating","op":"gte","value":8},{"field":"genre","op":"in","value":["Жанр 3"]}]}', '{"by":"rating","dir":"desc"}' from generate_series(1, 5) i;
reset role; analyze public.works, public.user_library, public.work_genres, public.genres; set local role authenticated;
\timing on
select 'page', length(public.search_library()::text);
select 'filters', length(public.search_library(p_query => '99', p_types => array['game'], p_genres => array['Жанр 3'], p_rating_min => 5, p_sort => 'title', p_dir => 'asc')::text);
select 'smart', length(public.search_library(p_collection => (select id from public.collections limit 1), p_sort => 'rating')::text);
select 'collections x5', length(public.list_collections()::text);
select 'stats', length(public.library_stats()::text);
select 'facets', length(public.library_facets()::text);
\timing off
rollback;
