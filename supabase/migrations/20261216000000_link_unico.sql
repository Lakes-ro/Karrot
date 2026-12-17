-- Comandos direto no banco (sem Edge Function). Rode depois da migration init.
create or replace function culto_admin(p_pin text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public as $$
declare st text;
begin
  st := culto_login(p_pin);
  if st = 'bloqueado' then return '{"erro":"Muitas tentativas. Aguarde 5 minutos."}'; end if;
  if st <> 'ok' then return '{"erro":"PIN incorreto"}'; end if;
  if p_action not in ('check','fase','bloco','tema','encerrar') then return '{"erro":"Ação inválida"}'; end if;
  return culto_host(p_action, p_data);
end $$;
revoke execute on function culto_admin(text,text,jsonb) from public;
grant execute on function culto_admin(text,text,jsonb), culto_join(text,uuid,text), award_quiz_answer(text,uuid,int,int) to anon;
