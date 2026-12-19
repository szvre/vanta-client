# Self-test for the Vanta Network Helper, run without admin rights in -DryRun mode
# (netsh is not called; the helper logs what it would do).
# Usage: powershell -ExecutionPolicy Bypass -File tests\helper-selftest.ps1 -Java <path to java.exe>
param([Parameter(Mandatory)][string]$Java)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$helper = Join-Path $root 'helper\vanta-network-helper.ps1'
$state = Join-Path ([IO.Path]::GetTempPath()) ("vanta-helper-test-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
$inbox = Join-Path $state 'inbox'
New-Item -ItemType Directory -Force $inbox | Out-Null
$src = Join-Path $state 'Sleep.java'
'public class Sleep { public static void main(String[] a) throws Exception { Thread.sleep(Long.parseLong(a[0])); } }' | Out-File $src -Encoding ascii

$results = @()
function Check($name, [bool]$ok) { $script:results += [pscustomobject]@{ Check = $name; Pass = $ok }; Write-Host ("{0}  {1}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name) }
function LogText { if (Test-Path "$state\helper.log") { Get-Content "$state\helper.log" -Raw } else { '' } }
function WaitLog($pattern, $sec = 15) { $t = 0; while ($t -lt $sec * 4) { if ((LogText) -match $pattern) { return $true }; Start-Sleep -Milliseconds 250; $t++ }; return $false }
function Status { Get-Content "$state\status.json" -Raw | ConvertFrom-Json }

$wifiUp = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.NdisPhysicalMedium -eq 9 -and $_.Status -eq 'Up' }).Count -gt 0
Write-Host "Wi-Fi adapter up: $wifiUp   state dir: $state"

$h = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$helper`"", '-StateDir', "`"$state`"", '-DryRun', '-MaxLoops', '60' -PassThru -WindowStyle Hidden
try {
    Check 'helper starts and restores scans' (WaitLog 'started: Wi-Fi scans ON')

    # 1. a non-Minecraft process must be ignored
    $ping = Start-Process ping.exe -ArgumentList '-n', '30', '127.0.0.1' -PassThru -WindowStyle Hidden
    "{`"pid`":$($ping.Id),`"instance`":`"evil`"}" | Out-File "$inbox\session-$($ping.Id).json" -Encoding ascii
    Check 'non-Minecraft PID is refused' (WaitLog "Ignored session for PID $($ping.Id)")
    Stop-Process -Id $ping.Id -Force -ErrorAction SilentlyContinue

    # 2. path tricks / bad files are rejected
    'not json' | Out-File "$inbox\session-1.json" -Encoding ascii
    Check 'malformed request is rejected' (WaitLog 'Ignored bad request session-1.json')

    # 3. a Minecraft-like client: scans go off, then back on when it exits
    $game = Start-Process $Java -ArgumentList '-DVANTA_HELPER_SELFTEST=1', "`"$src`"", '9000', '--assetIndex', 'x' -PassThru -WindowStyle Hidden
    Start-Sleep -Milliseconds 500
    "{`"pid`":$($game.Id),`"instance`":`"Test instance`"}" | Out-File "$inbox\session-$($game.Id).json" -Encoding ascii
    Check 'game session accepted' (WaitLog "Game started by Vanta: 'Test instance'")
    if ($wifiUp) {
        Check 'scans turned OFF while playing' (WaitLog 'scans OFF')
        Check 'status.json reports scansOff' ((Status).scansOff -eq $true)
    }
    Check 'game exit is noticed' (WaitLog "Game closed: 'Test instance'" 20)
    if ($wifiUp) { Check 'scans back ON after the game closed' (WaitLog 'No game running: Wi-Fi background scans ON') }
    Check 'session file cleaned up' (-not (Test-Path "$inbox\session-$($game.Id).json"))

    # 4. "Restore Wi-Fi now" while a second game runs
    $gameB = Start-Process $Java -ArgumentList '-DVANTA_HELPER_SELFTEST=1', "`"$src`"", '7000', '--assetIndex', 'x' -PassThru -WindowStyle Hidden
    Start-Sleep -Milliseconds 500
    "{`"pid`":$($gameB.Id),`"instance`":`"Restore test`"}" | Out-File "$inbox\session-$($gameB.Id).json" -Encoding ascii
    [void](WaitLog "Game started by Vanta: 'Restore test'")
    if ($wifiUp) {
        Start-Sleep -Seconds 1
        '{}' | Out-File "$inbox\restore.json" -Encoding ascii
        Check 'restore now turns scans ON' (WaitLog 'Restore requested')
        Start-Sleep -Seconds 1
        Check 'stays ON after restore while the game runs' ((Status).scansOff -eq $false)
    }
    [void](WaitLog "Game closed: 'Restore test'" 20)

    # 5. disabled mode does nothing
    '{"enabled":false,"scope":"vanta"}' | Out-File "$inbox\config.json" -Encoding ascii
    Check 'config change applied' (WaitLog 'Wi-Fi mode disabled, scope')
    $game2 = Start-Process $Java -ArgumentList '-DVANTA_HELPER_SELFTEST=1', "`"$src`"", '5000', '--assetIndex', 'x' -PassThru -WindowStyle Hidden
    Start-Sleep -Milliseconds 500
    "{`"pid`":$($game2.Id),`"instance`":`"Disabled test`"}" | Out-File "$inbox\session-$($game2.Id).json" -Encoding ascii
    [void](WaitLog "Game started by Vanta: 'Disabled test'")
    Start-Sleep -Seconds 4
    $afterDisable = (LogText) -split 'Wi-Fi mode disabled, scope' | Select-Object -Last 1
    Check 'disabled mode never turns scans off' ($afterDisable -notmatch 'scans OFF')
}
finally {
    Stop-Process -Id $h.Id -Force -ErrorAction SilentlyContinue
    Get-Process java -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Java } | ForEach-Object {
        $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($_.Id)").CommandLine
        if ($cmd -match 'VANTA_HELPER_SELFTEST') { Stop-Process -Id $_.Id -Force }
    }
}
Write-Host '--- helper.log ---'
LogText
$failed = @($results | Where-Object { -not $_.Pass }).Count
Write-Host "$($results.Count - $failed)/$($results.Count) passed"
Remove-Item $state -Recurse -Force -ErrorAction SilentlyContinue
exit $failed
