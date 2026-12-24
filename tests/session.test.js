const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { GameWatch, diary } = require('../electron/core/gameWatch');
const { review, titleOf } = require('../electron/core/sessionReview');
const { Live } = require('../electron/core/live');
const { REL_DIR } = require('../electron/core/companion');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ses-'));

test('vigia: relançar pela Steam, falhas e travadas não enganam', async () => {
  const seq = [false, true, false, true, true, 'erro', 'trava', false, true, false, false, false, false, true, false, false, false];
  const log = [];
  let i = 0;
  const w = new GameWatch({
    timeout: 20,
    isOpen: async () => {
      const x = seq[i++];
      if (x === 'erro') throw new Error('x');
      if (x === 'trava') return new Promise(() => {});
      return x;
    },
    onOpen: () => log.push(`abriu ${i}`),
    onClose: () => {
      log.push(`fechou ${i}`);
      throw new Error('erro ao abrir a janela não para o vigia');
    },
  });
  while (i < seq.length) await w.check();
  assert.deepEqual(log, ['abriu 2', 'fechou 12', 'abriu 14', 'fechou 17']);
  const file = path.join(tmp(), 'a', 's.log');
  const note = diary(file, 3);
  for (const x of ['a', 'b', 'c', 'd']) note(x);
  assert.deepEqual(fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => l.split(' ')[1]), ['b', 'c', 'd']);
});

test('sessão guardada pela metade é trocada pela completa', async () => {
  const game = tmp();
  const dir = path.join(game, REL_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const live = new Live({ getGameDir: () => game, sessionsFile: path.join(game, 's.json') });
  const put = (name, data, ago) => {
    fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
    const d = new Date(Date.now() - ago);
    fs.utimesSync(path.join(dir, name), d, d);
  };
  put('session-7.json', { id: 7, elapsed: 200, played: 180 }, 60_000);
  assert.equal((await live.importSessions()).length, 1);
  put('session-7.json', { id: 7, elapsed: 14500, played: 14400, ended: true }, 60_000);
  put('state.json', {}, 60_000);
  assert.equal(await live.finished(), true, 'processo preso depois de fechar');
  put('state.json', {}, 1000);
  assert.equal(await live.finished(), false, 'mods recarregados, jogo ainda aberto');
  put('state.json', {}, 60_000);
  assert.equal((await live.importSessions())[0].played, 14400);
  const all = await live.sessions();
  assert.deepEqual(all.map((s) => s.played), [14400]);
  put('session-7.json', { id: 7, elapsed: 14500, played: 100 }, 60_000);
  assert.equal((await live.importSessions()).length, 0);
});

test('review: compara com as anteriores, marca recordes e escolhe o título', async () => {
  const at = (d) => new Date(Date.UTC(2026, 11, d)).toISOString();
  const mk = (id, more) => ({ v: 2, id, end: at(id), played: 3600, menu: 0, kills: 10, headshots: 2, nonlethal: 0, deaths: 1, ways: { gun: 10 }, quests: [], earned: 100, fps: 60, fpsLow: 40, driveTime: 0, topSpeed: 20, ...more });
  const all = [1, 2, 3].map((i) => mk(i)).concat({ id: 4, end: at(4), played: 5000, earned: 1 }, mk(5, { played: 100, fps: 500 }));
  const s = mk(6, { played: 14400, kills: 80, headshots: 60, fps: 72, quests: [{ n: 'a' }, { n: 'b' }] });
  const history = { activeAt: async (d) => (new Date(d).getUTCDate() < 6 ? [{ name: 'A', file: 'A' }] : [{ name: 'A', file: 'A' }, { name: 'B', file: 'B' }]) };
  const r = await review(s, [...all, s, mk(7, { fps: 999 })], history);
  assert.deepEqual(r.records.sort(), ['fps', 'kills', 'played', 'quests']);
  assert.equal(r.compare.fps, 60);
  assert.equal(r.title, 'sniper');
  assert.equal(r.mods.count, 2);
  assert.ok(JSON.stringify(r.mods.changes).includes('B'));
  assert.deepEqual((await review(mk(1), [mk(1)])).records, []);
  assert.equal(titleOf({ played: 20000 }), 'marathon');
  assert.equal(titleOf(mk(1, { kills: 2, driveTime: 3000 })), 'driver');
});
