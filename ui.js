const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'); const { _electron } = require('playwright-core'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const user = path.join(process.env.APPDATA, 'cyberpunk2077-modhub'); const log = () => fs.readFileSync(path.join(user, 'session.log'), 'utf8');
const ps = (s) => cp.execFileSync('powershell', ['-NoProfile', '-Command', s], { encoding: 'utf8' }).trim();
const shot = (name) => { const f = path.join(os.tmpdir(), name + '.jpg'); console.log(name, ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $m=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($m).CopyFromScreen(0,0,0,0,$m.Size); $s=New-Object Drawing.Bitmap $m,760,570; $s.Save('${f}',[Drawing.Imaging.ImageFormat]::Jpeg); $c=@{}; for($x=0;$x -lt 760;$x+=8){for($y=0;$y -lt 570;$y+=8){$c[$s.GetPixel($x,$y).ToArgb()]=1}}; "cores: $($c.Count)"`)); const b = fs.readFileSync(f).toString('base64'); for (let i = 0; i < b.length; i += 300) console.log(`IMG ${name} ${b.slice(i, i + 300)}`); };
const procs = () => ps(`Get-CimInstance Win32_Process -Filter "Name='Cyberpunk 2077 ModHub.exe'" | % { "$($_.ProcessId) $($_.CommandLine)" }`).split(/\r?\n/).filter(Boolean);
const gpu = () => procs().find((l) => /type=gpu-process/.test(l))?.split(' ')[0]; const main = () => procs().filter((l) => !/--type=/.test(l));
const until = async (re, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (re.test(log())) return true; await sleep(500); } throw new Error('não apareceu no registro: ' + re); };
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-')), game = path.join(root, 'steamapps/common/Cyberpunk 2077'), exe = path.join(game, 'bin/x64/Cyberpunk2077.exe'), comp = path.join(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/ModHubCompanion');
  fs.mkdirSync(comp, { recursive: true }); fs.copyFileSync(process.execPath, exe); fs.writeFileSync(path.join(game, 'bin/x64/plugins/cyber_engine_tweaks.asi'), 'x');
  const envf = path.join(root, 'env.txt').replace(/\\/g, '/');
  fs.rmSync(user, { recursive: true, force: true }); fs.mkdirSync(user, { recursive: true }); fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ gameDir: game, exePath: exe, launchArgs: `-e require('fs').writeFileSync('${envf}',String(process.env.SteamAppId));setTimeout(()=>0,25000)`, closeOnLaunch: true, autoBackup: false }));
  const setup = path.resolve('release', fs.readdirSync('release').find((f) => /Setup.*\.exe$/.test(f))); cp.execFileSync(setup, ['/S']); await sleep(3000); const dir = path.join(process.env.LOCALAPPDATA, 'Programs'); const inst = path.join(dir, fs.readdirSync(dir).find((x) => /modhub/i.test(x))); const APP = path.join(inst, 'Cyberpunk 2077 ModHub.exe');
  const app = await _electron.launch({ executablePath: APP }); const pg = await app.firstWindow(); await pg.waitForSelector('.launch-btn'); const old = app.process().pid;
  await pg.click('.launch-btn').catch(() => {}); await sleep(6000); console.log('SteamAppId visto pelo jogo:', fs.readFileSync(envf, 'utf8'));
  // processo gráfico derrubado várias vezes durante o jogo
  for (let i = 0; i < 4; i++) { const g = gpu(); if (g) cp.execSync(`taskkill /F /PID ${g}`, { stdio: 'ignore' }); await sleep(1000); }
  fs.writeFileSync(path.join(comp, 'session-1.json'), JSON.stringify({ id: 1, v: 2, elapsed: 14460, played: 14400, menu: 0, fps: 71, fpsLow: 44, minutes: [{ t: 60, f: 70, l: 50, k: 1, d: 'Watson' }, { t: 120, f: 72, l: 50, k: 1, d: 'Watson' }], quests: [{ h: '1', n: 'O Roubo', k: 'MainQuest', t: 90 }], events: {}, ways: { gun: 3 }, weapons: { Skippy: 3 }, factions: {}, vehicles: {}, districts: { Watson: 100 }, kills: 3, headshots: 1, nonlethal: 0, deaths: 0, bosses: 0, foot: 100, drive: 900, driveTime: 60, topSpeed: 30, earned: 5 }));
  await until(/aberto depois do jogo/, 70000); await sleep(9000);
  const m = main(); console.log('processos principais:', m.length, 'é outro processo:', !m.some((l) => l.startsWith(old + ' ')), '| pendente apagado:', !fs.existsSync(path.join(user, 'data/pending-session.json'))); shot('volta');
  // fora do jogo, o processo gráfico cai sem parar: volta sem a placa de vídeo
  for (let i = 0; i < 3; i++) { const g = gpu(); console.log('derrubando', g); if (g) cp.execSync(`taskkill /F /PID ${g}`, { stdio: 'ignore' }); await sleep(2500); }
  await until(/sem placa de vídeo/, 30000); await sleep(8000); console.log('principais:', main().length); shot('software');
  console.log(log()); cp.execSync('taskkill /F /IM "Cyberpunk 2077 ModHub.exe"', { stdio: 'ignore' });
})().then(() => process.exit(0)).catch((e) => { console.error('FALHOU', e); try { console.log(log(), procs().join('\n')); shot('erro'); } catch {} process.exit(1); });
