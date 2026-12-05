import { accessSync, constants, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { release } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { makeSchedule } from './schedule.js';

// A static command, encoded only for reliable quoting across Windows/WSL.
// The digit is sent via stdin, never an argument or a log. The OS is trusted.
const WINDOWS = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  $job = [Console]::ReadLine() | ConvertFrom-Json
  $b = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Where-Object Active | Select-Object -First 1
  if (-not $b) { throw 'No active WMI backlight' }
  $m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Where-Object { $_.Active -and $_.InstanceName -eq $b.InstanceName } | Select-Object -First 1
  if (-not $m) { throw 'No WMI method' }
  $base = [int]$b.CurrentBrightness
  if ($base -lt 40) { throw 'Brightness too low; use at least 40 percent' }
  $levels = @($b.Level | Where-Object { $_ -ge 20 -and $_ -le ($base * 0.5) } | Sort-Object { [Math]::Abs($_ - ($base - 15)) })
  if ($levels.Count -eq 0) { throw 'No moderate brightness step supported' }
  $dim = [int]$levels[0]
  function Set-Level([int]$level) {
    $r = Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1;Brightness=[byte]$level}

    if ($null -eq $r.ReturnValue -or $r.ReturnValue -ne 0) {
      Start-Sleep -Milliseconds 1200

      $current = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness |
        Where-Object { $_.InstanceName -eq $b.InstanceName } |
        Select-Object -First 1

      if ($null -ne $current -and [int]$current.CurrentBrightness -eq $level) {
        return
      }

      throw ('WMI brightness write failed. ReturnValue=' + $r.ReturnValue)
    }
  }
  if ($job.op -eq 'check') { [Console]::WriteLine('ok'); exit 0 }
  $digit = [int]$job.digit
  if ($job.op -ne 'play' -or $digit -lt 1 -or $digit -gt 5) { throw 'Invalid request' }
  $script:lastLevel = $base
  function Set-LevelIfChanged([int]$level) {
    if ($script:lastLevel -eq $level) { return }
    $script:lastLevel = $null
    Set-Level $level
    $script:lastLevel = $level
  }
  function Check-Cancel {
    if (Test-Path -LiteralPath $job.cancelPath) { throw 'Cancelled' }
  }
  function Wait-Cancellable([int]$ms) {
    $watch = [Diagnostics.Stopwatch]::StartNew()
    while ($watch.ElapsedMilliseconds -lt $ms) {
      Check-Cancel
      Start-Sleep -Milliseconds 75
    }
    Check-Cancel
  }
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $nextAllowed = 0
  try {
    foreach ($slot in $job.schedule.slots) {
      Check-Cancel
      $target = [Math]::Max([int]$slot.start, $nextAllowed)
      Wait-Cancellable ([Math]::Max(0, $target - $clock.ElapsedMilliseconds))
      if ($slot.active) {
        Set-LevelIfChanged $dim
        Wait-Cancellable ([int]$slot.duration)
        Set-LevelIfChanged $base
        $nextAllowed = $clock.ElapsedMilliseconds + [int]$job.schedule.minGap
      }
    }
    Wait-Cancellable ([Math]::Max(0, [int]$job.schedule.end - $clock.ElapsedMilliseconds))
  } finally { Set-LevelIfChanged $base }
  [Console]::WriteLine('ok')
} catch { [Console]::Error.WriteLine('Hardware brightness unavailable: ' + $_.Exception.Message); exit 1 }
`;

async function windowsJob(job, signal) {
  signal?.throwIfAborted();
  // Shared marker contains no digit, only a cancellation request. WSL translates its path.
  const dir = mkdtempSync(path.join(process.platform === 'win32' ? tmpdir() : process.cwd(), '.brightness-cancel-'));
  const marker = path.join(dir, 'stop');
  const cancel = () => { try { writeFileSync(marker, ''); } catch (e) { console.error('Cannot signal brightness cancellation:', e.message); } };
  try {
    job.cancelPath = process.platform === 'win32' ? marker : execFileSync('wslpath', ['-w', marker], { encoding: 'utf8' }).trim();
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    await new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(WINDOWS, 'utf16le').toString('base64')], { stdio: ['pipe', 'pipe', 'pipe'] });
      let output = '', error = '';
      child.stdout.on('data', v => { output += v; });
      child.stderr.on('data', v => { error += v; });
      child.on('error', reject);
      child.stdin.on('error', () => {});
      child.on('close', code => code === 0 && output.trim() === 'ok' ? resolve() : reject(new Error(error.trim() || 'Windows WMI brightness failed')));
      child.stdin.end(JSON.stringify(job) + '\n');
    });
    signal?.throwIfAborted();
  } finally {
    signal?.removeEventListener('abort', cancel);
    rmSync(dir, { recursive: true, force: true });
  }
}

function linuxBacklight() {
  const root = '/sys/class/backlight';
  const all = readdirSync(root);
  const name = process.env.BRIGHTNESS_BACKLIGHT || all[0];
  if (!name || !all.includes(name)) throw new Error('No Linux backlight found');
  const dir = path.join(root, name);
  const file = path.join(dir, 'brightness');
  accessSync(file, constants.W_OK);
  const max = Number(readFileSync(path.join(dir, 'max_brightness'), 'utf8'));
  const base = Number(readFileSync(file, 'utf8'));
  const delta = Math.ceil(base * 0.5);
  const dim = base - delta;
  if (!(max > 0 && base >= max * 0.4 && base <= max && delta >= base * 0.5 && dim >= max * 0.2)) throw new Error('Use at least 40% brightness and a compatible backlight');
  return { base, dim, set: (value) => writeFileSync(file, String(value)) };
}

export function hardware() {
  const isWindows = process.platform === 'win32' || (process.platform === 'linux' && /microsoft|wsl/i.test(release()));
  if (isWindows) return { name: 'Windows WMI', check: () => windowsJob({ op: 'check' }), play: (digit, signal) => windowsJob({ op: 'play', digit, schedule: makeSchedule(digit) }, signal) };
  if (process.platform !== 'linux') throw new Error('Brightness helper supports Windows/WSL or Linux only');
  return {
    name: 'Linux backlight',
    check: async () => { linuxBacklight(); },
    async play(digit, signal) {
      signal?.throwIfAborted();
      const { base, dim, set } = linuxBacklight();
      const schedule = makeSchedule(digit);
      const started = performance.now();
      const waitUntil = target => sleep(Math.max(0, target - (performance.now() - started)), undefined, { signal });
      let nextAllowed = 0;
      try {
        for (const slot of schedule.slots) {
          await waitUntil(Math.max(slot.start, nextAllowed));
          signal?.throwIfAborted();
          if (slot.active) {
            set(dim);
            await sleep(slot.duration, undefined, { signal });
            set(base);
            nextAllowed = performance.now() - started + schedule.minGap;
          }
        }
        await waitUntil(schedule.end);
      } finally { set(base); }
    },
  };
}
