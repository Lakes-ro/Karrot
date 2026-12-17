let reconectar = !!localStorage.culto_nome;
const ETAPAS=['Lobby','Quebra-gelo','Leitura','Pergunta','Revelação','Top 5','Pódio'];
const aviso=(icone,titulo,texto='',tipo='')=>`<section class="card estado ${tipo}"><div class="selo">${icone}</div><h1>${titulo}</h1><p>${texto}</p></section>`;
function desenharPlay(){
  const u=S.eu,f=S.fase;
  const volta=reconectar&&!S.removido&&!!localStorage.culto_nome&&localStorage.culto_epoca===String(S.epoca);
  document.body.classList.toggle('dentro',!!u||volta);
  if(!u){
    if(reconectar){reconectar=false;if(volta)return agir('culto_join',{p_token:token,p_nome:localStorage.culto_nome})}
    if($('#nome'))return;
    const msg=S.removido?'Você saiu da sala. Toque em entrar para voltar.':(localStorage.culto_epoca&&localStorage.culto_epoca!==String(S.epoca)?'Uma nova sessão começou. Confirme seu nome para entrar.':'');
    app.innerHTML=`<section class="card entrada"><p class="sobre">Tema de hoje</p><h1>${e(S.titulo)}</h1>${msg?`<p class="aviso">${msg}</p>`:''}<label for="nome">Como podemos chamar você?</label><input id="nome" maxlength="24" autocomplete="given-name" placeholder="Seu nome" value="${e(localStorage.culto_nome)}"><button class="on" id="entrar">Entrar na sala</button></section><section class="card convite"><p class="sobre">Convide quem está ao lado</p><div id="qr"></div><p>${e(LINK)}</p></section>`;
    new QRCode($('#qr'),{text:LINK,width:180,height:180});
    $('#entrar').onclick=()=>{const n=$('#nome').value.trim();if(n){localStorage.culto_nome=n;localStorage.culto_epoca=S.epoca;agir('culto_join',{p_token:token,p_nome:n})}};
    return}
  reconectar=false;
  const resposta=u.opcao!=null;
  const corpo=[
    ()=>aviso('✓','Você entrou. Aguarde o início.','Mantenha esta tela aberta. Ela muda sozinha.','vivo'),
    ()=>aviso('?','Quebra-gelo',e(S.quebraGelo)+'<br><span class="dica2">Conte para a pessoa ao seu lado.</span>'),
    ()=>aviso('↑','Leia o trecho no telão','A pergunta aparece em seguida.','vivo'),
    ()=>`<section class="card"><p class="sobre">Pergunta ${S.bloco+1} de ${S.total} <span class="relogio"><b id="tempo">${S.duracao??''}</b>s</span></p><h2>${e(S.pergunta)}</h2>${alts('button',i=>u.opcao==i?'is-selected':resposta?'off':'')}<p id="dica">${resposta?'Resposta enviada':'Toque em uma alternativa'}</p></section>`,
    ()=>u.ganho>0?aviso('✓','Acertou! +'+u.ganho,'Pontos somados ao seu placar.','bom'):aviso(resposta?'✕':'–',resposta?'Não foi desta vez':'Sem resposta','A próxima pergunta é uma nova chance.','ruim'),
    ()=>aviso(u.posicao+'º',`Você está em ${u.posicao}º`,'Acompanhe o Top 5 no telão.'),
    ()=>aviso('🏆',`Você terminou em ${u.posicao}º`,'Obrigado por participar.','bom')+`<section class="card">${lista(3)}</section>`+tarefa()
  ][f-1]();
  app.innerHTML=`<div class="perfil"><div class="avatar">${e(u.nome[0].toUpperCase())}</div><div><strong>${e(u.nome)}</strong><small>${e(S.titulo)}</small></div><div class="placar"><b>${u.pontos}</b> <small>pontos</small></div></div>
  <div class="trilha">${ETAPAS.map((_,i)=>`<span class="${i<f?'feito':''}"></span>`).join('')}</div><p class="etapa">${ETAPAS[f-1]}</p>${corpo}`;
  app.querySelectorAll('button[data-op]').forEach(b=>{b.disabled=resposta;b.onclick=async()=>{app.querySelectorAll('button[data-op]').forEach(x=>x.disabled=true);b.classList.add('is-selected');const bl=S.bloco;await agir('culto_answer',{p_token:token,p_bloco:bl,p_opcao:+b.dataset.op});if(S.fase===4&&S.bloco===bl&&S.eu&&S.eu.opcao==null){chave=null;desenhar();const d=$('#dica');if(d&&!d.textContent.includes('esgotado'))d.textContent='Não foi enviada. Toque de novo.'}}});
}
iniciar();
