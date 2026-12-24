// Monta o review de uma sessão: compara com as anteriores e escolhe um título.
const { diffMods } = require('./modHistory');

const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const MIN = 600; // sessões muito curtas não entram em médias nem recordes

/** O "personagem" da sessão, pela coisa que mais chamou atenção. */
function titleOf(s) {
  const hours = (s.played || 0) / 3600;
  const active = Math.max(1, (s.played || 0) - (s.menu || 0));
  const quests = s.quests?.length || 0;
  const kills = s.kills || 0;
  const w = s.ways || {};
  if (s.v !== 2) return hours >= 3 ? 'marathon' : 'citizen';
  if (kills >= 20 && !s.deaths && s.nonlethal / kills > 0.6) return 'pacifist';
  if (kills >= 20 && (w.hack || 0) / kills > 0.5) return 'netrunner';
  if (kills >= 20 && (w.melee || 0) / kills > 0.5) return 'samurai';
  if (kills >= 20 && s.headshots / kills > 0.5) return 'sniper';
  if (kills / Math.max(0.5, hours) >= 60) return 'cyberpsycho';
  if (quests >= 4) return 'merc';
  if (s.driveTime / active > 0.45) return 'driver';
  if (hours >= 3) return 'marathon';
  if (kills < 5 && active > 1800) return 'tourist';
  return 'citizen';
}

async function review(s, all, history = null) {
  const before = all.filter((x) => x.id !== s.id && new Date(x.end) < new Date(s.end)).sort((a, b) => new Date(b.end) - new Date(a.end));
  const solid = before.filter((x) => x.played >= MIN);
  const recent = solid.slice(0, 10);
  const base = (pick) => avg(recent.map(pick).filter((v) => Number.isFinite(v)));
  const rate = (x, k) => (x.v === 2 ? (x[k] || 0) / (x.played / 3600) : NaN);

  // Recordes só fazem sentido com algo para comparar.
  const records = [];
  if (s.played >= MIN && solid.length >= 3) {
    const best = (name, pick, min = 0) => {
      const v = pick(s);
      const old = solid.map(pick).filter((x) => Number.isFinite(x));
      if (Number.isFinite(v) && v > min && old.length >= 3 && v > Math.max(...old)) records.push(name);
    };
    best('played', (x) => x.played);
    best('kills', (x) => (x.v === 2 ? x.kills : NaN), 4);
    best('quests', (x) => (x.v === 2 ? x.quests?.length || 0 : NaN), 1);
    best('earned', (x) => x.earned);
    best('fps', (x) => x.fps ?? NaN);
    best('topSpeed', (x) => (x.v === 2 ? x.topSpeed : NaN), 30);
  }

  let mods = null;
  if (history) {
    const now = await history.activeAt(s.end);
    const last = before[0] && (await history.activeAt(before[0].end));
    if (now) mods = { count: now.length, changes: last ? diffMods(last, now) : null };
  }
  return {
    session: s,
    title: titleOf(s),
    records,
    compare: { sessions: recent.length, fps: base((x) => x.fps ?? NaN), fpsLow: base((x) => x.fpsLow ?? NaN), killsPerHour: base((x) => rate(x, 'kills')) },
    mods,
  };
}

module.exports = { review, titleOf };
