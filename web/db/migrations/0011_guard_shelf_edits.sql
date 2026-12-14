-- Coordinate shelf edits with bottle writes. The shared row lock is held until
-- the bottle transaction ends; a concurrent UPDATE of the shelf must wait.
create function public.lock_shelf_for_bottle_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.shelves
   where id = new.shelf_id and cellar_id = new.cellar_id
   for share;
  return new;
end;
$$;

-- Trigger names run alphabetically, so the lock is acquired before the
-- existing bottles_validate_position_before_write trigger reads the shelf.
create trigger bottles_lock_shelf_before_validation
  before insert or update on public.bottles
  for each row execute function public.lock_shelf_for_bottle_write();

-- Existing bottles must remain inside the grid and satisfy the new rule.
-- Only active bottles matter: removed bottles are retained for history.
create function public.validate_shelf_edit_bottles()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.bottles b
    left join public.wines w on w.id = b.wine_id and w.cellar_id = b.cellar_id
    where b.shelf_id = new.id and b.cellar_id = new.cellar_id and b.status = 'active'
      and (
        b.row_number > new.row_count or b.column_number > new.column_count
        or (new.organization = 'structured' and (
          w.id is null or
          case when new.rule_criterion = 'grape' then
            not exists (
              select 1 from unnest(w.grapes) as grape(value)
              where lower(btrim(grape.value)) = lower(btrim(new.rule_values[
                case new.rule_axis when 'row' then b.row_number else b.column_number end
              ]))
            )
          else
            coalesce(lower(btrim(case new.rule_criterion
              when 'country' then w.country
              when 'region' then w.region
              when 'vintage' then w.vintage
              when 'custom' then w.custom_value
              else null
            end)) <> lower(btrim(new.rule_values[
              case new.rule_axis when 'row' then b.row_number else b.column_number end
            ])), true)
          end
        ))
      )
  ) then
    raise exception 'Shelf edit would leave an active bottle outside the grid or incompatible with its rule'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger shelves_validate_existing_bottles_before_update
  before update of row_count, column_count, organization, rule_criterion, rule_axis, rule_values on public.shelves
  for each row execute function public.validate_shelf_edit_bottles();
