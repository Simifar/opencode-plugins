#requires -Version 5.1
<#
.SYNOPSIS
Installs OpenCode Go Usage and/or Spark Pet into OpenCode from GitHub releases.

.EXAMPLE
.\install.ps1
.\install.ps1 -Plugin spark
.\install.ps1 -Plugin both -Version 1.0.0
.\install.ps1 -DryRun
#>
[CmdletBinding()]
param(
  [ValidateSet("both", "go", "spark")]
  [string]$Plugin = "both",
  [string]$Version = "",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$repo = "Simifar/opencode-plugins"
$packages = [ordered]@{
  go = @{
    Prefix = "go-usage-v"
    Path = "packages/opencode-go-usage"
    Id = "opencode-go-usage"
    Label = "OpenCode Go Usage"
  }
  spark = @{
    Prefix = "spark-v"
    Path = "packages/opencode-composer-spark"
    Id = "opencode-composer-spark"
    Label = "Spark Pet"
  }
}

function Resolve-ReleaseTag {
  param([string]$Prefix)
  if ($Version) {
    $clean = $Version.Trim().TrimStart("v")
    if ($clean -notmatch '^[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.-]+)?$') {
      throw "Invalid version '$Version'. Expected something like 1.0.0."
    }
    return "$Prefix$clean"
  }
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $uri = "https://github.com/$repo/releases.atom"
  $feed = (Invoke-WebRequest -Uri $uri -UseBasicParsing -Headers @{ "User-Agent" = "opencode-plugins-installer" }).Content
  $tag = [regex]::Matches($feed, "releases/tag/([A-Za-z0-9._-]+)") |
    ForEach-Object { $_.Groups[1].Value } |
    Where-Object { $_ -match ("^" + [regex]::Escape($Prefix) + "[0-9]+\.[0-9]+\.[0-9]+$") } |
    Select-Object -First 1
  if (-not $tag) {
    throw "Could not find a published release for tag prefix '$Prefix'. Pass -Version <x.y.z> or install manually from the README."
  }
  return $tag
}

$selected = switch ($Plugin) {
  "go" { @("go") }
  "spark" { @("spark") }
  default { @("go", "spark") }
}

$opencode = Get-Command opencode -ErrorAction SilentlyContinue
if (-not $opencode -and -not $DryRun) {
  throw "The 'opencode' CLI was not found in PATH. Install OpenCode first, or rerun with -DryRun to see the commands."
}

$localPluginRoot = Join-Path $HOME ".config/opencode/plugins"
$specs = @()
foreach ($key in $selected) {
  $package = $packages[$key]
  $tag = Resolve-ReleaseTag -Prefix $package.Prefix
  $spec = "github:${repo}#${tag}::path:$($package.Path)"
  $specs += [pscustomobject]@{ Key = $key; Tag = $tag; Spec = $spec; Package = $package }
  if (Test-Path (Join-Path $localPluginRoot $package.Id)) {
    Write-Host "Warning: found a local copy at $localPluginRoot\$($package.Id). Remove or disable it before using the installed release, otherwise both may load with the same id." -ForegroundColor Yellow
  }
}

foreach ($item in $specs) {
  Write-Host "==> $($item.Package.Label) ($($item.Tag))"
  $spec = $item.Spec
  if ($DryRun) {
    Write-Host "[dry-run] opencode plugin add `"$spec`""
  } else {
    & $opencode.Source plugin add $spec
    if ($LASTEXITCODE -ne 0) {
      throw "opencode plugin add failed for $($item.Package.Label) (exit $LASTEXITCODE)."
    }
  }
}

Write-Host ""
Write-Host "Done. Next steps:"
Write-Host "  1. Open OpenCode Desktop > Settings > Extensions > Plugins and approve/reload the plugin."
Write-Host "  2. Use /go-usage to open Go limits, /spark to open Spark Pet."
Write-Host "Docs: https://github.com/$repo/blob/main/docs/INSTALL.md"
