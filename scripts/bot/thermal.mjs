// Thermal guard for bot runs. Reads CPU/GPU temperatures from LibreHardwareMonitor's WMI feed
// (root/LibreHardwareMonitor; available while LHM runs as admin). With no sensor it says so once and the runner
// falls back to an fps watch (thermal throttling shows up as a frame-rate drop).
// Limits (Ryzen 7 5800X: Tjmax 90 C; RX 6700 XT: junction/hot-spot max 110 C) - set well below the maximums:
export const LIMITS = { cpuPause: 85, cpuResume: 75, cpuAbort: 90, gpuPause: 95, gpuResume: 85, gpuAbort: 105 };
import { execFile } from 'node:child_process';

const PS = `try { Get-CimInstance -Namespace root/LibreHardwareMonitor -ClassName Sensor -ErrorAction Stop |
 Where-Object SensorType -eq 'Temperature' | ForEach-Object { $_.Parent + '|' + $_.Name + '|' + $_.Value } } catch { 'NONE' }`;

/** { cpu, gpu } in C (null when unknown), or null when no sensor source is running. */
export function readTemps() {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS], { timeout: 15000, windowsHide: true }, (err, out) => {
      if (err || !out || out.trim() === 'NONE' || !out.trim()) return resolve(null);
      let cpu = null, gpu = null;
      for (const line of out.trim().split(/\r?\n/)) {
        const [parent, name, v] = line.split('|'); const val = Number(v);
        if (!Number.isFinite(val)) continue;
        if (/cpu/i.test(parent) && /(tctl|tdie|package|core \(tctl)/i.test(name)) cpu = Math.max(cpu ?? 0, val);
        if (/gpu/i.test(parent) && /(hot ?spot|junction|core)/i.test(name)) gpu = Math.max(gpu ?? 0, val);
      }
      resolve(cpu == null && gpu == null ? null : { cpu, gpu });
    });
  });
}

/** Background monitor: samples every `everyMs`, tracks peaks, exposes gate() for the scheduler. */
export function startThermalGuard(log = console.log, everyMs = 10000) {
  const g = { available: null, last: null, peak: { cpu: null, gpu: null }, state: 'ok', samples: 0, abort: false };
  const tick = async () => {
    const t = await readTemps();
    if (t === null) {
      if (g.available !== false) log('thermal: no temperature sensor (start LibreHardwareMonitor as admin to enable); fps watch only');
      g.available = false; return;
    }
    g.available = true; g.last = t; g.samples++;
    for (const k of ['cpu', 'gpu']) if (t[k] != null) g.peak[k] = Math.max(g.peak[k] ?? 0, t[k]);
    const hot = (t.cpu ?? 0) >= LIMITS.cpuPause || (t.gpu ?? 0) >= LIMITS.gpuPause;
    const cool = (t.cpu ?? 0) < LIMITS.cpuResume && (t.gpu ?? 0) < LIMITS.gpuResume;
    if ((t.cpu ?? 0) >= LIMITS.cpuAbort || (t.gpu ?? 0) >= LIMITS.gpuAbort) {
      if (!g.abort) log(`thermal: CRITICAL cpu ${t.cpu} C gpu ${t.gpu} C - stopping new scenarios`);
      g.abort = true; g.state = 'abort';
    } else if (hot && g.state === 'ok') { g.state = 'cooling'; log(`thermal: hot (cpu ${t.cpu} C, gpu ${t.gpu} C) - pausing new scenarios until cpu < ${LIMITS.cpuResume} and gpu < ${LIMITS.gpuResume}`); }
    else if (cool && g.state === 'cooling') { g.state = 'ok'; log(`thermal: cooled (cpu ${t.cpu} C, gpu ${t.gpu} C) - resuming`); }
  };
  tick();
  const timer = setInterval(tick, everyMs);
  g.stop = () => clearInterval(timer);
  /** Await before starting a scenario: resolves false if the run must stop. */
  g.gate = async () => {
    while (g.state === 'cooling') await new Promise((r) => setTimeout(r, 5000));
    return !g.abort;
  };
  return g;
}
