-- Extend atomic registration and editing with the optional consumption window.
-- Keep the local cellar identifier distinct from the public.cellars.cellar_id column.
create or replace function public.register_wine_bottles(
  p_cellar_id uuid,
  p_shelf_id uuid,
  p_wine jsonb,
  p_positions jsonb
)
returns table (wine_id uuid, bottle_ids uuid[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  v_cellar_id uuid;
  shelf_row public.shelves%rowtype;
  name_value text;
  producer_value text;
  vintage_value text;
  country_value text;
  region_value text;
  custom_value text;
  grapes_value text[];
  drink_from_value smallint;
  drink_until_value smallint;
  position_count integer;
  distinct_position_count integer;
  position_payload jsonb;
  registered_wine_id uuid;
  registered_bottle_ids uuid[];
begin
  if current_user_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;

  select c.id into v_cellar_id
  from public.cellars as c
  where c.id = p_cellar_id and c.owner_id = current_user_id;

  if v_cellar_id is null then
    raise exception 'Cellar not found for this user' using errcode = '42501';
  end if;

  select s.* into shelf_row
  from public.shelves as s
  where s.id = p_shelf_id and s.cellar_id = v_cellar_id;

  if not found then
    raise exception 'Shelf not found in this cellar' using errcode = '23503';
  end if;

  if jsonb_typeof(p_wine) <> 'object' or jsonb_typeof(p_positions) <> 'array' then
    raise exception 'Wine must be an object and positions must be an array' using errcode = '22023';
  end if;

  select count(*) into position_count from jsonb_array_elements(p_positions);
  select count(distinct ((position.value ->> 'row') || ':' || (position.value ->> 'column')))
    into distinct_position_count
  from jsonb_array_elements(p_positions) as position(value);

  if position_count < 1 or position_count > 50 or position_count <> distinct_position_count then
    raise exception 'Provide between 1 and 50 distinct positions' using errcode = '22023';
  end if;

  for position_payload in select value from jsonb_array_elements(p_positions)
  loop
    if coalesce((position_payload ->> 'row')::integer, 0) < 1
      or coalesce((position_payload ->> 'row')::integer, 0) > shelf_row.row_count
      or coalesce((position_payload ->> 'column')::integer, 0) < 1
      or coalesce((position_payload ->> 'column')::integer, 0) > shelf_row.column_count then
      raise exception 'Bottle position is outside the shelf dimensions' using errcode = '23514';
    end if;
  end loop;

  name_value := nullif(btrim(p_wine ->> 'name'), '');
  producer_value := nullif(btrim(p_wine ->> 'producer'), '');
  vintage_value := nullif(btrim(p_wine ->> 'vintage'), '');
  country_value := nullif(btrim(p_wine ->> 'country'), '');
  region_value := nullif(btrim(p_wine ->> 'region'), '');
  custom_value := nullif(btrim(p_wine ->> 'custom_value'), '');
  drink_from_value := nullif(btrim(p_wine ->> 'drink_from_year'), '')::smallint;
  drink_until_value := nullif(btrim(p_wine ->> 'drink_until_year'), '')::smallint;

  if name_value is null or producer_value is null then
    raise exception 'Wine name and producer are required' using errcode = '23514';
  end if;

  select coalesce(array_agg(distinct btrim(grape.value)), '{}'::text[])
    into grapes_value
  from jsonb_array_elements_text(
    case when jsonb_typeof(p_wine -> 'grapes') = 'array' then p_wine -> 'grapes' else '[]'::jsonb end
  ) as grape(value)
  where length(btrim(grape.value)) > 0;

  insert into public.wines (cellar_id, name, producer, vintage, country, region, grapes, custom_value, drink_from_year, drink_until_year)
  values (v_cellar_id, name_value, producer_value, vintage_value, country_value, region_value, grapes_value, custom_value, drink_from_value, drink_until_value)
  on conflict (cellar_id, name_key, producer_key, vintage_key) do nothing
  returning id into registered_wine_id;

  if registered_wine_id is null then
    select w.id into registered_wine_id
    from public.wines as w
    where w.cellar_id = v_cellar_id
      and w.name_key = lower(name_value)
      and w.producer_key = lower(producer_value)
      and w.vintage_key = coalesce(vintage_value, '');
  end if;

  if registered_wine_id is null then
    raise exception 'Could not resolve the wine record' using errcode = '23503';
  end if;

  with inserted_bottles as (
    insert into public.bottles (cellar_id, wine_id, shelf_id, row_number, column_number)
    select
      v_cellar_id,
      registered_wine_id,
      p_shelf_id,
      (position.value ->> 'row')::integer,
      (position.value ->> 'column')::integer
    from jsonb_array_elements(p_positions) as position(value)
    returning id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into registered_bottle_ids from inserted_bottles;

  return query select registered_wine_id, registered_bottle_ids;
end;
$$;

revoke all on function public.register_wine_bottles(uuid, uuid, jsonb, jsonb) from public, anonymous;
grant execute on function public.register_wine_bottles(uuid, uuid, jsonb, jsonb) to authenticated;

-- Keep the same wine ID, bottles, barcode associations and history.
create or replace function public.update_wine_details(p_cellar_id uuid, p_wine_id uuid, p_wine jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_name text;
  v_producer text;
  v_vintage text;
  v_country text;
  v_region text;
  v_custom text;
  v_grapes text[];
  v_drink_from smallint;
  v_drink_until smallint;
begin
  if v_user_id is null or not exists (
    select 1 from public.cellars c where c.id = p_cellar_id and c.owner_id = v_user_id
  ) then
    raise exception 'Cellar not found for this user' using errcode = '42501';
  end if;
  if jsonb_typeof(p_wine) is distinct from 'object' then
    raise exception 'Wine must be an object' using errcode = '22023';
  end if;

  v_name := nullif(btrim(p_wine ->> 'name'), '');
  v_producer := nullif(btrim(p_wine ->> 'producer'), '');
  v_vintage := nullif(btrim(p_wine ->> 'vintage'), '');
  v_country := nullif(btrim(p_wine ->> 'country'), '');
  v_region := nullif(btrim(p_wine ->> 'region'), '');
  v_custom := nullif(btrim(p_wine ->> 'custom_value'), '');
  v_drink_from := nullif(btrim(p_wine ->> 'drink_from_year'), '')::smallint;
  v_drink_until := nullif(btrim(p_wine ->> 'drink_until_year'), '')::smallint;
  if v_name is null or v_producer is null then
    raise exception 'Wine name and producer are required' using errcode = '23514';
  end if;
  if v_vintage is not null then
    if v_vintage !~ '^[0-9]{4}$' then
      raise exception 'Invalid wine vintage' using errcode = '23514';
    elsif v_vintage::integer < 1900 or v_vintage::integer > extract(year from current_date) then
      raise exception 'Invalid wine vintage' using errcode = '23514';
    end if;
  end if;
  select coalesce(array_agg(distinct btrim(item.value)), '{}'::text[]) into v_grapes
    from jsonb_array_elements_text(case when jsonb_typeof(p_wine -> 'grapes') = 'array' then p_wine -> 'grapes' else '[]'::jsonb end) item(value)
    where length(btrim(item.value)) > 0;

  perform 1 from public.wines w where w.id = p_wine_id and w.cellar_id = p_cellar_id for update;
  if not found then raise exception 'Wine not found in this cellar' using errcode = '23503'; end if;

  -- Shelf updates take an exclusive row lock. A share lock here ensures we
  -- validate against the rule that will be current when this transaction ends.
  perform s.id from public.shelves s
    where s.cellar_id = p_cellar_id and exists (
      select 1 from public.bottles b where b.cellar_id = p_cellar_id and b.wine_id = p_wine_id and b.shelf_id = s.id and b.status = 'active'
    ) order by s.id for share of s;

  if exists (
    select 1 from public.bottles b
    join public.shelves s on s.id = b.shelf_id and s.cellar_id = b.cellar_id
    where b.cellar_id = p_cellar_id and b.wine_id = p_wine_id and b.status = 'active' and s.organization = 'structured'
      and case when s.rule_criterion = 'grape' then
        not exists (select 1 from unnest(v_grapes) grape(value) where lower(btrim(grape.value)) = lower(btrim(s.rule_values[case s.rule_axis when 'row' then b.row_number else b.column_number end])))
      else
        coalesce(lower(btrim(case s.rule_criterion when 'country' then v_country when 'region' then v_region when 'vintage' then v_vintage when 'custom' then v_custom else null end))
          <> lower(btrim(s.rule_values[case s.rule_axis when 'row' then b.row_number else b.column_number end])), true)
      end
  ) then
    raise exception 'Wine edit would violate a shelf rule' using errcode = '23514';
  end if;

  update public.wines set name = v_name, producer = v_producer, vintage = v_vintage,
    country = v_country, region = v_region, grapes = v_grapes, custom_value = v_custom,
    drink_from_year = case when p_wine ? 'drink_from_year' then v_drink_from else drink_from_year end,
    drink_until_year = case when p_wine ? 'drink_until_year' then v_drink_until else drink_until_year end
    where id = p_wine_id and cellar_id = p_cellar_id;
end;
$$;

revoke all on function public.update_wine_details(uuid, uuid, jsonb) from public, anonymous;
grant execute on function public.update_wine_details(uuid, uuid, jsonb) to authenticated;

-- Check availability before saving a window from the client.
create function public.supports_drinking_window() returns boolean language sql stable security invoker set search_path = '' as $$ select true $$;
revoke all on function public.supports_drinking_window() from public, anonymous;
grant execute on function public.supports_drinking_window() to authenticated;
