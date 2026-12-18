# Hooks
Ligados em `../settings.json`.

| Arquivo | Evento | O que faz |
|---|---|---|
| `guard-poesessid.ps1` | PreToolUse (Write/Edit/Bash) | Bloqueia gravar valor de POESESSID |

Hook recebe o JSON no stdin; `exit 2` bloqueia a ação.
