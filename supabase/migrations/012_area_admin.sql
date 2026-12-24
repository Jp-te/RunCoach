-- ETAPA 1 da área de administrador. Aplicada em 2026-12-24 (migração "area_admin_etapa1").
-- Princípios: 'admin' é um papel próprio (conta só de administração);
-- ninguém vira admin pela API; o admin só LÊ nesta etapa (escritas virão pela Edge Function, na etapa 3);
-- chat só é lido por função que grava na auditoria.

-- 1) Papel 'admin' (conta exclusiva de administração; não é professor nem atleta).
--    Só é atribuído direto no banco (o gatilho protect_profile já impede qualquer troca de papel pela API).
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('professor', 'atleta', 'admin'));

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 2) Auditoria: só o admin lê; ninguém altera ou apaga pela API (sem políticas de escrita).
create table if not exists public.admin_audit_log (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null references public.profiles(id),
  action      text not null,
  target_type text,
  target_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
alter table public.admin_audit_log enable row level security;
create policy "audit_select_admin" on public.admin_audit_log
  for select to authenticated using ((select public.is_admin()));

create or replace function public.log_admin_action(p_action text, p_target_type text default null, p_target_id uuid default null, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'));
end $$;
revoke all on function public.log_admin_action(text, text, uuid, jsonb) from public, anon;
grant execute on function public.log_admin_action(text, text, uuid, jsonb) to authenticated;

-- 3) Leitura total (somente SELECT) para o admin, em política separada por tabela.
--    As políticas existentes não são alteradas (políticas permissivas se somam).
--    Fora desta lista de propósito: messages (ver função abaixo) e push_subscriptions (chaves de notificação).
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','athletes','athlete_groups','athlete_notes','group_members','calendar_events','categories',
    'modalities','results','sheets','sheet_items','taf_enrollments','taf_exams','taf_goals','taf_results',
    'taf_tests','training_plans','workout_logs','workout_templates','workouts','professor_allowlist'
  ] loop
    execute format('create policy "admin_select" on public.%I for select to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;

-- 4) Chat: o admin lê a conversa de um aluno SÓ por esta função, que registra cada abertura.
create or replace function public.admin_read_conversation(p_athlete_id uuid)
returns setof public.messages language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  insert into public.admin_audit_log (admin_id, action, target_type, target_id)
  values (auth.uid(), 'ler_conversa', 'athlete', p_athlete_id);
  return query select * from public.messages where athlete_id = p_athlete_id order by created_at;
end $$;
revoke all on function public.admin_read_conversation(uuid) from public, anon;
grant execute on function public.admin_read_conversation(uuid) to authenticated;

-- 5) A troca da sua conta para admin NÃO está aqui: será feita junto com o painel (etapa 2), para você não ficar
--    sem tela. Seus 2 atletas, 2 fichas e 11 mensagens ficam como estão (sem professor ativo) até você
--    escolher um professor na etapa 3.
--    Quando chegar a hora (executado por mim, com sua aprovação):
--      update public.profiles set role = 'admin' where email = 'joaopaulosilvapereira2005@gmail.com';
