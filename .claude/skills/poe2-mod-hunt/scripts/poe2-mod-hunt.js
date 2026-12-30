// poe2-mod-hunt.js v1 - acha no trade2 os itens mais baratos que tem um (ou mais) mods especificos. Somente leitura.
// Rodar na aba pathofexile.com/trade2/search/poe2/<liga> (Chrome logado).
// Entrada: window.__MH_CFG (config.json da skill) e window.__MH_REQ = { preset: 'cb-jewel' } ou
//          { mods: ['texto do trade, com #'], category: 'jewel', type: 'Ruby', maxPrice: { amount, currency }, status }.
// Uso: await window.__mh.run() -> resumo; __mh.list(1) -> lista numerada com os mods exatos; __mh.tp(n) / __mh.narrow(n)
//      devolvem os dados de conferencia do anuncio n (o clique de teleporte NAO faz parte desta skill).
(() => {
  if (window.__mh && window.__mh.version === 1) return 'mh ja carregado';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const DEF = { status: 'online', fetchN: 10, trollMult: 10, cacheMinutes: 10, currencies: ['exalted', 'divine', 'chaos', 'mirror', 'annul', 'regal', 'alch', 'vaal'], presets: {} };
  const CFG = () => Object.assign({}, DEF, window.__MH_CFG || {});
  const leagueName = () => CFG().league || decodeURIComponent(location.pathname.split('/')[4] || '');
  const clean = s => String(s && s.description != null ? s.description : s || '').replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2');
  const norm = s => clean(s).replace(/\+/g, '').replace(/\(Local\)/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const safe = s => String(s).replace(/[=&?]/g, ' ');
  const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // rate limit: aprende as regras dos headers e deixa 1 requisicao de folga por janela; 429 longo para tudo
  const RULES = { search: [[3, 5], [8, 10], [15, 60]], fetch: [[2, 2]], exchange: [[2, 5]], static: [[2, 3]] };
  const pol = {};
  const parseRules = h => (h || '').split(',').map(s => s.split(':').map(Number)).filter(a => a.length >= 2 && a[0] > 0 && a[1] > 0).map(a => [a[0], a[1]]);
  let S = { log: [] };
  async function call(kind, url, init) {
    const p = pol[kind] || (pol[kind] = { rules: RULES[kind], hits: [] });
    for (let attempt = 0; attempt < 3; attempt++) {
      for (;;) {
        const now = Date.now();
        p.hits = p.hits.filter(t => now - t < 130000);
        let wait = 0;
        for (const [max, per] of p.rules) {
          const keep = Math.max(1, max - 1), recent = p.hits.filter(t => now - t < per * 1000);
          if (recent.length >= keep) wait = Math.max(wait, recent[recent.length - keep] + per * 1000 - now + 150);
        }
        if (wait <= 0) break;
        await sleep(wait);
      }
      p.hits.push(Date.now());
      const r = await fetch(url, init);
      const rules = [...parseRules(r.headers.get('x-rate-limit-account')), ...parseRules(r.headers.get('x-rate-limit-ip'))];
      if (rules.length) p.rules = rules;
      if (r.status === 429) {
        const ra = Number(r.headers.get('retry-after') || '10');
        S.log.push('429 em ' + kind + ', espera ' + ra + 's');
        if (ra > 30) throw new Error('Limite do trade: espere ' + ra + 's e rode de novo');
        await sleep((ra + 1) * 1000);
        continue;
      }
      return r;
    }
    throw new Error('429 repetido em ' + kind);
  }
  async function jsonOf(r, what) { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(what + ' ' + r.status + ' ' + JSON.stringify(j.error || j).slice(0, 160)); return j; }
  const search = async body => jsonOf(await call('search', '/api/trade2/search/poe2/' + encodeURIComponent(leagueName()), post(body)), 'search');
  async function fetchItems(id, ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 10) out.push(...((await jsonOf(await call('fetch', '/api/trade2/fetch/' + ids.slice(i, i + 10).join(',') + '?query=' + id + '&realm=poe2'), 'fetch')).result || []).filter(Boolean));
    return out;
  }
  // cambio pro exalted: mediana dos 5 mais baratos do Bulk Exchange (so das moedas que aparecem na lista)
  async function rateEx(cur) {
    if (cur === 'exalted') return 1;
    if (S.rates[cur] !== undefined) return S.rates[cur];
    try {
      const j = await jsonOf(await call('exchange', '/api/trade2/exchange/poe2/' + encodeURIComponent(leagueName()), post({ query: { status: { option: 'online' }, have: ['exalted'], want: [cur] }, sort: { have: 'asc' }, engine: 'new' })), 'exchange');
      let p = Object.values(j.result || {}).slice(0, 10).map(x => x.listing && x.listing.offers && x.listing.offers[0]).filter(Boolean).map(o => o.exchange.amount / o.item.amount);
      const m = median(p); p = p.filter(v => v >= m * 0.5).sort((a, b) => a - b);
      S.rates[cur] = median(p.slice(0, 5));
    } catch (e) { S.log.push('taxa ' + cur + ' falhou: ' + e.message); S.rates[cur] = null; }
    return S.rates[cur];
  }

  // pedido -> mods, categoria, teto
  function request() {
    const R = Object.assign({}, window.__MH_REQ || {});
    const pre = R.preset ? (CFG().presets || {})[R.preset] : null;
    if (R.preset && !pre) throw new Error('preset desconhecido: ' + R.preset + ' (tem: ' + Object.keys(CFG().presets || {}).join(', ') + ')');
    const q = Object.assign({}, pre || {}, R);
    if (!q.mods || !q.mods.length) throw new Error('faltou mods (ou preset)');
    return q;
  }
  async function statIds(mods) {
    const j = await jsonOf(await call('static', '/api/trade2/data/stats'), 'stats');
    const all = []; for (const g of j.result || []) for (const e of g.entries || []) all.push(e);
    return mods.map(t => { const n = norm(t); const ids = [...new Set(all.filter(e => !/^pseudo\./.test(e.id) && norm(e.text) === n).map(e => e.id))]; return { text: t, ids }; });
  }
  function bodyOf(q, groups, extra) {
    const filters = {};
    if (q.category) filters.type_filters = { filters: { category: { option: q.category } } };
    if (q.maxPrice) filters.trade_filters = { filters: { price: { option: q.maxPrice.currency === 'exalted' ? 'exalted' : 'exalted_divine', max: q.maxEx } } };
    if (extra && extra.account) (filters.trade_filters || (filters.trade_filters = { filters: {} })).filters.account = { input: extra.account };
    const query = { status: { option: q.status || CFG().status }, stats: groups.map(g => ({ type: 'count', value: { min: 1 }, filters: g.ids.map(id => ({ id })) })), filters };
    if (q.type) query.type = q.type;
    if (q.name) query.name = q.name;
    return { query, sort: { price: 'asc' } };
  }
  const MODKEYS = [['enchantMods', 'A'], ['implicitMods', 'I'], ['fracturedMods', 'F'], ['craftedMods', 'C'], ['desecratedMods', 'D'], ['explicitMods', 'E'], ['runeMods', 'R']];
  function modsOf(it) {
    const seen = new Set(), out = [];
    for (const [k, t] of MODKEYS) for (const m of (it[k] || [])) { const x = clean(m); if (seen.has(x)) continue; seen.add(x); out.push({ t, x }); }
    return out;
  }
  function rowOf(x) {
    const it = x.item || {}, L = x.listing || {}, P = L.price || null;
    return { id: x.id, nm: it.name || '', base: it.baseType || it.typeLine || '', ilvl: it.ilvl, cor: !!it.corrupted, price: P ? { a: P.amount, c: P.currency } : null, acct: L.account && L.account.name, mods: modsOf(it), ex: null };
  }
  const KEY = 'mh_cache_v1';
  const cacheGet = k => { try { const c = JSON.parse(localStorage.getItem(KEY) || '{}'); const e = c[k]; return e && Date.now() - e.t < CFG().cacheMinutes * 60000 ? e.d : null; } catch (e) { return null; } };
  const cachePut = (k, d) => { try { const c = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const x of Object.keys(c)) if (Date.now() - c[x].t > 3600000) delete c[x]; c[k] = { t: Date.now(), d }; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* sem storage */ } };

  async function run() {
    S = { log: [], rates: {}, rows: [], q: null, body: null, id: null, total: 0, fromCache: false };
    try {
      const q = S.q = request();
      if (CFG().cacheMinutes > 0 && !q.noCache) {
        const c = cacheGet(JSON.stringify(q));
        if (c) { Object.assign(S, c, { fromCache: true, log: ['do cache'] }); return head(); }
      }
      S.groups = await statIds(q.mods);
      const miss = S.groups.filter(g => !g.ids.length);
      if (miss.length) throw new Error('mod sem stat no trade: ' + miss.map(g => g.text).join(' / '));
      S.divEx = await rateEx('divine');
      if (q.maxPrice) {
        const r = await rateEx(q.maxPrice.currency);
        if (r == null) throw new Error('sem cambio pra ' + q.maxPrice.currency);
        q.maxEx = Math.round(q.maxPrice.amount * r);
      }
      S.body = bodyOf(q, S.groups);
      const j = await search(S.body);
      S.id = j.id; S.total = j.total || 0;
      const items = await fetchItems(j.id, (j.result || []).slice(0, CFG().fetchN));
      S.rows = items.map(rowOf);
      for (const r of S.rows) if (r.price) { const k = await rateEx(r.price.c); r.ex = k == null ? null : r.price.a * k; }
      // suspeito = acima de trollMult x a mediana dos 3 mais baratos (o mais barato sozinho e instavel: 10 chaos ao lado de 1 div)
      const exs = S.rows.map(r => r.ex).filter(v => v != null).sort((a, b) => a - b);
      const ref = median(exs.slice(0, 3));
      for (const r of S.rows) r.troll = ref != null && r.ex != null && r.ex > ref * CFG().trollMult;
      // a ordenacao do trade e por preco equivalente; aqui reordena pelo cambio do Bulk Exchange e poe sem preco no fim
      S.rows.sort((a, b) => (a.ex == null) - (b.ex == null) || (a.ex || 0) - (b.ex || 0));
      if (CFG().cacheMinutes > 0 && !q.noCache) cachePut(JSON.stringify(Object.assign({}, q, { maxEx: undefined })), { rates: S.rates, rows: S.rows, q, body: S.body, id: S.id, total: S.total, divEx: S.divEx, groups: S.groups });
      return head();
    } catch (e) { S.erro = String(e.message || e); return JSON.stringify({ erro: S.erro, log: S.log.slice(-3) }); }
  }
  const fmtP = r => r.price ? r.price.a + ' ' + r.price.c + (r.ex != null && r.price.c !== 'divine' && S.divEx ? ' (' + (r.ex / S.divEx).toFixed(r.ex / S.divEx < 10 ? 2 : 0) + ' div)' : '') : 'sem preco';
  function head() {
    const q = S.q || {};
    return safe(JSON.stringify({ busca: q.label || q.mods, cat: q.category || null, base: q.type || null, teto: q.maxPrice ? q.maxPrice.amount + ' ' + q.maxPrice.currency : 'sem teto', total: S.total, lidos: S.rows.length, exPorDiv: S.divEx && Math.round(S.divEx), maisBarato: S.rows[0] ? fmtP(S.rows[0]) : null, suspeitos: S.rows.filter(r => r.troll).length, cache: S.fromCache, log: S.log.slice(-3) })).slice(0, 950);
  }
  const at = n => S.rows[Number(n) - 1];
  window.__mh = {
    version: 1, run, head,
    get state() { return S; },
    list(from) {
      const f = Math.max(1, Number(from) || 1); let out = '', last = f - 1;
      for (let i = f - 1; i < S.rows.length; i++) {
        const r = S.rows[i];
        const odd = r.price && !(CFG().currencies || []).includes(r.price.c);
        const ln = safe((i + 1) + ') ' + [r.nm, r.base, r.ilvl ? 'ilvl ' + r.ilvl : '', r.cor ? 'corrompido' : '', fmtP(r), odd ? 'MOEDA INCOMUM (cotada pelo Bulk Exchange)' : '', r.troll ? 'PRECO SUSPEITO' : ''].filter(Boolean).join(' | ') + '\n' + r.mods.map(m => '  ' + m.t + ' ' + m.x).join('\n') + '\n');
        if (out && (out + ln).length > 900) break;
        out += ln; last = i + 1;
      }
      return out + (last < S.rows.length ? '-> faltam ' + (S.rows.length - last) + ', list(' + (last + 1) + ')' : '(fim, ' + S.rows.length + ' de ' + S.total + ')');
    },
    // dados no formato do teleport-check.js da poe2-build-gear-finder ({ item, a, c, m })
    tp(n) { const r = at(n); if (!r) return 'numero invalido; total ' + S.rows.length; return safe(JSON.stringify({ item: r.id, a: r.price && r.price.a, c: r.price && r.price.c, m: r.mods.map(m => m.x).slice(0, 14) })); },
    async narrow(n) {
      const r = at(n); if (!r) return JSON.stringify({ erro: 'numero invalido; total ' + S.rows.length });
      if (!r.acct) return JSON.stringify({ erro: 'anuncio sem conta do vendedor' });
      try { const j = await search(bodyOf(S.q, S.groups, { account: r.acct })); return JSON.stringify({ n: Number(n), item: r.id, busca: j.id, total: j.total, achou: (j.result || []).includes(r.id), liga: leagueName() }); } catch (e) { return JSON.stringify({ erro: String(e.message || e) }); }
    }
  };
  return 'mh v1 carregado';
})()
