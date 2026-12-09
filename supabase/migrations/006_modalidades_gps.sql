-- =====================================================================
-- RunCoach — 006: várias modalidades (corrida, caminhada, bicicleta, natação…)
--               e atividades gravadas por GPS (percurso + parciais).
-- Rode DEPOIS de 001–005, ANTES de publicar a versão nova do app. Idempotente.
-- =====================================================================

-- 1) Modalidade/esporte em treinos, planilhas, modelos e registros
do $$
declare t text;
begin
  foreach t in array array['workouts', 'sheet_items', 'workout_templates', 'workout_logs'] loop
    execute format('alter table public.%I add column if not exists sport text not null default ''corrida''', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_sport_check');
    execute format($f$alter table public.%I add constraint %I check (sport in
      ('corrida','caminhada','ciclismo','trilha','natacao','esteira','remo','eliptico','forca','ioga','outro'))$f$,
      t, t || '_sport_check');
  end loop;
end $$;

-- 2) Atividade gravada por GPS: percurso e parciais (JSON compacto, limitado a ~300 KB)
alter table public.workout_logs add column if not exists source text not null default 'manual';
alter table public.workout_logs drop constraint if exists workout_logs_source_check;
alter table public.workout_logs add constraint workout_logs_source_check check (source in ('manual', 'gps'));
alter table public.workout_logs add column if not exists track jsonb;
alter table public.workout_logs drop constraint if exists workout_logs_track_size;
alter table public.workout_logs add constraint workout_logs_track_size check (track is null or pg_column_size(track) < 300000);
alter table public.workout_logs add column if not exists elevation_gain_m numeric check (elevation_gain_m is null or elevation_gain_m >= 0);

-- 3) assign_sheet e copy_week passam a levar a modalidade
create or replace function public.assign_sheet(p_sheet_id uuid, p_athlete_ids uuid[], p_start_date date)
returns integer language plpgsql security invoker set search_path = public as $$
declare
  v_sheet public.sheets%rowtype;
  v_athlete uuid;
  v_count integer := 0;
  v_n integer;
begin
  select * into v_sheet from public.sheets where id = p_sheet_id and professor_id = auth.uid();
  if not found then
    raise exception 'Planilha não encontrada.';
  end if;

  foreach v_athlete in array p_athlete_ids loop
    if not exists (select 1 from public.athletes where id = v_athlete and professor_id = auth.uid()) then
      raise exception 'Atleta inválido na lista.';
    end if;

    insert into public.workouts (professor_id, athlete_id, sheet_id, scheduled_date, name, modality_id, sport,
                                 workout_type, distance_m, planned_time_s, planned_pace_s, intensity,
                                 sets, reps, rest, warmup, main_part, cooldown, notes)
    select auth.uid(), v_athlete, v_sheet.id, p_start_date + i.day_offset, i.name, i.modality_id, i.sport,
           i.workout_type, i.distance_m, i.planned_time_s, i.planned_pace_s, i.intensity,
           i.sets, i.reps, i.rest, i.warmup, i.main_part, i.cooldown, i.notes
      from public.sheet_items i
     where i.sheet_id = v_sheet.id;
    get diagnostics v_n = row_count;
    v_count := v_count + v_n;

    insert into public.messages (professor_id, athlete_id, sender_id, kind, body)
    values (auth.uid(), v_athlete, auth.uid(), 'notificacao',
            'Nova planilha: "' || v_sheet.name || '" a partir de ' || to_char(p_start_date, 'DD/MM/YYYY') || '.');
  end loop;

  return v_count;
end $$;

create or replace function public.copy_week(p_athlete_id uuid, p_from_start date, p_to_start date)
returns integer language plpgsql security invoker set search_path = public as $$
declare v_n integer;
begin
  if not exists (select 1 from public.athletes where id = p_athlete_id and professor_id = auth.uid()) then
    raise exception 'Atleta inválido.';
  end if;

  insert into public.workouts (professor_id, athlete_id, sheet_id, scheduled_date, name, modality_id, sport,
                               workout_type, distance_m, planned_time_s, planned_pace_s, intensity,
                               sets, reps, rest, warmup, main_part, cooldown, notes)
  select professor_id, athlete_id, sheet_id, scheduled_date + (p_to_start - p_from_start), name, modality_id, sport,
         workout_type, distance_m, planned_time_s, planned_pace_s, intensity,
         sets, reps, rest, warmup, main_part, cooldown, notes
    from public.workouts
   where athlete_id = p_athlete_id
     and professor_id = auth.uid()
     and scheduled_date between p_from_start and p_from_start + 6;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.assign_sheet(uuid, uuid[], date) from public, anon;
revoke all on function public.copy_week(uuid, date, date) from public, anon;
grant execute on function public.assign_sheet(uuid, uuid[], date) to authenticated;
grant execute on function public.copy_week(uuid, date, date) to authenticated;
