# Vanta Network Helper (Wi-Fi mode)
# ---------------------------------
# Runs in the background as the SYSTEM scheduled task "Vanta Network Helper", installed by
# install-helper.ps1 into C:\Program Files\VantaClient\NetworkHelper (only administrators can change it).
#
# What it does (the same fix as the original "Minecraft Wi-Fi auto mode"):
#   Windows' WLAN AutoConfig service scans for networks in the background every few minutes.
#   On many adapters each scan causes 3-5 s bursts of 300-500 ms ping. While a Minecraft client
#   launched by Vanta is running, the helper turns background scanning off on the Wi-Fi adapter(s)
#   (netsh wlan set autoconfig enabled=no). If Wi-Fi drops, scanning is turned back on so Windows
#   can reconnect, then off again.
#   Turning scanning back ON makes many adapters reconnect, which cuts the internet for about 4 s
#   (measured 22 December 2026). So since 1.2.0 it stays off after the game closes and only goes back
#   on when that hurts nobody: Wi-Fi dropped anyway, the launcher says the PC is idle or asks for it
#   (restore.json), Wi-Fi mode is switched off, or 3 hours after the last game.
#   Since 1.1.0 it also sets Windows' "Wireless Adapter Settings > Power Saving Mode" (power plan)
#   to Maximum Performance while the game runs, so any Wi-Fi adapter stops dozing between packets,
#   and puts the old values back when the game closes (saved in power-restore.json, so a crash or
#   reboot mid-game is restored on the next start).
#   Nothing else about the network is changed. It does not touch drivers, DNS, TCP or QoS settings.
#
# How the launcher talks to it (no admin needed by the launcher):
#   C:\ProgramData\VantaClient\network\inbox\   users may create files here:
#       session-<pid>.json   {"pid":1234,"instance":"name"}   a game Vanta started
#       config.json          {"enabled":true,"scope":"vanta"|"any"}
#       restore.json         {}   turn scanning back on now (until the next game starts)
#   C:\ProgramData\VantaClient\network\status.json   written by the helper, read by the launcher
#   C:\ProgramData\VantaClient\network\helper.log    action log
# Every request is validated: a session only counts if its PID is a running java/javaw process
# whose command line is a Minecraft *client* (servers and other Java apps are ignored).

param(
    [string]$StateDir = (Join-Path $env:ProgramData 'VantaClient\network'),
    [switch]$DryRun,          # testing: log what would happen instead of calling netsh
    [int]$MaxLoops = 0        # testing: stop after N loops (0 = run forever)
)

$ErrorActionPreference = 'Stop'
$HelperVersion = '1.2.0'
$HoldHours = 3           # after the last game: longest time scanning stays off (see below)
$inbox = Join-Path $StateDir 'inbox'
$statusFile = Join-Path $StateDir 'status.json'
$logFile = Join-Path $StateDir 'helper.log'
New-Item -ItemType Directory -Force $StateDir, $inbox | Out-Null

function Write-Log([string]$m) {
    try {
        if ((Test-Path $logFile) -and (Get-Item $logFile).Length -gt 512KB) { Move-Item $logFile "$logFile.old" -Force }
        "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Out-File $logFile -Append -Encoding utf8
    } catch { }
    $script:lastEvent = $m
}

# ---------------- Wi-Fi ----------------
function Get-WifiNames {
    @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.NdisPhysicalMedium -eq 9 } | Select-Object -ExpandProperty Name)
}
function Test-WifiUp {
    $w = Get-WifiNames
    $w.Count -gt 0 -and @(Get-NetAdapter -Name $w -ErrorAction SilentlyContinue | Where-Object Status -eq 'Up').Count -gt 0
}
function Set-Scans([bool]$on) {
    foreach ($n in Get-WifiNames) {
        if ($DryRun) { Write-Log "[dry run] netsh wlan set autoconfig enabled=$(if ($on) {'yes'} else {'no'}) interface=`"$n`"" }
        else { netsh wlan set autoconfig enabled=$(if ($on) { 'yes' } else { 'no' }) interface="$n" | Out-Null }
    }
}

# ---------------- Wi-Fi power saving (power plan) ----------------
$PwrSub = '19cbb8fa-5279-450e-9fac-8a3d5fedd0c1'   # Wireless Adapter Settings
$PwrSet = '12bbebe6-58d6-4636-95bb-3217ef867c1a'   # Power Saving Mode (0 = Maximum Performance)
$powerFile = Join-Path $StateDir 'power-restore.json'
function Get-WifiPower {
    # the last two hex values of the query are the current AC and DC indexes (works in any language)
    $out = powercfg /query SCHEME_CURRENT $PwrSub $PwrSet 2>$null | Out-String
    $hex = [regex]::Matches($out, '0x([0-9a-fA-F]{8})') | ForEach-Object { [Convert]::ToInt32($_.Groups[1].Value, 16) }
    if (@($hex).Count -lt 2) { return $null }
    @{ ac = @($hex)[-2]; dc = @($hex)[-1] }
}
function Set-WifiPower([int]$ac, [int]$dc) {
    if ($DryRun) { Write-Log "[dry run] Wi-Fi power saving AC=$ac DC=$dc"; return }
    powercfg /setacvalueindex SCHEME_CURRENT $PwrSub $PwrSet $ac | Out-Null
    powercfg /setdcvalueindex SCHEME_CURRENT $PwrSub $PwrSet $dc | Out-Null
    powercfg /setactive SCHEME_CURRENT | Out-Null
}
function Enter-WifiPerformance {
    if (Test-Path $powerFile) { return }   # already on (the saved values are the originals)
    $cur = Get-WifiPower
    if ($null -eq $cur) { Write-Log 'Wi-Fi power setting not available on this PC: skipped'; return }
    if ($cur.ac -eq 0 -and $cur.dc -eq 0) { return }   # already Maximum Performance: nothing to change
    @{ ac = $cur.ac; dc = $cur.dc } | ConvertTo-Json -Compress | Out-File $powerFile -Encoding utf8
    Set-WifiPower 0 0
    Write-Log "Wi-Fi power saving: Maximum Performance while playing (was AC=$($cur.ac) DC=$($cur.dc))"
}
function Exit-WifiPerformance {
    if (-not (Test-Path $powerFile)) { return }
    try {
        $o = Get-Content $powerFile -Raw | ConvertFrom-Json
        $ac = [int]$o.ac; $dc = [int]$o.dc
        if ($ac -lt 0 -or $ac -gt 3 -or $dc -lt 0 -or $dc -gt 3) { throw 'bad values' }
        Set-WifiPower $ac $dc
        Write-Log "Wi-Fi power saving restored (AC=$ac DC=$dc)"
    } catch { Write-Log "Could not restore Wi-Fi power saving: $($_.Exception.Message)" }
    Remove-Item $powerFile -Force -ErrorAction SilentlyContinue
}

# ---------------- game detection ----------------
$clientPattern = '--assetIndex|--assetsDir|net\.minecraft\.client|KnotClient|cpw\.mods\.bootstraplauncher|com\.moonsworth'
$bedrockNames = @('Minecraft.Windows', 'Minecraft.WindowsBeta', 'Minecraft.Education')
$verdict = @{}   # pid -> is a Minecraft client (cached: a process's command line never changes)

function Test-ClientPid([int]$procId) {
    if ($verdict.ContainsKey($procId)) { return $verdict[$procId] }
    $ok = $false
    try {
        $p = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction Stop
        if ($p -and ($p.Name -in @('javaw.exe', 'java.exe')) -and ($p.CommandLine -match $clientPattern)) { $ok = $true }
        if ($DryRun -and $p -and $p.CommandLine -match 'VANTA_HELPER_SELFTEST') { $ok = $true }
    } catch { }
    $verdict[$procId] = $ok
    return $ok
}

function Get-AnyClientRunning {
    if (Get-Process -Name $bedrockNames -ErrorAction SilentlyContinue) { return $true }
    $java = @(Get-Process -Name javaw, java -ErrorAction SilentlyContinue)
    foreach ($p in $java) { if (Test-ClientPid $p.Id) { return $true } }
    return $false
}

# ---------------- state ----------------
$config = @{ enabled = $true; scope = 'vanta' }
$tracked = @{}          # pid -> instance name
$scansOff = $false
$holdUntil = $null       # no game any more, scans still off until then
$suspended = $false     # "restore now" pressed: stay on until a new game session arrives
$lastEvent = ''
$lastStatus = ''
$lastHeartbeat = [datetime]::MinValue

function Read-Inbox {
    foreach ($f in @(Get-ChildItem $inbox -File -ErrorAction SilentlyContinue)) {
        try {
            if ($f.Length -gt 4KB) { throw 'request too large' }
            $raw = Get-Content $f.FullName -Raw -ErrorAction Stop
            $json = $raw | ConvertFrom-Json -ErrorAction Stop
            if ($f.Name -eq 'config.json') {
                $en = [bool]$json.enabled
                $sc = if ($json.scope -eq 'any') { 'any' } else { 'vanta' }
                if ($en -ne $config.enabled -or $sc -ne $config.scope) {
                    $script:config = @{ enabled = $en; scope = $sc }
                    Write-Log "Settings: Wi-Fi mode $(if ($en) {'enabled'} else {'disabled'}), scope '$sc'"
                }
                Remove-Item $f.FullName -Force
                $config | ConvertTo-Json | Out-File (Join-Path $StateDir 'config.json') -Encoding utf8
            }
            elseif ($f.Name -eq 'restore.json') {
                Remove-Item $f.FullName -Force
                $script:suspended = $true
                if ($json.idle -and $null -eq $holdUntil) { continue }   # only meant for the time after a game
                $script:holdUntil = $null
                if ($scansOff) { Set-Scans $true; $script:scansOff = $false }
                Write-Log $(if ($json.idle) { 'The PC is idle: Wi-Fi scans ON' } else { 'Restore requested from Vanta: Wi-Fi scans ON (until the next game starts)' })
            }
            elseif ($f.Name -match '^session-(\d{1,7})\.json$') {
                $procId = [int]$Matches[1]
                if ([int]$json.pid -ne $procId) { throw 'pid mismatch' }
                if (-not $tracked.ContainsKey($procId)) {
                    if (Test-ClientPid $procId) {
                        $name = "$($json.instance)"; if ($name.Length -gt 64) { $name = $name.Substring(0, 64) }
                        $tracked[$procId] = $name
                        $script:suspended = $false
                        Write-Log "Game started by Vanta: '$name' (PID $procId)"
                    } else {
                        Remove-Item $f.FullName -Force
                        Write-Log "Ignored session for PID ${procId}: not a running Minecraft client"
                    }
                }
            }
            else { Remove-Item $f.FullName -Force }
        } catch {
            Write-Log "Ignored bad request $($f.Name): $($_.Exception.Message)"
            Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue
        }
    }
}

function Update-Tracked {
    foreach ($procId in @($tracked.Keys)) {
        if (-not (Get-Process -Id $procId -ErrorAction SilentlyContinue)) {
            Write-Log "Game closed: '$($tracked[$procId])' (PID $procId)"
            $tracked.Remove($procId)
            $verdict.Remove($procId)
            Remove-Item (Join-Path $inbox "session-$procId.json") -Force -ErrorAction SilentlyContinue
        }
    }
    # forget cached verdicts for processes that are gone
    if ($verdict.Count -gt 200) { $script:verdict = @{} }
}

function Write-Status([bool]$force) {
    $s = [ordered]@{
        version    = $HelperVersion
        enabled    = $config.enabled
        scope      = $config.scope
        scansOff   = $scansOff
        tracked    = @($tracked.Keys)
        lastEvent  = $lastEvent
        wifi       = @(Get-WifiNames)
        dryRun     = [bool]$DryRun
    }
    $body = $s | ConvertTo-Json -Compress
    $now = Get-Date
    if ($force -or $body -ne $lastStatus -or ($now - $lastHeartbeat).TotalSeconds -ge 30) {
        $s['heartbeat'] = $now.ToUniversalTime().ToString('o')
        ($s | ConvertTo-Json -Compress) | Out-File $statusFile -Encoding utf8
        $script:lastStatus = $body
        $script:lastHeartbeat = $now
    }
}

# restore saved config
$cfgFile = Join-Path $StateDir 'config.json'
if (Test-Path $cfgFile) {
    try { $c = Get-Content $cfgFile -Raw | ConvertFrom-Json; $config = @{ enabled = [bool]$c.enabled; scope = $(if ($c.scope -eq 'any') { 'any' } else { 'vanta' }) } } catch { }
}

# Startup safety: the PC may have shut down mid-game with scanning off. Turn it back on unless a
# game is already open (turning scans on makes Wi-Fi reconnect for a few seconds).
Read-Inbox
Update-Tracked
$wantOff = $config.enabled -and (($tracked.Count -gt 0) -or ($config.scope -eq 'any' -and (Get-AnyClientRunning)))
if ($wantOff -and (Test-WifiUp)) { Set-Scans $false; $scansOff = $true; Enter-WifiPerformance; Write-Log "Helper $HelperVersion started, game already open: Wi-Fi scans OFF" }
else { Set-Scans $true; $scansOff = $false; Exit-WifiPerformance; Write-Log "Helper $HelperVersion started: Wi-Fi scans ON" }
Write-Status $true

$watcher = New-Object System.IO.FileSystemWatcher $inbox
$watcher.IncludeSubdirectories = $false
$loops = 0
try {
    while ($true) {
        try {
            Read-Inbox
            Update-Tracked
            $game = ($tracked.Count -gt 0) -or ($config.scope -eq 'any' -and (Get-AnyClientRunning))
            $wantOff = $config.enabled -and $game -and -not $suspended
            if ($wantOff) { $holdUntil = $null }
            if ($wantOff -and -not $scansOff) {
                if (Test-WifiUp) { Set-Scans $false; $scansOff = $true; Enter-WifiPerformance; Write-Log 'Minecraft running: Wi-Fi background scans OFF' }
            }
            elseif (-not $wantOff -and $scansOff) {
                Exit-WifiPerformance
                if ($config.enabled -and $null -eq $holdUntil) {
                    $holdUntil = (Get-Date).AddHours($HoldHours)
                    Write-Log 'No game running: scans stay OFF for now (turning them on would cut the connection for a few seconds)'
                }
                if (-not $config.enabled -or (Get-Date) -ge $holdUntil -or -not (Test-WifiUp)) {
                    Set-Scans $true; $scansOff = $false; $holdUntil = $null
                    Write-Log $(if (-not $config.enabled) { 'Wi-Fi mode disabled: scans ON' } else { 'No game running: Wi-Fi background scans ON' })
                }
            }
            elseif ($scansOff -and -not (Test-WifiUp)) {
                Write-Log 'Wi-Fi dropped during game: scans ON so Windows can reconnect'
                Set-Scans $true; $scansOff = $false
                $t = 0; while (-not (Test-WifiUp) -and $t -lt 60) { Start-Sleep -Seconds 1; $t++ }
                Write-Log $(if (Test-WifiUp) { "Wi-Fi reconnected after $t s" } else { 'Wi-Fi still down after 60 s' })
                Start-Sleep -Seconds 5   # the next loop turns scans off again if the game is still running
            }
            if ($suspended -and -not $game) { $suspended = $false }
            Write-Status $false
        }
        catch { Write-Log "Error: $($_.Exception.Message)" }
        $loops++
        if ($MaxLoops -gt 0 -and $loops -ge $MaxLoops) { break }
        # Sleeps until something lands in the inbox, or 3 s (to notice the game closing). Costs nothing while idle.
        [void]$watcher.WaitForChanged([System.IO.WatcherChangeTypes]::All, 3000)
    }
}
finally {
    if ($scansOff) { Set-Scans $true; Write-Log 'Helper stopping: Wi-Fi scans ON' }
    Exit-WifiPerformance
    $scansOff = $false
    Write-Status $true
    $watcher.Dispose()
}
