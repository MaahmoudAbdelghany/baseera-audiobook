# خادم محلي مدمج لنظام Windows يعمل تلقائياً دون الحاجة لتثبيت Python أو Node.js
param(
  [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$Prefix = "http://localhost:$Port/"

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".mp3"  = "audio/mpeg"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".png"  = "image/png"
  ".svg"  = "image/svg+xml"
  ".zip"  = "application/zip"
  ".md"   = "text/markdown; charset=utf-8"
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "========================================================" -ForegroundColor Yellow
Write-Host "  منصة الكتاب الصوتي «بصيرة تتحدى الظلام» تعمل الآن!" -ForegroundColor Green
Write-Host "  الرابط: $Prefix" -ForegroundColor Cyan
Write-Host "  أبقِ هذه النافذة مفتوحة أثناء الاستماع، وأغلقها عند الانتهاء."
Write-Host "========================================================" -ForegroundColor Yellow

Start-Process $Prefix

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $Req = $Context.Request
    $Res = $Context.Response

    try {
      $RelPath = [System.Uri]::UnescapeDataString($Req.Url.AbsolutePath.TrimStart('/'))
      if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = "index.html" }

      $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $RelPath))
      if (-not $FullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $FullPath -PathType Leaf)) {
        $Res.StatusCode = 404
        $Res.Close()
        continue
      }

      $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
      $Res.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $Res.AddHeader("Accept-Ranges", "bytes")

      $FileInfo = Get-Item -LiteralPath $FullPath
      $TotalLen = $FileInfo.Length
      $RangeHeader = $Req.Headers["Range"]

      if ($RangeHeader -and $RangeHeader -match "bytes=(\d*)-(\d*)") {
        $Start = if ($Matches[1] -ne "") { [long]$Matches[1] } else { 0 }
        $End   = if ($Matches[2] -ne "") { [long]$Matches[2] } else { $TotalLen - 1 }
        if ($End -ge $TotalLen) { $End = $TotalLen - 1 }
        $ChunkLen = $End - $Start + 1

        $Res.StatusCode = 206
        $Res.AddHeader("Content-Range", "bytes $Start-$End/$TotalLen")
        $Res.ContentLength64 = $ChunkLen

        $Stream = [System.IO.File]::OpenRead($FullPath)
        try {
          $Stream.Seek($Start, [System.IO.SeekOrigin]::Begin) | Out-Null
          $Buffer = New-Object byte[] 65536
          $Remaining = $ChunkLen
          while ($Remaining -gt 0) {
            $ToRead = [Math]::Min($Buffer.Length, $Remaining)
            $Read = $Stream.Read($Buffer, 0, $ToRead)
            if ($Read -le 0) { break }
            $Res.OutputStream.Write($Buffer, 0, $Read)
            $Remaining -= $Read
          }
        } finally {
          $Stream.Dispose()
        }
      } else {
        $Res.StatusCode = 200
        $Res.ContentLength64 = $TotalLen
        $Stream = [System.IO.File]::OpenRead($FullPath)
        try {
          $Stream.CopyTo($Res.OutputStream)
        } finally {
          $Stream.Dispose()
        }
      }
      $Res.OutputStream.Close()
    } catch {
      try { $Res.Abort() } catch {}
    }
  }
} finally {
  $Listener.Stop()
}
