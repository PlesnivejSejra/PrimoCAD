param([int]$Port = 8765, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$rootPath = $PSScriptRoot
$listener = $null
for ($attempt = 0; $attempt -lt 10; $attempt++) {
    try {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
        $listener.Start()
        break
    } catch { $listener = $null; $Port++ }
}
if ($null -eq $listener) { throw 'Nelze otevrit lokalni port. Zavrete predchozi instance aplikace.' }
$url = "http://127.0.0.1:$Port/"
Write-Host "PrimoCAD je spusteny: $url"
Write-Host 'Toto okno ponechte otevrene. Ukonceni: Ctrl+C nebo zavrit okno.'
if (-not $NoBrowser) { Start-Process $url }
$allowed = @('index.html','style.css','app.mjs','core.mjs','sketch.mjs','shading.mjs','features.mjs','fillet-loft.mjs','local-fillet.mjs','variable-corner.mjs','text.mjs','vendor/opentype.module.js','vendor/fonts/DejaVuSans.ttf','vendor/fonts/DejaVuSans-Bold.ttf','vendor/fonts/DejaVuSerif.ttf','vendor/fonts/DejaVuSansMono.ttf','vendor/three.module.js','vendor/OrbitControls.js','vendor/manifold.js','vendor/manifold.wasm')
try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 3000
            $client.SendTimeout = 10000
            $stream = $client.GetStream()
            $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
            $request = $reader.ReadLine()
            if (-not $request) { continue }
            do { $line = $reader.ReadLine() } while ($null -ne $line -and $line -ne '')
            $parts = $request.Split(' ')
            $route = ($parts[1].Split('?')[0]).TrimStart('/')
            if ($route -eq '') { $route = 'index.html' }
            $code = '200 OK'
            $mime = 'text/plain; charset=utf-8'
            if ($parts[0] -ne 'GET') {
                $code = '405 Method Not Allowed'; $bytes = [System.Text.Encoding]::UTF8.GetBytes('GET only')
            } elseif ($allowed -cnotcontains $route) {
                $code = '404 Not Found'; $bytes = [System.Text.Encoding]::UTF8.GetBytes('Not found')
            } else {
                $bytes = [System.IO.File]::ReadAllBytes((Join-Path $rootPath $route))
                $extension = [System.IO.Path]::GetExtension($route)
                $mime = switch ($extension) {
                    '.html' { 'text/html; charset=utf-8' }
                    '.css' { 'text/css; charset=utf-8' }
                    '.js' { 'text/javascript; charset=utf-8' }
                    '.mjs' { 'text/javascript; charset=utf-8' }
                    '.wasm' { 'application/wasm' }
                    default { 'application/octet-stream' }
                }
            }
            $header = "HTTP/1.1 $code`r`nContent-Type: $mime`r`nContent-Length: $($bytes.Length)`r`nConnection: close`r`nCache-Control: no-cache`r`nX-Content-Type-Options: nosniff`r`n`r`n"
            $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
            $stream.Write($headerBytes, 0, $headerBytes.Length)
            $stream.Write($bytes, 0, $bytes.Length)
            $stream.Flush()
        } catch { Write-Verbose $_.Exception.Message }
        finally { $client.Close() }
    }
} finally { $listener.Stop() }
