#!/bin/sh
# Resolve a config.json da skill com as variaveis do .env e imprime o JSON final, numa linha.
# Placeholders aceitos na config.json: ${POE2_ACCOUNT}, ${POE2_SHOP_TAB}, ${POE2_STATUS}, com padrao opcional (${POE2_STATUS:-securable}).
# So essas tres variaveis sao lidas do .env (lista fixa abaixo): outras chaves do .env sao ignoradas e qualquer outro ${...} na config e erro.
# Este script e o unico caminho que a skill usa pra ler o .env.
# Uso: sh load-env.sh   (POE2_ENV_FILE e POE2_CONFIG_FILE sobrescrevem os caminhos)
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../../.." && pwd)
envf=${POE2_ENV_FILE:-$root/.env}
cfgf=${POE2_CONFIG_FILE:-$here/../config.json}
if [ ! -f "$envf" ]; then
  echo "load-env: .env nao encontrado em $envf. Copie .env.example para .env e preencha." >&2
  exit 1
fi
if [ ! -f "$cfgf" ]; then
  echo "load-env: config.json nao encontrada em $cfgf." >&2
  exit 1
fi
get() {
  v=$(sed -n "s/^[[:space:]]*\(export[[:space:]]\{1,\}\)\{0,1\}$1[[:space:]]*=[[:space:]]*//p" "$envf" | tail -n 1 | tr -d '\r')
  case "$v" in
    \"*) v=${v#\"}; v=${v%%\"*} ;;
    \'*) v=${v#\'}; v=${v%%\'*} ;;
    *) v=$(printf '%s' "$v" | sed 's/[[:space:]]\{1,\}#.*$//; s/[[:space:]]*$//') ;;
  esac
  printf '%s' "$v"
}
out=$(cat "$cfgf")
for name in POE2_ACCOUNT POE2_SHOP_TAB POE2_STATUS; do
  v=$(get "$name")
  if [ -n "$v" ]; then
    rep=$(printf '%s' "$v" | sed 's/\\/\\\\/g; s/"/\\"/g' | sed 's/[\\/&]/\\&/g')
    out=$(printf '%s\n' "$out" | sed -e 's/\${'"$name"'}/'"$rep"'/g' -e 's/\${'"$name"':-[^}]*}/'"$rep"'/g')
  else
    out=$(printf '%s\n' "$out" | sed -e 's/\${'"$name"':-\([^}]*\)}/\1/g')
  fi
done
left=$(printf '%s\n' "$out" | grep -o '\${[^}]*}' | sort -u | tr '\n' ' ')
if [ -n "$left" ]; then
  echo "load-env: placeholders sem valor ou nao permitidos na config.json: $left (preencha no .env; veja .env.example)." >&2
  exit 1
fi
out=$(printf '%s\n' "$out" | sed 's/^[[:space:]]*//' | tr -d '\n')
if command -v node >/dev/null 2>&1; then
  if ! printf '%s' "$out" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{JSON.parse(s)}catch(e){process.exit(1)}})"; then
    echo "load-env: o JSON resultante e invalido (confira aspas e barras no .env)." >&2
    exit 1
  fi
fi
printf '%s\n' "$out"
