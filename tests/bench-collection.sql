-- Замер самой большой коллекции, какой можно поделиться: 200 произведений с актёрами, жанрами и оценками, у обоих
-- людей ещё по тысяче своих. Всё откатывается в конце.
begin;
insert into auth.users (id, email)
select ('00000000-0000-4000-8000-0000000000a' || i)::uuid, 'bench' || i || '@example.test' from generate_series(1, 2) i;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select count(public.save_work(jsonb_build_object('media_type','movie','display_title','Работа '||t,'release_year',1950+t%70,
 'description', repeat('описание ',100), 'genres', jsonb_build_array('драма','комедия','g'||t%20),
 'alt_titles', jsonb_build_array('a'||t,'b'||t,'c'||t),
 'people',(select jsonb_agg(jsonb_build_object('name','Человек '||t||'-'||k,'role','actor')) from generate_series(1,20) k),
 'external', jsonb_build_object('provider','tmdb','external_id','movie/'||t),
 'ratings', jsonb_build_array(jsonb_build_object('provider','tmdb','source_name','TMDB','kind','audience','score',7,'scale_max',10,'vote_count',5))
 ))) from generate_series(1, 1000) t;
insert into public.collections(id,name,collection_type,sort_config) values ('00000000-0000-4000-8000-0000000000c1','Б','manual','{"by":"position","dir":"asc"}');
insert into public.collection_items(collection_id,work_id,position) select '00000000-0000-4000-8000-0000000000c1', work_id, row_number() over () from (select work_id from public.user_library limit 200) x;
\timing on
select 'поделиться', public.share_collection('00000000-0000-4000-8000-0000000000c1','Аня','rose');
select 'кто здесь', length(public.collection_share('00000000-0000-4000-8000-0000000000c1')::text);
\timing off
select public.collection_share('00000000-0000-4000-8000-0000000000c1')->>'invite_code' as code \gset
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
select count(public.save_work(jsonb_build_object('media_type','movie','display_title','Своё '||t,'release_year',1950+t%70,
 'external', jsonb_build_object('provider','tmdb','external_id','own/'||t)))) from generate_series(1, 1000) t;
\timing on
select 'открыть приглашение', length(public.preview_shared_collection(:'code')::text);
select 'принять', public.join_collection(:'code','Боря','sea');
\timing off
rollback;
