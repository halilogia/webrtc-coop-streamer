$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath $PSScriptRoot

Clear-Host
$Host.UI.RawUI.WindowTitle = "Ates ve Su - Uzaktan Co-op"
node launcher.cjs
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Sunucu kapandi. Cikmak icin bir tusa basin..." -ForegroundColor Red
    $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
}
