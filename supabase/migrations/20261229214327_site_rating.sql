-- На карточке в списках рядом со своей оценкой стоит оценка каталога, с которым произведение связано.
-- Прежняя search_library с ещё одним полем. Зрительская оценка важнее критиков: она есть почти у всех.
do $$
declare
  v_source text := pg_get_functiondef(
    'public.search_library(text,text[],text[],text[],integer,integer,numeric,numeric,boolean,uuid,jsonb,text,text,integer,integer,boolean)'::regprocedure);
  v_new text := replace(v_source, '''personal_rating'', p.personal_rating,', '''personal_rating'', p.personal_rating,
        ''site_rating'', (select jsonb_build_object(''provider'', r.provider, ''score'', r.score, ''scale_max'', r.scale_max)
          from public.work_external_ids x
          join public.work_ratings r on r.work_id = x.work_id and r.provider = x.provider
          where x.work_id = p.work_id
          order by r.kind = ''audience'' desc, r.vote_count desc nulls last, r.id limit 1),');
begin
  if v_new = v_source then
    raise exception 'search_library изменилась: добавьте site_rating вручную';
  end if;
  execute v_new;
end;
$$;
