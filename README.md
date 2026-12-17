# Culto Quiz

Quiz ao vivo para um culto presencial: telão, celulares dos participantes e painel do apresentador, tudo no mesmo link.
HTML, CSS e JavaScript puros (sem build), Supabase (banco, Realtime) e hospedagem estática na Vercel.

## Como usar
- Participantes abrem o link (ou o QR Code do telão) e digitam só o nome.
- Apresentador: no mesmo link, toca em **Sou o apresentador** (ou acrescenta `#admin` ao endereço) e digita a senha.
  Quem já entrou como participante não vê esse link: dê **5 toques seguidos no logotipo CULTO QUIZ** (ou acrescente `#admin` ao endereço).
- Telão: no computador do projetor, acrescenta `#telao` ao endereço (ou toca em **Abrir telão**).

## Configuração
1. **Supabase:** rode os arquivos de `supabase/migrations/` em ordem no SQL Editor.
2. **Senha do apresentador:** defina no SQL Editor (troque `000000` pela sua senha, 5 a 6 dígitos):
   ```sql
   insert into culto_config(pin_hash) values(extensions.crypt('000000', extensions.gen_salt('bf')))
   on conflict(id) do update set pin_hash = excluded.pin_hash, failures = 0, locked_until = null;
   ```
3. **`config.js`:** `SUPABASE_URL` e `SUPABASE_KEY` (somente a chave pública). Depois do deploy, preencha `URL_BASE` com o endereço do site para fixar o QR Code.
4. **Vercel:** importe este repositório (preset *Other*, sem build).

Com `SUPABASE_URL` vazio o app roda em modo de demonstração local.

## Trocar o tema
No painel do apresentador: **Trocar tema do culto**, cole o JSON (formato em `demo.js`) e aplique.
Para uma nova turma, marque também **Remover todos os participantes**.
