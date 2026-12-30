// poe2-gear-finder.js v3 - acha pecas parecidas com o template de uma build (Mobalytics) dentro de um orcamento.
// Rodar na aba pathofexile.com/trade2 (Chrome logado). Somente leitura.
// Entrada: window.__GF_TEMPLATE (saida de read-mobalytics.js), window.__GF_CFG (config.json + budgetDiv do pedido),
//          window.__POE2_NINJA opcional ({ val: { id: valor em divine } }), igual a skill poe2-trade-check.
// Uso: await window.__gf.step(15000) ate { done: true }; depois window.__gf.head(), .table(i), .anchor(), .ids().
(() => {
  if (window.__gf && window.__gf.version === 3) return 'gf helper ja carregado';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const DEF = {
    budget: { amount: 4, currency: 'divine' }, top: 5, floor: 0.2, anchorBelow: 0.8, status: 'securable', useNinja: true, fetchN: 10, fetchWeighted: 30,
    weights: { level: 3, base: 5, mod: 1 },
    mainTiers: [{ miss: 0, ratio: 0.8 }, { miss: 1, ratio: 0.6 }, { miss: null }],
    levelAlso: { 'Level of all Melee Skills': ['Level of all Attack Skills'] },
    exclude: [],
    secondary: { default: ['Accuracy Rating', 'per enemy killed', 'per Enemy Hit', 'Leech', 'Light Radius', 'Attribute Requirements', 'Stun Threshold', 'maximum Mana', 'Splash', 'Maximum Rage'] }
  };
  const CFG = () => {
    const c = Object.assign({}, DEF, window.__GF_CFG || {});
    const g = window.__GF_CFG || {};
    if (g.budgetDiv != null && g.budget == null) c.budget = { amount: g.budgetDiv, currency: 'divine' }; // compat: budgetDiv antigo
    return c;
  };
  const leagueName = () => CFG().league || decodeURIComponent(location.pathname.split('/')[4] || '');
  const DEFAULT_RULES = { search: [[3, 5], [8, 10], [15, 60]], fetch: [[2, 2]], exchange: [[2, 5]], static: [[2, 3]] };
  const pol = {};
  const parseRules = h => (h || '').split(',').map(s => s.split(':').map(Number)).filter(a => a.length >= 2 && a[0] > 0 && a[1] > 0).map(a => [a[0], a[1]]);
  const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const fresh = () => ({ phase: 'init', T: null, C: null, dict: {}, plan: [], pi: 0, rates: {}, log: [], fullAt: {}, divEx: null, capEx: null, anchorDone: false, erro: null });
  let S = fresh();

  // copia do resultado no sessionStorage da aba (sobrevive a navegar na mesma aba): so o que list/mods/tp/narrow precisam
  const KEY = 'gf_state_v1';
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ v: 1, t: Date.now(), S: { T: S.T, plan: S.plan.map(p => ({ k: p.k, tier: p.tier, anchor: !!p.anchor, id: p.id, total: p.total, skipped: !!p.skipped, viol: p.viol, body: p.body, rows: p.rows })), rates: S.rates, divEx: S.divEx, capEx: S.capEx, sortKind: S.sortKind, tiers: S.tiers, nm: S.C ? S.C.main.length : 0, ns: S.C ? S.C.secondary.length : 0 } })); } catch (e) { S.log.push('sem sessionStorage: ' + e.message); } };
  const clean = s => String(s || '').replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2');
  const norm = s => clean(s).replace(/\+/g, '').replace(/\(Local\)/gi, '').replace(/\s+/g, ' ').trim();
  const shortOf = l => l.replace(/[#%]/g, '').replace(/\s+/g, ' ').trim().slice(0, 34);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rxOf = label => new RegExp('^' + esc(label).replace(/#/g, '(-?\\d+(?:\\.\\d+)?)'), 'i');
  function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function listFor(spec, slot) {
    if (Array.isArray(spec)) return spec.slice();
    spec = spec || {};
    const keys = ['default']; if (slot) { keys.push(slot.split('.')[0]); keys.push(slot); }
    let acc = [];
    for (const k of keys) for (const p of (spec[k] || [])) {
      if (p[0] === '!') acc = acc.filter(x => x !== p.slice(1)); else if (!acc.includes(p)) acc.push(p);
    }
    return acc;
  }

  // poe.ninja (opcional): window.__POE2_NINJA = { val: { id: valor em divine } }
  const ninjaOn = () => !!(CFG().useNinja !== false && window.__POE2_NINJA && window.__POE2_NINJA.val && window.__POE2_NINJA.val.exalted);
  const ninjaEx = id => { if (!ninjaOn()) return null; const v = window.__POE2_NINJA.val[id]; return v == null ? null : v / window.__POE2_NINJA.val.exalted; };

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
        S.log.push('429 em ' + kind + ', espera ' + ra + 's');
        if (ra > 30) throw new Error('Limite do trade: espere ' + ra + 's e rode step() de novo');
        await sleep((ra + 1) * 1000);
        continue;
      }
      return r;
    }
    throw new Error('429 repetido em ' + kind);
  }
  async function search(body) {
    const r = await call('search', '/api/trade2/search/poe2/' + encodeURIComponent(leagueName()), post(body));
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
  async function exchangeOffers(wantId) {
    const r = await call('exchange', '/api/trade2/exchange/poe2/' + encodeURIComponent(leagueName()), post({ query: { status: { option: 'online' }, have: ['exalted'], want: [wantId] }, sort: { have: 'asc' }, engine: 'new' }));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('exchange ' + r.status + ' ' + JSON.stringify(j.error || j).slice(0, 150));
    let prices = Object.values(j.result || {}).slice(0, 10).map(x => x.listing && x.listing.offers && x.listing.offers[0]).filter(Boolean).map(o => o.exchange.amount / o.item.amount);
    const m = median(prices);
    prices = prices.filter(p => p >= m * 0.5).sort((a, b) => a - b);
    return { prices };
  }
  async function rateEx(cur) {
    if (cur === 'exalted') return (S.rates.exalted = 1);
    if (S.rates[cur] !== undefined) return S.rates[cur];
    const nx = ninjaEx(cur);
    if (nx != null) return (S.rates[cur] = nx);
    try { const o = await exchangeOffers(cur); const m = median(o.prices.slice(0, 5)); if (m == null) S.log.push('sem taxa para ' + cur); return (S.rates[cur] = m); } catch (e) { S.log.push('taxa ' + cur + ' falhou: ' + e.message); return (S.rates[cur] = null); }
  }

  // ---- template -> eixos ----
  function axesOf(T) {
    const st = {};
    for (const s of (T.stats || [])) { const i = s.lastIndexOf(':'); if (i > 0) st[s.slice(0, i)] = parseFloat(s.slice(i + 1)); }
    const fam = (T.cat || '').split('.')[0];
    if (fam === 'weapon') {
      const mn = st['Minimum Physical Damage'], mx = st['Maximum Physical Damage'], sp = st['Weapon Speed'];
      return (mn != null && mx != null && sp) ? [{ key: 'pdps', value: (mn + mx) / 2 * sp, label: 'pDPS' }] : [];
    }
    if (fam === 'armour') {
      const out = [];
      if (st['Armour']) out.push({ key: 'ar', value: st['Armour'], label: 'armadura' });
      if (st['Evasion Rating']) out.push({ key: 'ev', value: st['Evasion Rating'], label: 'evasao' });
      if (st['Energy Shield']) out.push({ key: 'es', value: st['Energy Shield'], label: 'escudo' });
      return out;
    }
    return [];
  }
  const covers = (fam, l) => fam === 'weapon' ? /Physical Damage|Attack Speed/i.test(l) : fam === 'armour' ? /^(#% increased|# to( maximum)?) (Armour|Evasion|Energy Shield)/i.test(l) : false;
  function classify(T) {
    const fam = (T.cat || '').split('.')[0];
    const sec = listFor(CFG().secondary, T.cat).map(s => new RegExp(s, 'i'));
    const axes = axesOf(T);
    const C = { fam, axes, level: [], covered: [], secondary: [], main: [] };
    for (const f of (T.filters || [])) {
      const label = norm((S.dict[f.id] || {}).text || '');
      const e = { id: f.id, min: f.min, label, short: shortOf(label || f.id), rx: label ? rxOf(label) : null };
      if (!label) C.main.push(e);
      else if (/Level of/i.test(label)) C.level.push(e);
      else if (axes.length && covers(fam, label)) C.covered.push(e);
      else if (sec.some(r => r.test(label))) C.secondary.push(e);
      else C.main.push(e);
    }
    const dtexts = (T.desc || []).map(norm);
    for (const e of [...C.main, ...C.covered, ...C.secondary, ...C.level]) {
      const v = e.rx || /^pseudo\./.test(e.id) ? valueOf(dtexts, e) : null;
      e.ref = v > 0 ? v : (e.min != null ? e.min : null);
    }
    C.level.sort((a, b) => (b.min || 0) - (a.min || 0));
    while (C.level.length > 1) C.main.push(C.level.pop());
    return C;
  }
  // Niveis equivalentes (config levelAlso): ex. '+# to Level of all Attack Skills' tambem sobe uma skill Melee de ataque (Eviscerate).
  // O nivel do item passa a ser a soma do mod do template com os equivalentes; a busca aceita qualquer um deles >= degrau
  // (grupo count min 1, com todas as variantes do stat: explicit, crafted, fractured, desecrated...).
  function linkLevelAlso(C, all) {
    const lv = C && C.level[0]; if (!lv || !lv.label) return;
    const alias = [];
    for (const [k, v] of Object.entries(CFG().levelAlso || {})) if (lv.label.toLowerCase().includes(k.toLowerCase())) for (const a of v) if (!alias.includes(a)) alias.push(a);
    if (!alias.length) return;
    const nl = norm(lv.label).toLowerCase();
    lv.alts = alias.map(a => { const label = norm(lv.label.replace(/Level of .*$/i, a)); return { label, rx: rxOf(label) }; });
    const texts = new Set([nl, ...lv.alts.map(a => a.label.toLowerCase())]);
    lv.ids = [...new Set(all.filter(e => !/^pseudo\./.test(e.id) && texts.has(norm(e.text).toLowerCase())).map(e => e.id))];
    lv.short = shortOf(lv.label) + (lv.alts.length ? ' (+' + lv.alts.map(a => a.label.replace(/^.*Level of all /i, '')).join('/') + ')' : '');
  }
  // Mods proibidos (config exclude, texto do trade com #): ex. 'Can have # additional Crafted Modifier' quando a outra arma ja tem
  // e o jogo nao deixa equipar duas. Vira um grupo 'not' com todas as variantes do stat, e a linha local tambem e descartada.
  function linkExclude(all) {
    const ex = (CFG().exclude || []).map(t => norm(t).toLowerCase());
    S.excl = ex.length ? [...new Set(all.filter(e => !/^pseudo\./.test(e.id) && ex.includes(norm(e.text).toLowerCase())).map(e => e.id))] : [];
    S.exclRx = ex.map(t => rxOf(t));
    if (ex.length && !S.excl.length) S.log.push('exclude sem stat no trade: ' + ex.join(' / '));
  }
  const excluded = it => (S.exclRx || []).length && allMods(it).some(m => S.exclRx.some(r => r.test(norm(m.x))));
  // nivel do item: mod do template + equivalentes (levelAlso)
  function levelOf(texts, lv) { let v = valueOf(texts, lv) || 0; for (const a of (lv.alts || [])) v += valueOf(texts, a) || 0; return v; }

  // ---- leitura dos mods de um item do trade ----
  function modTexts(it) {
    const out = [];
    for (const k of ['explicitMods', 'implicitMods', 'fracturedMods', 'craftedMods', 'desecratedMods']) for (const m of (it[k] || [])) out.push(norm(typeof m === 'string' ? m : (m && m.description)));
    // runas e encantamentos: o pseudo de resistencia total do trade soma isso (visto ao vivo: bota com 12 explicito + 18 de runa = 30 no trade)
    out.extra = [];
    for (const k of ['runeMods', 'enchantMods']) for (const m of (it[k] || [])) out.extra.push(norm(typeof m === 'string' ? m : (m && m.description)));
    return out;
  }
  // todos os mods do item, com o tipo: I implicito, E explicito, F fraturado, C crafted, D desecrated, R runa, A encantamento
  const KINDS = [['implicitMods', 'I'], ['explicitMods', 'E'], ['fracturedMods', 'F'], ['craftedMods', 'C'], ['desecratedMods', 'D'], ['runeMods', 'R'], ['enchantMods', 'A']];
  function allMods(it) {
    const out = [];
    for (const [k, t] of KINDS) for (const m of (it[k] || [])) { const x = clean(typeof m === 'string' ? m : (m && (m.description || m.text || ''))).replace(/\s+/g, ' ').trim(); if (x) out.push({ t, x }); }
    // fraturado, crafted e desecrated tambem aparecem em explicitMods: fica so a linha com o tipo mais especifico
    const special = new Set(out.filter(m => 'FCD'.includes(m.t)).map(m => m.x));
    return out.filter(m => !(m.t === 'E' && special.has(m.x)));
  }
  function valueOf(texts, f) {
    if (/^pseudo\.pseudo_total_elemental_resistance/.test(f.id)) {
      let sum = 0;
      for (const t of texts.concat(texts.extra || [])) {
        const m = t.match(/^(-?\d+)% to (.+?) Resistances?$/i);
        if (!m || /chaos/i.test(m[2])) continue;
        sum += Number(m[1]) * (/all Elemental/i.test(m[2]) ? 3 : (m[2].match(/Fire|Cold|Lightning/gi) || []).length);
      }
      return sum;
    }
    if (/^pseudo\./.test(f.id) || !f.rx) return null;
    for (const t of texts) {
      const m = t.match(f.rx);
      if (m) { const n = m.slice(1).map(Number); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : 1; }
    }
    return 0;
  }
  const ratio = (v, min) => min == null ? (v > 0 ? 1 : 0) : Math.min(1, v / min);

  // ---- plano de buscas ----
  // piso de um mod numa etapa: fracao do valor do template (inteiro quando >= 10, uma casa antes disso)
  const floorV = (ref, ratio) => { const v = ref * ratio; return v >= 10 ? Math.floor(v) : Math.max(0.1, Math.round(v * 10) / 10); };
  function makePlan() {
    const cfg = CFG(), T = S.T, C = S.C;
    const budget = S.capEx;
    if (T.unique) {
      const query = { status: { option: cfg.status }, name: T.uname || T.name, stats: [{ type: 'and', filters: [] }], filters: { type_filters: { filters: { rarity: { option: 'unique' } } }, trade_filters: { filters: { price: { option: 'exalted_divine', max: budget } } } } };
      return [{ k: null, tier: 0, body: { query, sort: { price: 'asc' } } }];
    }
    const lv = C.level[0] || null;
    const lm = lv ? Math.max(1, Math.round(lv.min || 1)) : 0;
    const ks = lv ? Array.from({ length: lm + 1 }, (_, i) => lm - i).slice(0, 6) : [null];
    const pd = C.axes.length === 1 && C.axes[0].key === 'pdps';
    // mods principais que o trade sabe filtrar (pseudo so de resistencia total)
    const M = C.main.filter(f => f.ref != null && !(/^pseudo\./.test(f.id) && !/total_elemental_resistance/.test(f.id)));
    // etapas de afrouxamento dos mods principais: todos >= X% do template, depois todos menos N, depois so pesos (piso de semelhanca local)
    const tiers = [];
    if (M.length) {
      for (const t of (cfg.mainTiers || [])) {
        if (t.miss == null) { tiers.push({ kind: 'weight' }); continue; }
        if (M.length - t.miss < 1) continue;
        tiers.push({ kind: t.miss === 0 ? 'and' : 'count', miss: t.miss, ratio: t.ratio });
      }
      if (!tiers.length || tiers[tiers.length - 1].kind !== 'weight') tiers.push({ kind: 'weight' });
    } else tiers.push({ kind: 'none' });
    const wf = M.map(f => ({ id: f.id, value: { weight: Math.max(1, Math.round(1000 / f.ref)) } }));
    const useW = !pd && wf.length > 0;
    S.sortKind = pd ? 'pdps' : (useW ? 'soma ponderada' : 'preco');
    S.wf = useW ? wf : [];
    S.tiers = tiers;
    const build = (k, cap, tier) => {
      const tf = { rarity: { option: 'rare' } }; if (T.cat) tf.category = { option: T.cat };
      const filters = { type_filters: { filters: tf } };
      if (cap) filters.trade_filters = { filters: { price: { option: 'exalted_divine', max: cap } } };
      const eqf = {}; for (const a of C.axes) eqf[a.key] = { min: Math.max(1, Math.floor(a.value * cfg.floor)) };
      if (Object.keys(eqf).length) filters.equipment_filters = { filters: eqf };
      // statgroup.N indexa so os grupos de PESO (verificado ao vivo: com 1 grupo de peso e mais grupos and/count, so statgroup.0 existe)
      const stats = [];
      if (k && lv.ids && lv.ids.length > 1) stats.push({ type: 'count', filters: lv.ids.map(id => ({ id, value: { min: k } })), value: { min: 1 } });
      else if (k) stats.push({ type: 'and', filters: [{ id: lv.id, value: { min: k } }] });
      if (tier.kind === 'and') stats.push({ type: 'and', filters: M.map(f => ({ id: f.id, value: { min: floorV(f.ref, tier.ratio) } })) });
      else if (tier.kind === 'count') stats.push({ type: 'count', filters: M.map(f => ({ id: f.id, value: { min: floorV(f.ref, tier.ratio) } })), value: { min: M.length - tier.miss } });
      if (S.excl && S.excl.length) stats.push({ type: 'not', filters: S.excl.map(id => ({ id })) });
      if (useW) stats.push({ type: 'weight', filters: wf, value: { min: 1 } });
      if (!stats.length) stats.push({ type: 'and', filters: [] });
      const sort = pd ? { pdps: 'desc' } : (useW ? { 'statgroup.0': 'desc' } : { price: 'asc' });
      const query = { status: { option: cfg.status }, stats, filters };
      if (cfg.baseType) query.type = cfg.baseType; // base exata (ex.: 'Greatsword'), quando o usuario quer a mesma base e nao so a categoria
      return { query, sort };
    };
    S.build = build; S.lvMax = ks[0];
    const out = [];
    for (const k of ks) tiers.forEach((t, ti) => out.push({ k, tier: ti, body: build(k, budget, t) }));
    return out;
  }

  // valor que a skill leu pra cada filtro do template: 'Resistance total 30/31'. Serve pra conferir a conta contra o item.
  function calcOf(it, texts) {
    const C = S.C; if (!C) return '';
    const parts = [];
    for (const f of [...C.level, ...C.main]) { const v = C.level.includes(f) ? levelOf(texts, f) : valueOf(texts, f); if (v == null) continue; parts.push(shortOf(f.label || f.id).replace(/^to /, '').slice(0, 20) + ' ' + Math.round(v * 10) / 10 + '/' + (f.ref != null ? Math.round(f.ref * 10) / 10 : '?')); }
    for (const a of C.axes) { const v = Number(it.extended && it.extended[a.key]) || 0; parts.push(a.label + ' ' + Math.round(v) + '/' + Math.round(a.value)); }
    return parts.join(', ');
  }
  function rowOf(x) {
    const it = x.item, texts = modTexts(it), C = S.C, W = CFG().weights;
    if (!C) { const q = x.listing && x.listing.price; const e = q && S.rates[q.currency] != null ? q.amount * S.rates[q.currency] : null; return { id: x.id, sim: null, info: { ax: [], lv: null, mods: [] }, sec: 0, price: q ? { a: q.amount, c: q.currency } : null, ex: e, nm: it.name || '' }; }
    const comps = [], info = { lv: null, ax: [], mods: [] };
    if (C.level[0]) { const v = levelOf(texts, C.level[0]); info.lv = v; comps.push({ w: W.level, r: ratio(v || 0, C.level[0].min) }); }
    for (const a of C.axes) { const v = Number(it.extended && it.extended[a.key]) || 0; info.ax.push(a.label + ' ' + Math.round(v) + ' (' + Math.round(100 * v / a.value) + '%)'); comps.push({ w: W.base / C.axes.length, r: Math.min(1, v / a.value) }); }
    for (const f of C.main) { const v = valueOf(texts, f); if (v == null) continue; const r = ratio(v, f.ref); if (r < 0.995) info.mods.push(f.short.slice(0, 22) + ' ' + Math.round(r * 100) + '%'); comps.push({ w: W.mod, r }); }
    const sw = comps.reduce((s, c) => s + c.w, 0);
    const sim = sw ? comps.reduce((s, c) => s + c.w * c.r, 0) / sw : null;
    const sec = C.secondary.filter(f => (valueOf(texts, f) || 0) > 0).length;
    const pr = x.listing && x.listing.price;
    const ex = pr && S.rates[pr.currency] != null ? pr.amount * S.rates[pr.currency] : null;
    return { id: x.id, sim, info, sec, price: pr ? { a: pr.amount, c: pr.currency } : null, ex, calc: calcOf(it, texts), nm: it.name || it.typeLine || '', base: it.baseType || it.typeLine || '', ilvl: it.ilvl, mods: allMods(it), acct: (x.listing && x.listing.account && x.listing.account.name) || null };
  }
  function sortViolations(p) {
    const C = S.C; let prev = null, bad = 0;
    for (const x of (p.items || [])) {
      let s;
      if (S.sortKind === 'pdps') s = Number(x.item.extended && x.item.extended.pdps) || 0;
      else if (S.sortKind === 'soma ponderada') { const texts = modTexts(x.item); s = S.wf.reduce((a, w) => { const f = [...C.main, ...C.covered].find(q => q.id === w.id); const v = f ? valueOf(texts, f) : 0; return a + w.value.weight * (v || 0); }, 0); }
      else return null;
      if (prev != null && s > prev * 1.0001 + 1e-9) bad++;
      prev = s;
    }
    return bad;
  }
  function rank() {
    const cfg = CFG(), seen = new Set();
    for (const p of S.plan) {
      if (!p.items) continue;
      p.viol = sortViolations(p);
      const rows = p.items.filter(x => !excluded(x.item)).map(rowOf).sort((a, b) => ((b.sim == null ? 0 : b.sim) - (a.sim == null ? 0 : a.sim)) || ((a.ex == null ? 1e12 : a.ex) - (b.ex == null ? 1e12 : b.ex)));
      p.rows = rows.filter(r => r.sim == null || r.sim >= cfg.floor).filter(r => p.anchor || !seen.has(r.id)).slice(0, p.anchor ? 3 : cfg.top);
      if (!p.anchor) p.rows.forEach(r => seen.add(r.id));
    }
  }
  const bestSim = () => { let b = null; for (const p of S.plan) if (!p.anchor) for (const r of (p.rows || [])) if (r.sim != null && (b == null || r.sim > b)) b = r.sim; return b; };

  async function step(ms) {
    const t0 = Date.now(), left = () => (ms || 15000) - (Date.now() - t0);
    try {
      while (S.phase !== 'done') {
        if (S.phase !== 'init' && left() < 7000) break;
        if (S.phase === 'init') {
          const T = window.__GF_TEMPLATE;
          if (!T || !T.ok) throw new Error('template invalido: rode o read-mobalytics.js e grave em window.__GF_TEMPLATE');
          S.T = T;
          if (!T.unique) {
            const want = new Set((T.filters || []).map(f => f.id));
            const r = await call('static', '/api/trade2/data/stats'); const j = await r.json();
            const all = [];
            for (const g of (j.result || [])) for (const e of (g.entries || [])) { all.push({ id: e.id, text: e.text }); if (want.has(e.id)) S.dict[e.id] = { text: e.text }; }
            S.C = classify(T);
            linkLevelAlso(S.C, all);
            linkExclude(all);
          }
          S.divEx = await rateEx('divine');
          if (!S.divEx) throw new Error('sem taxa do divine (poe.ninja e Bulk Exchange falharam)');
          const bu = CFG().budget || {}, bc = String(bu.currency || 'divine').toLowerCase(), ba = Number(bu.amount);
          if (!(ba > 0)) throw new Error('orcamento invalido: use budget { amount, currency } (ex.: 4 divine, 300 exalted, 50 chaos)');
          const br = bc === 'divine' ? S.divEx : await rateEx(bc);
          if (!br) throw new Error('sem taxa para a moeda do orcamento: ' + bc);
          S.capEx = Math.ceil(ba * br);
          S.plan = makePlan(); S.pi = 0; S.phase = 'search';
        } else if (S.phase === 'search') {
          const p = S.plan[S.pi];
          if (!p) { S.phase = 'rates'; continue; }
          if (!p.anchor && p.tier > 0 && S.fullAt[p.k]) { p.skipped = true; S.pi++; continue; } // etapa anterior deste nivel ja trouxe o bastante
          const j = await search(p.body);
          p.id = j.id; p.total = j.total || 0;
          p.items = (j.result && j.result.length) ? await fetchItems(j.id, j.result.slice(0, S.sortKind === 'soma ponderada' ? CFG().fetchWeighted : CFG().fetchN)) : [];
          if (!p.anchor && p.items.length >= CFG().top) S.fullAt[p.k] = true;
          S.pi++;
        } else if (S.phase === 'rates') {
          const cur = new Set();
          for (const p of S.plan) for (const x of (p.items || [])) if (x.listing && x.listing.price) cur.add(x.listing.price.currency);
          for (const c of cur) await rateEx(c);
          S.phase = 'rank';
        } else if (S.phase === 'rank') {
          rank();
          const b = bestSim();
          if (!S.T.unique && !S.anchorDone && S.C && (S.C.level[0] || S.C.axes.length || S.C.main.length) && (b == null || b < CFG().anchorBelow)) {
            S.anchorDone = true;
            S.plan.push({ k: S.lvMax, tier: S.tiers.length - 1, anchor: true, body: S.build(S.lvMax, null, S.tiers[S.tiers.length - 1]) });
            S.phase = 'search';
          } else { S.phase = 'done'; save(); }
        }
      }
    } catch (e) { S.erro = String(e.message || e); return { done: false, erro: S.erro, phase: S.phase }; }
    return S.phase === 'done' ? { done: true } : { done: false, phase: S.phase, i: S.pi, de: S.plan.length };
  }

  // ---- saidas curtas (a ferramenta de JavaScript corta em ~1000 caracteres) ----
  const fmtP = r => r.price ? r.price.a + ' ' + r.price.c + (r.ex != null && r.price.c !== 'divine' ? ' (' + (r.ex / S.divEx).toFixed(r.ex / S.divEx < 10 ? 1 : 0) + ' div)' : '') : '-';
  const line = (r, n) => n + ') ' + (r.sim == null ? '' : Math.round(r.sim * 100) + '% | ') + [...r.info.ax, ...(r.info.lv != null ? ['nivel ' + r.info.lv] : []), ...(r.info.mods.length ? ['falta: ' + r.info.mods.join(', ')] : (S.C && S.C.main.length ? ['mods ok'] : []))].join(', ') + (S.C && S.C.secondary.length ? ' | sec ' + r.sec + '/' + S.C.secondary.length : '') + ' | ' + fmtP(r);
  const cut = s => String(s).slice(0, 950);
  // lista unica numerada (1..N) entre todas as buscas, na ordem dos niveis; a ancora vem por ultimo
  const flat = () => { const out = []; S.plan.forEach((p, i) => (p.rows || []).forEach(r => out.push({ n: out.length + 1, i, p, r }))); return out; };
  const tag = p => p.anchor ? 'ancora' : (p.k == null ? (S.T && S.T.unique ? 'unique' : '') : 'niv' + p.k) + (S.tiers && S.tiers.length > 1 && !p.anchor ? (p.k == null ? '' : '/') + 'E' + (p.tier + 1) : '');
  const api = {
    version: 3,
    step,
    reset() { S = fresh(); try { sessionStorage.removeItem(KEY); } catch (e) { /* sem storage */ } return 'ok'; },
    // recupera o ultimo resultado desta aba depois de navegar nela (cola o script de novo antes); vale 3 h
    restore() {
      try {
        const d = JSON.parse(sessionStorage.getItem(KEY) || 'null');
        if (!d || d.v !== 1 || Date.now() - d.t > 3 * 3600 * 1000) return 'nada pra restaurar';
        S = Object.assign(fresh(), { T: d.S.T, plan: d.S.plan, rates: d.S.rates, divEx: d.S.divEx, capEx: d.S.capEx, sortKind: d.S.sortKind, tiers: d.S.tiers, phase: 'done', C: { main: new Array(d.S.nm), secondary: new Array(d.S.ns), level: [], axes: [], covered: [] } });
        return 'restaurado: ' + flat().length + ' itens';
      } catch (e) { return 'falhou: ' + e.message; }
    },
    get state() { return S; },
    head() {
      const C = S.C, cfg = CFG();
      return cut(JSON.stringify({ peca: S.T && S.T.name, cat: S.T && S.T.cat, unique: !!(S.T && S.T.unique), orcamento: (cfg.budget ? cfg.budget.amount + ' ' + cfg.budget.currency : null), tetoEx: S.capEx, tetoDiv: S.divEx ? Math.round(S.capEx / S.divEx * 10) / 10 : null, exPorDiv: S.divEx && Math.round(S.divEx * 10) / 10, ordenacao: S.sortKind, eixos: C ? C.axes.map(a => a.label + ' ' + Math.round(a.value)) : [], nivel: C && C.level[0] ? C.level[0].short + ' ' + C.level[0].min : null, principais: C ? C.main.map(f => f.short + ' ' + f.min) : [], cobertos: C ? C.covered.map(f => f.short) : [], secundarios: C ? C.secondary.map(f => f.short) : [], etapas: S.tiers ? S.tiers.map(t => t.kind + (t.ratio ? ' ' + t.ratio + (t.miss ? ' -' + t.miss : '') : '')).join('>') : null, buscas: S.plan.filter(p => !p.skipped).length, melhorSim: bestSim(), log: S.log.slice(-3) }));
    },
    table(i, from) {
      const p = S.plan[i]; if (!p) return 'sem busca ' + i;
      const head = (p.anchor ? 'ANCORA (sem teto)' : (p.k == null ? 'unica busca' : 'nivel>=' + p.k)) + (S.tiers && S.tiers.length > 1 && !p.anchor ? ' etapa ' + (p.tier + 1) : '') + (p.skipped ? ' (pulada)' : '') + ' | lidos ' + (p.items || []).length + (p.viol ? ' | ordem fora: ' + p.viol : '');
      return cut([head, ...(p.rows || []).slice(from || 0).map((r, n) => line(r, (from || 0) + n + 1))].join('\n'));
    },
    // mods exatos de cada anuncio da lista, a partir do numero 'from' (cabem ~900 caracteres por chamada)
    mods(from) {
      const all = flat(), f = Math.max(1, Number(from) || 1); let out = '', last = f - 1;
      for (const x of all) {
        if (x.n < f) continue;
        const r = x.r;
        const ln = x.n + ') ' + [r.nm, r.base && r.base !== r.nm ? r.base : '', r.ilvl ? 'ilvl ' + r.ilvl : '', fmtP(r)].filter(Boolean).join(' | ') + '\n' + (r.mods.length ? r.mods.map(m => '  ' + m.t + ' ' + m.x).join('\n') : '  (sem mods lidos)') + (r.calc ? '\n  lido: ' + r.calc : '') + '\n';
        const safe = ln.replace(/[=&?]/g, ' ');
        if (out && (out + safe).length > 900) break;
        out += safe; last = x.n;
      }
      return out + (last < all.length ? '-> faltam ' + (all.length - last) + ', mods(' + (last + 1) + ')' : '(fim, ' + all.length + ' itens)');
    },
    list(from) {
      const all = flat(), f = Math.max(1, Number(from) || 1); let out = '', last = f - 1;
      for (const x of all) {
        if (x.n < f) continue;
        const ln = x.n + ') [' + tag(x.p) + '] ' + line(x.r, '').replace(/^\s*\)\s*/, '') + '\n';
        if ((out + ln).length > 900) break;
        out += ln; last = x.n;
      }
      return out + (last < all.length ? '-> faltam ' + (all.length - last) + ', list(' + (last + 1) + ')' : '(' + all.length + ' no total)');
    },
    // dados do anuncio n pra conferir a linha na pagina do trade antes do teleporte (scripts/teleport-check.js)
    tp(n) {
      const x = flat().find(y => y.n === Number(n));
      if (!x) return 'numero invalido; total ' + flat().length;
      const r = x.r;
      return JSON.stringify({ item: r.id, a: r.price && r.price.a, c: r.price && r.price.c, m: r.mods.map(m => m.x).slice(0, 14) }).replace(/[=&?]/g, ' ');
    },
    pick(n) {
      const x = flat().find(y => y.n === Number(n));
      if (!x) return 'numero invalido; total ' + flat().length;
      return JSON.stringify({ n: x.n, busca: x.p.id, item: x.r.id, liga: leagueName(), nivel: tag(x.p), preco: fmtP(x.r), sim: x.r.sim == null ? null : Math.round(x.r.sim * 100) });
    },
    // Busca estreita pro numero n: a mesma busca do nivel, so do vendedor daquele anuncio. A pagina do trade mostra a busca
    // com a ordenacao padrao dela (preco), entao o anuncio escolhido nao estaria entre as 10 linhas; assim ele fica sozinho (ou quase).
    async narrow(n) {
      const x = flat().find(y => y.n === Number(n));
      if (!x) return JSON.stringify({ erro: 'numero invalido; total ' + flat().length });
      if (!x.r.acct) return JSON.stringify({ erro: 'anuncio sem conta do vendedor' });
      const body = JSON.parse(JSON.stringify(x.p.body));
      const tfl = body.query.filters.trade_filters || (body.query.filters.trade_filters = { filters: {} });
      tfl.filters.account = { input: x.r.acct };
      try {
        const j = await search(body);
        return JSON.stringify({ n: x.n, item: x.r.id, busca: j.id, total: j.total, achou: (j.result || []).includes(x.r.id) });
      } catch (e) { return JSON.stringify({ erro: String(e.message || e) }); }
    },
    ids() { return JSON.stringify({ liga: leagueName(), buscas: S.plan.map(p => ({ k: p.k, anchor: !!p.anchor, id: p.id })) }); }
  };
  window.__gf = api;
  return 'gf v1 carregado';
})()
