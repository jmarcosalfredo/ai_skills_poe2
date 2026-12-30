# PoE2Skills

Skills do [Claude](https://claude.com/claude-code) para **Path of Exile 2**. Cada skill resolve uma tarefa do jogo: cotar no mercado os itens da sua loja e achar peças parecidas com as de uma build, dentro de um orçamento.

> Projeto de fã, sem vínculo com a Grinding Gear Games. *Path of Exile* é marca da GGG. Usa a API interna do site de trade, que **não é oficial nem documentada** e pode mudar sem aviso.

## Skills

| Skill | O que faz |
|---|---|
| [`poe2-trade-check`](.claude/skills/poe2-trade-check/SKILL.md) | Lê os itens de uma aba pública da sua loja e devolve uma cotação de mercado pra cada um, pra você saber por quanto relistar. |
| [`poe2-build-gear-finder`](.claude/skills/poe2-build-gear-finder/SKILL.md) | Recebe o link de uma build do Mobalytics, uma peça e um orçamento (em qualquer moeda), acha no trade peças parecidas com a da build, mostra os mods exatos de cada uma e, se você mandar, te teleporta pro hideout do vendedor. |
| [`poe2-mod-hunt`](.claude/skills/poe2-mod-hunt/SKILL.md) | Acha os anúncios mais baratos que têm um mod específico (ex.: joia com "Corrupted Blood cannot be inflicted on you", preset `cb-jewel`), com os mods exatos, o preço em div e marca de preço suspeito. Só lista. |

## poe2-trade-check

Você tem uma aba de stash com a loja pública ligada (tudo com o mesmo preço, por exemplo). A skill lê os itens dessa aba, procura itens parecidos à venda no trade com **Instant Buyout** e devolve:

- a **cotação**: mediana dos 5 anúncios mais baratos, **na moeda em que o anúncio está listado** (chaos, regal, exalted...), com colunas de comparação em divine e em exalted;
- a **confiança** da cotação e o que foi filtrado;
- uma **aba de busca aberta no Chrome por item de valor**, pra você conferir o resultado com os próprios olhos.

Ela só lê. Não altera loja, stash nem anúncios.

### Pré-requisitos

- [Claude Code](https://docs.claude.com/en/docs/claude-code/overview) instalado.
- **Chrome** com a extensão do Claude (Claude in Chrome), conectada ao Claude Code. Rode `claude --chrome` ou, dentro do Claude Code, `/chrome` (a opção "Enabled by default" liga isso sempre).
- No Chrome, **logado em pathofexile.com** e com a verificação da Cloudflare já passada (abra o site do trade uma vez).
- Um shell com `sh` (Git Bash no Windows serve) ou PowerShell, pro carregador do `.env`.

O navegador embutido de aplicativos costuma tomar 403 da Cloudflare. Use o Chrome.

### Configuração

1. Copie `.env.example` para `.env` e preencha:

   | Variável | O que é |
   |---|---|
   | `POE2_ACCOUNT` | Sua conta do PoE, no formato `Nome#1234`. |
   | `POE2_SHOP_TAB` | Nome exato da aba pública da loja que a skill vai ler. |
   | `POE2_STATUS` | `securable` (Instant Buyout, padrão), `online` ou `any`. |

   O `.env` está no `.gitignore`. Seus dados ficam só na sua máquina.

2. Abra o Claude Code **dentro desta pasta** (`claude`) e aceite a confiança na pasta. Ela carrega as skills de `.claude/skills/` e um hook de segurança (veja [Segurança](#segurança)).

### Como usar

```
/poe2-trade-check
```

Ou peça em linguagem natural ("cota os itens da minha loja"). Leva alguns minutos: o gargalo é o limite de requisições do trade, e a skill respeita esse limite. Se rodar de novo em até 30 minutos, os itens já cotados saem do cache.

Exemplo do resultado (itens e números ilustrativos):

| Item | Tipo | Cotação (moeda listada) | em div | em ex | Faixa min–max (ex) | Anúncios | Confiança |
|---|---|---|---|---|---|---|---|
| Unique Exemplo A | unique | 3 chaos | 0,15 | 42,5 | 28,4 – 42,5 | 485 | alta |
| Raro Exemplo B | raro | 2 divine | | 566 | 71 – 1404 | 5 | média |
| Pilha Exemplo C | pilha | 9 exalted | 0,03 | | 9 – 9 | 40 | alta (poe.ninja) |

Abaixo da tabela vêm as observações: itens no piso do mercado, raros com baixa confiança, o que foi ignorado na busca, taxas de câmbio e fontes.

### Como a cotação é calculada

- **Uniques**: busca por nome e base, pela **rolagem** (só entram no filtro os mods rolados na parte alta da faixa).
- **Raros e mágicos**: categoria (armas) ou base (armaduras e bijuteria), filtros de DPS e defesa do item inteiro e **os mods que importam**. Mods sem valor de mercado e os já cobertos pelo filtro de DPS/defesa ficam de fora.
- **Busca em escada**: começa a mais certeira possível (todos os mods com pouca folga, ilvl, qualidade, sockets de runa) e vai abrindo (menos mods, mais folga, categoria no lugar da base) até achar 5 anúncios ou mais. A confiança cai a cada degrau.
- **Pilhas** e câmbio: preço do [poe.ninja](https://poe.ninja), com o Bulk Exchange do trade como conferência.
- **Piso**: mediana de até 2 exalted vira "piso do mercado, praticamente sem valor".
- **Dispersão**: se o anúncio mais caro usado é mais de 5 vezes o mais barato, a confiança cai um degrau (os mais baratos podem ser isca ou preço errado).
- Anúncios da própria conta não entram na conta.

Mais detalhes em [`SKILL.md`](.claude/skills/poe2-trade-check/SKILL.md) e nas [decisões do projeto](docs/decisoes.md).

### Ajuste fino

`.claude/skills/poe2-trade-check/config.json`:

| Chave | Efeito |
|---|---|
| `top` | Quantos anúncios entram na mediana (5). |
| `maxMods` | Máximo de mods usados no filtro (4). |
| `floorEx` | Até quanto, em exalted, o item é "piso do mercado" (2). |
| `cacheMinutes` | Validade do cache; `0` desliga (30). |
| `spreadMax` | Dispersão (máx/mín) que derruba a confiança (5). |
| `rollTol`, `eqTol` | Folga da busca por nível da escada (mods e DPS/defesa). |
| `uniqueRollMin` | Rolagem mínima pra um mod de unique entrar no filtro (0,75). |
| `modJunk`, `modBoost` | Mods ignorados na busca e mods que entram primeiro. Aceitam um bloco `default` e ajustes por peça (`weapon`, `armour.chest`, `accessory.ring`...). Veja [docs/mods.md](docs/mods.md). |

Os valores de `account`, `shopTab` e `status` na `config.json` são referências ao `.env` (`${POE2_ACCOUNT}` etc.), no estilo do `appsettings.json` do ASP.NET. Não coloque dado real nesse arquivo.

### Limites conhecidos

- Lê no máximo os **100 primeiros anúncios** da conta e avisa se houver mais.
- Raro cujos mods são todos "sem valor" ou já cobertos pelo DPS/defesa recebe o preço de **qualquer item parecido**, não o do seu.
- Runas encaixadas não entram no filtro.
- Anúncios de loja pública podem demorar alguns minutos pra aparecer no trade. Item recém-colocado na aba pode não ser lido na primeira rodada.
- Itens normais (brancos) não são cotados.
- Cotação é referência de mercado, não promessa de venda.

### Problemas comuns

| Sintoma | O que fazer |
|---|---|
| 403 / página "Um momento…" | Cloudflare. Abra o trade no Chrome, deixe passar e dê F5. |
| 429 | Limite do trade. A skill espera e continua; se parar, rode de novo (o cache guarda o que já foi cotado). |
| Item novo não aparece | Espere 2 a 5 minutos pro trade indexar e rode de novo. |
| `load-env: .env não encontrado` ou variável sem valor | Copie `.env.example` para `.env` e preencha. |
| O Claude Code pede aprovação do `javascript_tool` | Aprove. A skill usa essa ferramenta pra chamar o trade de dentro da aba logada. |

## poe2-build-gear-finder

Você manda o link de uma build do Mobalytics, diz qual peça quer e quanto pode gastar, e a skill procura no trade peças **parecidas** com a da build. Serve pra montar o personagem aos poucos sem ficar caçando item no mercado: hoje você pede com 4 divines, daqui a uma semana a mesma peça com 100.

### Como usar

Em linguagem natural, com o link, a peça e o orçamento:

```
Me acha uma espada parecida com a do Set 1 dessa build que valha até 4 divines: <link da build>
Me acha uma bota equivalente com a dessa build até 5 chaos: <link da build>
```

- **Peça**: arma (`mainHand`, `offHand`), capacete, peitoral, luvas, botas, amuleto, cinto, anel ou anel 2. Sem dizer a peça, ela pergunta.
- **Orçamento**: valor e moeda (`4 divine`, `300 exalted`, `50 chaos`). Qualquer moeda; a skill converte pelo câmbio e usa o equivalente em exalted como teto. Anúncios em qualquer moeda entram se couberem.
- **Variante e conjunto de armas** vêm da própria URL (`activeVariantId` e `weaponSet`). Sem variante na URL, usa a prévia do guia, e ela diz qual foi.

O resultado é uma **lista numerada**, com a semelhança de cada peça, o que falta em relação à da build, o preço na moeda do anúncio (com o equivalente em div) e, embaixo de cada número, **os mods exatos do item** (I implícito, E explícito, F fraturado, C crafted, D desecrated, R runa). A resposta pode ser longa.

Para ir até o vendedor, diga **"me manda pra N"**:

1. A skill acha o anúncio exato (a página do trade reabre a busca na ordem dela, não na da skill, então ela filtra pela conta do vendedor).
2. Confere, sem clicar, que a linha é aquele anúncio: id, preço e **todos os mods**.
3. Se bater, dá **um clique** em *Travel to Hideout* na própria página. Se não bater, não clica e diz o que não bateu.

A compra é sua, dentro do jogo: confira o item na janela de troca antes de pagar. O teleporte precisa do personagem online.

### Pré-requisitos

- Os mesmos da skill de cotação: Claude Code, Chrome com a extensão do Claude, logado em pathofexile.com e com a Cloudflare já passada.
- O Mobalytics é lido pelo **navegador embutido** do app do Claude, quando existe, ou pelo Chrome numa aba nova (o `WebFetch` não funciona no site). Se a Cloudflare travar, abra o trade no Chrome, passe a verificação e avise.
- Não rode junto com a `poe2-trade-check`: as duas dividem o mesmo limite de requisições do trade.

### Como ela compara

- O **template** é a busca que o próprio Mobalytics monta pra peça (mods e valores rolados). Uniques só têm o nome, então são buscados pelo nome, do mais barato pro mais caro, dentro do orçamento.
- Cada filtro do template é de um tipo:
  - **nível de skills** (ex.: +3 nas skills melee): vira degraus (3, 2, 1, 0), uma busca por degrau;
  - **base**: pDPS nas armas ou armadura/evasão/escudo nas defesas, com piso de 20% do template;
  - **principais**: vida, resistências, velocidade de movimento, spirit, atributos...;
  - **secundários** (precisão, leech, splash, rage máxima, stun threshold...): **são o primeiro sacrifício**, nunca viram filtro.
- **Afrouxamento dos principais**, em todas as peças, por degrau de nível: etapa 1, todos com pelo menos 80% do valor do template; etapa 2, todos menos um com pelo menos 60%; etapa 3, só a soma ponderada. Só passa pra etapa seguinte se a anterior trouxe menos de 5 anúncios.
- **Semelhança**: média ponderada de `min(1, valor / valor do template)` (nível peso 3, base peso 5, cada principal peso 1). Abaixo de 20% é descartado. É uma **estimativa**, não um preço nem garantia de que a peça serve.
- **Âncora**: se a melhor semelhança ficou abaixo de 80%, ela roda uma busca extra **sem teto de preço** e mostra as 3 melhores, pra você ver quanto custa a peça "de verdade".
- O preço sempre sai na moeda em que o anúncio está listado. Resistência total soma resistências explícitas, runas e encantamentos, como o trade faz.

Detalhes em [`SKILL.md`](.claude/skills/poe2-build-gear-finder/SKILL.md) e em [`references/`](.claude/skills/poe2-build-gear-finder/references/mobalytics-e-trade-api.md) (o que a skill assume do Mobalytics e da API do trade).

### Ajuste fino

`.claude/skills/poe2-build-gear-finder/config.json`:

| Chave | Efeito |
|---|---|
| `budget` | Orçamento padrão `{ amount, currency }`; cada pedido sobrescreve. |
| `floor` | Piso de semelhança e do eixo base (0,2). |
| `anchorBelow` | Abaixo dessa semelhança roda a busca âncora (0,8). |
| `top` | Quantas peças mostrar por busca (5). |
| `fetchN`, `fetchWeighted` | Quantos anúncios ler por busca (10; 30 quando a ordenação é ponderada). |
| `weights` | Pesos da semelhança: `level`, `base`, `mod`. Baixe `level` se o +nível dominar demais a ordem. |
| `mainTiers` | Etapas de afrouxamento dos principais (percentual e quantos mods podem faltar). |
| `secondary` | Mods secundários (regex), com ajustes por família ou categoria (`!padrão` remove). |
| `status`, `useNinja` | Tipo de anúncio (`securable`) e se usa o poe.ninja pro câmbio quando disponível. |

### Limites conhecidos

- A semelhança e a ordenação por soma ponderada são aproximações: o trade não limita o excesso de um mod, então uma peça com resistência muito acima do template pode subir. As etapas de afrouxamento e a leitura de 30 anúncios reduzem isso, mas não eliminam.
- Mods que não são filtráveis no trade (a maioria dos "pseudo") ficam fora da busca, mas entram na conta quando a peça os traz.
- O trade limita o total a 10 000 resultados; a skill lê só os primeiros de cada busca.
- Só rara e unique; peças normais e mágicas não entram.
- O Mobalytics não diz quais mods são prioridade: todos os principais pesam igual.

### Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Cloudflare / "Um momento…" | Abra o trade no Chrome, passe a verificação e avise. |
| 429 | Espere; a skill respeita o limite e para se for longo. Não rode a outra skill ao mesmo tempo. |
| "Unknown sort key" | Bug corrigido: a ordenação ponderada usa sempre `statgroup.0`. Se voltar, abra uma issue com a mensagem. |
| Conferência do teleporte não passa | A skill não clica e mostra o que não bateu (preço, mod faltando, nenhuma linha). O anúncio pode ter sido vendido ou alterado. |
| Teleporte mostra "Teleporting!" mas nada acontece | Personagem offline, ou vendedor fora do hideout. Tente outro número. |

## Segurança

- **Somente leitura**, com uma exceção: na `poe2-build-gear-finder`, o teleporte pro hideout do vendedor, só quando você manda ("me manda pra N"), **um clique por comando**, pelo botão da própria página e depois de conferir a linha. Nunca chama a API de whisper direto, nunca em lote. Nada de alterar loja, stash ou anúncios.
- **Nunca usa `POESESSID`.** A sessão é a do próprio Chrome. Um hook ([`guard-poesessid.ps1`](.claude/hooks/README.md)) bloqueia qualquer gravação de algo com cara de `POESESSID`. Ele roda via PowerShell (`powershell` no Windows); em macOS/Linux, troque o comando em `.claude/settings.json` por `pwsh` ou outro equivalente.
- **Sem polling.** Só roda sob demanda, respeita os headers `X-Rate-Limit-*` e `Retry-After`, e para em 429.
- **Dados pessoais só no `.env`**, fora do git. A leitura direta do `.env` fica negada em `.claude/settings.json`; o único caminho é o carregador `scripts/load-env.sh` (ou `.ps1`), que lê só as três variáveis acima e recusa qualquer outro `${...}`.

## Estrutura

```
.claude/
  skills/poe2-trade-check/   SKILL.md, config.json, scripts/, references/
  skills/poe2-build-gear-finder/   SKILL.md, config.json, scripts/ (leitor do Mobalytics, buscador, conferência e clique do teleporte), references/
  agents/                    subagentes (rascunho)
  hooks/                     hook de segurança
  settings.json              permissões e hook
templates/skill-template/    modelo pra skill nova
docs/                        decisões do projeto e lista de mods
.env.example                 modelo do .env
CLAUDE.md                    regras do projeto pro Claude
```

## Criar skill nova

1. Copie `templates/skill-template` para `.claude/skills/poe2-<nome>`.
2. Preencha o `SKILL.md` (nome, descrição de quando usar, passos).
3. Adicione na tabela de skills acima.
