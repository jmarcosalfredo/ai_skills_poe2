// poe2-quote.js v3 - cotacao de itens da loja do PoE2 (rodar na aba pathofexile.com/trade2, logado).
// Pilhas (Bulk Exchange) e taxas de moeda vem do poe.ninja quando window.__POE2_NINJA estiver preenchido.
(() => {
  if (window.__poe2 && window.__poe2.version === 3) return 'poe2 helper ja carregado';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const CFG = () => Object.assign({ account: '', shopTab: '', status: 'securable', top: 5, tolerance: 0.9, maxMods: 4, useNinja: true }, window.__POE2_CFG || {});
  const leagueName = () => CFG().league || decodeURIComponent(location.pathname.split('/')[4] || '');
  const NINJA_TYPES = ['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium', 'Forgemarks'];
  const DEFAULT_RULES = { search: [[3, 5], [8, 10], [15, 60]], fetch: [[2, 2]], exchange: [[2, 5]], static: [[2, 3]] };
  const pol = {};
  const fresh = () => ({ phase: 'init', entries: [], rows: [], i: 0, rates: {}, log: [], shopTotal: 0, static: null, rateSrc: 'Bulk Exchange' });
  let state = fresh();
  const parseRules = h => (h || '').split(',').map(s => s.split(':').map(Number)).filter(a => a.length >= 2 && a[0] > 0 && a[1] > 0).map(a => [a[0], a[1]]);
  const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  // poe.ninja: window.__POE2_NINJA = { val: { id: valor em divine } } (preenchido a partir de uma aba do poe.ninja; ver SKILL.md)
  const ninjaOn = () => !!(CFG().useNinja !== false && window.__POE2_NINJA && window.__POE2_NINJA.val && window.__POE2_NINJA.val.exalted);
  const ninjaVal = id => (ninjaOn() && window.__POE2_NINJA.val[id] != null) ? window.__POE2_NINJA.val[id] : null;
  const ninjaEx = id => { const v = ninjaVal(id); return v == null ? null : v / window.__POE2_NINJA.val.exalted; };

  // Chamada com controle de rate limit: aprende as regras dos headers e deixa 1 requisicao de folga por janela.
  async function call(kind, url, init) {
    const p = pol[kind] || (pol[kind] = { rules: DEFAULT_RULES[kind], hits: [] });
    for (let attempt = 0; attempt < 3; attempt++) {
      for (;;) {
        const now = Date.now();
        p.hits = p.hits.filter(t => now - t < 130000);
        let wait = 0;
        for (const [max, per] of p.rules) {
          const keep = Math.max(1, max - 1);
          const recent = p.hits.filter(t => now - t < per * 1000);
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
        state.log.push('429 em ' + kind + ', espera ' + ra + 's');
        if (ra > 30) throw new Error('Limite do trade: espere ' + ra + 's e rode step() de novo');
        await sleep((ra + 1) * 1000);
        continue;
      }
      return r;
    }
    throw new Error('429 repetido em ' + kind);
  }

  async function search(query) {
    const r = await call('search', '/api/trade2/search/poe2/' + encodeURIComponent(leagueName()), post({ query, sort: { price: 'asc' } }));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('search ' + r.status + ' ' + JSON.stringify(j.error || j).slice(0, 200));
    return j;
  }
  async function fetchItems(id, ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 10) {
      const r = await call('fetch', '/api/trade2/fetch/' + ids.slice(i, i + 10).join(',') + '?query=' + id + '&realm=poe2');
      if (!r.ok) throw new Error('fetch ' + r.status);
      const j = await r.json();
      out.push(...(j.result || []).filter(Boolean));
    }
    return out;
  }
  // Bulk Exchange do jogo: preco em exalted por unidade; descarta ofertas-isca (< 50% da mediana das 10 primeiras)
  async function exchangeOffers(wantId) {
    const r = await call('exchange', '/api/trade2/exchange/poe2/' + encodeURIComponent(leagueName()), post({ query: { status: { option: 'online' }, have: ['exalted'], want: [wantId] }, sort: { have: 'asc' }, engine: 'new' }));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('exchange ' + r.status + ' ' + JSON.stringify(j.error || j).slice(0, 150));
    let prices = Object.values(j.result || {}).slice(0, 10).map(x => x.listing && x.listing.offers && x.listing.offers[0]).filter(Boolean).map(o => o.exchange.amount / o.item.amount);
    const m = median(prices);
    prices = prices.filter(p => p >= m * 0.5).sort((a, b) => a - b);
    return { id: j.id, total: j.total || 0, prices };
  }
  async function staticInfo(text) {
    if (!state.static) {
      const r = await call('static', '/api/trade2/data/static');
      const j = await r.json();
      state.static = {};
      for (const g of (j.result || [])) for (const e of (g.entries || [])) state.static[e.text] = { id: e.id, group: g.id };
    }
    return state.static[text] || null;
  }

  function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  const clean = s => String(s || '').replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2');
  function numFromDesc(d) {
    const s = clean(d);
    const m = s.match(/adds\s+(-?[\d.]+)\s+to\s+(-?[\d.]+)/i);
    if (m) return (parseFloat(m[1]) + parseFloat(m[2])) / 2;
    const n = s.match(/-?\d+(\.\d+)?/);
    return n ? parseFloat(n[0]) : null;
  }
  function stackOf(it) {
    const p = (it.properties || []).find(x => x.name === 'Stack Size');
    const v = p && p.values && p.values[0] && p.values[0][0];
    const m = v && String(v).replace(/,/g, '').match(/^\d+/);
    return m ? parseInt(m[0], 10) : 1;
  }
  const kindOf = it => (it.frameType === 5 || (it.properties || []).some(p => p.name === 'Stack Size')) ? 'stack'
    : it.rarity === 'Unique' ? 'unique' : (it.rarity === 'Rare' || it.rarity === 'Magic') ? 'mods' : 'other';

  function pickMods(it) {
    const hs = (it.extended && it.extended.hashes && it.extended.hashes.explicit) || [];
    const c = CFG(), out = [];
    for (const [id, idxs] of hs) {
      const mod = (it.explicitMods || [])[idxs[0]];
      if (!mod) continue;
      const t = (mod.mods && mod.mods[0] && mod.mods[0].tier) || '';
      const tier = parseInt(String(t).replace(/\D/g, ''), 10) || 99;
      const val = numFromDesc(mod.description);
      out.push({ id, tier, val, min: val == null ? null : Math.floor(val * c.tolerance * 10) / 10, desc: clean(mod.description) });
    }
    out.sort((a, b) => a.tier - b.tier);
    return out.slice(0, c.maxMods);
  }
  function buildAttempts(it, kind) {
    if (kind === 'unique') return [{ nivel: 0, nota: 'busca por nome; ignora rolagem', query: { name: it.name, type: it.typeLine, stats: [{ type: 'and', filters: [] }] } }];
    const mods = pickMods(it), K = mods.length;
    if (!K) return [];
    const f = () => mods.map(m => (m.min == null ? { id: m.id, disabled: false } : { id: m.id, value: { min: m.min }, disabled: false }));
    const names = mods.map(m => m.desc).join(' | ');
    const at = [{ nivel: 0, nota: 'todos os ' + K + ' mods (>=90%): ' + names, query: { type: it.baseType, stats: [{ type: 'and', filters: f() }] } }];
    if (K >= 3) at.push({ nivel: 1, nota: 'pelo menos ' + (K - 1) + ' de ' + K + ' mods: ' + names, query: { type: it.baseType, stats: [{ type: 'count', value: { min: K - 1 }, filters: f() }] } });
    if (K >= 4) at.push({ nivel: 2, nota: 'pelo menos ' + (K - 2) + ' de ' + K + ' mods: ' + names, query: { type: it.baseType, stats: [{ type: 'count', value: { min: K - 2 }, filters: f() }] } });
    return at;
  }

  const r1 = x => x == null ? null : Math.round(x * 10) / 10, r3 = x => x == null ? null : Math.round(x * 1000) / 1000;

  async function gather(entry) {
    const it = entry.item, kind = kindOf(it), c = CFG();
    const st = entry.listing.stash || {};
    const base = { nome: it.name || it.typeLine, base: it.baseType, tipo: kind, pos: [st.x, st.y] };
    if (kind === 'other') return { ...base, nota: 'item normal, sem cotacao automatica' };
    if (kind === 'stack') {
      const si = await staticInfo(it.baseType);
      if (!si) return { ...base, nota: 'sem id no Bulk Exchange; cotar na mao' };
      let o = null;
      try { o = await exchangeOffers(si.id); } catch (e) { state.log.push('exchange ' + it.baseType + ': ' + e.message); }
      const nx = ninjaEx(si.id);
      if (nx != null) {
        return { ...base, nivel: 0, exchange: true, fonte: 'poe.ninja', total: o ? o.total : 0, searchId: o && o.id, meuStack: stackOf(it), unitPrices: [nx],
          nota: 'poe.ninja (preco medio de mercado, atualiza ~1x/h)' + (o && o.prices.length ? '; mais barato no Bulk Exchange: ' + r1(o.prices[0]) + ' ex' : '') };
      }
      if (!o) return { ...base, nota: 'sem preco (poe.ninja sem o item e Bulk Exchange falhou)' };
      return { ...base, nivel: 0, nota: 'Bulk Exchange, preco por unidade (ofertas-isca descartadas); poe.ninja sem o item', exchange: true, total: o.total, searchId: o.id, meuStack: stackOf(it), unitPrices: o.prices };
    }
    const attempts = buildAttempts(it, kind);
    if (!attempts.length) return { ...base, nota: 'sem mods explicitos pra buscar' };
    let best = null;
    for (const at of attempts) {
      const s = await search({ status: { option: c.status }, ...at.query });
      const cand = { at, id: s.id, total: s.total || 0, ids: s.result || [] };
      if (!best || cand.total > best.total || cand.total >= 5) best = cand;
      if (cand.total >= 5) break;
    }
    const got = best.ids.length ? await fetchItems(best.id, best.ids.slice(0, 10)) : [];
    return {
      ...base, nivel: best.at.nivel, nota: best.at.nota, total: best.total, searchId: best.id, meuStack: 1,
      comps: got.map(e => ({ a: e.listing.price && e.listing.price.amount, c: e.listing.price && e.listing.price.currency, conta: e.listing.account && e.listing.account.name }))
    };
  }

  async function exRate(cur) {
    try {
      const o = await exchangeOffers(cur);
      const m = median(o.prices.slice(0, 5));
      if (m == null) state.log.push('sem taxa para ' + cur);
      return m;
    } catch (e) { state.log.push('taxa ' + cur + ' falhou: ' + e.message); return null; }
  }
  async function ensureRates() {
    const need = new Set(['divine']);
    for (const r of state.rows) for (const x of (r.comps || [])) if (x.c) need.add(x.c);
    state.rates.exalted = 1; need.delete('exalted');
    state.rateSrc = ninjaOn() ? 'poe.ninja' : 'Bulk Exchange';
    for (const cur of need) {
      if (state.rates[cur] !== undefined) continue;
      const nx = ninjaEx(cur);
      if (nx != null) { state.rates[cur] = nx; continue; }
      if (ninjaOn()) state.log.push('poe.ninja sem taxa para ' + cur + '; usando Bulk Exchange');
      state.rates[cur] = await exRate(cur);
    }
  }
  function finalize() {
    const c = CFG(), lg = encodeURIComponent(leagueName()), dv = state.rates.divine;
    const rows = state.rows.map(r => {
      if (!r.comps && !r.unitPrices) return r;
      const vals = (r.unitPrices ? r.unitPrices : r.comps.filter(x => x.a != null && state.rates[x.c] && x.conta !== c.account).map(x => x.a * state.rates[x.c]).sort((a, b) => a - b)).slice(0, c.top);
      const n = vals.length, k = r.meuStack || 1, med = n ? median(vals) * k : null;
      let conf = r.fonte === 'poe.ninja' ? 'alta' : r.tipo === 'mods' ? (r.nivel === 0 ? (r.total >= 5 ? 'media' : 'baixa') : r.nivel === 1 ? 'baixa' : 'muito baixa') : (n >= 5 ? 'alta' : n >= 3 ? 'media' : 'baixa');
      if (!n) conf = 'sem dados';
      return { nome: r.nome, base: r.base, tipo: r.tipo, pos: r.pos, anuncios: r.total, usados: n, minEx: r1(n ? vals[0] * k : null), maxEx: r1(n ? vals[n - 1] * k : null), medEx: r1(med), medDiv: r3(med != null && dv ? med / dv : null), confianca: conf, fonte: r.fonte || 'trade', nota: r.nota, url: r.searchId ? 'https://www.pathofexile.com/trade2/' + (r.exchange ? 'exchange' : 'search') + '/poe2/' + lg + '/' + r.searchId : null };
    });
    rows.sort((a, b) => (b.medEx || 0) - (a.medEx || 0));
    return rows;
  }
  const progress = () => ({ done: false, fase: state.phase, itensFeitos: state.i, itensTotal: state.entries.length, log: state.log });

  async function step(budgetMs = 20000) {
    const t0 = Date.now(), c = CFG();
    if (state.phase === 'init') {
      if (!c.account || !c.shopTab) throw new Error('Defina window.__POE2_CFG com account e shopTab');
      const s = await search({ status: { option: 'any' }, filters: { trade_filters: { filters: { account: { input: c.account } } } } });
      state.shopTotal = s.total || 0;
      if (state.shopTotal > 100) state.log.push('AVISO: conta tem ' + state.shopTotal + ' anuncios; so os 100 primeiros foram lidos');
      const all = await fetchItems(s.id, s.result || []);
      state.entries = all.filter(e => e.listing.stash && e.listing.stash.name === c.shopTab);
      state.phase = 'ninja';
    }
    if (state.phase === 'ninja') {
      const nj = window.__POE2_NINJA;
      if (c.useNinja !== false && !nj) {
        const types = new Set(['Currency']), ids = new Set(['divine', 'exalted', 'chaos', 'regal', 'alch', 'annul', 'aug', 'transmute', 'vaal', 'chance']);
        for (const e of state.entries) if (kindOf(e.item) === 'stack') { const si = await staticInfo(e.item.baseType); if (si) { ids.add(si.id); if (NINJA_TYPES.includes(si.group)) types.add(si.group); } }
        return { done: false, needNinja: true, league: leagueName(), types: [...types], ids: [...ids], msg: 'Na aba do poe.ninja, buscar cada tipo, juntar primaryValue por id (so os ids pedidos) e core.rates.exalted; gravar aqui window.__POE2_NINJA = { val } (val.exalted = 1/rates.exalted) e chamar step() de novo. Ou window.__POE2_NINJA = { skip: true } pra usar so o trade.' };
      }
      state.phase = 'items';
    }
    while (state.phase === 'items' && state.i < state.entries.length) {
      if (Date.now() - t0 > budgetMs) return progress();
      state.rows.push(await gather(state.entries[state.i]));
      state.i++;
    }
    if (state.phase === 'items') state.phase = 'rates';
    if (state.phase === 'rates') { await ensureRates(); state.phase = 'done'; }
    return { done: true, league: leagueName(), anunciosNaConta: state.shopTotal, itensNaAba: state.entries.length, fonteTaxas: state.rateSrc, taxasEx: state.rates, itens: finalize(), log: state.log };
  }
  window.__poe2 = { version: 3, step, reset: () => { state = fresh(); return 'ok'; }, get state() { return state; } };
  return 'poe2 helper v3 carregado';
})()
