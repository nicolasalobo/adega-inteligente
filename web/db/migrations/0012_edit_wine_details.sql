-- Coordinate bottle writes with edits to their wine's identifying fields.
create function public.lock_wine_for_bottle_write()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Authenticated users cannot UPDATE wines directly, so the trigger owner
  -- acquires this lock. Never lock another user's wine for a client request.
  perform 1 from public.wines w where w.id = new.wine_id and w.cellar_id = new.cellar_id
    and ((select auth.uid()) is null or exists (
      select 1 from public.cellars c where c.id = w.cellar_id and c.owner_id = (select auth.uid())
    )) for share;
  return new;
end;
$$;

revoke all on function public.lock_wine_for_bottle_write() from public, anonymous, authenticated;

create trigger bottles_lock_wine_before_validation
  before insert or update on public.bottles
  for each row execute function public.lock_wine_for_bottle_write();

-- Keep the same wine ID, bottles, barcode associations and history.
create function public.update_wine_details(p_cellar_id uuid, p_wine_id uuid, p_wine jsonb)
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
    country = v_country, region = v_region, grapes = v_grapes, custom_value = v_custom
    where id = p_wine_id and cellar_id = p_cellar_id;
end;
$$;

revoke all on function public.update_wine_details(uuid, uuid, jsonb) from public, anonymous;
grant execute on function public.update_wine_details(uuid, uuid, jsonb) to authenticated;
