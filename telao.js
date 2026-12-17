function desenharTelao(){
  const f=S.fase, votos=(S.dist||[]).reduce((a,b)=>a+b,0)||1, local=/^(file:|https?:\/\/(localhost|127\.))/.test(LINK);
  const top=n=>Array.from({length:n},(_,i)=>`<li><span>${['🏆','🥈','🥉'][i]||i+1} ${e(S.top[i]?.nome)}</span><b>${S.top[i]?.pontos??''}</b></li>`).join('');
  const podio=()=>`<div class="podio">${[1,0,2].map(i=>`<div class="p${i}"><strong>${e(S.top[i]?.nome||'—')}</strong><span>${S.top[i]?.pontos??0} pts</span><em>${i+1}º</em></div>`).join('')}</div>`;
  app.className='tel entra';
  app.innerHTML=(f>1?`<p class="ouro">${e(S.titulo)}</p>`:'')+[
    `<div class="lobby"><div><h1 class="tema">${e(S.titulo)}</h1><h2>Entre no Culto Quiz</h2><div id="qr"></div><h3 class="ouro">Sala ${SALA} • ${S.jogadores} conectados</h3><p>${e(LINK)}</p>${local?'<p class="aviso">Endereço local: os celulares não conseguem abrir. Publique o app.</p>':''}<div class="chips">${(S.recentes||[]).map(n=>`<span>${e(n)}</span>`).join('')}</div></div><aside class="card"><h3>Top 5</h3><ol>${top(5)}</ol></aside></div>`,
    `<h1>${e(S.quebraGelo)}</h1><p class="dica2">Conte para a pessoa ao seu lado.</p><div class="chips">${(S.recentes||[]).map(n=>`<span>${e(n)}</span>`).join('')}</div><p>${S.jogadores} conectados</p>`,
    `<p class="texto">${e(S.leitura)}</p><div class="tempo" id="tempo">${S.duracao??''}</div>`,
    S.alternativas&&`<div class="tempo" id="tempo">${S.duracao??''}</div><h1>${e(S.pergunta)}</h1>${alts('div')}<h2>${S.respostas} de ${S.jogadores} responderam</h2>`,
    S.dist&&`<h1>${e(S.pergunta)}</h1>${alts('div',i=>i==S.correta?'certa':'off',i=>{const p=Math.round(S.dist[i]*100/votos);return ` <b>${p}%${i==S.correta?' ✓':''}</b><span class="voto" style="width:${p}%"></span>`})}<div class="card gancho">${e(S.reflexao)}</div><p class="dica2">Compartilhe com quem está ao seu lado.</p>`,
    `<h1>Top 5</h1>${lista(5)}`,
    `<h1>Pódio</h1>${podio()}${tarefa()}`][f-1];
  if(f==1)new QRCode($('#qr'),{text:LINK,width:280,height:280});
}
