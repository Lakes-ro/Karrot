let reconectar = !!localStorage.culto_nome;
const ETAPAS=['Lobby','Quebra-gelo','Leitura','Pergunta','Revelação','Top 5','Pódio'];
const aviso=(icone,titulo,texto='',tipo='')=>`<section class="card estado ${tipo}"><div class="selo">${icone}</div><h1>${titulo}</h1><p>${texto}</p></section>`;
function desenharPlay(){
  const u=S.eu,f=S.fase;
  document.body.classList.toggle('dentro',!!u||reconectar);
  if(!u){
    if(reconectar){reconectar=false;return agir('culto_join',{p_token:token,p_nome:localStorage.culto_nome})}
    if($('#nome'))return;
    app.innerHTML=`<section class="card entrada"><p class="sobre">Tema de hoje</p><h1>${e(S.titulo)}</h1><label for="nome">Como podemos chamar você?</label><input id="nome" maxlength="24" autocomplete="given-name" placeholder="Seu nome" value="${e(localStorage.culto_nome)}"><button class="on" id="entrar">Entrar na sala</button></section><section class="card convite"><p class="sobre">Convide quem está ao lado</p><div id="qr"></div><p>${e(LINK)}</p></section>`;
    new QRCode($('#qr'),{text:LINK,width:180,height:180});
    $('#entrar').onclick=()=>{const n=$('#nome').value.trim();if(n){localStorage.culto_nome=n;agir('culto_join',{p_token:token,p_nome:n})}};
    return}
  reconectar=false;
  const resposta=u.opcao!=null;
  const corpo=[
    ()=>aviso('✓','Você entrou. Aguarde o início.','Mantenha esta tela aberta. Ela muda sozinha.','vivo'),
    ()=>aviso('?','Quebra-gelo',e(S.quebraGelo)),
    ()=>aviso('↑','Leia o trecho no telão','A pergunta aparece em seguida.','vivo'),
    ()=>`<section class="card"><p class="sobre">Pergunta ${S.bloco+1} de ${S.total}</p><h2>${e(S.pergunta)}</h2>${alts('button',i=>u.opcao==i?'is-selected':resposta?'off':'')}<p>${resposta?'Resposta enviada':'Toque em uma alternativa'}</p></section>`,
    ()=>u.ganho>0?aviso('✓','Acertou! +'+u.ganho,'Pontos somados ao seu placar.','bom'):aviso(resposta?'✕':'–',resposta?'Não foi desta vez':'Sem resposta','A próxima pergunta é uma nova chance.','ruim'),
    ()=>aviso(u.posicao+'º',`Você está em ${u.posicao}º`,'Acompanhe o Top 5 no telão.'),
    ()=>aviso('🏆',`Você terminou em ${u.posicao}º`,'Obrigado por participar.','bom')+`<section class="card">${lista(3)}</section>`+tarefa()
  ][f-1]();
  app.innerHTML=`<div class="perfil"><div class="avatar">${e(u.nome[0].toUpperCase())}</div><div><strong>${e(u.nome)}</strong><small>${e(S.titulo)}</small></div><div class="placar"><b>${u.pontos}</b> <small>pontos</small></div></div>
  <div class="trilha">${ETAPAS.map((_,i)=>`<span class="${i<f?'feito':''}"></span>`).join('')}</div><p class="etapa">${ETAPAS[f-1]}</p>${corpo}`;
  app.querySelectorAll('button[data-op]').forEach(b=>{b.disabled=resposta;b.onclick=()=>{app.querySelectorAll('button[data-op]').forEach(x=>x.disabled=true);b.classList.add('is-selected');agir('culto_answer',{p_token:token,p_bloco:S.bloco,p_opcao:+b.dataset.op})}});
}
iniciar();
