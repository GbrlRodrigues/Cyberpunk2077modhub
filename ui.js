const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'); const { _electron } = require('playwright-core'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const user = path.join(process.env.APPDATA, 'cyberpunk2077-modhub'); const P = 'UI-Settings-Video-QualitySetting-';
const L = (name, value, values) => ({ name, type: 'string_list', value, index: values.indexOf(value), default_index: 0, values }), B = (name, value) => ({ name, type: 'bool', value, default_value: value });
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'op-')), game = path.join(root, 'steamapps/common/Cyberpunk 2077'), exe = path.join(game, 'bin/x64/Cyberpunk2077.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.copyFileSync(process.execPath, exe);
  const us = path.join(process.env.LOCALAPPDATA, 'CD Projekt Red/Cyberpunk 2077/UserSettings.json'); fs.mkdirSync(path.dirname(us), { recursive: true });
  const FILE = JSON.stringify({ version: 65, data: [{ group_name: '/graphics/dynamicresolution', options: [L('DLSS', P + 'Balanced', [P + 'Quality', P + 'Balanced', 'X-DLAA'])] }, { group_name: '/gameplay/performance', options: [L('CrowdDensity', 'High', ['Low', 'Medium', 'High'])] }] }, null, 4); fs.writeFileSync(us, FILE);
  // Jogo falso: node carregando este script pela variável NODE_OPTIONS do teste
  const fake = path.join(root, 'fake.js'); const trace = path.join(root, 'trace.txt');
  fs.writeFileSync(fake, `const fs=require('fs'),path=require('path');if(/Cyberpunk2077/i.test(process.execPath)){fs.appendFileSync(${JSON.stringify(trace)},process.argv.slice(1).join(' ')+'|'+process.execArgv.join(' ')+'|'+process.env.SteamAppId+'|'+/"CrowdDensity"[^}]*?"value": "(\\w+)"/s.exec(fs.readFileSync(${JSON.stringify(us)},'utf8'))[1]+'\\n');const d=path.join(process.env.MH_DOCS,'CD Projekt Red/Cyberpunk 2077/benchmarkResults/b'+Date.now());setTimeout(()=>{fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,'summary.json'),JSON.stringify({Data:{averageFps:70,minFps:50,maxFps:90,frameGenerationType:0}}));process.exit(0)},6000);}`);
  fs.rmSync(user, { recursive: true, force: true }); fs.mkdirSync(user, { recursive: true });
  // node.exe não aceita "-benchmark": o argumento inicial é o próprio script, e o resto vai para ele
  fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ gameDir: game, exePath: exe, launchArgs: fake.replace(/\\/g, '/'), autoBackup: false }));
  const setup = path.resolve('release', fs.readdirSync('release').find((f) => /Setup.*\.exe$/.test(f))); cp.execFileSync(setup, ['/S']); await sleep(3000); const dir = path.join(process.env.LOCALAPPDATA, 'Programs'); const inst = path.join(dir, fs.readdirSync(dir).find((x) => /modhub/i.test(x)));
  const docs = cp.execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('MyDocuments')"], { encoding: 'utf8' }).trim();
  const open = () => _electron.launch({ executablePath: path.join(inst, 'Cyberpunk 2077 ModHub.exe'), env: { ...process.env, MH_DOCS: docs } });
  let app = await open(); let pg = await app.firstWindow(); const er = []; pg.on('pageerror', (e) => er.push(e.message)); await pg.waitForSelector('.launch-btn');
  const st = await pg.evaluate(() => window.modhub.tune.get()); console.log('PC', JSON.stringify(st.hw), 'avisos', st.warnings, 'equilibrado', JSON.stringify(st.plans.equilibrado));
  await pg.locator('button[title^="Gráf"], button[title^="Graph"]').click(); await pg.waitForSelector('.opt-card'); await pg.locator('section .pill-btn').first().click(); await sleep(3000); console.log('andando:', (await pg.locator('section b').first().innerText()));
  const blocked = await pg.evaluate(() => window.modhub.graphics.apply({}).then(() => 'deixou', (e) => e.message)); console.log('aplicar durante o teste:', blocked);
  await pg.waitForFunction(() => document.querySelectorAll('.opt-fps strong').length === 3, null, { timeout: 150000 }); console.log('notas', await pg.locator('.opt-fps').allInnerTexts());
  console.log(fs.readFileSync(trace, 'utf8')); console.log('devolvido:', fs.readFileSync(us, 'utf8') === FILE);
  await pg.locator('.opt-card').nth(2).click(); await pg.locator('.opt-actions .pill-btn').click(); await sleep(2500); console.log('aplicou fluido:', /"value": "Low"/.test(fs.readFileSync(us, 'utf8')), 'em uso', await pg.locator('.opt-card').nth(2).innerText());
  const applied = fs.readFileSync(us, 'utf8');
  // fechar o app no meio do teste
  await pg.locator('section .pill-btn').first().click(); await sleep(14000); console.log('mudou no meio:', fs.readFileSync(us, 'utf8') !== applied); await app.close(); await sleep(2500);
  console.log('devolvido ao fechar no meio:', fs.readFileSync(us, 'utf8') === applied, '| jogo fechado:', !cp.execSync('tasklist').toString().includes('Cyberpunk2077.exe')); console.log('erros', er); console.log(fs.readFileSync(path.join(user, 'session.log'), 'utf8'));
})().then(() => process.exit(0)).catch((e) => { console.error('FALHOU', e); try { console.log(fs.readFileSync(path.join(user, 'session.log'), 'utf8')); } catch {} process.exit(1); });
