-- Aplicada em 2026-12-24. A tabela admin_audit_log nasceu sem permissão de leitura para "authenticated".
-- Só SELECT (a regra RLS "audit_select_admin" continua limitando a leitura ao admin); escrita só pela função do banco.
grant select on public.admin_audit_log to authenticated;
revoke all on public.admin_audit_log from anon;
-- Troca da conta do dono para admin (executada em 2026-12-24, com aprovação):
-- update public.profiles set role = 'admin' where email = 'joaopaulosilvapereira2005@gmail.com';
