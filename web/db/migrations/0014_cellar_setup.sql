-- Existing cellars have already been used and must never be reset by onboarding.
alter table public.cellars add column setup_completed_at timestamptz default now();

-- Create the initial cellar and shelf together, including on simultaneous first visits.
create function public.open_cellar()
returns table (cellar_id uuid, cellar_name text, setup_pending boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_cellar public.cellars%rowtype;
begin
  if v_owner is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  insert into public.cellars(owner_id, name, setup_completed_at)
    values (v_owner, 'Minha adega', null)
    on conflict (owner_id) do nothing;
  select c.* into v_cellar from public.cellars c where c.owner_id = v_owner for update;
  if not exists (select 1 from public.shelves s where s.cellar_id = v_cellar.id) then
    insert into public.shelves(cellar_id, name, row_count, column_count, organization)
      values (v_cellar.id, 'Adega principal', 5, 10, 'free');
  end if;
  return query select v_cellar.id, v_cellar.name, v_cellar.setup_completed_at is null;
end;
$$;

-- A null configuration skips the guide. Applying a configuration is atomic and
-- only replaces the untouched starter shelf. Existing inventory is never deleted.
create function public.complete_cellar_setup(p_cellar_id uuid, p_config jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_cellar public.cellars%rowtype;
  v_shelf public.shelves%rowtype;
  item jsonb;
  idx integer := 0;
  v_name text;
  v_rows integer;
  v_columns integer;
  v_org text;
  v_criterion text;
  v_axis text;
  v_values text[];
begin
  select c.* into v_cellar from public.cellars c
    where c.id = p_cellar_id and c.owner_id = v_owner for update;
  if not found or v_owner is null then
    raise exception 'Cellar not found for this user' using errcode = '42501';
  end if;
  if v_cellar.setup_completed_at is not null then
    raise exception 'Cellar setup is already complete' using errcode = '23514';
  end if;
  if p_config is null then
    update public.cellars set setup_completed_at = now() where id = p_cellar_id;
    return;
  end if;
  if jsonb_typeof(p_config) is distinct from 'object'
    or jsonb_typeof(p_config -> 'shelves') is distinct from 'array'
    or coalesce(length(btrim(p_config ->> 'name')), 0) not between 1 and 120 then
    raise exception 'Invalid cellar setup' using errcode = '22023';
  end if;
  if jsonb_array_length(p_config -> 'shelves') not between 1 and 20 then
    raise exception 'Provide between 1 and 20 shelves' using errcode = '22023';
  end if;
  select s.* into v_shelf from public.shelves s where s.cellar_id = p_cellar_id for update;
  if not found or (select count(*) from public.shelves s where s.cellar_id = p_cellar_id) <> 1
    or v_shelf.name <> 'Adega principal' or v_shelf.row_count <> 5 or v_shelf.column_count <> 10
    or v_shelf.organization <> 'free'
    or exists (select 1 from public.wines w where w.cellar_id = p_cellar_id)
    or exists (select 1 from public.bottles b where b.cellar_id = p_cellar_id) then
    raise exception 'Cellar has changed; existing shelves and inventory cannot be replaced' using errcode = '23514';
  end if;
  for item in select value from jsonb_array_elements(p_config -> 'shelves') loop
    v_name := nullif(btrim(item ->> 'name'), '');
    v_rows := (item ->> 'rows')::integer;
    v_columns := (item ->> 'columns')::integer;
    v_org := item ->> 'organization';
    v_criterion := null;
    v_axis := null;
    v_values := null;
    if v_name is null or length(v_name) > 120 or v_rows is null or v_rows not between 1 and 20
      or v_columns is null or v_columns not between 1 and 20
      or v_org is null or v_org not in ('free', 'structured') then
      raise exception 'Invalid shelf configuration' using errcode = '22023';
    end if;
    if v_org = 'structured' then
      v_criterion := item -> 'rule' ->> 'criterion';
      v_axis := item -> 'rule' ->> 'axis';
      if v_criterion is null or v_criterion not in ('country','region','grape','vintage','custom')
        or v_axis is null or v_axis not in ('row','column')
        or jsonb_typeof(item -> 'rule' -> 'values') is distinct from 'array' then
        raise exception 'Invalid shelf rule' using errcode = '22023';
      end if;
      select array_agg(btrim(value) order by ordinality) into v_values
        from jsonb_array_elements_text(item -> 'rule' -> 'values') with ordinality;
    end if;
    if idx = 0 then
      update public.shelves set name = v_name, row_count = v_rows, column_count = v_columns,
        organization = v_org, rule_criterion = v_criterion, rule_axis = v_axis, rule_values = v_values
        where id = v_shelf.id;
    else
      insert into public.shelves(cellar_id, name, row_count, column_count, organization, rule_criterion, rule_axis, rule_values, created_at)
        values (p_cellar_id, v_name, v_rows, v_columns, v_org, v_criterion, v_axis, v_values, clock_timestamp());
    end if;
    idx := idx + 1;
  end loop;
  update public.cellars set name = btrim(p_config ->> 'name'), setup_completed_at = now() where id = p_cellar_id;
end;
$$;

revoke all on function public.open_cellar() from public, anonymous;
revoke all on function public.complete_cellar_setup(uuid, jsonb) from public, anonymous;
grant execute on function public.open_cellar() to authenticated;
grant execute on function public.complete_cellar_setup(uuid, jsonb) to authenticated;
