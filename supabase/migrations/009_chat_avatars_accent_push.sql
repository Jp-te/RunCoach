-- Registro (idempotente) do que foi aplicado direto no Supabase: chat editável, fotos, cor por conta, push.

-- Cor do app por conta
alter table public.profiles add column if not exists accent text;
do $$ begin
  alter table public.profiles add constraint profiles_accent_check check (accent in ('lime','orange','ice'));
exception when duplicate_object then null; end $$;

-- Mensagens: editar/apagar
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_at timestamptz;

create or replace function public.messages_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.id is distinct from old.id or new.professor_id is distinct from old.professor_id
     or new.athlete_id is distinct from old.athlete_id or new.sender_id is distinct from old.sender_id
     or new.kind is distinct from old.kind or new.workout_id is distinct from old.workout_id
     or new.created_at is distinct from old.created_at then
    raise exception 'campos da mensagem não podem ser alterados';
  end if;
  if (new.body is distinct from old.body or new.deleted_at is distinct from old.deleted_at
      or new.edited_at is distinct from old.edited_at) and old.sender_id <> auth.uid() then
    raise exception 'só quem enviou pode editar ou apagar a mensagem';
  end if;
  if old.deleted_at is not null and (new.body is distinct from old.body or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'mensagem apagada não pode ser alterada';
  end if;
  if new.deleted_at is not null and old.deleted_at is null then new.body := '-'; end if;
  if new.body is distinct from old.body and new.deleted_at is null then new.edited_at := now(); end if;
  return new;
end $$;

drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before update on public.messages
  for each row execute function public.messages_guard();

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

-- Fotos de perfil (bucket privado)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars','avatars', false, 524288, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists avatars_write on storage.objects;
create policy avatars_write on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.athletes a where a.user_id::text = (storage.foldername(name))[1] and a.professor_id = auth.uid())
    or exists (select 1 from public.athletes a where a.user_id = auth.uid() and a.professor_id::text = (storage.foldername(name))[1])
  ));

-- Notificações push: a Edge Function send-push lê estas tabelas com service_role
grant select on public.athletes to service_role;
grant select, delete on public.push_subscriptions to service_role;

-- O gatilho messages_push (AFTER INSERT em messages -> notify_push_on_message() via pg_net)
-- NÃO está aqui de propósito: ele carrega o segredo do webhook. Recrie-o com o seu WEBHOOK_SECRET
-- (o mesmo configurado na função send-push) ao montar um projeto novo.
