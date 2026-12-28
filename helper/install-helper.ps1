# Installs (or removes) the Vanta Network Helper. Vanta starts this with one UAC prompt.
#   -Source <dir>       folder that holds vanta-network-helper.ps1 (the app's resources\helper)
#   -RemoveLegacy       also remove the older standalone "Minecraft Wi-Fi auto mode" task, so two
#                       watchers do not toggle the same setting
#   -Uninstall          remove the helper and turn Wi-Fi scanning back on
#   -ResultFile <path>  where to write OK / FAILED for the launcher
#   -ExpectedHash <sha256>  the launcher's hash of the bundled script; the copy must match it
param([string]$Source, [switch]$RemoveLegacy, [switch]$Uninstall, [string]$ResultFile, [string]$ExpectedHash)

$ErrorActionPreference = 'Stop'
$taskName = 'Vanta Network Helper'
$dst = Join-Path $env:ProgramFiles 'VantaClient\NetworkHelper'
$state = Join-Path $env:ProgramData 'VantaClient\network'

function Done([string]$msg) { if ($ResultFile) { $msg | Out-File $ResultFile -Encoding utf8 } }

try {
    Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue

    if ($Uninstall) {
        Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object NdisPhysicalMedium -eq 9 |
            ForEach-Object { netsh wlan set autoconfig enabled=yes interface="$($_.Name)" | Out-Null }
        Remove-Item $dst -Recurse -Force -ErrorAction SilentlyContinue
        Done 'OK uninstalled'
        exit 0
    }

    if (-not $Source -or -not (Test-Path (Join-Path $Source 'vanta-network-helper.ps1'))) { throw "helper script not found in '$Source'" }

    if ($RemoveLegacy) {
        $legacy = 'Minecraft Wi-Fi auto mode'
        Stop-ScheduledTask -TaskName $legacy -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $legacy -Confirm:$false -ErrorAction SilentlyContinue
        Remove-Item (Join-Path $env:ProgramFiles 'MinecraftWifiMode') -Recurse -Force -ErrorAction SilentlyContinue
    }

    # Someone without admin rights could have made these folders first (or put a link to another folder in
    # their place) and kept rights over them: links are refused, owner and rights start from nothing.
    $admins = New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-32-544'
    foreach ($d in @((Split-Path $dst), $dst, (Split-Path $state), $state, (Join-Path $state 'inbox'))) {
        if ((Test-Path $d) -and ((Get-Item $d -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "'$d' is a link to another folder" }
        New-Item -ItemType Directory -Force $d | Out-Null
        $acl = Get-Acl $d
        $acl.SetOwner($admins)
        foreach ($r in @($acl.Access | Where-Object { -not $_.IsInherited })) { [void]$acl.RemoveAccessRule($r) }
        Set-Acl $d $acl
    }

    # Code that runs as SYSTEM lives where only administrators can write.
    New-Item -ItemType Directory -Force $dst | Out-Null
    Copy-Item (Join-Path $Source 'vanta-network-helper.ps1') (Join-Path $dst 'vanta-network-helper.ps1') -Force
    if ($ExpectedHash) {
        $got = (Get-FileHash (Join-Path $dst 'vanta-network-helper.ps1') -Algorithm SHA256).Hash
        if ($got -ne $ExpectedHash.ToUpper()) { Remove-Item (Join-Path $dst 'vanta-network-helper.ps1') -Force; throw 'helper script hash mismatch (file changed?)' }
    }
    $acl = Get-Acl $dst
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($id in @('S-1-5-18', 'S-1-5-32-544')) {   # SYSTEM, Administrators: full control
        $sid = New-Object System.Security.Principal.SecurityIdentifier $id
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    }
    $users = New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-32-545'   # Users: read only
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($users, 'ReadAndExecute', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    Set-Acl $dst $acl

    # State folder: users can read it; they can only create/modify files in inbox\.
    $inbox = Join-Path $state 'inbox'
    New-Item -ItemType Directory -Force $state, $inbox | Out-Null
    $acl = Get-Acl $state
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($id in @('S-1-5-18', 'S-1-5-32-544')) {
        $sid = New-Object System.Security.Principal.SecurityIdentifier $id
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    }
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($users, 'ReadAndExecute', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    Set-Acl $state $acl
    $acl = Get-Acl $inbox
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($users, 'Modify', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    Set-Acl $inbox $acl

    $ps = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $action = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dst\vanta-network-helper.ps1`""
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -StartWhenAvailable -Priority 7
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
        -Description 'Vanta Client Wi-Fi mode: stops Windows background Wi-Fi scans while a Minecraft game launched by Vanta is running (prevents ping spikes), and turns them back on afterwards.' -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName
    Done 'OK installed'
}
catch { Done "FAILED $($_.Exception.Message)"; exit 1 }
