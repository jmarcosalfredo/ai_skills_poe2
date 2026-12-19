// teleport-click.js v1 - UM clique em "Travel to Hideout" na linha conferida. So roda se teleport-check.js deu ok:true.
// Regras: so depois de o usuario pedir ("me manda pra N"); um clique por comando; nunca repetir; nunca chamar a API de whisper.
(async () => {
  const TP = window.__GF_TP;
  if (!TP || TP.ok !== true) return JSON.stringify({ clicou: false, erro: 'conferencia nao passou (rode teleport-check.js)' });
  if (TP.clicked) return JSON.stringify({ clicou: false, erro: 'ja clicou neste comando; nao repetir' });
  const rows = [...document.querySelectorAll('.resultset .row')].filter(r => r.getAttribute('data-id') === TP.item);
  if (rows.length !== 1) return JSON.stringify({ clicou: false, erro: 'linha nao encontrada' });
  const btns = [...rows[0].querySelectorAll('button')].filter(b => /Travel to Hideout/i.test(b.innerText || ''));
  if (btns.length !== 1) return JSON.stringify({ clicou: false, erro: 'botao nao encontrado' });
  TP.clicked = true;
  btns[0].click();
  await new Promise(r => setTimeout(r, 2500));
  const now = [...rows[0].querySelectorAll('button')].map(b => (b.innerText || '').trim()).filter(Boolean).slice(0, 4);
  return JSON.stringify({ clicou: true, botoesDepois: now });
})()
