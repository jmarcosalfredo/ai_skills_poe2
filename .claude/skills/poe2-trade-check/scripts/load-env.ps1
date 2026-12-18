# Mesma funcao do load-env.sh, para quando o shell for PowerShell: resolve ${POE2_...} da config.json com o .env e imprime o JSON final, numa linha.
# So POE2_ACCOUNT, POE2_SHOP_TAB e POE2_STATUS sao lidas do .env; outro ${...} na config e erro.
# Uso: powershell -NoProfile -File load-env.ps1   (POE2_ENV_FILE e POE2_CONFIG_FILE sobrescrevem os caminhos)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
$envFile = if ($env:POE2_ENV_FILE) { $env:POE2_ENV_FILE } else { Join-Path $root '.env' }
$cfgFile = if ($env:POE2_CONFIG_FILE) { $env:POE2_CONFIG_FILE } else { Join-Path $PSScriptRoot '..\config.json' }
if (-not (Test-Path -LiteralPath $envFile)) {
  [Console]::Error.WriteLine("load-env: .env nao encontrado em $envFile. Copie .env.example para .env e preencha.")
  exit 1
}
if (-not (Test-Path -LiteralPath $cfgFile)) {
  [Console]::Error.WriteLine("load-env: config.json nao encontrada em $cfgFile.")
  exit 1
}
$allow = @('POE2_ACCOUNT', 'POE2_SHOP_TAB', 'POE2_STATUS')
$vals = @{}
foreach ($line in Get-Content -LiteralPath $envFile -Encoding UTF8) {
  if ($line -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
    $k = $Matches[1]; $v = $Matches[2].Trim()
    if ($allow -notcontains $k) { continue }
    if ($v -match '^"([^"]*)"') { $v = $Matches[1] }
    elseif ($v -match "^'([^']*)'") { $v = $Matches[1] }
    else { $v = ($v -replace '\s+#.*$', '').Trim() }
    $vals[$k] = $v
  }
}
$text = Get-Content -LiteralPath $cfgFile -Raw -Encoding UTF8
$text = [regex]::Replace($text, '\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}', {
  param($m)
  $name = $m.Groups[1].Value
  if ($allow -notcontains $name) { return $m.Value }
  $v = $vals[$name]
  if ($v) { return ($v -replace '\\', '\\' -replace '"', '\"') }
  if ($m.Groups[2].Success) { return $m.Groups[2].Value }
  return $m.Value
})
$left = [regex]::Matches($text, '\$\{[^}]*\}') | ForEach-Object { $_.Value } | Sort-Object -Unique
if ($left) {
  [Console]::Error.WriteLine('load-env: placeholders sem valor ou nao permitidos na config.json: ' + ($left -join ' ') + ' (preencha no .env; veja .env.example).')
  exit 1
}
try { $null = $text | ConvertFrom-Json } catch {
  [Console]::Error.WriteLine('load-env: o JSON resultante e invalido (confira aspas e barras no .env).')
  exit 1
}
(($text -split "`r?`n") | ForEach-Object { $_.Trim() }) -join ''
