-- Free-text medication category chosen by the user (e.g. 당뇨약, 정신과약), used for grouping.
alter table public.medications
  add column if not exists category text check (category is null or char_length(category) between 1 and 30);
