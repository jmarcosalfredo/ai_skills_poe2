# API do trade2 (PoE2) — notas

API interna do site, sem documentação oficial. Chamar de DENTRO da aba logada em pathofexile.com/trade2 (mesma origem, usa a sessão do Chrome). Confirmado em 2026-12-18 (liga Conquerors of Wraeclast).

## Busca de itens
- `POST /api/trade2/search/poe2/<Liga>` com `{ query, sort }` -> `{ id, result: [ids], total }` (máx. 100 ids).
- `GET /api/trade2/fetch/<id1>,<id2>,...?query=<id da busca>&realm=poe2` (máx. 10 ids) -> `result[]` com `item` e `listing`.
- Link pra abrir a busca no site: `https://www.pathofexile.com/trade2/search/poe2/<Liga>/<id da busca>`.
- `query.status.option`: `any` (todos), `online` (In Person Online), `securable` (Instant Buyout). Na conta do usuário, `securable` = itens da aba de venda pelo NPC Ange (Instant Buyout) e `online` = itens da aba pública da loja (`POE2_SHOP_TAB`).
- Filtro por vendedor: `filters.trade_filters.filters.account.input = "Nome#1234"`.
- Unique: `query.name` + `query.type` (base). Raro: `query.type` (base) + `stats`.
- Stats: `stats: [{ type: "and" | "count", value: { min: N }, filters: [{ id, value: { min }, disabled: false }] }]`.

## Dados do item (fetch)
- `listing.price {amount, currency, type}`, `listing.stash {name, x, y}`, `listing.account {name, online}`, `listing.indexed`, `listing.method`.
- `item`: `name`, `typeLine`, `baseType`, `rarity`, `frameType` (2 raro, 3 unique, 5 moeda/pilha), `ilvl`, `properties` (ex.: `Stack Size` = "1/10"), `explicitMods[]`.
- Cada `explicitMods[i]` = `{ description, hash, mods:[{ tier, level, name, magnitudes }] }`. O stat id usável em filtro vem em `item.extended.hashes.explicit = [[statId, [indiceDoMod]]]`. A rolagem vem do texto da `description` (os `magnitudes` são o intervalo do tier).
- A tool de leitura do Chrome filtra strings parecidas com token (stat ids); o código usa normalmente.

## Bulk Exchange (pilhas e câmbio)
- `POST /api/trade2/exchange/poe2/<Liga>` com `{ query: { status: { option: "online" }, have: ["exalted"], want: ["<id>"] }, sort: { have: "asc" }, engine: "new" }`.
- `result` é um objeto id -> `{ listing: { offers: [{ exchange: {currency, amount}, item: {currency, amount, stock} }] } }`. Preço em exalted por unidade = `exchange.amount / item.amount`.
- Os mais baratos costumam ser ofertas-isca (ex.: 1 exalted por divine). Descartar < 50% da mediana.
- Ids vêm de `GET /api/trade2/data/static` (grupos Currency, Verisium, Runes...). Ex.: `medveds-crest-of-the-circle` (grupo Verisium). Item de pilha não aparece na busca comum.
- Link: `https://www.pathofexile.com/trade2/exchange/poe2/<Liga>/<id>`.

## Rate limit observado
- Busca (`trade-search-request-limit`): conta `3:5:60`; IP `8:10:60,15:60:120,60:300:1800,600:10800:3600`. 429 vem com `retry-after`.
- Fetch (`trade-fetch-request-limit`): uns 2 por 4 s. Pausa de 1,5 s passou sem 429.
- O script aprende as regras dos headers e deixa 1 requisição de folga por janela.

## Observações
- Cloudflare: o painel embutido do app toma 403 ("Confirme que é humano"). No Chrome do usuário, já passado, funciona.
- Câmbio em 2026-12-18: 1 divine ≈ 260–285 exalted, 1 chaos ≈ 18–20 exalted, 1 regal ≈ 1 exalted. Muitos uniques ficam no piso de 1 exalted.
- Anúncio de loja pública pode estar defasado (`indexed`).
- "Logged in as ..." no topo do trade mostra a conta.

## A confirmar
- Filtros por rolagem de unique e por dps/armadura de raros.
- Mais de 100 anúncios numa conta (paginação do fetch/segunda busca).


## poe.ninja (preço de pilhas e câmbio)
- Docs: https://poe.ninja/docs/api. PoE2: `GET /poe2/api/economy/leagues` e `GET /poe2/api/economy/exchange/current/overview?league=<Liga>&type=<Tipo>`.
- Tipos aceitos: Currency, Fragments, Abyss, UncutGems, LineageSupportGems, Essences, SoulCores, Idols, Runes, Ritual, Expedition, Delirium, Breach, Verisium, Forgemarks. O grupo do item no `/api/trade2/data/static` costuma bater com o tipo (Medved's Crest = Verisium).
- Resposta: `core.primary` (divine), `core.rates` (unidades por divine, ex.: exalted 272.7), `core.items[]` (`id`, `name`, `category`), `lines[]` (`id`, `primaryValue` em divine, `volumePrimaryValue`). Os ids batem com os do trade2.
- Atualiza ~1x/hora; `cache-control: max-age=600`. Docs pedem User-Agent descritivo e volume moderado; sem número de rate limit e sem SLA. Pode bloquear uso excessivo.
- CORS: fetch de `pathofexile.com` pro poe.ninja falha (`Failed to fetch`). Buscar de uma aba do poe.ninja (mesma origem) e passar o resultado pra aba do trade.
- Exemplo 2026-12-18: Medved's Crest 0,0012 div (~0,33 ex) no ninja vs 1 ex no piso do Bulk Exchange; chaos 14,5 ex pelo ninja.

## Filtros do item inteiro (raros/mágicos) — confirmados 2026-12-18
- `filters.type_filters.filters`: `category` (ex.: `weapon.twosword`, `weapon.onesword`, `armour.chest`, `armour.helmet`, `accessory.amulet`; lista completa em `GET /api/trade2/data/filters`), `rarity` (`normal|magic|rare|unique|nonunique`), `ilvl`, `quality`.
- `filters.equipment_filters.filters`: `dps`, `pdps`, `edps`, `aps`, `crit`, `ar`, `ev`, `es`, `block`, `spirit`, `rune_sockets` etc., cada um `{ min, max }`. O item buscado traz esses valores em `item.extended` (`dps`, `pdps`, `edps`, `ar`, `ev`, `es`).
- `filters.misc_filters.filters`: `corrupted`, `mirrored`, `desecrated`, `fractured_item`, `identified`, `sanctified`, `twice_corrupted`, `mutated`, `veiled`, `crafted`... com `{ option: 'true'|'false' }`.
- Categoria da arma vem da primeira propriedade do item (`[Sword|Two Hand Sword]` → `weapon.twosword`). Armaduras e bijuteria não trazem a classe: a busca usa `type: <base>`.
- Mod híbrido: vários hashes em `extended.hashes.explicit` apontando pro mesmo índice de `explicitMods`; contar uma vez.
- Saída do `javascript_tool` é bloqueada se tiver cara de query string (`a=b`, `>=`, URLs com dados). Sanitizar antes de devolver.
