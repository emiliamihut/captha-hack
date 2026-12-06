import { accessSync, constants, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { release } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { MAX_DIGIT, PLAYBACK_ACK_MS } from '../../shared/brightness.js';
import { makeSchedule } from './schedule.js';

// A static command, encoded only for reliable quoting across Windows/WSL.
// The digit is sent via stdin, never an argument or a log. The OS is trusted.
const WINDOWS = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Invoke-Job($job) {
  $clock = [Diagnostics.Stopwatch]::StartNew()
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
    $r = Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]0;Brightness=[byte]$level}

    if ($null -eq $r.ReturnValue -or $r.ReturnValue -ne 0) {
      $current = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness |
        Where-Object { $_.InstanceName -eq $b.InstanceName } |
        Select-Object -First 1

      if ($null -ne $current -and [int]$current.CurrentBrightness -eq $level) {
        return
      }

      throw ('WMI brightness write failed. ReturnValue=' + $r.ReturnValue)
    }
  }
  if ($job.op -eq 'check') { return }
  $digit = [int]$job.digit
  if ($job.op -ne 'play' -or $digit -lt 1 -or $digit -gt ${MAX_DIGIT}) { throw 'Invalid request' }
  $script:lastLevel = $base
  function Set-LevelIfChanged([int]$level) {
    if ($script:lastLevel -eq $level) { return }
    $script:lastLevel = $null
    Set-Level $level
    $script:lastLevel = $level
  }
  function Check-Cancel {
    if (Test-Path -LiteralPath $job.cancelPath) { throw 'Cancelled' }
    if ($clock.ElapsedMilliseconds -ge ${PLAYBACK_ACK_MS}) { throw 'Brightness playback timed out' }
  }
  function Wait-Cancellable([int]$ms) {
    $until = $clock.ElapsedMilliseconds + $ms
    while ($clock.ElapsedMilliseconds -lt $until) {
      Check-Cancel
      $remaining = $until - $clock.ElapsedMilliseconds
      if ($remaining -gt 0) { Start-Sleep -Milliseconds ([Math]::Min([long]30, $remaining)) }
    }
    Check-Cancel
  }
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
}
while ($null -ne ($line = [Console]::ReadLine())) {
  try {
    Invoke-Job ($line | ConvertFrom-Json)
    [Console]::WriteLine('ok')
  } catch {
    [Console]::WriteLine('error: ' + ($_.Exception.Message -replace '[\r\n]+', ' '))
  }
}
`;

function windowsHardware() {
  let worker;

  function getWorker() {
    if (worker) return worker;
    // Warm up PowerShell at helper startup, outside the observation window.
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(WINDOWS, 'utf16le').toString('base64')], {
      stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const current = { child, replies: lines[Symbol.asyncIterator](), error: '' };
    child.stderr.on('data', value => { current.error = (current.error + value).slice(-2000); });
    child.on('error', error => { current.error = error.message; lines.close(); });
    child.stdin.on('error', error => { current.error ||= error.message; lines.close(); });
    child.on('close', () => { if (worker === current) worker = undefined; });
    worker = current;
    return current;
  }

  async function windowsJob(job, signal) {
    signal?.throwIfAborted();
    // Shared marker contains no digit, only a cancellation request. WSL translates its path.
    const dir = mkdtempSync(path.join(process.platform === 'win32' ? tmpdir() : process.cwd(), '.brightness-cancel-'));
    const marker = path.join(dir, 'stop');
    const cancel = () => { try { writeFileSync(marker, ''); } catch (e) { console.error('Cannot signal brightness cancellation:', e.message); } };
    try {
      job.cancelPath = process.platform === 'win32' ? marker : execFileSync('wslpath', ['-w', marker], { encoding: 'utf8' }).trim();
      signal?.addEventListener('abort', cancel, { once: true });
      signal?.throwIfAborted();
      const current = getWorker();
      const reply = current.replies.next();
      current.child.stdin.write(JSON.stringify(job) + '\n');
      const { value } = await reply;
      signal?.throwIfAborted();
      if (value !== 'ok') throw new Error(value || current.error.trim() || 'Windows WMI brightness failed');
    } finally {
      signal?.removeEventListener('abort', cancel);
      rmSync(dir, { recursive: true, force: true });
    }
  }

  return {
    name: 'Windows WMI',
    check: () => windowsJob({ op: 'check' }),
    play: (digit, signal) => windowsJob({ op: 'play', digit, schedule: makeSchedule(digit) }, signal),
  };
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

function macBacklight() {
  let executable;
  function run(input) {
    if (!executable) {
      const source = fileURLToPath(new URL('./macos-backlight.c', import.meta.url));
      const dir = mkdtempSync(path.join(tmpdir(), 'ecou-macos-backlight-'));
      const binary = path.join(dir, 'backlight');
      try {
        execFileSync('/usr/bin/xcrun', ['clang', source, '-framework', 'CoreGraphics', '-o', binary], {
          encoding: 'utf8', stdio: 'pipe', timeout: 30_000,
        });
      } catch (error) {
        rmSync(dir, { recursive: true, force: true });
        throw new Error(`Helperul macOS necesită Xcode Command Line Tools. ${error.stderr?.trim() || error.message}`);
      }
      executable = binary;
      process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
    }
    try {
      return execFileSync(executable, { input, encoding: 'utf8', stdio: 'pipe', timeout: 1500 }).trim();
    } catch (error) {
      throw new Error(error.stderr?.trim() || error.message);
    }
  }
  return () => {
    const base = Number(run('read\n'));
    if (!(base >= 0.4 && base <= 1)) throw new Error('Setează luminozitatea ecranului integrat la cel puțin 40%.');
    return { base, dim: base / 2, set: (level) => run(`write ${level}\n`) };
  };
}

function scheduledHardware(name, readBacklight) {
  return {
    name,
    check: async () => { readBacklight(); },
    async play(digit, signal) {
      signal?.throwIfAborted();
      const { base, dim, set } = readBacklight();
      const schedule = makeSchedule(digit);
      const started = performance.now();
      const waitUntil = target => sleep(Math.max(0, target - (performance.now() - started)), undefined, { signal });
      let nextAllowed = 0;
      try {
        for (const slot of schedule.slots) {
          await waitUntil(Math.max(slot.start, nextAllowed));
          signal?.throwIfAborted();
          if (slot.active) {
            if (performance.now() - started + slot.duration >= PLAYBACK_ACK_MS) throw new Error('Secvența de luminozitate a depășit timpul alocat.');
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

export function hardware() {
  const isWindows = process.platform === 'win32' || (process.platform === 'linux' && /microsoft|wsl/i.test(release()));
  if (isWindows) return windowsHardware();
  if (process.platform === 'darwin') return scheduledHardware('macOS', macBacklight());
  if (process.platform === 'linux') return scheduledHardware('Linux backlight', linuxBacklight);
  throw new Error('Helperul de luminozitate este disponibil pe macOS, Windows/WSL și Linux.');
}
