// poe2-quote.js v10 - cotacao de itens da loja do PoE2 (rodar na aba pathofexile.com/trade2, logado).
// Pilhas (Bulk Exchange) e taxas de moeda vem do poe.ninja quando window.__POE2_NINJA estiver preenchido.
// Raros/magicos: filtros do item inteiro (categoria, dps, defesas, corrompido) + so os mods que importam.
(() => {
  if (window.__poe2 && window.__poe2.version === 10) return 'poe2 helper ja carregado';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const DEF = {
    account: '', shopTab: '', status: 'securable', top: 5, tolerance: 0.9, maxMods: 4, useNinja: true, floorEx: 2, cacheMinutes: 30, spreadMax: 5,
    // escada de busca: do mais certeiro ao mais amplo. rollTol = folga (fracao da faixa do mod) por nivel; eqTol = folga de dps/defesa por nivel; uniqueRollMin = rolagem minima (0-1) pra um mod de unique entrar no filtro
    rollTol: [0.05, 0.15, 0.25, 0.3], eqTol: [0.97, 0.92, 0.88, 0.85, 0.85], uniqueRollMin: 0.75,
    // mods sem valor de mercado (ignorados na busca) e mods que entram primeiro (ordem de prioridade); regex, sem diferenciar maiuscula
    modJunk: ['Accuracy Rating', 'per enemy killed', 'Leeches', 'Light Radius', 'Attribute Requirements'],
    modBoost: ['to Level of', 'Movement Speed', 'maximum Life', 'Resistance', 'Spirit', 'Critical', 'Rarity of Items', 'to all Attributes']
  };
  const CFG = () => Object.assign({}, DEF, window.__POE2_CFG || {});
  const leagueName = () => CFG().league || decodeURIComponent(location.pathname.split('/')[4] || '');
  const NINJA_TYPES = ['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium', 'Forgemarks'];
  const WEAPON_CAT = { 'One Hand Sword': 'weapon.onesword', 'Two Hand Sword': 'weapon.twosword', 'One Hand Axe': 'weapon.oneaxe', 'Two Hand Axe': 'weapon.twoaxe', 'One Hand Mace': 'weapon.onemace', 'Two Hand Mace': 'weapon.twomace', 'Spear': 'weapon.spear', 'Flail': 'weapon.flail', 'Claw': 'weapon.claw', 'Dagger': 'weapon.dagger', 'Bow': 'weapon.bow', 'Crossbow': 'weapon.crossbow', 'Wand': 'weapon.wand', 'Sceptre': 'weapon.sceptre', 'Staff': 'weapon.staff', 'Quarterstaff': 'weapon.warstaff', 'Talisman': 'weapon.talisman' };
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
    : it.rarity === 'Unique' ? 'unique' : (it.rarity === 'Rare' || it.rarity === 'Magic') ? 'mods'
    : (it.rarity === 'Normal' && it.ilvl && (weaponCat(it) || gearCat(it))) ? 'base' : 'other';

  // ---- Raros e magicos: filtros do item inteiro + mods que importam ----
  // categoria de armaduras/bijuteria: vem do caminho do icone (base64 na URL); fallback pelo nome da base
  function gearCat(it) {
    let path = '';
    try { const seg = String(it.icon || '').split('/image/')[1].split('/')[0]; path = atob(seg.replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { path = ''; }
    const b = String(it.baseType || '');
    if (/\/Helmets\//.test(path)) return 'armour.helmet';
    if (/\/BodyArmours\//.test(path)) return 'armour.chest';
    if (/\/Gloves\//.test(path)) return 'armour.gloves';
    if (/\/Boots\//.test(path)) return 'armour.boots';
    if (/\/Quivers\//.test(path)) return 'armour.quiver';
    if (/\/Foci\//.test(path)) return 'armour.focus';
    if (/\/Shields\//.test(path) || /Shield|Targe|Buckler/.test(b)) return /Buckler/.test(b) || /Buckler/.test(path) ? 'armour.buckler' : /Tower/.test(b) ? 'armour.towershield' : /Targe/.test(b) ? 'armour.targe' : /Crest/.test(b) ? 'armour.crestshield' : 'armour.shield';
    if (/\/Rings\//.test(path) || /Ring$/.test(b)) return 'accessory.ring';
    if (/\/Amulets\//.test(path) || /Amulet$/.test(b)) return 'accessory.amulet';
    if (/\/Belts\//.test(path) || /Belt$/.test(b)) return 'accessory.belt';
    return null;
  }
  const weaponCat = it => { const p = (it.properties || [])[0]; return (p && WEAPON_CAT[clean(p.name)]) || null; };
  function eqFilters(it, tol) {
    const e = it.extended || {}, t = tol == null ? CFG().tolerance : tol, f = {}, notes = [];
    const mn = v => ({ min: Math.floor(v * t * 10) / 10 });
    if (e.dps > 0 && weaponCat(it)) {
      f.dps = mn(e.dps); notes.push('dps>=' + f.dps.min);
      if (e.pdps > 0.5 * e.dps) { f.pdps = mn(e.pdps); notes.push('pdps>=' + f.pdps.min); }
      if (e.edps > 0.2 * e.dps) { f.edps = mn(e.edps); notes.push('edps>=' + f.edps.min); }
    }
    for (const k of ['ar', 'ev', 'es']) if (e[k] > 0) { f[k] = mn(e[k]); notes.push(k + '>=' + f[k].min); }
    return { f, notes };
  }
  // mods que ja entram nos filtros de dps / defesa (nao viram filtro de mod)
  function covered(it, desc) {
    const e = it.extended || {}, d = clean(desc);
    if (e.dps > 0 && (/^\d+% increased Physical Damage$/i.test(d) || /^Adds [\d.]+ to [\d.]+ \w+ Damage$/i.test(d) || /^\d+% increased Attack Speed$/i.test(d))) return true;
    if ((e.ar > 0 || e.ev > 0 || e.es > 0) && (/^\d+% increased (Armour|Evasion Rating|Energy Shield)( and (Armour|Evasion Rating|Energy Shield))*$/i.test(d) || /^\+\d+ to (Armour|Evasion Rating|maximum Energy Shield)$/i.test(d))) return true;
    return false;
  }
  // faixa (min/max) do mod nas magnitudes da API; "Adds X to Y" usa a media dos dois lados; mod fixo (min = max) devolve null
  function rangeOf(mod, desc) {
    const g = mod && mod.mods && mod.mods[0] && mod.mods[0].magnitudes;
    if (!g || !g.length) return null;
    const n = x => parseFloat(x);
    let lo, hi;
    if (g.length >= 2 && /adds\s+[\d.]+\s+to\s+[\d.]+/i.test(desc)) { lo = (n(g[0].min) + n(g[1].min)) / 2; hi = (n(g[0].max) + n(g[1].max)) / 2; }
    else { lo = n(g[0].min); hi = n(g[0].max); }
    return isFinite(lo) && isFinite(hi) && hi > lo ? { lo, hi } : null;
  }
  const rollOf = (val, rng) => (val == null || !rng) ? null : Math.max(0, Math.min(1, (val - rng.lo) / (rng.hi - rng.lo)));
  // valor minimo do filtro: rolagem do item menos a folga (fracao da faixa); sem faixa conhecida, percentual do valor
  function minFor(m, tol) {
    if (m.val == null) return null;
    if (m.rng) return Math.floor((m.rng.lo + (m.rng.hi - m.rng.lo) * Math.max(0, m.q - tol)) * 10) / 10;
    return Math.floor(m.val * (1 - tol) * 10) / 10;
  }
  // modJunk/modBoost: lista simples (vale pra tudo) ou objeto { default: [...], <familia>: [...], <categoria>: [...] }.
  // Ordem de aplicacao: default -> familia (weapon/armour/accessory) -> categoria exata (ex.: 'accessory.ring'). Entrada com '!' na frente remove um padrao herdado.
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
  function modList(it) {
    const hs = (it.extended && it.extended.hashes && it.extended.hashes.explicit) || [];
    const c = CFG(), slot = weaponCat(it) || gearCat(it) || null;
    const junk = listFor(c.modJunk, slot).map(s => new RegExp(s, 'i')), boost = listFor(c.modBoost, slot).map(s => new RegExp(s, 'i')), out = [], skipped = [];
    // mod hibrido = varios hashes apontando pro mesmo mod: conta uma vez e filtra so pelo id (sem valor minimo)
    const perMod = {}, seen = new Set();
    for (const [, idxs] of hs) perMod[idxs[0]] = (perMod[idxs[0]] || 0) + 1;
    for (const [id, idxs] of hs) {
      if (seen.has(idxs[0])) continue;
      seen.add(idxs[0]);
      const mod = (it.explicitMods || [])[idxs[0]];
      if (!mod) continue;
      const desc = clean(mod.description);
      if (covered(it, desc)) { skipped.push(desc + ' (no filtro de dps/defesa)'); continue; }
      if (junk.some(r => r.test(desc))) { skipped.push(desc + ' (sem valor)'); continue; }
      const t = (mod.mods && mod.mods[0] && mod.mods[0].tier) || '';
      const tier = parseInt(String(t).replace(/\D/g, ''), 10) || 99;
      const val = perMod[idxs[0]] > 1 ? null : numFromDesc(desc), rng = rangeOf(mod, desc);
      out.push({ id, tier, val, rng, q: rollOf(val, rng), boost: boost.some(r => r.test(desc)) ? 0 : 1, desc });
    }
    out.sort((a, b) => a.boost - b.boost || a.tier - b.tier);
    return { mods: out.slice(0, c.maxMods), skipped };
  }
  // uniques: so entram no filtro os mods com rolagem alta (>= uniqueRollMin da faixa); mod fixo ou hibrido nao diferencia copias
  function uniqueMods(it) {
    const hs = (it.extended && it.extended.hashes && it.extended.hashes.explicit) || [];
    const c = CFG(), out = [], seen = new Set(), perMod = {};
    for (const [, idxs] of hs) perMod[idxs[0]] = (perMod[idxs[0]] || 0) + 1;
    for (const [id, idxs] of hs) {
      if (seen.has(idxs[0])) continue;
      seen.add(idxs[0]);
      if (perMod[idxs[0]] > 1) continue;
      const mod = (it.explicitMods || [])[idxs[0]];
      if (!mod) continue;
      const desc = clean(mod.description), val = numFromDesc(desc), rng = rangeOf(mod, desc), q = rollOf(val, rng);
      if (q == null || q < c.uniqueRollMin) continue;
      out.push({ id, val, rng, q, desc });
    }
    out.sort((a, b) => b.q - a.q);
    return out.slice(0, c.maxMods);
  }
  // Escada de busca, do mais certeiro ao mais amplo (para no primeiro nivel com >= 5 anuncios):
  //  0 certeira: todos os mods relevantes, folga minima, + ilvl/qualidade/sockets (raros), dps/defesa a 97%
  //  1 sem ilvl/qualidade/sockets, folga maior   2 K-1 dos mods   3 K-2 dos mods   4 sem mods (so categoria/base + dps/defesa; unique: so o nome)
  function buildAttempts(it, kind) {
    const c = CFG(), rt = i => c.rollTol[Math.min(i, c.rollTol.length - 1)], et = i => c.eqTol[Math.min(i, c.eqTol.length - 1)];
    const uni = kind === 'unique';
    const cat = uni ? null : weaponCat(it);
    const gcat = (uni || cat) ? null : gearCat(it);
    const ml = uni ? { mods: uniqueMods(it), skipped: [] } : modList(it), mods = ml.mods, K = mods.length;
    const desecrated = !uni && !!(it.desecrated || (it.desecratedMods || []).length);
    const qp = (it.properties || []).find(p => /^quality$/i.test(clean(p.name)));
    const qual = qp ? (parseInt(String(qp.values && qp.values[0] && qp.values[0][0]).replace(/\D/g, ''), 10) || 0) : 0;
    const nsock = (it.sockets || []).length;
    const base = uni ? { name: it.name, type: it.typeLine } : (cat ? {} : { type: it.baseType });
    const misc = { corrupted: { option: String(!!it.corrupted) }, mirrored: { option: 'false' }, ...(uni ? {} : { desecrated: { option: String(desecrated) } }) };
    const fm = tol => mods.map(m => { const mn = minFor(m, tol); return mn == null ? { id: m.id, disabled: false } : { id: m.id, value: { min: mn }, disabled: false }; });
    const names = mods.map(m => m.desc + (m.q != null ? ' (' + Math.round(m.q * 100) + '% da faixa)' : '')).join(' | ');
    const lv = [{ ext: true, tm: rt(0), te: et(0), n: K, drop: 0 }, { ext: false, tm: rt(1), te: et(1), n: K, drop: 1 }];
    if (K >= 2) lv.push({ ext: false, tm: rt(2), te: et(2), n: K - 1, drop: 2 });
    if (K >= 3) lv.push({ ext: false, tm: rt(3), te: et(3), n: K - 2, drop: 3 });
    lv.push({ ext: false, tm: null, te: et(4), n: 0, drop: 4 });
    // indice de confianca (0 alta, 1 media, 2 baixa, 3 muito baixa) por nivel
    const conf = d => uni ? (K === 0 ? 0 : [0, 0, 1, 2, 2][d]) : (K === 0 ? [1, 1, 1, 1, 2][d] : [0, 0, 1, 2, 3][d]);
    const seenQ = new Set(), at = [];
    for (const L of lv) {
      const { f: eq, notes: eqn } = uni ? { f: {}, notes: [] } : eqFilters(it, L.te);
      const tf = {}, ex = [];
      const useG = !!gcat && L.n > 0 && L.drop >= 2; // armadura/bijuteria: nos niveis com mods ampliados, troca a base pela categoria
      if (!uni) { tf.rarity = { option: String(it.rarity).toLowerCase() }; if (cat) tf.category = { option: cat }; else if (useG) tf.category = { option: gcat }; }
      if (L.ext && !uni) {
        if (it.ilvl) { tf.ilvl = { min: it.ilvl }; ex.push('ilvl>=' + it.ilvl); }
        if (qual > 0) { tf.quality = { min: qual }; ex.push('qualidade>=' + qual); }
        if (nsock > 0) { eq.rune_sockets = { min: nsock }; ex.push(nsock + ' socket(s) de runa'); }
      }
      const filters = { misc_filters: { filters: misc } };
      if (Object.keys(tf).length) filters.type_filters = { filters: tf };
      if (Object.keys(eq).length) filters.equipment_filters = { filters: eq };
      const stats = L.n === 0 ? [{ type: 'and', filters: [] }] : L.n === K ? [{ type: 'and', filters: fm(L.tm) }] : [{ type: 'count', value: { min: L.n }, filters: fm(L.tm) }];
      const query = { ...(useG ? {} : base), filters, stats };
      const key = JSON.stringify(query);
      if (seenQ.has(key)) continue;
      seenQ.add(key);
      const nivel = at.length;
      const head = (uni ? 'por nome' : (cat ? 'categoria ' + cat : (useG ? 'categoria ' + gcat + ' (qualquer base)' : 'base ' + it.baseType))) + (eqn.length ? ', ' + eqn.join(' ') : '') + (ex.length ? ', ' + ex.join(', ') : '') + (it.corrupted ? ', corrompido' : ', nao corrompido') + (desecrated ? ', desecrated' : '');
      const modTxt = L.n === 0 ? (K ? 'sem filtro de mods' + (uni ? ' (rolagem alta ignorada: ' + names + ')' : '') : (uni ? 'rolagem media, so o nome' : 'sem mods relevantes (so os filtros do item)'))
        : (L.n === K ? (K === 1 ? 'o mod: ' : 'todos os ' + K + ' mods: ') : 'pelo menos ' + L.n + ' de ' + K + ' mods: ') + names + ' [folga ' + Math.round(L.tm * 100) + '% da faixa]';
      at.push({ nivel, conf: conf(L.drop), nota: (nivel === 0 ? 'certeira' : 'ampliada nivel ' + nivel) + ': ' + head + '; ' + modTxt + (ml.skipped.length ? ' [ignorados: ' + ml.skipped.join(', ') + ']' : ''), query });
    }
    return at;
  }

  // Base normal (arma/equipamento sem raridade): o valor vem do ilvl (libera os tiers de craft), da qualidade e dos sockets.
  //  0 certeira: mesma base, ilvl exato, qualidade e sockets de runa >= os do item   1 mesma base, ilvl exato   2 mesma base, ilvl >= o do item
  function baseAttempts(it) {
    const qp = (it.properties || []).find(p => /^quality$/i.test(clean(p.name)));
    const qual = qp ? (parseInt(String(qp.values && qp.values[0] && qp.values[0][0]).replace(/\D/g, ''), 10) || 0) : 0;
    const nsock = (it.sockets || []).length;
    const misc = { corrupted: { option: String(!!it.corrupted) }, mirrored: { option: 'false' } };
    const lv = [{ exact: true, ext: true }, { exact: true, ext: false }, { exact: false, ext: false }];
    const conf = [0, 0, 1], seenQ = new Set(), at = [];
    lv.forEach((L, d) => {
      const tf = { rarity: { option: 'normal' }, ilvl: L.exact ? { min: it.ilvl, max: it.ilvl } : { min: it.ilvl } }, eq = {}, ex = [];
      if (L.ext && qual > 0) { tf.quality = { min: qual }; ex.push('qualidade>=' + qual); }
      if (L.ext && nsock > 0) { eq.rune_sockets = { min: nsock }; ex.push(nsock + ' socket(s) de runa'); }
      const filters = { misc_filters: { filters: misc }, type_filters: { filters: tf } };
      if (Object.keys(eq).length) filters.equipment_filters = { filters: eq };
      const query = { type: it.baseType, filters, stats: [{ type: 'and', filters: [] }] };
      const key = JSON.stringify(query);
      if (seenQ.has(key)) return;
      seenQ.add(key);
      const nivel = at.length;
      at.push({ nivel, conf: conf[d], nota: (nivel === 0 ? 'certeira' : 'ampliada nivel ' + nivel) + ': base normal ' + it.baseType + ', ilvl ' + (L.exact ? it.ilvl + ' exato' : '>=' + it.ilvl) + (ex.length ? ', ' + ex.join(', ') : '') + (it.corrupted ? ', corrompido' : ', nao corrompido'), query });
    });
    return at;
  }

  const r1 = x => x == null ? null : Math.round(x * 10) / 10, r3 = x => x == null ? null : Math.round(x * 1000) / 1000, r2 = x => x == null ? null : Math.round(x * 100) / 100;

  // ---- Cache entre rodadas (localStorage da aba do trade): guarda os anuncios comparaveis de cada item por impressao digital ----
  // so unique/raro; vale cacheMinutes (0 desliga; cfg.noCache ignora a leitura mas regrava). Taxas de cambio nunca ficam no cache.
  const cacheKey = () => 'poe2cache:' + leagueName();
  const cacheLoad = () => { try { return JSON.parse(localStorage.getItem(cacheKey()) || '{}'); } catch (e) { return {}; } };
  const cacheSave = o => { try { localStorage.setItem(cacheKey(), JSON.stringify(o)); return true; } catch (e) { return false; } };
  function fpOf(it, kind, c) {
    const raw = JSON.stringify([kind, it.name, it.baseType, it.rarity, it.ilvl, !!it.corrupted, (it.sockets || []).length, it.properties || [], it.explicitMods || [], it.desecrated || null, it.extended && [it.extended.dps, it.extended.pdps, it.extended.edps, it.extended.ar, it.extended.ev, it.extended.es], c.status, c.rollTol, c.eqTol, c.uniqueRollMin, c.maxMods, c.modJunk, c.modBoost]);
    let h = 5381; for (let i = 0; i < raw.length; i++) h = ((h * 33) ^ raw.charCodeAt(i)) >>> 0;
    return kind + ':' + h.toString(36) + ':' + raw.length;
  }
  async function gatherCached(entry) {
    const it = entry.item, kind = kindOf(it), c = CFG(), ttl = (c.cacheMinutes || 0) * 60000;
    if (!ttl || (kind !== 'unique' && kind !== 'mods' && kind !== 'base') || (c.only && !c.only.includes(kind))) return gather(entry);
    const fp = fpOf(it, kind, c), db = cacheLoad(), hit = db[fp], now = Date.now();
    if (hit && !c.noCache && now - hit.t < ttl) {
      const st = entry.listing.stash || {}, mins = Math.round((now - hit.t) / 60000);
      state.cacheHits = (state.cacheHits || 0) + 1;
      return { ...hit.r, pos: [st.x, st.y], cacheMin: mins, nota: hit.r.nota + ' [do cache, ha ' + mins + ' min]' };
    }
    const r = await gather(entry);
    if (r && r.comps && r.comps.length) {
      for (const k of Object.keys(db)) if (now - db[k].t > ttl) delete db[k];
      db[fp] = { t: now, r };
      if (!cacheSave(db)) state.log.push('cache: nao foi possivel gravar no localStorage');
    }
    return r;
  }

  async function gather(entry) {
    const it = entry.item, kind = kindOf(it), c = CFG();
    const st = entry.listing.stash || {};
    const base = { nome: it.name || it.typeLine, base: it.baseType, tipo: kind, pos: [st.x, st.y] };
    if (c.only && !c.only.includes(kind)) return { ...base, nota: 'pulado (cfg.only)' };
    if (kind === 'other') return { ...base, nota: 'sem cotacao automatica (item normal que nao e arma nem equipamento, ou sem ilvl)' };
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
    const attempts = kind === 'base' ? baseAttempts(it) : buildAttempts(it, kind);
    if (!attempts.length) return { ...base, nota: 'sem mods explicitos pra buscar (item nao identificado ou so mods sem valor)' };
    let best = null;
    const esc = [];
    for (const at of attempts) {
      const s = await search({ status: { option: c.status }, ...at.query });
      const cand = { at, id: s.id, total: s.total || 0, ids: s.result || [] };
      esc.push(at.nivel + ':' + cand.total);
      if (!best || cand.total > best.total || cand.total >= 5) best = cand;
      if (cand.total >= 5) break;
    }
    const got = best.ids.length ? await fetchItems(best.id, best.ids.slice(0, 10)) : [];
    return {
      ...base, nivel: best.at.nivel, conf: best.at.conf, escada: esc.join(' > '), nota: best.at.nota, total: best.total, searchId: best.id, meuStack: 1,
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
  const LADDER = ['alta', 'media', 'baixa', 'muito baixa'];
  function finalize() {
    const c = CFG(), lg = encodeURIComponent(leagueName()), dv = state.rates.divine;
    const rows = state.rows.map(r => {
      if (!r.comps && !r.unitPrices) return r;
      const ents = (r.unitPrices ? r.unitPrices.map(p => ({ ex: p, c: 'exalted' })) : r.comps.filter(x => x.a != null && state.rates[x.c] && x.conta !== c.account).map(x => ({ ex: x.a * state.rates[x.c], c: x.c })).sort((a, b) => a.ex - b.ex)).slice(0, c.top);
      const vals = ents.map(e => e.ex);
      const n = vals.length, k = r.meuStack || 1, med = n ? median(vals) * k : null;
      // moeda listada = a do anuncio da mediana (em n par, o anuncio da mediana inferior); preco convertido pra ela
      const moeda = n ? ents[(n - 1) >> 1].c : null, rt = moeda && state.rates[moeda];
      const preco = med != null && rt ? r2(med / rt) : null;
      let conf;
      if (r.fonte === 'poe.ninja') conf = 'alta';
      else if (r.conf != null) conf = LADDER[Math.min(3, r.conf + (r.total >= 5 ? 0 : r.total >= 3 ? 1 : 2))];
      else conf = n >= 5 ? 'alta' : n >= 3 ? 'media' : 'baixa';
      if (!n) conf = 'sem dados';
      // dispersao: se o anuncio mais caro usado passa de spreadMax vezes o mais barato, a mediana e pouco confiavel (isca/preco errado): baixa um degrau
      let espalhado = null;
      if (n >= 3 && r.tipo !== 'stack' && r.fonte !== 'poe.ninja' && vals[0] > 0 && c.spreadMax > 0 && vals[n - 1] / vals[0] > c.spreadMax) {
        espalhado = Math.round(vals[n - 1] / vals[0]);
        const ix = LADDER.indexOf(conf); if (ix >= 0) conf = LADDER[Math.min(3, ix + 1)];
      }
      const piso = med != null && r.tipo !== 'stack' && med <= c.floorEx;
      const veredito = piso ? 'piso do mercado (ate ' + c.floorEx + ' ex): praticamente sem valor' + (r.total >= 100 ? '; mercado saturado, ' + r.total + ' anuncios parecidos' : '') : null;
      return { nome: r.nome, base: r.base, tipo: r.tipo, pos: r.pos, anuncios: r.total, usados: n, minEx: r1(n ? vals[0] * k : null), maxEx: r1(n ? vals[n - 1] * k : null), medEx: r1(med), medDiv: r3(med != null && dv ? med / dv : null), cacheMin: r.cacheMin != null ? r.cacheMin : null, nivel: r.nivel, escada: r.escada, moeda, preco, emDiv: moeda === 'divine' ? null : r3(med != null && dv ? med / dv : null), emEx: moeda === 'exalted' ? null : r1(med), confianca: conf, fonte: r.fonte || 'trade', veredito, dispersao: espalhado, nota: r.nota + (espalhado ? ' [precos espalhados: o mais caro e ' + espalhado + 'x o mais barato; conferir na aba, os mais baratos podem ser isca ou preco errado; confianca baixada um degrau]' : ''), url: r.searchId ? 'https://www.pathofexile.com/trade2/' + (r.exchange ? 'exchange' : 'search') + '/poe2/' + lg + '/' + r.searchId : null };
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
      state.rows.push(await gatherCached(state.entries[state.i]));
      state.i++;
    }
    if (state.phase === 'items') state.phase = 'rates';
    if (state.phase === 'rates') { await ensureRates(); state.phase = 'done'; }
    return { done: true, league: leagueName(), anunciosNaConta: state.shopTotal, itensNaAba: state.entries.length, fonteTaxas: state.rateSrc, taxasEx: state.rates, itens: finalize(), doCache: state.cacheHits || 0, log: state.log };
  }
  window.__poe2 = { version: 10, step, modsFor: it => modList(it), reset: () => { state = fresh(); return 'ok'; }, get state() { return state; } };
  return 'poe2 helper v10 carregado';
})()
