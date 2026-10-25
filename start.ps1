$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
node features/session/index.cjs
