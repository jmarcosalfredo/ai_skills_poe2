# PoE2Skills

Skills do [Claude](https://claude.com/claude-code) para **Path of Exile 2**. Cada skill resolve uma tarefa do jogo; a primeira cota no mercado os itens da sua loja.

> Projeto de fã, sem vínculo com a Grinding Gear Games. *Path of Exile* é marca da GGG. Usa a API interna do site de trade, que **não é oficial nem documentada** e pode mudar sem aviso.

## Skills

| Skill | O que faz |
|---|---|
| [`poe2-trade-check`](.claude/skills/poe2-trade-check/SKILL.md) | Lê os itens de uma aba pública da sua loja e devolve uma cotação de mercado pra cada um, pra você saber por quanto relistar. |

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

## Segurança

- **Somente leitura.** Nada de alterar loja, stash ou anúncios.
- **Nunca usa `POESESSID`.** A sessão é a do próprio Chrome. Um hook ([`guard-poesessid.ps1`](.claude/hooks/README.md)) bloqueia qualquer gravação de algo com cara de `POESESSID`. Ele roda via PowerShell (`powershell` no Windows); em macOS/Linux, troque o comando em `.claude/settings.json` por `pwsh` ou outro equivalente.
- **Sem polling.** Só roda sob demanda, respeita os headers `X-Rate-Limit-*` e `Retry-After`, e para em 429.
- **Dados pessoais só no `.env`**, fora do git. A leitura direta do `.env` fica negada em `.claude/settings.json`; o único caminho é o carregador `scripts/load-env.sh` (ou `.ps1`), que lê só as três variáveis acima e recusa qualquer outro `${...}`.

## Estrutura

```
.claude/
  skills/poe2-trade-check/   SKILL.md, config.json, scripts/, references/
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
