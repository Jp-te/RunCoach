-- Aplicada em 2026-12-16 (auditoria). Fixa search_path, fecha funções internas da API e indexa FKs.
alter function public.set_updated_at() set search_path = public;
alter function public.protect_profile() set search_path = public;
alter function public.protect_athlete() set search_path = public;
alter function public.protect_message() set search_path = public;

revoke execute on function public.check_log_workout() from public, anon, authenticated;
revoke execute on function public.check_parent_owner() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
revoke execute on function public.seed_professor_defaults() from public, anon, authenticated;
revoke execute on function public.set_professor_from_athlete() from public, anon, authenticated;

create index if not exists athlete_notes_professor_fk on public.athlete_notes(professor_id);
create index if not exists athletes_category_fk on public.athletes(category_id);
create index if not exists group_members_professor_fk on public.group_members(professor_id);
create index if not exists messages_sender_fk on public.messages(sender_id);
create index if not exists messages_workout_fk on public.messages(workout_id);
create index if not exists results_modality_fk on public.results(modality_id);
create index if not exists sheet_items_modality_fk on public.sheet_items(modality_id);
create index if not exists sheet_items_professor_fk on public.sheet_items(professor_id);
create index if not exists taf_enrollments_professor_fk on public.taf_enrollments(professor_id);
create index if not exists taf_goals_athlete_fk on public.taf_goals(athlete_id);
create index if not exists taf_goals_professor_fk on public.taf_goals(professor_id);
create index if not exists taf_results_athlete_fk on public.taf_results(athlete_id);
create index if not exists taf_results_professor_fk on public.taf_results(professor_id);
create index if not exists taf_tests_professor_fk on public.taf_tests(professor_id);
create index if not exists workout_templates_modality_fk on public.workout_templates(modality_id);
create index if not exists workouts_modality_fk on public.workouts(modality_id);
create index if not exists workouts_sheet_fk on public.workouts(sheet_id);
