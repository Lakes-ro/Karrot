const $ = s => document.querySelector(s), app = $('#app');
const e = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const modoDoLink = () => ['admin','telao'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'play';
let MODO = modoDoLink(), S, chave, ultima, desvio = 0, versao = 0, pendentes = 0;
const LINK = URL_BASE || location.origin + location.pathname;
const SIM=['▲','■','◆','●'], FASES=['Lobby','Quebra-gelo','Leitura','Pergunta','Revelação','Top 5','Pódio'];
const alts=(tag,cls=()=>'',extra=()=>'')=>`<div class="g">${S.alternativas.map((a,i)=>`<${tag} class="alt a${i} ${cls(i)}" data-op="${i}"><i>${SIM[i]}</i> ${'ABCD'[i]}. ${e(a)}${extra(i)}</${tag}>`).join('')}</div>`;
function transicao(){
  const k=S.fase+'-'+S.bloco; if(k===ultima)return; ultima=k;
  app.classList.remove('entra'); void app.offsetWidth; app.classList.add('entra');
  document.querySelectorAll('.confete').forEach(c=>c.remove());
  if(S.fase===7&&MODO!=='admin') for(let i=0;i<90;i++){
    const c=document.createElement('b'); c.className='confete';
    c.style.cssText=`left:${Math.random()*100}%;background:${['#eab308','#2563eb','#059669','#c2410c'][i%4]};animation-delay:${Math.random()*2}s`;
    document.body.append(c);
  }
}
const lista=n=>`<ol>${S.top.slice(0,n).map((j,i)=>`<li><span>${i+1}º ${e(j.nome)}</span><b>${j.pontos}</b></li>`).join('')}</ol>`;
const tarefa=()=>`<div class="card"><h2 class="ouro">Tarefa prática da semana</h2><p>${e(S.tarefa)}</p></div>`;

const demo = !SUPABASE_URL;
const sb = demo ? null : supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
async function rpc(fn, args = {}) {
  const p = { p_codigo: SLUG, ...args };
  if (demo) {
    const d = ler(), res = local[fn](d, p);
    if (fn !== 'culto_state') localStorage.culto_demo = JSON.stringify(d);
    return res;
  }
  const { data, error } = fn === 'culto_admin'
    ? await sb.rpc(fn, { p_pin: p.p_pin, p_action: p.p_acao, p_data: p.p_dados })
    : await sb.rpc(fn === 'culto_answer' ? 'award_quiz_answer' : fn, p);
  if (error) throw new Error(error.message);
  return data;
}
const loja = demo ? sessionStorage : localStorage;
const token = loja.culto_token || (loja.culto_token = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ Math.random() * 16 >> c / 4).toString(16)));
const abas = 'BroadcastChannel' in window ? new BroadcastChannel('culto') : null;

function desenhar() {
  document.body.dataset.pagina = MODO;
  document.body.classList.toggle('inicio', MODO === 'play' && !S.eu);
  transicao();
  ({ play: desenharPlay, telao: desenharTelao, admin: desenharAdmin })[MODO]();
}
async function buscar() {
  const v = versao;
  let novo;
  try { novo = await rpc('culto_state', { p_token: token }); }
  catch (x) { if (!S) app.textContent = 'Sem conexão: ' + x.message; return; }
  // resposta antiga não pode desfazer um comando recém-clicado
  if (v !== versao || pendentes) return;
  if (!novo) { app.textContent = 'Sala não encontrada.'; return; }
  S = novo; desvio = S.agora - Date.now();
  // no celular, contadores que mudam o tempo todo (quem já respondeu) não podem refazer a tela: o botão sumiria debaixo do dedo
  const k = JSON.stringify(MODO === 'play' ? { ...S, agora: 0, respostas: 0, jogadores: 0, recentes: 0 } : { ...S, agora: 0 });
  if (k !== chave) { chave = k; desenhar(); }
}
let ocupado, repetir;
async function atualizar() {
  if (ocupado) { repetir = true; return ocupado; }
  ocupado = (async () => { do { repetir = false; await buscar(); } while (repetir); })();
  try { await ocupado; } finally { ocupado = null; }
}
let agendado, canal, canalOk = false;
const avisar = () => { try { canal?.send({ type: 'broadcast', event: 'mudou', payload: {} }); } catch (x) { /* o sondeio cobre */ } };
// celulares esperam um pouco (aleatório) para não consultar todos no mesmo instante
const sincronizar = () => { agendado ||= setTimeout(() => { agendado = 0; atualizar(); }, MODO === 'play' ? 20 + Math.random() * Math.min(1500, 150 + (S?.jogadores || 0) * 8) : 20); };
async function agir(fn, args) {
  versao++; // descarta consultas já em andamento, que ainda não conhecem esta ação
  try { const res = await rpc(fn, args); versao++; await atualizar(); return res; }
  catch (x) { const d = MODO === 'play' && $('#dica'); if (d) d.textContent = 'Sem conexão. Toque de novo.'; else alert('Falha de conexão: ' + x.message); }
}
function trocarModo() {
  MODO = modoDoLink(); chave = ultima = null; app.innerHTML = ''; app.className = '';
  document.querySelectorAll('.confete').forEach(c => c.remove());
  if (S) desenhar();
  versao++; atualizar();
}
function tique() {
  const ativo = !!(S?.duracao && !pendentes);
  const resta = ativo ? Math.max(0, S.duracao - (Date.now() + desvio - S.inicio) / 1000) : 0;
  $('#barra').style.width = ativo ? (resta / S.duracao * 100) + '%' : '0%';
  const t = $('#tempo'); if (t) t.textContent = ativo ? Math.ceil(resta) : '';
  if (MODO === 'play' && S?.fase === 4 && ativo && resta <= 0) {
    document.querySelectorAll('button[data-op]').forEach(b => { b.disabled = true; });
    const d = $('#dica'); if (d && S.eu?.opcao == null) d.textContent = 'Tempo esgotado';
  }
}
function iniciar() {
  document.body.dataset.pagina = MODO;
  // acesso discreto do apresentador: 5 toques seguidos no logotipo
  let toques = [];
  document.querySelector('.marca')?.addEventListener('click', () => {
    const t = Date.now(); toques = toques.filter(x => t - x < 3000); toques.push(t);
    if (toques.length >= 5) { toques = []; location.hash = 'admin'; }
  });
  addEventListener('hashchange', trocarModo);
  setInterval(tique, 100);
  let ultimaBusca = 0;
  setInterval(() => { if (Date.now() - ultimaBusca >= (demo ? 500 : canalOk ? (MODO === 'play' ? 4000 : 2000) : (MODO === 'play' ? 1500 : 1000))) { ultimaBusca = Date.now(); atualizar(); } }, 250);
  if (abas) abas.onmessage = sincronizar;
  if (demo) addEventListener('storage', sincronizar);
  else {
    // dois sinais: aviso direto (broadcast, instantâneo) e mudança na tabela (reserva)
    canal = sb.channel('sala', { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'mudou' }, sincronizar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'culto_sessions' }, sincronizar)
      .subscribe(st => { canalOk = st === 'SUBSCRIBED'; if (canalOk) sincronizar(); });
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  atualizar();
}
