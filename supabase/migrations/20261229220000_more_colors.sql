-- Вдвое больше цветов для людей. Прежние десять остаются, поэтому выбранное ни у кого не меняется.
-- Названия — в src/domain/people.ts, сами цвета — в src/index.css.
alter table public.profiles drop constraint profiles_color_check;
alter table public.profiles add constraint profiles_color_check check (color in (
  'poppy', 'cherry', 'orange', 'ochre', 'mustard', 'lime', 'grass', 'pine', 'mint', 'teal',
  'sea', 'sky', 'denim', 'ink', 'violet', 'lilac', 'plum', 'fuchsia', 'rose', 'coffee'
));

-- Та же функция, что в миграции friends: изменилось только число цветов, при котором разрешён повтор.
-- Имя и цвет человека; имя null — оставить прежнее. Цвет внутри компании не повторяется; если за человеком несколько
-- компаний и свободных цветов не осталось, повтор разрешён. p_company — куда вступают.
create or replace function app_private.claim_identity(p_me uuid, p_name text, p_color text, p_company uuid default null) returns void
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
  if p_color = any (v_taken) and cardinality(v_taken) < 20 then
    raise exception 'color_taken' using errcode = 'unique_violation';
  end if;

  update public.profiles set display_name = coalesce(trim(p_name), display_name), color = p_color where id = p_me;
end;
$$;
