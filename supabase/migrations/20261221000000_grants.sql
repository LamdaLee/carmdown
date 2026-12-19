-- Explicit API grants, so the app does not depend on default privileges
-- (self-hosted Postgres or projects that no longer auto-grant new tables).
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on
  public.profiles, public.medications, public.dose_phases, public.medication_logs,
  public.weight_entries, public.symptom_entries, public.glucose_entries,
  public.hba1c_entries, public.daily_journal, public.doctor_questions, public.visits,
  public.push_subscriptions
to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- notification_log is for the server (service role) only.
revoke all on public.notification_log from anon, authenticated;
