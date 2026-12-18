# PoE2Skills

Coleção de skills do Claude para **Path of Exile 2** (PoE2). Cada skill resolve uma tarefa específica do jogo (checar item no mercado, avaliar upgrade, etc.).

## Estrutura
- `.claude/skills/<nome>/SKILL.md` — uma pasta por skill. Prefixo `poe2-` no nome.
  - `scripts/` código que a skill executa; `references/` material de consulta carregado só quando necessário.
- `.claude/agents/` — subagentes (ex.: pesquisador de trade).
- `.claude/hooks/` — scripts de hook, ligados em `.claude/settings.json`.
- `templates/skill-template/` — modelo pra criar skill nova (copiar pra `.claude/skills/`).
- `docs/` — decisões e notas (ex.: o que sabemos sobre a API do trade).

## Regras do projeto
- Jogo: **PoE2** (não PoE1). Endpoints do PoE1 não valem aqui sem confirmar.
- A GGG **não tem API oficial de busca de itens**. Usamos a API interna do site do trade (`/trade2`), que não é documentada e pode mudar.
- Modelo híbrido: o Chrome logado fornece a sessão e a chamada à API roda de dentro da aba do trade. O Claude nunca lê, pede nem grava `POESESSID`.
- Uso só sob demanda: nada de loop/polling no trade. Respeitar `X-Rate-Limit-*` e `Retry-After`; em 429, parar e esperar.
- Usar cache pra não repetir busca idêntica.
- **Dados pessoais** (conta, nome da aba da loja, status) ficam só no `.env` da raiz (ignorado pelo git; modelo em `.env.example`) e nunca em arquivo versionado, exemplo de texto ou doc. A `config.json` da skill só referencia esses valores (`${POE2_ACCOUNT}` etc.); quem lê o `.env` e resolve é o `scripts/load-env.sh`, que lê só as chaves permitidas e recusa qualquer outro `${...}`; a leitura direta continua negada em `.claude/settings.json`. Em docs e exemplos, usar placeholders (`SuaConta#0000`), nunca o dado real.
- Resposta pro usuário em português do Brasil, informal e direto.

## Convenções
- Código novo em Node ou Python; scripts recebem entrada por argumento e devolvem JSON no stdout.
- Toda skill nova: copiar `templates/skill-template`, preencher e registrar em `README.md`.
