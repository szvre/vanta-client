# Run once by the Vanta installer (one Windows admin prompt) so nothing needs asking later:
#  - sets up Wi-Fi mode's network helper (only on PCs with Wi-Fi)
#  - adds the user to "Performance Log Users" so the Bedrock FPS counter can read frame times
param([string]$Source, [string]$User)
$ErrorActionPreference = 'Continue'
$log = Join-Path $env:ProgramData 'VantaClient\first-run-setup.log'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
function Note([string]$m) { "$(Get-Date -Format s) $m" | Out-File $log -Append -Encoding utf8 }

try {
    $wifi = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object NdisPhysicalMedium -eq 9)
    if ($wifi.Count -gt 0) {
        & (Join-Path $Source 'install-helper.ps1') -Source $Source -RemoveLegacy
        Note 'Wi-Fi mode helper installed'
    } else { Note 'no Wi-Fi adapter: Wi-Fi mode helper skipped' }
} catch { Note "Wi-Fi helper: $_" }

try {
    if ($User) {
        $group = (New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-32-559').Translate([System.Security.Principal.NTAccount]).Value.Split('\')[-1]
        Add-LocalGroupMember -Group $group -Member $User -ErrorAction Stop
        Note "added $User to $group (Bedrock FPS counter)"
    }
} catch { Note "Performance Log Users: $_" }
