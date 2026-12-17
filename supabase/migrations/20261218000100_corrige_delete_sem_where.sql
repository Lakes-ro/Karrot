-- Supabase bloqueia DELETE sem WHERE: "Encerrar sessão" e "Trocar tema (limpar)" falhavam.
create or replace function public.culto_host(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare s culto_sessions; f int; blk int; tk uuid;
begin
  select * into s from culto_sessions where slug='secao-unica' for update;
  if p_action='check' then return '{}'; end if;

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
end $function$;
revoke all on function public.culto_host(text,jsonb) from public, anon, authenticated;
