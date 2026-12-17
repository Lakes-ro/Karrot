-- Culto Quiz
create table if not exists culto_sessions(slug text primary key, title text, deck_json jsonb not null,
  phase int not null default 1 check(phase between 1 and 7), block int not null default 0,
  phase_started_at timestamptz not null default now(), phase_duration_sec int, rev bigint not null default 0);
create table if not exists culto_participants(id uuid primary key default gen_random_uuid(), token uuid not null unique,
  session_code text not null references culto_sessions on delete cascade, display_name text not null,
  base_score int not null default 0, score int not null default 0, created_at timestamptz not null default now());
create table if not exists culto_answers(participant_id uuid references culto_participants on delete cascade,
  block int, choice int not null check(choice between 0 and 3), is_correct boolean not null, points_awarded int not null, primary key(participant_id,block));
create index if not exists culto_rank on culto_participants(session_code,score desc,created_at);

-- RLS: anon só lê colunas públicas. Tema, token e respostas ficam ocultos.
alter table culto_sessions enable row level security;
alter table culto_participants enable row level security;
alter table culto_answers enable row level security;
revoke all on culto_sessions, culto_participants, culto_answers from anon, authenticated;
grant select(slug,title,phase,block,phase_started_at,phase_duration_sec,rev) on culto_sessions to anon;
grant select(id,session_code,display_name,score) on culto_participants to anon;
drop policy if exists ler on culto_sessions;
create policy ler on culto_sessions for select to anon using(true);
drop policy if exists ler on culto_participants;
create policy ler on culto_participants for select to anon using(true);

create or replace function culto_join(p_codigo text,p_token uuid,p_nome text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if coalesce(length(trim(p_nome)),0)=0 then return; end if;
  insert into culto_participants(token,session_code,display_name) values(p_token,p_codigo,left(trim(p_nome),24))
  on conflict(token) do nothing;
  if found then update culto_sessions set rev=rev+1 where slug=p_codigo; end if;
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
  if found then update culto_sessions set rev=rev+1 where slug=p_codigo; end if;
end $$;

create or replace function culto_state(p_codigo text,p_token uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s culto_sessions; b jsonb; r jsonb;
begin
  select * into s from culto_sessions where slug=p_codigo;
  if not found then return null; end if;
  b := coalesce(s.deck_json->'blocos'->s.block,'{}');
  r := jsonb_build_object('fase',s.phase,'bloco',s.block,'total',jsonb_array_length(s.deck_json->'blocos'),
    'titulo',s.title,'quebraGelo',s.deck_json->>'quebraGelo','duracao',s.phase_duration_sec,
    'inicio',extract(epoch from s.phase_started_at)*1000,'agora',extract(epoch from clock_timestamp())*1000,
    'jogadores',(select count(*) from culto_participants where session_code=p_codigo),
    'respostas',(select count(*) from culto_answers a join culto_participants p on p.id=a.participant_id where p.session_code=p_codigo and a.block=s.block),
    'top',(select coalesce(jsonb_agg(x),'[]') from (select display_name nome,score pontos from culto_participants where session_code=p_codigo order by score desc,created_at limit 5) x),
    'eu',(select to_jsonb(x) from (select p.display_name nome,p.score pontos,a.choice opcao,case when s.phase>=5 then a.points_awarded end ganho,
        (select count(*)+1 from culto_participants o where o.session_code=p_codigo and (o.score>p.score or (o.score=p.score and o.created_at<p.created_at))) posicao
      from culto_participants p left join culto_answers a on a.participant_id=p.id and a.block=s.block
      where p.token=p_token and p.session_code=p_codigo) x));
  if s.phase=3 then r := r||jsonb_build_object('leitura',b->>'leitura'); end if;
  if s.phase between 4 and 5 then r := r||jsonb_build_object('pergunta',b->>'pergunta','alternativas',b->'alternativas'); end if;
  if s.phase=5 then r := r||jsonb_build_object('correta',b->'correta',
    'reflexao',b->>'reflexao',
    'dist',(select jsonb_agg((select count(*) from culto_answers a join culto_participants p on p.id=a.participant_id
      where p.session_code=p_codigo and a.block=s.block and a.choice=i) order by i) from generate_series(0,3) i)); end if;
  if s.phase=7 then r := r||jsonb_build_object('tarefa',s.deck_json->>'tarefa'); end if;
  return r;
end $$;

-- Ações do apresentador: só a Edge Function (service_role) executa
create or replace function culto_host(p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public as $$
declare s culto_sessions; f int; blk int;
begin
  select * into s from culto_sessions where slug='secao-unica' for update;
  if p_action='check' then return '{}'; end if;
  f := s.phase; blk := s.block;
  if p_action='fase' then f := greatest(1,least(7,(p_data->>'fase')::int));
  elsif p_action='bloco' then
    blk := greatest(0,least(jsonb_array_length(s.deck_json->'blocos')-1,blk+(p_data->>'passo')::int)); f := 3;
  elsif p_action='tema' then
    if jsonb_typeof(p_data->'tema'->'blocos') is distinct from 'array' or jsonb_array_length(p_data->'tema'->'blocos')=0
      then return '{"erro":"O tema precisa de blocos"}'; end if;
    update culto_participants set score=case when (p_data->>'zerar')::boolean then 0 else score end,
      base_score=case when (p_data->>'zerar')::boolean then 0 else score end where session_code='secao-unica';
    delete from culto_answers where participant_id in (select id from culto_participants where session_code='secao-unica');
    s.deck_json := p_data->'tema'; f := 1; blk := 0;
  elsif p_action='encerrar' then
    delete from culto_participants where session_code='secao-unica'; f := 1; blk := 0;
  end if;
  -- pontos só entram no placar a partir da revelação
  if p_action='bloco' or f>=5 then
    update culto_participants p set score=base_score+coalesce((select sum(points_awarded) from culto_answers a where a.participant_id=p.id),0)
    where session_code='secao-unica';
  end if;
  update culto_sessions set deck_json=s.deck_json, title=s.deck_json->>'titulo', phase=f, block=blk, phase_started_at=clock_timestamp(),
    phase_duration_sec=case f when 3 then coalesce((s.deck_json->'blocos'->blk->>'tempoLeitura')::int,15)
      when 4 then coalesce((s.deck_json->'blocos'->blk->>'tempoPergunta')::int,20) end, rev=rev+1
  where slug='secao-unica';
  return '{}';
end $$;
revoke execute on function culto_host(text,jsonb) from public, anon, authenticated;
grant execute on function culto_host(text,jsonb) to service_role;

-- join e resposta passam pela Edge Function
revoke execute on function culto_join(text,uuid,text), award_quiz_answer(text,uuid,int,int) from public, anon, authenticated;
grant execute on function culto_join(text,uuid,text), award_quiz_answer(text,uuid,int,int) to service_role;

do $$ begin alter publication supabase_realtime add table culto_sessions; exception when duplicate_object then null; end $$;

-- PIN do apresentador (hash bcrypt, bloqueio após 5 erros)
create extension if not exists pgcrypto with schema extensions;
create table if not exists culto_config(id int primary key default 1 check(id=1), pin_hash text not null,
  failures int not null default 0, locked_until timestamptz);
alter table culto_config enable row level security;
revoke all on culto_config from anon, authenticated;
create or replace function culto_login(p_pin text) returns text
language plpgsql security definer set search_path=public,extensions as $$
declare c culto_config;
begin
  select * into c from culto_config where id=1 for update;
  if not found then return 'sem_pin'; end if;
  if c.locked_until>now() then return 'bloqueado'; end if;
  if crypt(p_pin,c.pin_hash)=c.pin_hash then update culto_config set failures=0 where id=1; return 'ok'; end if;
  update culto_config set failures=(failures+1)%5, locked_until=case when failures>=4 then now()+interval '5 min' end where id=1;
  return 'erro';
end $$;
revoke execute on function culto_login(text) from public, anon, authenticated;
grant execute on function culto_login(text) to service_role;

insert into culto_sessions(slug,title,deck_json) values('secao-unica','O Semeador',$tema${"titulo":"O Semeador","quebraGelo":"Você já plantou algum tipo de grão? Quais são os passos necessários para semear, cultivar e colher, e quais virtudes marcam um bom semeador?","tarefa":"Visite uma pessoa interessada, analise em que fase de desenvolvimento da fé ela está e convide-a para a próxima reunião do PG.","blocos":[{"leitura":"“O reino de Deus é como um homem que lança a semente na terra” (Mc 4:26). Só Marcos registra essa parábola, destacando cinco virtudes: fé de que vai brotar, paciência sem forçar o ciclo, humildade de não controlar o crescimento, perseverança sem provas imediatas e discernimento do tempo de colher.","tempoLeitura":25,"pergunta":"Quais são as cinco virtudes apontadas no semeador da parábola registrada apenas em Marcos?","alternativas":["Fé, paciência, humildade, perseverança e discernimento","Coragem, rapidez, liderança, estratégia e orgulho","Paciência, riqueza, obediência, fartura e disciplina","Fé, autoridade, visão, influência e constância"],"correta":0,"tempoPergunta":20,"reflexao":"Permito que Deus desenvolva em mim as virtudes do semeador do evangelho?"},{"leitura":"O semeador não é o protagonista, mas cooperador: dorme e acorda acompanhando o processo. No discipulado, recebemos a semente da Palavra, o Espírito Santo faz crescer e frutificar (Gl 5:22-23), e nós testemunhamos sem controlar o resultado (1Co 3:7).","tempoLeitura":25,"pergunta":"No discipulado, qual é o papel do semeador em relação ao crescimento da semente?","alternativas":["Controlar o ritmo e garantir sozinho os resultados","Ser cooperador, enquanto Deus faz nascer, crescer e frutificar","Substituir o processo natural por pressa e cobrança","Agir apenas quando já há colheita visível"],"correta":1,"tempoPergunta":20,"reflexao":"Reconheço que sou um cooperador, e que só Deus garante o crescimento?"},{"leitura":"Deus atua na semente e em quem semeia para garantir o resultado verdadeiro da pregação. Assim como semear, cultivar e colher exigem cuidado contínuo, nem sempre mantemos essas virtudes na rotina — mas a diversidade de dons fortalece o PG e a igreja.","tempoLeitura":25,"pergunta":"Como a conclusão destaca que o PG e a igreja ganham consistência e efetividade na missão?","alternativas":["Concentrando tudo em uma única pessoa","Pulando a etapa de cultivar para colher mais rápido","Pela diversidade de dons que envolve o PG e a igreja","Esperando o cenário ideal sem sair da rotina"],"correta":2,"tempoPergunta":20,"reflexao":"Como semear, cultivar e colher se aplicam ao discipulado, e por que às vezes deixamos de cultivar essas virtudes ao testemunhar?"}]}$tema$)
on conflict(slug) do update set title=excluded.title, deck_json=excluded.deck_json, phase=1, block=0;

-- Para definir ou trocar o PIN, rode (com seus 5 números):
-- insert into culto_config(pin_hash) values(extensions.crypt('00000',extensions.gen_salt('bf')))
-- on conflict(id) do update set pin_hash=excluded.pin_hash, failures=0, locked_until=null;
