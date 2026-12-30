---
name: poe2-trade-check
description: Cota os itens da aba de loja do usuário (conta e nome da aba no `.env`) no trade do Path of Exile 2 e devolve uma cotação (mediana dos 5 mais baratos, em exalted e divine) pra ele relistar na aba 5. Use quando ele pedir pra cotar, avaliar ou checar preço dos itens da loja/aba no mercado do PoE2.
---

# poe2-trade-check

Lê os itens da aba pública da loja (`POE2_SHOP_TAB` da conta `POE2_ACCOUNT`, ambos no `.env`), cota cada um no trade2 (só **Instant Buyout**) e devolve a cotação pra ele listar na aba 5 (NPC Ange). **Somente leitura**: nunca altera loja, stash ou anúncios.

Config em `config.json` (top 5, tolerância, `floorEx`, cache, e as listas `modJunk` e `modBoost`, que o usuário pode ajustar). **Dados pessoais** (conta, nome da aba da loja, status) ficam no `.env` da raiz, fora do git; o modelo é o `.env.example`. A `config.json` só traz referências a eles (`"account": "${POE2_ACCOUNT}"`, com padrão opcional: `${POE2_STATUS:-securable}`), igual ao `appsettings.json` do ASP.NET, e quem resolve é o `scripts/load-env.sh`, que lê do `.env` só essas três variáveis.

## Pré-requisitos
- Chrome com a extensão do Claude, **logado** em pathofexile.com e com a verificação da Cloudflare já passada. O painel embutido do app toma 403 da Cloudflare; não usar.
- Carregar as tools do Chrome conforme a skill `chrome-browser` (uma única ToolSearch).
- Nunca pedir, ler ou gravar `POESESSID`. A sessão é a do próprio Chrome.
- Uma segunda aba em `https://poe.ninja/poe2/` (qualquer página do site; o fetch precisa ser da mesma origem, o CORS do poe.ninja não é liberado pro pathofexile.com).

## Fluxo
1. `tabs_context_mcp` (createIfEmpty) e abrir `https://www.pathofexile.com/trade2/search/poe2`. O site redireciona pra liga atual; conferir a liga na URL da aba.
2. Rodar o carregador do `.env` (`sh .claude/skills/poe2-trade-check/scripts/load-env.sh` no Bash; se o shell for PowerShell, `powershell -NoProfile -File .claude/skills/poe2-trade-check/scripts/load-env.ps1`). Ele imprime a `config.json` **já resolvida**, em JSON numa linha (não ler a `config.json` à parte: ela só tem os `${...}`). Ler `scripts/poe2-quote.js`. Rodar na aba com `javascript_tool`:
   `window.__POE2_CFG = <JSON do carregador>;` seguido do conteúdo inteiro do script.
   Se o carregador falhar (sem `.env`, variável sem valor ou `${...}` não permitido), parar e pedir pro usuário copiar `.env.example` para `.env` e preencher. Não ler o `.env` direto (a leitura está negada em `.claude/settings.json`), não pedir a conta no chat e não repetir esses valores na resposta além do necessário.
3. Repetir `await window.__poe2.step(15000)` até voltar `{ done: true }`. Cada chamada processa alguns itens e devolve o progresso. Se der erro de limite ("espere N s"), esperar e repetir. A ferramenta de JavaScript corta em ~45 s por chamada: se estourar, o script continua rodando na aba; consultar `window.__poe2.state.phase` e `state.i` até `done` e ler `window.__RES` (gravar o resultado lá no fim do loop).
   - A primeira chamada devolve `{ needNinja: true, league, types, ids }`. Na **aba do poe.ninja** (`javascript_tool`), para cada `type` fazer
     `fetch('/poe2/api/economy/exchange/current/overview?league=<league>&type=<type>')` (uma por vez, ~1,5 s entre elas), juntar `lines[].primaryValue` por `id` (só os `ids` pedidos) e fazer `val.exalted = 1 / core.rates.exalted`. Devolver o `val` (saída do javascript_tool corta em ~1000 caracteres, por isso só os ids pedidos) e gravar na aba do trade: `window.__POE2_NINJA = { val: {...} }`. Chamar `step()` de novo.
   - Se o poe.ninja falhar (não 200, fora do ar): `window.__POE2_NINJA = { skip: true }` e seguir só com o trade (Bulk Exchange); avisar na resposta.
4. Abrir **uma aba por item** com o campo `url` do resultado (`tabs_create_mcp` + `navigate`) e **deixar abertas** pro usuário conferir (`keepTabsOpen`). Fechar só a aba de trabalho.
5. Responder com a tabela, ordenada pela cotação:
   `Item | Tipo | Cotação (moeda listada) | em div | em ex | Faixa min–max (ex) | Anúncios | Confiança`
   - **Cotação** = `preco` + `moeda` do resultado (ex.: `2 chaos`, `1 regal`, `0,3 exalted`): a moeda em que o anúncio da mediana está listado no mercado, não convertida.
   - **em div** = `emDiv` e **em ex** = `emEx`: comparação. Ficam **vazios** quando a moeda listada já é divine (`emDiv` null) ou exalted (`emEx` null). Não preencher na mão.
   - **Cache** (`cacheMinutes`, padrão 30; 0 desliga): uniques e raros já cotados há menos disso reaproveitam os anúncios da rodada anterior (guardados no `localStorage` da aba do trade, por impressão digital do item e da config) e não gastam buscas. O resultado traz `doCache` (quantos vieram do cache) e, por item, `cacheMin` (idade em min); a nota ganha "[do cache, há N min]". Dizer isso no resumo ("X de Y itens vieram do cache"). Preços são recalculados com as taxas atuais, só os anúncios ficam velhos. Pra forçar busca nova: `window.__POE2_CFG.noCache = true` antes de rodar (regrava o cache). A aba de busca de um item vindo do cache pode estar expirada; se não abrir, é só refazer sem cache.
   - A Faixa min–max continua em ex (`minEx`/`maxEx`), pra dar pra comparar entre itens.
   e abaixo as observações (itens no piso, raros com baixa confiança e o que foi filtrado/ignorado, itens sem cotação, taxas e fonte usadas). Na saída do `javascript_tool`, tirar `url` e caracteres como `=`, `&`, `?` do texto, senão o retorno é bloqueado como "query string".

**A aba da loja é só um local de espera.** O nome dela e o "1 divine" dos anúncios são um marcador qualquer, não um preço que o item deve ter. Nunca comparar a cotação com o nome ou o preço da aba, nunca dizer que um item "vale" ou "não vale" o que a aba diz nem que está "acima do mercado" por causa dela, e nem repetir o nome da aba na resposta. Só a cotação do mercado importa; o usuário decide o preço de venda.

## Como cota
- **Uniques**: busca por nome + base + estado (corrompido ou não, nunca espelhado), Instant Buyout, **pela rolagem**. Entram no filtro só os mods rolláveis cuja rolagem está na parte alta da faixa (`uniqueRollMin`, 75% da faixa por padrão; mod fixo ou híbrido não diferencia cópias). Se nenhum mod tem rolagem alta, a busca é só pelo nome (é o preço da cópia média).
- **Raros/mágicos**: busca por **categoria** (armas: espada de duas mãos, machado, arco etc.) ou pela base (armaduras e bijuteria; nos níveis ampliados com mods a base é trocada pela **categoria** do item: capacete, peitoral, luvas, botas, escudo/foco, aljava, anel, amuleto, cinto, deduzida do ícone), sempre com raridade igual, não corrompido (ou corrompido, se o item for), não espelhado e mesmo estado desecrated. Filtros do item inteiro a 90%: **DPS total/físico/elemental** nas armas e **armadura/evasão/escudo de energia** nas defesas. `modJunk`/`modBoost` podem ser por peça (default + família + categoria exata; ver `docs/mods.md`). Em cima disso entram até 4 mods "que importam": os de `modBoost` primeiro (nível de skills, velocidade de movimento, deflection, spirit, vida, resistência, crítico, raridade, dano adicional de anel/amuleto, projéteis, velocidade de ataque, atributos) e depois por tier. Mods já cobertos pelos filtros (% dano físico, dano adicionado, velocidade de ataque, % defesa) e mods de `modJunk` (precisão, vida/mana por morte, leech, raio de luz, requisitos, stun threshold, mana máxima) ficam fora e aparecem na nota como "ignorados". Mod híbrido conta uma vez só e filtra só pelo id.
  **Escada de busca, do mais certeiro ao mais amplo** (vale pra uniques e raros; para no primeiro nível com 5+ anúncios, senão fica com o que teve mais resultados):
  0. **Certeira**: todos os mods relevantes com folga de 5% da faixa do mod (`rollTol`), DPS/defesa a 97% (`eqTol`) e, nos raros, ilvl mínimo, qualidade e sockets de runa iguais aos do item.
  1. Sem ilvl/qualidade/sockets, folga de 15% e DPS/defesa a 92%.
  2. Pelo menos K-1 dos mods, folga de 25%, DPS/defesa a 88%.
  3. Pelo menos K-2 dos mods, folga de 30%, DPS/defesa a 85%.
  4. Sem mods: só categoria/base + DPS/defesa (unique: só o nome).
  Níveis que gerariam a mesma busca são pulados. A folga é medida em fração da faixa do mod (ex.: mod de 30 a 50 com rolagem 49 e folga de 5% filtra por 48 ou mais). O resultado traz `nivel` e `escada` (ex.: `0:0 > 1:0 > 2:2030` = quantos anúncios cada nível achou) pra ficar claro quanto a busca teve que abrir. Confiança: nível 0-1 alta, 2 média, 3 baixa, 4 muito baixa (raro com mods) ou baixa (unique de rolagem alta que caiu pro nome); desce mais um ou dois degraus se o nível usado achou menos de 5 ou de 3 anúncios. Raro cujos mods são todos lixo/cobertos (K=0) nunca passa de média. Sempre avisar.
- **Bases normais** (arma ou equipamento sem raridade, tipo `base`): o valor vem do **item level**, que libera os tiers de mod no craft, e não do nível exigido pra equipar. Busca pela base (`type`), raridade normal e mesmo estado de corrompido, numa escada própria: 0) ilvl exato + qualidade e sockets de runa ≥ os do item; 1) ilvl exato; 2) ilvl ≥ o do item. Confiança alta nos níveis 0 e 1, média no 2. Entram no cache como uniques e raros. Item normal que não é arma nem equipamento (joia, frasco etc.) continua sem cotação. Ex. ao vivo (2026-12-30): Greatsword ilvl 82 saiu ~20 chaos (~1,4 div), enquanto a ilvl 81 sai uns 75 ex.
- **Item sem valor**: se a mediana dos 5 mais baratos for ≤ `floorEx` (2 ex), a linha vem com `veredito` "piso do mercado": praticamente sem valor, e quando há 100+ anúncios parecidos o mercado está saturado. Nesse caso o número é o piso, não um preço de venda; o usuário decide se vende no Ange pelo piso ou ignora.
- **Pilhas** (ex.: Medved's Crest, itens que só existem no Bulk Exchange): preço do **poe.ninja** (média de mercado, atualiza ~1x por hora) × tamanho da pilha. O link do Bulk Exchange vai junto e o mais barato dele aparece na nota. Se o poe.ninja não tiver o item, cai no Bulk Exchange (preço por unidade, ofertas-isca < 50% da mediana descartadas).
- **Cotação** (uniques/raros) = mediana dos 5 mais baratos, excluindo anúncios da própria conta. A mediana é achada em exalted (moedas convertidas), mas **mostrada na moeda do anúncio da mediana** (em quantidade par, o da mediana inferior) e convertida de volta pra ela; pilhas saem em exalted. Moedas convertidas pro exalted pelo câmbio do **poe.ninja** (`core.rates`); sem ele, pelo Bulk Exchange.
- poe.ninja e trade divergem: o ninja é preço médio do mercado, o Bulk Exchange mostra o piso das ofertas. Pra pilhas o ninja é o mais fiel; pro câmbio de moeda ele pode diferir ~1 ex do Bulk Exchange. Dizer a fonte na resposta.
- Quando os 5 mais baratos estão todos no piso de 1 exalted, dizer que a cotação é o piso do mercado (item abundante, quase sem valor), em vez de tratar como preço de venda "real".

## Limites e regras
- poe.ninja: ~2 requisições por execução, sem polling, mesma origem, cache de 5–10 min do lado deles. Se der 403/429, parar e usar só o trade.
- Sob demanda. Sem loop ou polling. O script controla o rate limit pelos headers `X-Rate-Limit-*` e para em 429.
- Anúncios de loja pública podem estar defasados (campo `indexed`).
- Resultado fica em `window.__poe2.state` até recarregar a página; `window.__poe2.reset()` recomeça.
- Resposta em português do Brasil, direta.

## Como explicar a confiança
Confiança baixa/muito baixa num raro quase nunca é falta de anúncios: é quando **todos os mods caíram em `modJunk` ou já estão cobertos pelo filtro de DPS/defesa**, e a busca fica só em categoria + DPS/defesa (nível 3, `nota` diz "sem filtro de mods"). Dizer isso, e que o número é o preço de qualquer item parecido, não do item dele. Só dizer "poucos anúncios" se `anuncios` for mesmo < 5.

Se a `nota` trouxer "preços espalhados" (campo `dispersao` = quantas vezes o mais caro é o mais barato), a confiança já foi baixada um degrau por isso: dizer que os anúncios usados têm preços muito diferentes, que os mais baratos podem ser isca ou preço errado, e que vale conferir na aba antes de listar. Não confundir com falta de anúncios.

## Pendências
- [x] Cache entre execuções (v7, 2026-12-18): testado em mock (2ª rodada com 3 de 3 itens do cache e 0 buscas) e localStorage confirmado na página real. Rodada ao vivo no Claude Code (v8, 2026-12-18): 9 itens gravados no cache, sem erro e sem 429, 4 min 53 s; 2ª rodada confirmada ao vivo (2026-12-18): 9 de 10 itens vieram do cache, 0 buscas novas no trade, ~1 s; só a pilha (nunca cacheada) foi cotada de novo.
- [x] Rolagem dos uniques e escada de busca (v6, 2026-12-18).
- [x] Categoria de armaduras e bijuteria nos níveis ampliados com mods (v7, 2026-12-18); testado em mock e query aceita pela API real, validado ao vivo em 2026-12-18 no Claude Code: Wrath Circle (anel) abriu a escada 0:0 > 1:0 > 2:2753 e o nível 2 usou a categoria `accessory.ring`; Miracle Wrap (peitoral) achou 4 no nível 0 e 5 no nível 1 (filtros de armadura/evasão + 4 mods). Falta só exercitar categoria de armadura em nível ampliado (nenhum item precisou).
- [x] `modJunk`/`modBoost` por peça (v8, 2026-12-18), com pesquisa; ver `docs/mods.md`.
- [x] Encerrado por decisão do usuário (2026-12-18), **não implementado**: afinar `modJunk` por peça (hoje nenhuma peça tem junk próprio; dá pra preencher quando quiser, ver `docs/mods.md`), runas como filtro de mod e `modBoost` nos uniques de rolagem alta.
- [x] Encerrado por decisão do usuário (2026-12-18), **não implementado**: ler mais de 100 anúncios da conta. Os 100 primeiros bastam (ler tudo demoraria demais); a skill continua avisando quando a conta passa de 100.
- [x] Confiança considera dispersão (v9, 2026-12-18): se o mais caro dos anúncios usados passa de `spreadMax` (5) vezes o mais barato, a confiança cai um degrau e a nota avisa ("preços espalhados, conferir na aba"). Motivo: Miracle Wrap saiu "alta" com 5 anúncios entre 71 e 1404 ex. Testado em mock (espalhado cai, agrupado não); não vale pra pilhas nem poe.ninja. Falta rodar ao vivo.
- [x] Bases normais pelo ilvl (v10, 2026-12-30): mock offline 13/13 (escada 0 > 1 > 2, qualidade e sockets só no nível 0, ilvl exato com `max`, corrompido, joia normal fora, cache na 2ª rodada) e ao vivo com `only: ['base']`: 2 bases (Greatsword ilvl 82 e Warlord Cuirass ilvl 81), 2 buscas, achou no nível 0, sem 429. Falta ao vivo: a escada abrindo pro nível 1/2 (as duas acharam 5+ no nível 0) e uma base com qualidade ou sockets.
- [x] Fluxo completo pelo Claude Code com a extensão do Chrome testado em 2026-12-18 (10 itens, sem erro e sem 429, hook sem bloqueio). O `javascript_tool` foi barrado 2 vezes pelo modo auto na primeira tentativa e passou na repetição.
