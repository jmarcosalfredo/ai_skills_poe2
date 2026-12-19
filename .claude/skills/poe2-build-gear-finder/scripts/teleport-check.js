// teleport-check.js v1 - confere, na pagina do trade com a busca estreita (__gf.narrow), se a linha e o anuncio escolhido.
// Entrada: window.__GF_TP = saida de __gf.tp(n) ({ item, a, c, m }). Somente leitura: NAO clica em nada.
// Saida: JSON curto; so quando ok for true se pode rodar teleport-click.js (ele exige window.__GF_TP.ok).
(async () => {
  const TP = window.__GF_TP;
  if (!TP || !TP.item) return JSON.stringify({ ok: false, erro: 'faltou window.__GF_TP' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = s => String(s || '').toLowerCase().replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2').replace(/[^a-z0-9%.]+/g, '');
  const CUR = { exalted: 'exaltedorb', divine: 'divineorb', chaos: 'chaosorb', regal: 'regalorb', annul: 'orbofannulment', vaal: 'vaalorb', alch: 'orbofalchemy', aug: 'orbofaugmentation', transmute: 'orboftransmutation', mirror: 'mirrorofkalandra', 'exalted_divine': 'exaltedorb' };
  let rows = [];
  for (let i = 0; i < 12; i++) { // espera a lista carregar (ate ~12 s)
    rows = [...document.querySelectorAll('.resultset .row')].filter(r => r.getAttribute('data-id'));
    if (rows.length) break;
    await sleep(1000);
  }
  const mine = rows.filter(r => r.getAttribute('data-id') === TP.item);
  const out = { linhas: rows.length, achou: mine.length };
  if (mine.length !== 1) { out.ok = false; out.erro = 'tem que haver exatamente 1 linha com o id do anuncio'; return JSON.stringify(out); }
  const row = mine[0];
  const txt = norm(row.innerText);
  const pt = ((row.querySelector('.price') || {}).innerText || '').replace(/\s+/g, ' ');
  const m = pt.match(/(\d+(?:\.\d+)?)\s*×\s*(.+)$/);
  out.preco = pt.replace('Asking Price:', '').trim().slice(0, 30);
  const amountOk = !!m && Number(m[1]) === Number(TP.a);
  const curOk = !!m && (!CUR[TP.c] || norm(m[2]).includes(CUR[TP.c]));
  out.precoOk = amountOk && curOk;
  out.faltam = (TP.m || []).filter(x => !txt.includes(norm(x))).map(x => String(x).slice(0, 40));
  out.botoes = [...row.querySelectorAll('button')].filter(b => /Travel to Hideout/i.test(b.innerText || '')).length;
  out.ok = out.precoOk && out.faltam.length === 0 && out.botoes === 1;
  TP.ok = out.ok;
  return JSON.stringify(out);
})()
