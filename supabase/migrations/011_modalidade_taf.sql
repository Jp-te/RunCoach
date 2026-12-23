-- Modalidade "TAF (teste de aptidão física)": novo tipo 'taf', criada para os professores atuais e para os novos.
-- Só nome e tipo; nenhum índice oficial é cadastrado.
alter table public.modalities drop constraint if exists modalities_kind_check;
alter table public.modalities add constraint modalities_kind_check
  check (kind in ('velocidade', 'meio-fundo', 'fundo', 'rua', 'geral', 'taf', 'outra'));

create or replace function public.seed_professor_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'professor' then
    insert into public.modalities (professor_id, name, distance_m, kind) values
      (new.id, '100 metros', 100, 'velocidade'),
      (new.id, '200 metros', 200, 'velocidade'),
      (new.id, '400 metros', 400, 'velocidade'),
      (new.id, '800 metros', 800, 'meio-fundo'),
      (new.id, '1.500 metros', 1500, 'meio-fundo'),
      (new.id, '3.000 metros', 3000, 'fundo'),
      (new.id, '5.000 metros', 5000, 'fundo'),
      (new.id, '10.000 metros', 10000, 'fundo'),
      (new.id, 'Corrida de rua', null, 'rua'),
      (new.id, 'Corrida de longa distância', null, 'rua'),
      (new.id, 'Preparação física geral', null, 'geral'),
      (new.id, 'TAF (teste de aptidão física)', null, 'taf')
    on conflict do nothing;
  end if;
  return new;
end $$;

insert into public.modalities (professor_id, name, distance_m, kind)
select id, 'TAF (teste de aptidão física)', null, 'taf' from public.profiles where role = 'professor'
on conflict do nothing;
