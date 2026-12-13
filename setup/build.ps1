# Builds Ludex-Setup.exe into ..\release.
# It embeds the interface and the WebView2 libraries, so one file is enough to install.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$project = Join-Path $root 'LudexSetup.csproj'
$lib = Join-Path $root 'lib'
$release = Join-Path (Split-Path -Parent $root) 'release'

Write-Host 'Restoring packages...'
dotnet restore $project | Out-Null

$package = Join-Path $env:USERPROFILE '.nuget\packages\microsoft.web.webview2\1.0.3351.48'
if (-not (Test-Path $package)) {
  throw "WebView2 package not found in the NuGet cache: $package"
}

New-Item -ItemType Directory -Force $lib | Out-Null
Copy-Item (Join-Path $package 'lib\net462\Microsoft.Web.WebView2.Core.dll') $lib -Force
Copy-Item (Join-Path $package 'lib\net462\Microsoft.Web.WebView2.WinForms.dll') $lib -Force
Copy-Item (Join-Path $package 'runtimes\win-x64\native\WebView2Loader.dll') $lib -Force

Write-Host 'Building...'
dotnet build $project -c Release --nologo -v minimal
if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }

New-Item -ItemType Directory -Force $release | Out-Null
$exe = Join-Path $root 'bin\Release\net48\Ludex-Setup.exe'
Copy-Item $exe (Join-Path $release 'Ludex-Setup.exe') -Force

$size = [math]::Round((Get-Item $exe).Length / 1MB, 2)
Write-Host "Done: release\Ludex-Setup.exe ($size MB)"
