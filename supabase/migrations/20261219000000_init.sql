-- today-body: initial schema (spec §5). Every table is row-level secured to its owner.

create extension if not exists pgcrypto;

-- updated_at helper
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  height_cm numeric(5,1) check (height_cm is null or height_cm between 50 and 250),
  treatment_start_date date,
  start_weight_kg numeric(5,1) check (start_weight_kg is null or start_weight_kg between 20 and 300),
  fasting_glucose_min int check (fasting_glucose_min is null or fasting_glucose_min between 20 and 600),
  fasting_glucose_max int check (fasting_glucose_max is null or fasting_glucose_max between 20 and 600),
  timezone text not null default 'Asia/Seoul',
  -- default clock time per schedule slot; null = app defaults (08:00 / 12:30 / 19:00 / 23:00)
  slot_times jsonb,
  -- user-added symptom labels (in addition to the built-in codes)
  custom_symptoms text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------- medications
create table public.medications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  kind text not null check (kind in ('oral','injection','other')),
  dose_text text,
  schedule jsonb not null,
  prescriber text,
  refill_interval_days int check (refill_interval_days is null or refill_interval_days > 0),
  next_refill_date date,
  is_active boolean not null default true,
  is_glp1 boolean not null default false,
  notes text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.dose_phases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  medication_id uuid not null references public.medications on delete cascade,
  dose_mg numeric(4,1) not null check (dose_mg > 0),
  started_on date not null,
  ended_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_on is null or ended_on >= started_on)
);

create table public.medication_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  medication_id uuid not null references public.medications on delete cascade,
  scheduled_for timestamptz,
  taken_at timestamptz,
  status text not null check (status in ('taken','skipped','late')),
  dose_mg numeric(4,1),
  injection_site text check (injection_site in
    ('abdomen_left','abdomen_right','thigh_left','thigh_right','arm_left','arm_right')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- one log per scheduled dose
  unique (user_id, medication_id, scheduled_for)
);

-- ------------------------------------------------------------ measurements
create table public.weight_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  measured_at timestamptz not null,
  weight_kg numeric(5,1) not null check (weight_kg between 20 and 300),
  body_fat_pct numeric(4,1) check (body_fat_pct is null or body_fat_pct between 1 and 80),
  muscle_pct numeric(4,1) check (muscle_pct is null or muscle_pct between 1 and 90),
  water_pct numeric(4,1) check (water_pct is null or water_pct between 1 and 90),
  bone_kg numeric(3,1) check (bone_kg is null or bone_kg between 0 and 20),
  condition text not null default 'morning_fasting'
    check (condition in ('morning_fasting','after_meal','evening','other')),
  source text not null default 'manual' check (source in ('manual','csv')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.symptom_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  occurred_at timestamptz not null,
  symptom text not null,
  severity int not null check (severity between 1 and 3),
  duration_text text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.glucose_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  measured_at timestamptz not null,
  mg_dl int not null check (mg_dl between 20 and 600),
  context text not null check (context in
    ('fasting','before_meal','after_meal_2h','bedtime','symptom','other')),
  linked_symptom_id uuid references public.symptom_entries on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.hba1c_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  measured_on date not null,
  value_pct numeric(3,1) not null check (value_pct between 3 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ journal
create table public.daily_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  journal_date date not null,
  appetite int check (appetite between 1 and 5),
  energy int check (energy between 1 and 5),
  mood int check (mood between 1 and 5),
  note text,
  discuss_at_visit boolean not null default false, -- "진료 때 말하기" (report §9-8)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, journal_date)
);

-- ------------------------------------------------------------------- visits
create table public.doctor_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  question text not null,
  answer text,
  answered_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  visit_date date not null,
  hospital text,
  summary text,
  prescription_changes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------- indexes, triggers, RLS
create index on public.medications (user_id);
create index on public.dose_phases (user_id, medication_id, started_on);
create index on public.medication_logs (user_id, scheduled_for);
create index on public.weight_entries (user_id, measured_at);
create index on public.glucose_entries (user_id, measured_at);
create index on public.hba1c_entries (user_id, measured_on);
create index on public.symptom_entries (user_id, occurred_at);
create index on public.doctor_questions (user_id);
create index on public.visits (user_id, visit_date);

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles','medications','dose_phases','medication_logs','weight_entries',
    'glucose_entries','hba1c_entries','symptom_entries','daily_journal',
    'doctor_questions','visits'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- child rows must point at the caller's own medication
create or replace function public.owns_medication(med uuid) returns boolean
language sql stable security invoker as $$
  select exists (select 1 from public.medications m where m.id = med and m.user_id = (select auth.uid()))
$$;

create policy "own medication" on public.dose_phases as restrictive for all to authenticated
  using (true) with check (public.owns_medication(medication_id));
create policy "own medication" on public.medication_logs as restrictive for all to authenticated
  using (true) with check (public.owns_medication(medication_id));

-- live sync between devices (spec §2-4): stream changes over Supabase Realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.profiles, public.medications, public.dose_phases, public.medication_logs,
      public.weight_entries, public.glucose_entries, public.hba1c_entries,
      public.symptom_entries, public.daily_journal, public.doctor_questions, public.visits;
  end if;
end $$;
