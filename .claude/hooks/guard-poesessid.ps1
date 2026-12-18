# Hook PreToolUse: bloqueia gravar um valor de POESESSID em arquivo ou comando.
# Recebe o JSON do tool call no stdin. Exit 2 = bloqueia e mostra o erro ao Claude.
$raw = [Console]::In.ReadToEnd()
try { $data = $raw | ConvertFrom-Json } catch { exit 0 }

$ti = $data.tool_input
$text = @($ti.content, $ti.new_string, $ti.command) -join "`n"

if ($text -match '(?i)POESESSID["''\s:=]+[0-9a-f]{32}') {
    [Console]::Error.WriteLine("Bloqueado: o conteudo parece ter um valor de POESESSID. Nunca grave a sessao no projeto; use a sessao do Chrome logado.")
    exit 2
}
exit 0
