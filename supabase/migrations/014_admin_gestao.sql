-- ETAPA 3 da área admin: ESCRITAS do administrador. Aplicada em 2026-12-24 (migração "admin_gestao_etapa3").
-- Tudo passa por funções do banco que (1) exigem is_admin(), (2) gravam na auditoria, (3) rodam numa única transação.
-- Nenhuma chave administrativa vai para o frontend; o admin continua sem permissão de escrita direta nas tabelas.

-- 0) O gatilho que protege o vínculo do atleta passa a liberar o admin (só ele; professor continua barrado).
create or replace function public.protect_athlete()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.user_id is distinct from old.user_id
       or new.professor_id is distinct from old.professor_id then
      raise exception 'Não é permitido alterar o vínculo da conta ou do professor.';
    end if;
    if old.user_id is not null and new.email is distinct from old.email then
      raise exception 'O e-mail de um atleta que já ativou a conta não pode ser alterado.';
    end if;
  end if;
  return new;
end $$;

-- 1) Situação das contas (último acesso, bloqueio). auth.users não é legível pelo app; só o admin, por esta função.
create or replace function public.admin_user_status()
returns table (user_id uuid, last_sign_in_at timestamptz, blocked boolean, confirmed boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  return query
    select u.id, u.last_sign_in_at, (u.banned_until is not null and u.banned_until > now()), (u.email_confirmed_at is not null)
    from auth.users u;
end $$;

-- 2) Trocar o professor de um aluno.
--    Vão para o novo professor: o cadastro, treinos, registros, resultados, mensagens, eventos do calendário,
--    anotações e planos DESTE aluno. O histórico continua do aluno.
--    Ficam como estão: planilhas-modelo do professor antigo (não são do aluno), dados de TAF (presos às provas do
--    professor antigo) e a categoria (é por professor, então é limpa). Participações em grupos do professor antigo são removidas.
create or replace function public.admin_transfer_athlete(p_athlete_id uuid, p_new_professor uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_old uuid; v_name text; n_w int; n_l int; n_r int; n_m int; n_c int; n_n int; n_p int; n_g int;
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  select professor_id, full_name into v_old, v_name from public.athletes where id = p_athlete_id;
  if v_old is null then raise exception 'Aluno não encontrado.'; end if;
  if not exists (select 1 from public.profiles where id = p_new_professor and role = 'professor') then
    raise exception 'O novo responsável precisa ser um professor.';
  end if;
  if v_old = p_new_professor then raise exception 'Este aluno já é deste professor.'; end if;

  update public.athletes set professor_id = p_new_professor, category_id = null where id = p_athlete_id;
  update public.workouts        set professor_id = p_new_professor where athlete_id = p_athlete_id; get diagnostics n_w = row_count;
  update public.workout_logs    set professor_id = p_new_professor where athlete_id = p_athlete_id; get diagnostics n_l = row_count;
  update public.results         set professor_id = p_new_professor where athlete_id = p_athlete_id; get diagnostics n_r = row_count;
  update public.messages        set professor_id = p_new_professor where athlete_id = p_athlete_id; get diagnostics n_m = row_count;
  update public.calendar_events set professor_id = p_new_professor where athlete_id = p_athlete_id; get diagnostics n_c = row_count;
  update public.athlete_notes   set professor_id = p_new_professor where athlete_id = p_athlete_id; get diagnostics n_n = row_count;
  update public.training_plans  set professor_id = p_new_professor where athlete_id = p_athlete_id; get diagnostics n_p = row_count;
  delete from public.group_members where athlete_id = p_athlete_id;                                  get diagnostics n_g = row_count;

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'transferir_aluno', 'athlete', p_athlete_id,
          jsonb_build_object('aluno', v_name, 'de', v_old, 'para', p_new_professor,
            'treinos', n_w, 'registros', n_l, 'resultados', n_r, 'mensagens', n_m, 'eventos', n_c, 'anotacoes', n_n, 'planos', n_p, 'grupos_removidos', n_g));
  return jsonb_build_object('treinos', n_w, 'registros', n_l, 'resultados', n_r, 'mensagens', n_m, 'eventos', n_c, 'anotacoes', n_n, 'planos', n_p, 'grupos_removidos', n_g);
end $$;

-- 3) Autorizar um novo professor: coloca o e-mail na lista; a pessoa cria a própria senha no cadastro do app.
create or replace function public.admin_add_professor(p_email text)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email));
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido.'; end if;
  if exists (select 1 from public.profiles where email = v_email) then raise exception 'Já existe uma conta com este e-mail.'; end if;
  insert into public.professor_allowlist (email) values (v_email) on conflict do nothing;
  insert into public.admin_audit_log (admin_id, action, target_type, details)
  values (auth.uid(), 'adicionar_professor', 'professor', jsonb_build_object('email', v_email));
end $$;

-- 4) Cadastrar um aluno para um professor (o aluno cria a conta com este e-mail).
create or replace function public.admin_add_athlete(p_professor uuid, p_name text, p_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email)); v_id uuid;
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  if not exists (select 1 from public.profiles where id = p_professor and role = 'professor') then
    raise exception 'Escolha um professor válido.';
  end if;
  if char_length(trim(p_name)) < 2 then raise exception 'Informe o nome do aluno.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido.'; end if;
  if exists (select 1 from public.profiles where email = v_email)
     or exists (select 1 from public.athletes where email = v_email)
     or exists (select 1 from public.professor_allowlist where email = v_email) then
    raise exception 'Este e-mail já está em uso.';
  end if;
  insert into public.athletes (professor_id, full_name, email) values (p_professor, trim(p_name), v_email) returning id into v_id;
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'adicionar_aluno', 'athlete', v_id, jsonb_build_object('aluno', trim(p_name), 'email', v_email, 'professor', p_professor));
  return v_id;
end $$;

-- 5) Desativar / reativar aluno (o app já mostra "acesso pausado" para aluno inativo).
create or replace function public.admin_set_athlete_status(p_athlete_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  if p_status not in ('ativo', 'inativo') then raise exception 'Situação inválida.'; end if;
  update public.athletes set status = p_status where id = p_athlete_id returning full_name into v_name;
  if v_name is null then raise exception 'Aluno não encontrado.'; end if;
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), case when p_status = 'ativo' then 'reativar_aluno' else 'desativar_aluno' end, 'athlete', p_athlete_id, jsonb_build_object('aluno', v_name));
end $$;

-- 6) Bloquear / liberar o login de um professor. Os alunos dele continuam (sem acompanhamento até você trocar o professor).
--    Quem já estiver logado pode continuar por até cerca de 1 hora, até o acesso renovar.
create or replace function public.admin_set_professor_blocked(p_professor uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  select email into v_email from public.profiles where id = p_professor and role = 'professor';
  if v_email is null then raise exception 'Professor não encontrado.'; end if;
  update auth.users set banned_until = case when p_blocked then 'infinity'::timestamptz else null end where id = p_professor;
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), case when p_blocked then 'bloquear_professor' else 'liberar_professor' end, 'professor', p_professor, jsonb_build_object('email', v_email));
end $$;

-- 7) Exclusão definitiva de aluno: exige digitar o nome exato (conferido aqui no servidor) e apaga todo o histórico dele.
create or replace function public.admin_delete_athlete(p_athlete_id uuid, p_confirm_name text)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_name text; v_email text;
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  select user_id, full_name, email into v_user, v_name, v_email from public.athletes where id = p_athlete_id;
  if v_name is null then raise exception 'Aluno não encontrado.'; end if;
  if lower(trim(p_confirm_name)) <> lower(trim(v_name)) then raise exception 'O nome digitado não confere.'; end if;
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'excluir_aluno', 'athlete', p_athlete_id, jsonb_build_object('aluno', v_name, 'email', v_email));
  delete from public.athletes where id = p_athlete_id;
  if v_user is not null
     and not exists (select 1 from public.profiles where id = v_user and role in ('professor', 'admin'))
     and not exists (select 1 from public.athletes where user_id = v_user) then
    delete from auth.users where id = v_user;
  end if;
end $$;

-- Permissões: só usuário logado chama (e cada função confere is_admin()); anônimo não.
do $$
declare f text;
begin
  foreach f in array array[
    'admin_user_status()', 'admin_transfer_athlete(uuid,uuid)', 'admin_add_professor(text)', 'admin_add_athlete(uuid,text,text)',
    'admin_set_athlete_status(uuid,text)', 'admin_set_professor_blocked(uuid,boolean)', 'admin_delete_athlete(uuid,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
