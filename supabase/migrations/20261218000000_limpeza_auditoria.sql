-- Auditoria: remove o gatilho que duplicava cada escrita em uma segunda linha (slug CULTO)
-- e os objetos da primeira versão (quiz_*), que ficavam expostos à API.
drop trigger if exists trg_sync_culto_slugs on public.culto_sessions;
drop function if exists public.sync_culto_slugs();
drop function if exists public.quiz_admin(text,text,text,jsonb);
drop function if exists public.quiz_entrar(text,uuid,text);
drop function if exists public.quiz_estado(text,uuid);
drop function if exists public.quiz_responder(text,uuid,integer,integer);
drop function if exists public.culto_estado(text,uuid);
drop table if exists public.quiz_resposta, public.quiz_jogador, public.quiz_sinal, public.quiz_sala;
