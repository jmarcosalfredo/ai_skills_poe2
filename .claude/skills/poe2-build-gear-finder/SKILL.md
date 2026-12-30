---
name: poe2-build-gear-finder
description: Acha no trade do Path of Exile 2 uma peça parecida com a de uma build do Mobalytics (espada do Set 1, anel, bota etc.) dentro de um orçamento em divines. Use quando o usuário mandar um link de build do Mobalytics e pedir uma peça "parecida" que valha até N divines.
---

# poe2-build-gear-finder

O usuário manda o link de uma build do Mobalytics e pede uma peça ("me acha uma espada parecida com a do Set 1 que valha até 4 divines"). A skill lê a peça da build, procura no trade2 peças parecidas dentro do orçamento e devolve as melhores com a **semelhança** de cada uma. **Somente leitura**: nunca altera loja, stash ou anúncios.

O orçamento é parâmetro de cada pedido, **em qualquer moeda** (4 divine hoje, 100 divine daqui a uma semana, ou 300 exalted, 50 chaos...). Config em `config.json`.

## Pré-requisitos
- **Navegador embutido** (`mcp__remote-devices__Claude_Browser__*`) pra ler o Mobalytics: o `WebFetch` não funciona no site. Carregar as tools do navegador embutido em uma ToolSearch só. **Se o navegador embutido não existir** (ex.: Claude Code no terminal), ler o Mobalytics pelo Chrome: abrir a URL do usuário numa aba nova e rodar o `read-mobalytics.js` lá (ele só lê a página aberta; confirmado no terminal do usuário em 2026-12-19). Se a Cloudflare travar numa aba, pedir pro usuário passar a verificação no Chrome e esperar; não tentar passar por ele.
- **Chrome com a extensão do Claude**, logado em pathofexile.com e com a Cloudflare já passada (o painel embutido toma 403 lá). Carregar as tools do Chrome em uma ToolSearch só.
- Nunca pedir, ler ou gravar `POESESSID`. Ler o Mobalytics só da página que o usuário mandou, uma vez por pedido, sem varrer o site.
- Não chamar o trade2 enquanto outra rodada do usuário (ex.: `poe2-trade-check`) estiver em andamento: o limite de requisições é compartilhado.

## Fluxo
1. **Ler a build** (navegador embutido): abrir a URL do usuário (`preview_start`) e esperar carregar. Rodar `scripts/read-mobalytics.js` com `window.__GF_REQ = {}` pra ver o resumo (variante, conjunto de armas, peças). A variante e o conjunto saem da URL (`activeVariantId` dentro do parâmetro `ws-...`, e `weaponSet`). Se o usuário não disse qual peça, perguntar. Depois rodar de novo com `window.__GF_REQ = { slot: 'mainHand' }` (`mainHand`, `offHand`, `helmet`, `body`, `gloves`, `boots`, `amulet`, `belt`, `ring`, `ring2`; `set` e `variant` opcionais). O retorno é o **template** (JSON numa linha). Copiar inteiro.
   **Mesma base**: a busca vai pela categoria (ex.: espada de duas mãos, que inclui longswords). Se o usuário quiser a mesma base da build ("tem que ser Greatsword"), pôr `baseType: '<nome da base>'` na config do pedido: todas as buscas, inclusive a âncora, ganham `query.type`.
2. **Orçamento**: valor e moeda do pedido (`{ amount, currency }`, com o id da moeda do trade: `divine`, `exalted`, `chaos`, `mirror`...). Sem orçamento, perguntar. A skill converte pra exalted pelo câmbio e usa isso como teto; anúncios em **qualquer moeda** entram se o equivalente couber no teto (ver `references/mobalytics-e-trade-api.md`).
3. **Buscar** (aba do Chrome em `https://www.pathofexile.com/trade2/search/poe2/<liga>`; ver a liga na URL depois do redirecionamento): no `javascript_tool`, gravar
   `window.__GF_TEMPLATE = <template>; window.__GF_CFG = <config.json com budget do pedido>;`
   e depois colar o conteúdo de `scripts/poe2-gear-finder.js`. Repetir `await window.__gf.step(30000)` até `{ done: true }` (a ferramenta corta em ~45 s; se estourar, o script segue na aba: consultar `window.__gf.state.phase`). Se vier `{ erro }` de limite ("espere N s"), esperar e repetir. Sem `window.__POE2_NINJA` o câmbio vem do Bulk Exchange (pôr `useNinja: false` na config).
4. **Ler o resultado**: `__gf.head()` (peça, eixos, o que ficou como principal e secundário, melhor semelhança) e `__gf.list()`, que devolve **uma lista única numerada** (1, 2, 3...) em todos os níveis, na ordem dos níveis, com a âncora por último. Se cortar ("faltam N"), chamar `__gf.list(<próximo>)`. Saídas cortam em ~950 caracteres e não usam `=`, `&`, `?` nem URLs (a ferramenta bloqueia isso).
   Depois da lista, `__gf.mods(1)` traz **o texto exato de todos os mods de cada anúncio** (nome, base, ilvl, preço e uma linha por mod com o tipo: I implícito, E explícito, F fraturado, C crafted, D desecrated, R runa, A encantamento), na mesma numeração. Cabem ~900 caracteres por chamada: seguir com `__gf.mods(<próximo>)` até `(fim)`. A resposta ao usuário mostra os mods de cada item **exatamente como vieram**, sem resumir nem reescrever (só marcar, se quiser, o que falta em relação ao template). Cada item traz também uma linha `lido:` com o valor que a skill leu pra cada filtro do template (ex.: `Elemental Resi 30/31`); usar essa linha pra conferir a conta de semelhança contra os mods.
5. **Não abrir abas por padrão.** A skill só lista. O usuário escolhe pelo número ("me manda pra 3"); aí `__gf.pick(3)` devolve `busca` (id da busca), `item` (id do anúncio), `liga`, nível e preço, e só então se abre `https://www.pathofexile.com/trade2/search/poe2/<liga>/<busca>` pra aquele número. A ordem do trade é por pDPS ou soma ponderada, não por semelhança; a numeração segue a tabela.
6. **Responder** em português do Brasil com a lista numerada, e **embaixo de cada número os mods exatos do item** (saída de `mods`):
   `# | Nível | Semelhança | Peça (pDPS/defesa, o que falta) | Secundários | Preço (moeda listada) (em div)`.
   A resposta pode ser longa: o usuário quer os mods exatos de **todos** os itens da lista (não só dos melhores) e poder ser teleportado pra qualquer um. Dizer qual era o template (nome, mods, valores), quanto cada nível sacrificou e se a âncora entrou, e terminar perguntando qual número ele quer. Não inventar mod nem preço: tudo vem da lista.

## Teleporte pro hideout ("me manda pra 3")
Habilitado pelo usuário em 2026-12-19, com estas regras (guardrails dele e meus):
- **Só com o comando explícito do usuário pra aquele número** ("me manda pra 3"). Nunca por conta própria, nunca em lote ou em loop: **um clique por comando**.
- O clique é no botão **Travel to Hideout** da própria página do trade, no Chrome logado. **Nunca** chamar a API de whisper direto.
- Personagem online no jogo. O teleporte só leva ao hideout do vendedor; a compra continua sendo do usuário, dentro do jogo.
- Só leitura em todo o resto: não mexer em loja, stash ou anúncios.

Como achar o anúncio certo: a página do trade abre uma busca com a **ordenação padrão dela (preço)** e 10 linhas, não na ordem e nos itens que a skill escolheu, então o anúncio não está lá. Por isso, a cada "me manda pra N":
1. Na **aba de trabalho** (a que tem `window.__gf`): `await __gf.narrow(N)` roda a mesma busca do nível **só com a conta do vendedor daquele anúncio** e devolve `{ item, busca, total, achou }` (se `achou` for falso, parar e avisar) e `__gf.tp(N)` devolve os dados do anúncio (`{ item, a, c, m }`: id, preço, mods exatos). Anotar os dois.
2. **Abrir uma aba nova** (nunca navegar a de trabalho: o resultado da busca mora nela) em `https://www.pathofexile.com/trade2/search/poe2/<liga>/<busca>`. Se a aba nova falhar, tentar de novo uma vez; só em último caso navegar a de trabalho (o resultado é guardado no `sessionStorage`: depois colar o script de novo e rodar `__gf.restore()`).
3. Na aba nova: `window.__GF_TP = <saída de tp(N)>;` e rodar `scripts/teleport-check.js`. Ele confere, **sem clicar**, que há exatamente 1 linha com o id do anúncio, que o preço bate e que **todos os mods exatos** do anúncio aparecem no texto da linha, e que existe 1 botão Travel to Hideout. Conferir por **texto dos mods e preço**, nunca por números de defesa lidos da tela (a linha mostra mais de um número de armadura/evasão e é fácil pegar o errado; foi o que causou um falso alarme no primeiro teste). Se `ok` for falso, **não clicar**: mostrar o que não bateu.
4. Se `ok` for verdadeiro: rodar `scripts/teleport-click.js`, que dá **um** clique e se recusa a rodar sem `ok` ou uma segunda vez. Reportar o que a página mostrou (ex.: "Teleporting!"). Fechar a aba nova.
Verificado em 2026-12-19: a conferência (ao vivo, sem clicar, busca estreita com total 1) e, pelo teste do usuário no terminal dele, o teleporte em si.

## Como compara
- O **template** é a busca que o próprio Mobalytics monta pra peça: mods e o valor exato rolado. Uniques têm só o nome.
- Cada filtro do template é classificado pelo texto oficial (`data/stats`):
  - **nível** (`Level of ...`): o de maior valor vira o **degrau** do escalonamento. Níveis equivalentes (`levelAlso` na config; hoje `+Attack Skills` conta junto com `+Melee Skills`) somam no nível do item, e a busca do degrau aceita qualquer um deles (grupo `count` min 1). Um item com +2 Melee e +1 Attack não entra na busca do degrau 3, mas aparece num degrau mais baixo com o nível certo;
  - **base** (pDPS nas armas = (dano mín + máx) / 2 × velocidade; armadura/evasão/escudo nas defesas): vira o eixo da busca e já cobre os mods de % dano físico, dano físico adicionado e % de defesa;
  - **secundário** (lista em `config.json`: precisão, leech, splash, rage máxima, stun threshold, mana máxima etc.): **primeiro a ser sacrificado**; não entra na conta, só aparece como `sec k/n`;
  - **principal**: todo o resto (vida, resistências, movimento, spirit, atributos...).
- **Escalonamento**: uma busca por degrau de nível, do valor do template até 0 (máx. 6). Cada busca tem teto de preço (`exalted_divine` = exalted equivalente, ver `references/mobalytics-e-trade-api.md`), piso do eixo base em 20% do template (`floor`) e ordenação por pDPS (armas) ou soma ponderada dos principais (peso = 1000 / valor do template). Lê os 10 primeiros (`fetchN`; 30 quando a ordenação é ponderada, `fetchWeighted`). Com um grupo de peso, a ordenação é sempre `statgroup.0`: o índice conta só os grupos de peso, não os `and`/`count` (verificado ao vivo).
- **Afrouxamento dos mods principais** (`mainTiers`, em toda peça que tenha mods principais: anel, amuleto, bota, luva, capacete, peitoral, arma com mods fora do pDPS): por nível, uma busca por etapa, e **só vai pra próxima se a anterior trouxe menos de 5 anúncios**:
  1. **E1**: todos os principais com pelo menos 80% do valor do template (grupo `and`);
  2. **E2**: todos menos um, cada um com pelo menos 60% (grupo `count`);
  3. **E3**: só a soma ponderada (sem piso por mod; o piso de semelhança local de 20% vale).
  Os secundários nunca viram filtro (são o primeiro sacrifício). Nas armas os "principais" são o nível de skills e o pDPS (que já absorve % dano físico, dano físico adicionado e velocidade de ataque); eles afrouxam pelos degraus de nível e pelo piso do pDPS. Se a arma tiver outros mods principais (crítico, elemental...), as etapas valem pra eles também.
- **Semelhança** = média ponderada de `min(1, valor / valor do template)`: nível peso 3, base peso 5, cada principal peso 1. Abaixo do piso de 20% descarta. Um item aparece só no degrau mais alto em que se qualifica; mostra os 5 melhores por degrau.
- **Âncora**: se a melhor semelhança ficou abaixo de 80%, roda uma busca extra **sem teto de preço** no degrau mais alto e mostra as 3 melhores, só pra o usuário ver quanto custa o item "de verdade" e quanto falta pro orçamento.
- **Uniques**: uma busca por nome, ordenada por preço crescente dentro do teto; sem semelhança.
- **Preço**: sempre na moeda listada (o orçamento pode estar em outra), com o equivalente em div entre parênteses quando a moeda não é divine. Câmbio: poe.ninja se disponível, senão mediana dos 5 mais baratos do Bulk Exchange.

## Limites e regras
- Sob demanda, sem polling. O script controla o rate limit pelos headers `X-Rate-Limit-*`. Em 403 ou 429 longo: parar e avisar, nunca contornar.
- **Semelhança é uma estimativa**, não um preço nem garantia de que o item serve: conferir o item na aba antes de comprar. O piso de 20% é do usuário (ver `docs/decisoes.md`).
- Mods que a API não expõe como filtro (pseudo que não seja resistência total) ficam fora da ordenação, mas entram na conta quando o item os traz.
- O total do trade é limitado a 10 000; "lidos" é quantos itens chegaram de fato.
- `ordem fora: N` na tabela = N itens vieram fora da ordem esperada da busca (a ordenação ponderada é a menos testada); a semelhança local continua valendo.
- Vale a variante e o conjunto da URL. Sem variante na URL, usa a prévia do guia; dizer qual foi.
- Resposta em português do Brasil, direta.

## Pendências
- [x] Leitor do Mobalytics (variante, conjunto, peça), testado ao vivo em 2026-12-18 (espada, anel, bota, amuleto, capacete unique).
- [x] Buscador testado em mock (espada com 4 degraus e dedupe, âncora forçada, 100 div, anel, bota, unique) e ao vivo com a espada do Set 1 em 4 div (4 buscas, sem 429; degrau 3 ≈ 457 pDPS, degrau 2 ≈ 502, degrau 0 ≈ 635, todos ≤ 4 div).
- [x] Corrigido em 2026-12-19 (achado pelo usuário no teste do amuleto): `statgroup.1` dava "Unknown sort key". Causa real, verificada ao vivo: `statgroup.N` indexa só os grupos de peso, então com 1 grupo de peso é sempre `statgroup.0`, com ou sem grupos `and`/`count` e filtro de nível (a explicação anterior, de "grupo `and` vazio descartado", estava incompleta). Aceitos ao vivo: `and`+peso, `count`+peso, nível+`and`+peso, só peso.
- [x] Afrouxamento dos mods principais em etapas (2026-12-19), em todas as peças: ver "Como compara". Testado em mock e as 3 formas de busca aceitas ao vivo; falta rodar a skill inteira ao vivo num anel/amuleto/bota.
- [x] Teleporte ao vivo: o usuário testou no terminal dele em 2026-12-19 e funcionou.
- [x] Conta da resistência elemental total (2026-12-19): numa bota do teste do usuário a skill leu 39% do template e o trade somava ~30. Causa provável: **runas** (o log de luvas mostrou `R +18% to Lightning Resistance`; 12 explícito + 18 de runa = 30). O pseudo de resistência total agora soma runas e encantamentos; os outros mods continuam só pelo explícito. Testado em mock; falta confirmar com uma bota/luva com runa de resistência ao vivo (a linha `lido:` mostra o valor lido).
- [ ] Confirmar ao vivo que o teto `exalted_divine` traz anúncios em chaos e outras moedas (confirmado só pra exalted e divine; a sonda de 2026-12-18 tomou 429 e foi interrompida).
- [x] Níveis equivalentes (`levelAlso`, 2026-12-27): mock e ao vivo na Greatsword em 60 div (grupo `count` aceito, sem 429). Sem teste ao vivo: item com nível misto (Melee + Attack).
- [x] Mods proibidos (`exclude`, 2026-12-27): grupo `not` + descarte local; mock e ao vivo (68 anúncios, nenhum com o mod).
- [ ] Ordenação por prioridade do usuário (ex.: pDPS > nível > attack speed > leech): hoje a semelhança satura em 100% acima do template; foi feita à mão na aba em 2026-12-27.
- [ ] Âncora ao vivo (na espada a melhor semelhança ficou em 93%, não disparou).
