let pin = sessionStorage.culto_pin;
let fila = Promise.resolve();
// aplica na tela na hora e envia ao servidor em ordem
function comandar(acao, dados = {}, prever) {
  versao++; pendentes++;
  if (prever) { prever(S); chave = null; desenhar(); }
  fila = fila.then(async () => {
    try { const r = await rpc('culto_admin', { p_pin: pin, p_acao: acao, p_dados: dados }); if (r?.erro) alert(r.erro); return r; }
    catch (x) { alert('Falha de conexão: ' + x.message); }
    finally { pendentes--; versao++; abas?.postMessage(1); avisar(); if (!pendentes) { chave = null; atualizar(); } }
  });
  return fila;
}
let rosterLista = [], rosterV = 0, rosterOcupado = false, armado = null, tArmado;
function pintarRoster() {
  const ul = $('#roster'); if (!ul) return;
  $('#qtd').textContent = rosterLista.length;
  ul.innerHTML = rosterLista.length
    ? rosterLista.map(p => `<li data-id="${e(p.id)}"><span>${e(p.nome)}</span><b>${p.pontos}</b><button class="rem ${armado === p.id ? 'perigo' : ''}">${armado === p.id ? 'Confirmar' : 'Remover'}</button></li>`).join('')
    : '<li class="vazio">Ninguém na sala ainda.</li>';
}
async function carregarRoster() {
  const gente = $('#gente');
  if (!gente || !gente.open || rosterOcupado || pendentes) return;
  rosterOcupado = true; const v = rosterV;
  try {
    const r = await rpc('culto_admin', { p_pin: pin, p_acao: 'lista', p_dados: {} });
    if (v === rosterV && !pendentes && r?.lista) { rosterLista = r.lista; pintarRoster(); }
  } catch (x) { /* tenta de novo na próxima atualização */ }
  finally { rosterOcupado = false; }
}
function remover(id) {
  rosterV++; armado = null; rosterLista = rosterLista.filter(p => p.id !== id); pintarRoster();
  comandar('remover', { id }, s => { s.jogadores = Math.max(0, s.jogadores - 1); });
}
// dois toques para confirmar, sem janela de aviso
function confirmar(btn, fn) {
  const rotulo = btn.textContent; let t;
  btn.onclick = () => {
    if (btn.dataset.arm) { clearTimeout(t); delete btn.dataset.arm; btn.textContent = rotulo; btn.classList.remove('perigo'); fn(); return; }
    btn.dataset.arm = 1; btn.textContent = 'Toque de novo para confirmar'; btn.classList.add('perigo');
    t = setTimeout(() => { delete btn.dataset.arm; btn.textContent = rotulo; btn.classList.remove('perigo'); }, 4000);
  };
}
function desenharAdmin(){
 if($('#pin'))return;
 if(!$('#status')){
  if(!pin){app.innerHTML='<h1>Controle do apresentador</h1><input id="pin" type="password" inputmode="numeric" maxlength="6" placeholder="Senha mestre"><button class="on" id="ok">Entrar</button>';
   $('#ok').onclick=async()=>{pin=$('#pin').value;const r=await comandar('check');if(r&&!r.erro){sessionStorage.culto_pin=pin;app.innerHTML='';chave=null;desenhar()}else pin=''};return}
  app.innerHTML=`<p id="status"></p><div class="g">${FASES.map((n,i)=>`<button data-f="${i+1}">${i+1}. ${n}</button>`).join('')}</div>
  <p><button data-p="-1">Anterior</button> <button data-p="1">Próximo bloco</button></p>
  <details class="card" id="gente" open><summary>Participantes (<span id="qtd">0</span>)</summary><ul id="roster" class="roster"></ul>
  <div class="acoes"><button id="nova">Nova rodada: zerar pontos e respostas</button><button id="fim">Encerrar sessão: remover todos</button></div></details>
  <details class="card"><summary>Trocar tema do culto</summary><input id="tit" placeholder="Título do tema"><textarea id="json" rows="12"></textarea>
  <label><input type="checkbox" id="zerar" checked style="width:auto"> Zerar pontuação</label><br><label><input type="checkbox" id="limpar" style="width:auto"> Remover todos os participantes (nova turma)</label><br><button class="on" id="aplicar">Aplicar tema</button></details>${demo?'<button id="bots">Simular participantes</button>':''}`;
  $('#json').value=JSON.stringify(EXEMPLO,null,1);
  app.querySelectorAll('[data-f]').forEach(b=>b.onclick=async()=>{const n=+b.dataset.f;await comandar('fase',{fase:n},s=>{s.fase=n;s.duracao=null});if(demo&&n==4)Object.keys(ler().jog).filter(k=>k.startsWith('bot')).forEach(k=>setTimeout(()=>agir('culto_answer',{p_token:k,p_bloco:S.bloco,p_opcao:Math.random()*4|0}),1000+Math.random()*7000))});
  app.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>comandar('bloco',{passo:+b.dataset.p},s=>{s.bloco=Math.max(0,Math.min(s.total-1,s.bloco+ +b.dataset.p));s.fase=3;s.duracao=null;s.respostas=0}));
  $('#roster').onclick=ev=>{const b=ev.target.closest('.rem');if(!b)return;const id=b.closest('li').dataset.id;
   if(armado===id){clearTimeout(tArmado);remover(id);return}
   armado=id;pintarRoster();clearTimeout(tArmado);tArmado=setTimeout(()=>{armado=null;pintarRoster()},4000)};
  $('#gente').addEventListener('toggle',carregarRoster);
  confirmar($('#nova'),()=>{rosterV++;rosterLista=rosterLista.map(p=>({...p,pontos:0}));pintarRoster();comandar('nova_rodada',{},s=>{s.fase=1;s.bloco=0;s.respostas=0;s.duracao=null})});
  confirmar($('#fim'),()=>{rosterV++;rosterLista=[];pintarRoster();comandar('encerrar',{},s=>{s.jogadores=0;s.respostas=0;s.fase=1;s.bloco=0;s.duracao=null})});
  $('#aplicar').onclick=async()=>{let t;try{t=JSON.parse($('#json').value);if(!t.blocos.every(b=>b.pergunta&&b.alternativas.length==4&&[0,1,2,3].includes(b.correta)))throw 0}catch{return alert('JSON inválido: cada bloco precisa de pergunta, 4 alternativas e correta de 0 a 3.')}
   if($('#tit').value)t.titulo=$('#tit').value;const r=await comandar('tema',{tema:t,zerar:$('#zerar').checked,limpar:$('#limpar').checked});if(r&&!r.erro)alert('Tema aplicado')};
  if(demo)$('#bots').onclick=()=>['Ana','Bruno','Carla','Davi','Eva','Filipe'].forEach((n,i)=>agir('culto_join',{p_token:'bot'+i,p_nome:n}));
 }
 $('#status').textContent=`${S.titulo}: bloco ${S.bloco+1} de ${S.total}, ${FASES[S.fase-1]}. ${S.jogadores} conectados, ${S.respostas} respostas.`;
 app.querySelectorAll('[data-f]').forEach(b=>b.className=b.dataset.f==S.fase?'on':'');
 app.querySelectorAll('[data-p]').forEach(b=>b.disabled=+b.dataset.p<0?S.bloco<=0:S.bloco>=S.total-1);
 carregarRoster();
}
