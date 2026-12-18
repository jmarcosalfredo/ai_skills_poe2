# Mods por peça (modJunk / modBoost)

Config em `.claude/skills/poe2-trade-check/config.json`. Cada lista aceita:
- uma lista simples (vale pra todas as peças), ou
- um objeto `{ "default": [...], "weapon": [...], "armour.chest": [...] }`.

Ordem de aplicação: `default` → família (`weapon`, `armour`, `accessory`) → categoria exata (`weapon.twosword`, `armour.helmet`, `accessory.ring`...). Um padrão com `!` na frente remove o que foi herdado (ex.: `"!to all Attributes"`). Os padrões são regex, sem diferenciar maiúscula. Mudou a config, o cache invalida sozinho.

`modJunk` = mod ignorado na busca. `modBoost` = mod que entra primeiro entre os 4 usados no filtro (desempate por tier).

## Estado atual

| Peça | modBoost (além do default) | modJunk (além do default) | Fonte |
|---|---|---|---|
| default | nível de skills, resistência, vida, raridade, spirit, crítico, atributos | precisão, vida/mana por morte e por hit, leech, raio de luz, requisito de atributo, stun threshold, mana máxima | ver abaixo |
| armas | cast speed | nenhum | iggm 0.5.0 (caster: skill levels, cast speed, crit) |
| capacete | nenhum | nenhum | iggm: resist., ES, crit, minion levels (já no default) |
| peitoral | deflection | nenhum | iggm: deflection e spirit reservation são os de mais valor |
| luvas | projectile, attack speed | nenhum | iggm: projectile dmg/levels, melee levels, attack speed |
| botas | movement speed | nenhum | iggm e Mobalytics: movimento é o principal |
| aljava | projectile | nenhum | **palpite**, sem fonte |
| anel | dano adicional ("Adds X to Y") | nenhum | iggm: flat damage define o anel; resist. e raridade nos sufixos |
| amuleto | nenhum | nenhum | iggm: spirit + skill levels (já no default) |
| cinto | nenhum | nenhum | iggm: valor baixo, únicos dominam |

## Fontes
- Light Radius sem valor: fórum da GGG, thread "Item mod pool issues".
- Attribute Requirements indesejado: Reddit r/PathOfExile2 (questions thread, fev/2025).
- Accuracy baixo valor em capacete: iggm, guia de afixos 0.5.0.
- Stun Threshold e mana máxima como mods de baixo valor que encolhem a busca: Mobalytics, guia de price check.
- Valor por peça: iggm 0.5.0 e Mobalytics price check.

## Sem fonte (palpite, a validar com o usuário)
- Vida/mana por morte e por hit, recover on kill: ignorados.
- `to all Attributes` no boost.
- Aljava: projectile.
- Nenhuma peça tem modJunk próprio ainda: falta a opinião do usuário por peça.
