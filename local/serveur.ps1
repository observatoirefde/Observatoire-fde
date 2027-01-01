# Petit serveur de fichiers, accessible depuis cet ordinateur seulement (http://localhost:8000).
$racine = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.svg'='image/svg+xml'; '.png'='image/png'; '.jpg'='image/jpeg'; '.webp'='image/webp' }
$s = New-Object System.Net.HttpListener
$s.Prefixes.Add('http://localhost:8000/')
$s.Start()
Write-Host 'Site local : http://localhost:8000/ (fermer cette fenetre pour arreter)'
Start-Process 'http://localhost:8000/'
while ($s.IsListening) {
  $c = $s.GetContext()
  try {
    $chemin = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart('/')
    if ($chemin -eq '') { $chemin = 'index.html' }
    $f = [IO.Path]::GetFullPath((Join-Path $racine $chemin))
    if ($f.StartsWith($racine + [IO.Path]::DirectorySeparatorChar) -and (Test-Path $f -PathType Leaf)) {
      $o = [IO.File]::ReadAllBytes($f)
      $t = $types[[IO.Path]::GetExtension($f).ToLower()]
      if ($t) { $c.Response.ContentType = $t }
      $c.Response.ContentLength64 = $o.Length
      $c.Response.OutputStream.Write($o, 0, $o.Length)
    } else { $c.Response.StatusCode = 404 }
  } catch { } finally { $c.Response.Close() }
}
