// read-mobalytics.js v1 - le a build do Mobalytics (rodar no navegador embutido, com a pagina da build aberta).
// Sem window.__GF_REQ.slot: devolve o resumo (variantes, conjuntos, pecas). Com slot: devolve o template da peca.
// window.__GF_REQ = { slot: 'mainHand'|'offHand'|'helmet'|'body'|'gloves'|'boots'|'amulet'|'belt'|'ring'|'ring2', set?: 'set1'|'set2'|'set3', variant?: '8' }
// Variante e conjunto saem da URL (activeVariantId em ws-..., weaponSet) quando nao vierem no pedido.
const REQ = window.__GF_REQ || {};
const clean = s => String(s || '').replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2');
const SLOT = { weapon: 'mainHand', mainhand: 'mainHand', offhand: 'offHand', ring: 'leftRing', ring1: 'leftRing', ring2: 'rightRing', chest: 'body', bodyarmour: 'body', hands: 'gloves', head: 'helmet', neck: 'amulet' };
const GEAR = ['mainHand', 'offHand', 'helmet', 'body', 'gloves', 'boots', 'amulet', 'belt', 'leftRing', 'rightRing'];
async function dec(url) {
  const b = String(url).split('/').pop().replace(/-/g, '+').replace(/_/g, '/');
  const bin = Uint8Array.from(atob(b + '='.repeat((4 - b.length % 4) % 4)), c => c.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
async function main() {
  const S = window.__PRELOADED_STATE__;
  const Q = (S && S.poe2State && S.poe2State.apollo && S.poe2State.apollo.graphqlV2 && S.poe2State.apollo.graphqlV2.queries) || {};
  let doc = null;
  for (const k of Object.keys(Q)) { try { const d = Q[k].state.data[0].game.documents.userGeneratedDocumentBySlug.data.data; if (d && d.buildVariants) { doc = d; break; } } catch (e) { /* proxima */ } }
  if (!doc) return { ok: false, erro: 'dados da build nao encontrados nesta pagina (abra a URL da build no navegador e espere carregar)' };
  const sp = new URLSearchParams(location.search);
  let vid = REQ.variant || null;
  if (!vid) for (const [k, val] of sp) if (/^ws-/.test(k)) { const m = String(val).match(/activeVariantId,([^,&]+)/); if (m) vid = m[1]; }
  const viaUrl = !!vid;
  vid = String(vid || doc.previewVariantId);
  const vars = doc.buildVariants.values;
  const v = vars.find(x => x.id === vid);
  if (!v) return { ok: false, erro: 'variante ' + vid + ' nao existe; ids: ' + vars.map(x => x.id).join(',') };
  const set = REQ.set || sp.get('weaponSet') || 'set1';
  const eq = v.equipment || {};
  const pick = key => (key === 'mainHand' || key === 'offHand') ? (eq[key] && eq[key][set]) : eq[key];
  const base = { variant: vid, variantViaUrl: viaUrl, set, variantes: vars.map(x => x.id).join(',') };
  if (!REQ.slot) {
    return { ok: true, ...base, pecas: GEAR.map(k => { const c = (pick(k) || {}).commonItem; return c ? k + ': ' + c.name + (c.isUnique ? ' (unique)' : '') : null; }).filter(Boolean) };
  }
  const slot = SLOT[String(REQ.slot).toLowerCase()] || REQ.slot;
  const it = pick(slot);
  const c = it && it.commonItem;
  if (!c) return { ok: false, ...base, erro: 'peca ' + slot + ' vazia nesta variante/conjunto' };
  const out = { ok: true, ...base, slot, name: c.name, cls: c.itemClassSlug, unique: !!c.isUnique, desc: (c.explicitDescriptions || []).map(d => clean(d.description)), stats: (c.stats || []).map(s => s.name + ':' + s.value), anoint: it.anointment ? clean(JSON.stringify(it.anointment)).slice(0, 80) : null };
  const url = c.poe2TradeRequest && c.poe2TradeRequest.url;
  if (!url) return { ...out, ok: false, erro: 'o Mobalytics nao trouxe a busca de trade desta peca' };
  const q = await dec(url);
  const tf = (q.filters && q.filters.type_filters && q.filters.type_filters.filters) || {};
  out.cat = (tf.category && tf.category.option) || null;
  out.rarity = (tf.rarity && tf.rarity.option) || (c.isUnique ? 'unique' : 'rare');
  out.uname = q.name || null;
  out.filters = ((q.stats && q.stats[0] && q.stats[0].filters) || []).map(f => ({ id: f.id, min: f.value && f.value.min != null ? f.value.min : null }));
  return out;
}
JSON.stringify(await main())
