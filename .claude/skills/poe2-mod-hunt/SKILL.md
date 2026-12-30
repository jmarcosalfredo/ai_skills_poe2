---
name: poe2-mod-hunt
description: Procura no trade do Path of Exile 2 os itens mais baratos que têm um mod específico (ex.: joia com "Corrupted Blood cannot be inflicted on you") e lista com os mods exatos e o preço em div. Use quando o usuário pedir "procura a joia da imunidade", "acha o item mais barato com o mod X" ou rodar um preset da skill.
---

# poe2-mod-hunt

## Objetivo
Com um comando, achar os anúncios mais baratos que têm um mod (ou vários) numa categoria de item, com os mods exatos de cada um, pra decidir a compra. **Somente leitura.**

Preset pronto: `cb-jewel`, joia com "Corrupted Blood cannot be inflicted on you" (o enchant de corrupção de Ruby/Emerald/Sapphire/Diamond). Serve pra usar o **Silas' Hunger** sem morrer.

## Pré-requisitos
- Chrome com a extensão do Claude, logado em pathofexile.com e com a Cloudflare já passada. Carregar as tools do Chrome em uma ToolSearch só.
- Não rodar junto com outra skill do trade (`poe2-trade-check`, `poe2-build-gear-finder`): o limite de requisições é compartilhado.
- Nunca pedir, ler nem gravar `POESESSID`.

## Fluxo
1. Abrir uma aba nova em `https://www.pathofexile.com/trade2/search/poe2/<liga>` (a liga é a da URL depois do redirecionamento).
2. No `javascript_tool`, gravar `window.__MH_CFG = <config.json>; window.__MH_REQ = <pedido>;` e colar `scripts/poe2-mod-hunt.js`.
   - Preset: `{ preset: 'cb-jewel' }`. Com teto: `{ preset: 'cb-jewel', maxPrice: { amount: 5, currency: 'divine' } }`.
   - Avulso: `{ mods: ['texto do mod como no trade, com #'], category: 'jewel' | 'armour.boots' | 'armour.chest' | 'accessory.amulet'..., type: 'Ruby' (opcional) }`. Cada mod vira um grupo `count` com todas as variantes do stat (explicit, fractured, enchant, desecrated, crafted), sem pseudo.
3. `await __mh.run()` devolve o resumo: total, lidos, câmbio, o mais barato, quantos têm preço suspeito e se veio do cache.
4. `__mh.list(1)` devolve a lista numerada com nome, base, ilvl, preço (moeda listada e div) e uma linha por mod com o tipo (A enchant, I implícito, F fraturado, C crafted, D desecrated, E explícito, R runa). Se cortar, `__mh.list(<próximo>)`.
5. Responder em português do Brasil: tabela com número, joia, preço, mods relevantes e "preço suspeito" quando houver. Os mods aparecem como vieram, sem reescrever. Fechar a aba.

## Regras
- Uma busca e até 10 anúncios por pedido (1 fetch), mais o câmbio do Bulk Exchange só das moedas que aparecem. Rate limit pelos headers `X-Rate-Limit-*`; 429 com espera longa para tudo e avisa.
- Cache de 10 min por pedido (`cacheMinutes`, na `localStorage` da aba): o mesmo pedido não repete a busca. `noCache: true` no pedido força busca nova.
- **Preço suspeito** = mais de `trollMult` (10x) a mediana dos 3 mais baratos da lista, em exalted equivalente (com os preços de 2026-12-27, marca os de 350 div ou mais e deixa os de 10 a 50 div). Aparece marcado; não é removido.
- **Moeda incomum**: preço fora de `currencies` (ex.: `99 waystone-8`, visto ao vivo) é convertido pelo Bulk Exchange e marcado na lista. Avisar o usuário que é pagamento em item, não em moeda.
- **Teleporte não faz parte desta skill.** A regra do projeto só libera o clique na `poe2-build-gear-finder`. `__mh.tp(n)` e `__mh.narrow(n)` devolvem os dados no formato do `teleport-check.js` daquela skill, mas só servem se o usuário estender a regra no `CLAUDE.md`.
- O mais barato some rápido (a Dragon Solace de 10 chaos durou menos de 1 h em 2026-12-27): mostrar o resultado na hora, sem prometer que ainda está à venda.

## Pendências
- [x] Testado em mock offline (2026-12-27, 15 checagens): preset, grupo `count` com as variantes sem pseudo, teto em `exalted_divine`, câmbio só das moedas listadas, reordenação por preço real, marca de preço suspeito e de moeda incomum, cache, lista paginada, `tp` e `narrow` com a conta.
- [x] Ao vivo com o preset `cb-jewel` (2026-12-27): 1 busca, 1 fetch e 2 câmbios, sem 429. 11 anúncios, 10 lidos, 340 ex/div, 6 marcados como suspeitos (350 div ou mais). A marca de moeda incomum entrou depois desse teste e só foi testada em mock.
- [ ] Teto de preço (`maxPrice`) ao vivo.
- [ ] `narrow` ao vivo (só em mock).
