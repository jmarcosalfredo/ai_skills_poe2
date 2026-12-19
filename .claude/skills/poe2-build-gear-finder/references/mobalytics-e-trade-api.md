# Mobalytics e trade2: o que a skill depende

Achados verificados em 2026-12-18 (liga Conquerors of Wraeclast). Podem mudar com patches ou com o site; se a skill quebrar, comece por aqui.

## Mobalytics (página da build)
- Os dados estão em `window.__PRELOADED_STATE__.poe2State.apollo.graphqlV2.queries[<k>].state.data[0].game.documents.userGeneratedDocumentBySlug.data.data`. A entrada que tem `buildVariants` foi a `'1'`; o leitor varre todas.
- `buildVariants.values[]`: `{ id, equipment, ... }`. `previewVariantId` é a variante padrão do guia. Na URL, `ws-...=activeVariantId,<id>` escolhe a variante e `weaponSet` o conjunto.
- `equipment`: `amulet, belt, body, boots, flask1-2, charm1-3, gloves, helmet, leftRing, rightRing, mainHand{set1..3}, offHand{set1..3}, priorityList`.
- Cada peça tem `commonItem`: `slug, isUnique, name, itemClassSlug, explicitDescriptions[{description, mustHave}], stats[{name,value}], poe2TradeRequest.url`, mais `anointment`.
- `poe2TradeRequest.url` termina num segmento base64 url-safe de gzip. Decodificado (`DecompressionStream('gzip')`), é uma query do trade2: ids de stat, `min` = valor exato rolado, categoria e status.
- O Mobalytics **junta resistências elementais** em `pseudo.pseudo_total_elemental_resistance`. Por isso a lista de descrições e a de filtros têm tamanhos diferentes (anel: 6 descrições, 5 filtros) e não dá pra casar por índice. A skill rotula os filtros pelo texto de `data/stats`.
- Uniques não trazem mods, só o nome. `mustHave` vem sempre vazio: não há prioridade de mod no dado.
- O `WebFetch` falha no Mobalytics; o navegador embutido abre.

## trade2 (API interna, chamada de dentro da aba logada)
- Filtro de preço: `trade_filters.filters.price { option, max }`. Com `divine` só volta o que está listado em divine. Com **`exalted_divine`, o `max` é em exalted equivalente**: orçamento de B unidades da moeda M vira `ceil(B × exalted por M)` (divine, exalted, chaos...) (≈ 260–283 em 2026-12-18).
- `equipment_filters` aceita `damage, aps, crit, dps, pdps, edps, reload_time, ar, ev, es, ward, block, spirit, rune_sockets, total_augment_sockets`.
- Ordenação que funciona: `{ pdps: 'desc' }` (armas), `{ ar: 'desc' }`, `{ es: 'desc' }`. `{ dps: 'desc' }` **não** ordena por pDPS.
- Soma ponderada: `{ type: 'weight', filters: [{ id, value: { weight: N } }], value: { min: 1 } }` com `sort { 'statgroup.N': 'desc' }` (N = posição do grupo em `stats`). Com um stat só deu o esperado; com vários a ordem parece certa, mas a skill confere com `sortViolations`.
- Mods fraturados, crafted ou desecrated aparecem em `item.explicitMods` (objetos com `.description`), mas o hash fica em `hashes.fractured/crafted/desecrated`, não em `hashes.explicit`. Ler pelo texto. O texto pode ter marcação `[A|B]`.
- `total` é limitado a 10 000.
- Espada de duas mãos rara do exemplo (≤ 4 div): sem filtro de nível ≈ 622 pDPS; nível ≥ 2 ≈ 483; nível 3 ≈ 454. Sem teto de preço, o template exato (6 mods nos valores exatos) tinha 0 anúncios.
- Limites vistos: busca 3 por 5 s, 8 por 10 s, 15 por 60 s; fetch 2 por 2 s. Sem 429 em ~25 buscas.
