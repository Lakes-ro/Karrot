-- Gestão de participantes e reinício de sessão. Rode depois das migrations anteriores.
alter table culto_sessions add column if not exists epoch int not null default 1;

create table if not exists culto_removed(token uuid primary key, removed_at timestamptz not null default now());
alter table culto_removed enable row level security;
revoke all on culto_removed from anon, authenticated;

-- Nomes e pontos só saem pelas funções (a lista completa só vai ao apresentador)
revoke all on culto_participants from anon, authenticated;
drop policy if exists ler on culto_participants;

-- Entrar e responder não acordam todos os celulares (evita tempestade de consultas na sala cheia)
create or replace function culto_join(p_codigo text,p_token uuid,p_nome text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if coalesce(length(trim(p_nome)),0)=0 then return; end if;
  if not exists(select 1 from culto_sessions where slug=p_codigo) then return; end if;
  delete from culto_removed where token=p_token; -- reentrada manual liberada
  insert into culto_participants(token,session_code,display_name) values(p_token,p_codigo,left(trim(p_nome),24))
  on conflict(token) do nothing;
end $$;

create or replace function award_quiz_answer(p_codigo text,p_token uuid,p_bloco int,p_opcao int) returns void
language plpgsql security definer set search_path=public as $$
declare s culto_sessions; uid uuid; t numeric; g int := 0;
begin
  select * into s from culto_sessions where slug=p_codigo for share;
  if s.phase is distinct from 4 or s.block<>p_bloco then return; end if;
  select id into uid from culto_participants where token=p_token and session_code=p_codigo;
  t := extract(epoch from clock_timestamp()-s.phase_started_at);
  if uid is null or t>s.phase_duration_sec+1 then return; end if;
  if p_opcao=(s.deck_json->'blocos'->p_bloco->>'correta')::int then
    g := 1000+round(500*greatest(0,1-t/s.phase_duration_sec)); end if;
  insert into culto_answers values(uid,p_bloco,p_opcao,g>0,g) on conflict do nothing;
end $$;

create or replace function culto_state(p_codigo text,p_token uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s culto_sessions; b jsonb; r jsonb;
begin
  select * into s from culto_sessions where slug=p_codigo;
  if not found then return null; end if;
  b := coalesce(s.deck_json->'blocos'->s.block,'{}');
  r := jsonb_build_object('fase',s.phase,'bloco',s.block,'total',jsonb_array_length(s.deck_json->'blocos'),
    'titulo',s.title,'quebraGelo',s.deck_json->>'quebraGelo','duracao',s.phase_duration_sec,'epoca',s.epoch,
    'removido',exists(select 1 from culto_removed where token=p_token),
    'inicio',extract(epoch from s.phase_started_at)*1000,'agora',extract(epoch from clock_timestamp())*1000,
    'jogadores',(select count(*) from culto_participants where session_code=p_codigo),
    'respostas',(select count(*) from culto_answers a join culto_participants p on p.id=a.participant_id where p.session_code=p_codigo and a.block=s.block),
    'top',(select coalesce(jsonb_agg(x),'[]') from (select display_name nome,score pontos from culto_participants where session_code=p_codigo order by score desc,created_at limit 5) x),
    'eu',(select to_jsonb(x) from (select p.display_name nome,p.score pontos,a.choice opcao,case when s.phase>=5 then a.points_awarded end ganho,
        (select count(*)+1 from culto_participants o where o.session_code=p_codigo and (o.score>p.score or (o.score=p.score and o.created_at<p.created_at))) posicao
      from culto_participants p left join culto_answers a on a.participant_id=p.id and a.block=s.block
      where p.token=p_token and p.session_code=p_codigo) x));
  if s.phase<=2 then r := r||jsonb_build_object('recentes',(select coalesce(jsonb_agg(display_name),'[]')
    from (select display_name from culto_participants where session_code=p_codigo order by created_at desc limit 14) x)); end if;
  if s.phase=3 then r := r||jsonb_build_object('leitura',b->>'leitura'); end if;
  if s.phase between 4 and 5 then r := r||jsonb_build_object('pergunta',b->>'pergunta','alternativas',b->'alternativas'); end if;
  if s.phase=5 then r := r||jsonb_build_object('correta',b->'correta','reflexao',b->>'reflexao',
    'dist',(select jsonb_agg((select count(*) from culto_answers a join culto_participants p on p.id=a.participant_id
      where p.session_code=p_codigo and a.block=s.block and a.choice=i) order by i) from generate_series(0,3) i)); end if;
  if s.phase=7 then r := r||jsonb_build_object('tarefa',s.deck_json->>'tarefa'); end if;
  return r;
end $$;

create or replace function culto_host(p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public as $$
declare s culto_sessions; f int; blk int; tk uuid;
begin
  select * into s from culto_sessions where slug='secao-unica' for update;
  if p_action='check' then return '{}'; end if;

  -- remover um participante não mexe em fase nem cronômetro
  if p_action='remover' then
    delete from culto_participants where id=(p_data->>'id')::uuid and session_code='secao-unica' returning token into tk;
    if tk is not null then
      insert into culto_removed(token) values(tk) on conflict do nothing;
      update culto_sessions set rev=rev+1 where slug='secao-unica';
    end if;
    return '{}';
  end if;

  f := s.phase; blk := s.block;
  if p_action='fase' then f := greatest(1,least(7,(p_data->>'fase')::int));
  elsif p_action='bloco' then
    blk := greatest(0,least(jsonb_array_length(s.deck_json->'blocos')-1,blk+(p_data->>'passo')::int)); f := 3;
  elsif p_action='tema' then
    if jsonb_typeof(p_data->'tema'->'blocos') is distinct from 'array' or jsonb_array_length(p_data->'tema'->'blocos')=0
      then return '{"erro":"O tema precisa de blocos"}'; end if;
    if coalesce((p_data->>'limpar')::boolean,false) then
      delete from culto_participants where session_code='secao-unica';
      delete from culto_removed where true;
      s.epoch := s.epoch+1;
    end if;
    update culto_participants set score=case when (p_data->>'zerar')::boolean then 0 else score end,
      base_score=case when (p_data->>'zerar')::boolean then 0 else score end where session_code='secao-unica';
    delete from culto_answers where participant_id in (select id from culto_participants where session_code='secao-unica');
    s.deck_json := p_data->'tema'; f := 1; blk := 0;
  elsif p_action='nova_rodada' then
    delete from culto_answers where participant_id in (select id from culto_participants where session_code='secao-unica');
    update culto_participants set score=0, base_score=0 where session_code='secao-unica';
    f := 1; blk := 0;
  elsif p_action='encerrar' then
    delete from culto_participants where session_code='secao-unica';
    delete from culto_removed where true;
    s.epoch := s.epoch+1; f := 1; blk := 0;
  end if;
  -- pontos só entram no placar a partir da revelação
  if p_action='bloco' or f>=5 then
    update culto_participants p set score=base_score+coalesce((select sum(points_awarded) from culto_answers a where a.participant_id=p.id),0)
    where session_code='secao-unica';
  end if;
  update culto_sessions set deck_json=s.deck_json, title=s.deck_json->>'titulo', phase=f, block=blk, epoch=s.epoch,
    phase_started_at=clock_timestamp(),
    phase_duration_sec=case f when 3 then coalesce((s.deck_json->'blocos'->blk->>'tempoLeitura')::int,15)
      when 4 then coalesce((s.deck_json->'blocos'->blk->>'tempoPergunta')::int,20) end, rev=rev+1
  where slug='secao-unica';
  return '{}';
end $$;
revoke execute on function culto_host(text,jsonb) from public, anon, authenticated;
grant execute on function culto_host(text,jsonb) to service_role;

create or replace function culto_admin(p_pin text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public as $$
declare st text;
begin
  st := culto_login(p_pin);
  if st = 'bloqueado' then return '{"erro":"Muitas tentativas. Aguarde 5 minutos."}'; end if;
  if st <> 'ok' then return '{"erro":"PIN incorreto"}'; end if;
  if p_action not in ('check','fase','bloco','tema','encerrar','remover','nova_rodada','lista') then
    return '{"erro":"Ação inválida"}'; end if;
  if p_action='lista' then
    return jsonb_build_object('lista',(select coalesce(jsonb_agg(x),'[]') from
      (select id,display_name nome,score pontos from culto_participants where session_code='secao-unica' order by created_at desc limit 300) x));
  end if;
  return culto_host(p_action, p_data);
end $$;
revoke execute on function culto_admin(text,text,jsonb) from public;
grant execute on function culto_admin(text,text,jsonb), culto_join(text,uuid,text), award_quiz_answer(text,uuid,int,int) to anon;
