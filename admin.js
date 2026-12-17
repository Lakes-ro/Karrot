let pin = sessionStorage.culto_pin;
let fila = Promise.resolve();
// aplica na tela na hora e envia ao servidor em ordem
function comandar(acao, dados = {}, prever) {
  versao++; pendentes++;
  if (prever) { prever(S); chave = null; desenhar(); }
  fila = fila.then(async () => {
    try { const r = await rpc('culto_admin', { p_pin: pin, p_acao: acao, p_dados: dados }); if (r?.erro) alert(r.erro); return r; }
    catch (x) { alert('Falha de conexão: ' + x.message); }
    finally { pendentes--; versao++; abas?.postMessage(1); if (!pendentes) { chave = null; atualizar(); } }
  });
  return fila;
}
function desenharAdmin(){
 if($('#pin'))return;
 if(!$('#status')){
  if(!pin){app.innerHTML='<h1>Controle do apresentador</h1><input id="pin" type="password" inputmode="numeric" maxlength="6" placeholder="Senha mestre"><button class="on" id="ok">Entrar</button>';
   $('#ok').onclick=async()=>{pin=$('#pin').value;const r=await comandar('check');if(r&&!r.erro){sessionStorage.culto_pin=pin;app.innerHTML='';chave=null;desenhar()}else pin=''};return}
  app.innerHTML=`<p id="status"></p><div class="g">${FASES.map((n,i)=>`<button data-f="${i+1}">${i+1}. ${n}</button>`).join('')}</div>
  <p><button data-p="-1">Anterior</button> <button data-p="1">Próximo bloco</button> <button id="fim">Encerrar sessão</button></p>
  <details class="card"><summary>Trocar tema do culto</summary><input id="tit" placeholder="Título do tema"><textarea id="json" rows="12"></textarea>
  <label><input type="checkbox" id="zerar" checked style="width:auto"> Zerar pontuação</label><br><button class="on" id="aplicar">Aplicar tema</button></details>${demo?'<button id="bots">Simular participantes</button>':''}`;
  $('#json').value=JSON.stringify(EXEMPLO,null,1);
  app.querySelectorAll('[data-f]').forEach(b=>b.onclick=async()=>{const n=+b.dataset.f;await comandar('fase',{fase:n},s=>{s.fase=n;s.duracao=null});if(demo&&n==4)Object.keys(ler().jog).filter(k=>k.startsWith('bot')).forEach(k=>setTimeout(()=>agir('culto_answer',{p_token:k,p_bloco:S.bloco,p_opcao:Math.random()*4|0}),1000+Math.random()*7000))});
  app.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>comandar('bloco',{passo:+b.dataset.p},s=>{s.bloco=Math.max(0,Math.min(s.total-1,s.bloco+ +b.dataset.p));s.fase=3;s.duracao=null;s.respostas=0}));
  $('#fim').onclick=()=>confirm('Remover participantes e voltar ao lobby?')&&comandar('encerrar');
  $('#aplicar').onclick=async()=>{let t;try{t=JSON.parse($('#json').value);if(!t.blocos.every(b=>b.pergunta&&b.alternativas.length==4&&[0,1,2,3].includes(b.correta)))throw 0}catch{return alert('JSON inválido: cada bloco precisa de pergunta, 4 alternativas e correta de 0 a 3.')}
   if($('#tit').value)t.titulo=$('#tit').value;const r=await comandar('tema',{tema:t,zerar:$('#zerar').checked});if(r&&!r.erro)alert('Tema aplicado')};
  if(demo)$('#bots').onclick=()=>['Ana','Bruno','Carla','Davi','Eva','Filipe'].forEach((n,i)=>agir('culto_join',{p_token:'bot'+i,p_nome:n}));
 }
 $('#status').textContent=`${S.titulo}: bloco ${S.bloco+1} de ${S.total}, ${FASES[S.fase-1]}. ${S.jogadores} conectados, ${S.respostas} respostas.`;
 app.querySelectorAll('[data-f]').forEach(b=>b.className=b.dataset.f==S.fase?'on':'');
}
