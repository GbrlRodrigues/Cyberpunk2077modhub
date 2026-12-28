// Peças do PC que importam para os gráficos.
const os = require('os');
const { execFile } = require('child_process');

const SCRIPT = `$k='HKLM:\\SYSTEM\\CurrentControlSet\\Control';
$g=@(Get-ItemProperty "$k\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*" -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ name=[string]$_.DriverDesc; vram=[double]$_.'HardwareInformation.qwMemorySize' } });
$h=(Get-ItemProperty "$k\\GraphicsDrivers" -ErrorAction SilentlyContinue).HwSchMode;
ConvertTo-Json -Compress -Depth 3 @{ gpus=$g; hags=$h }`;

const ask = () =>
  new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({});
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { windowsHide: true, timeout: 20_000 }, (_err, out) => {
      try {
        resolve(JSON.parse(out));
      } catch {
        resolve({});
      }
    });
  });

/** Placa mais forte da lista: a integrada do processador perde para a dedicada. */
function bestGpu(gpus = []) {
  const real = gpus.filter((g) => g?.name && !/basic|remote|virtual|parsec|meta/i.test(g.name));
  return real.sort((a, b) => /RTX|GTX|RX \d/i.test(b.name) - /RTX|GTX|RX \d/i.test(a.name) || (b.vram || 0) - (a.vram || 0))[0] || null;
}

async function detect(display = {}) {
  const info = await ask();
  const gpu = bestGpu([].concat(info.gpus || []));
  const cpus = os.cpus();
  return {
    gpu: gpu?.name || null,
    vram: gpu?.vram ? Math.round(gpu.vram / 2 ** 30) : 0,
    cpu: (cpus[0]?.model || '').replace(/\((R|TM)\)|\d+-Core Processor|CPU @.*|with Radeon.*/gi, '').replace(/\s+/g, ' ').trim() || null,
    cores: Math.max(1, Math.round(cpus.length / 2)),
    ram: Math.round(os.totalmem() / 2 ** 30),
    hags: info.hags == null ? null : Number(info.hags) === 2,
    ...display,
  };
}

module.exports = { detect, bestGpu };
