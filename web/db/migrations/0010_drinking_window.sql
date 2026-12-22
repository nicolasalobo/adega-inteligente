alter table public.wines
  add column drink_from_year smallint,
  add column drink_until_year smallint,
  add constraint wines_drinking_window_years_check check (
    (drink_from_year is null or drink_from_year between 1900 and 9999)
    and (drink_until_year is null or drink_until_year between 1900 and 9999)
    and (drink_from_year is null or drink_until_year is null or drink_from_year <= drink_until_year)
  );
