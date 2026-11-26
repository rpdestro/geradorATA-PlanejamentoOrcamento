# servidor-local.ps1 — servidor HTTP estático para testar o sistema no Windows
# sem instalar nada (ES Modules não funcionam abrindo o index.html por file://).
# Uso:  powershell -ExecutionPolicy Bypass -File tools\servidor-local.ps1 [-Porta 8080]
param([int]$Porta = 8080)

$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$tipos = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.webmanifest' = 'application/manifest+json'; '.png' = 'image/png'
  '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.txt' = 'text/plain; charset=utf-8'
}

$ouvinte = New-Object System.Net.HttpListener
$ouvinte.Prefixes.Add("http://localhost:$Porta/")
$ouvinte.Start()
Write-Host "Servindo $raiz em http://localhost:$Porta/  (Ctrl+C para encerrar)"

try {
  while ($ouvinte.IsListening) {
    $ctx = $ouvinte.GetContext()
    $caminho = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($caminho -eq '') { $caminho = 'index.html' }
    $arquivo = [IO.Path]::GetFullPath((Join-Path $raiz $caminho))
    $resp = $ctx.Response
    if (-not $arquivo.StartsWith($raiz) -or -not (Test-Path $arquivo -PathType Leaf)) {
      $resp.StatusCode = 404
      $bytes = [Text.Encoding]::UTF8.GetBytes('404')
    } else {
      $ext = [IO.Path]::GetExtension($arquivo).ToLower()
      $resp.ContentType = if ($tipos.ContainsKey($ext)) { $tipos[$ext] } else { 'application/octet-stream' }
      $resp.Headers.Add('Cache-Control', 'no-cache')
      $bytes = [IO.File]::ReadAllBytes($arquivo)
    }
    $resp.ContentLength64 = $bytes.Length
    $resp.OutputStream.Write($bytes, 0, $bytes.Length)
    $resp.OutputStream.Close()
  }
} finally {
  $ouvinte.Stop()
}
