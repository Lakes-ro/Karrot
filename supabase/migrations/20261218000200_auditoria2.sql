-- Auditoria 2: limites contra abuso, integridade e menos escrita desnecessária.

-- Respostas órfãs somem junto com a pessoa removida.
delete from public.culto_answers a where not exists (select 1 from public.culto_participants p where p.id = a.participant_id);
alter table public.culto_answers drop constraint if exists culto_answers_participant_fk;
alter table public.culto_answers add constraint culto_answers_participant_fk
  foreign key (participant_id) references public.culto_participants(id) on delete cascade;

-- Entrada: no máximo 300 pessoas na sala e sem caracteres de controle no nome.
create or replace function public.culto_join(p_codigo text, p_token uuid, p_nome text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare nome text := left(trim(regexp_replace(coalesce(p_nome,''), '[[:cntrl:]]', '', 'g')), 24);
begin
  if length(nome) = 0 then return; end if;
  if not exists(select 1 from culto_sessions where slug=p_codigo) then return; end if;
  if not exists(select 1 from culto_participants where token=p_token)
     and (select count(*) from culto_participants where session_code=p_codigo) >= 300 then return; end if;
  delete from culto_removed where token=p_token;
  insert into culto_participants(token,session_code,display_name) values(p_token,p_codigo,nome)
  on conflict(token) do nothing;
end $$;

-- Resposta: só alternativas 0 a 3.
create or replace function public.award_quiz_answer(p_codigo text, p_token uuid, p_bloco integer, p_opcao integer)
returns void language plpgsql security definer set search_path to 'public' as $$
declare s culto_sessions; uid uuid; t numeric; g int := 0;
begin
  if p_opcao is null or p_opcao not between 0 and 3 then return; end if;
  select * into s from culto_sessions where slug=p_codigo for share;
  if s.phase is distinct from 4 or s.block<>p_bloco then return; end if;
  select id into uid from culto_participants where token=p_token and session_code=p_codigo;
  t := extract(epoch from clock_timestamp()-s.phase_started_at);
  if uid is null or t>s.phase_duration_sec+1 then return; end if;
  if p_opcao=(s.deck_json->'blocos'->p_bloco->>'correta')::int then
    g := 1000+round(500*greatest(0,1-t/s.phase_duration_sec)); end if;
  insert into culto_answers values(uid,p_bloco,p_opcao,g>0,g) on conflict do nothing;
end $$;

-- Senha: bloqueio de 1 minuto (antes 5) após 5 erros, o que continua inviabilizando tentativa em massa
-- e deixa de travar o painel por muito tempo se alguém errar de propósito. Sem escrita quando já está zerado.
create or replace function public.culto_login(p_pin text)
returns text language plpgsql security definer set search_path to 'public','extensions' as $$
declare c culto_config;
begin
  select * into c from culto_config where id=1 for update;
  if not found then return 'sem_pin'; end if;
  if c.locked_until>now() then return 'bloqueado'; end if;
  if crypt(p_pin,c.pin_hash)=c.pin_hash then
    if c.failures<>0 then update culto_config set failures=0 where id=1; end if;
    return 'ok'; end if;
  update culto_config set failures=(failures+1)%5, locked_until=case when failures>=4 then now()+interval '1 min' end where id=1;
  return 'erro';
end $$;

create or replace function public.culto_admin(p_pin text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare st text;
begin
  st := culto_login(p_pin);
  if st = 'bloqueado' then return '{"erro":"Muitas tentativas. Aguarde 1 minuto."}'; end if;
  if st <> 'ok' then return '{"erro":"PIN incorreto"}'; end if;
  if p_action not in ('check','fase','bloco','tema','encerrar','remover','nova_rodada','lista') then
    return '{"erro":"Ação inválida"}'; end if;
  if p_action='lista' then
    return jsonb_build_object('lista',(select coalesce(jsonb_agg(x),'[]') from
      (select id,display_name nome,score pontos from culto_participants where session_code='secao-unica' order by created_at desc limit 300) x));
  end if;
  return culto_host(p_action, p_data);
end $$;

revoke all on function public.culto_login(text) from public, anon, authenticated;
grant execute on function public.culto_join(text,uuid,text), public.award_quiz_answer(text,uuid,integer,integer) to anon, authenticated;
grant execute on function public.culto_admin(text,text,jsonb) to anon;
