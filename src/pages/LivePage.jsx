import { useEffect, useRef, useState } from 'react';
import { api, formatDate, formatDuration } from '../api.js';
import { useT } from '../i18n.js';
import { Confirm } from '../components/ModDetail.jsx';
import SessionReview from './SessionReview.jsx';

const WEATHER = ['sunny', 'light_clouds', 'cloudy', 'heavy_clouds', 'fog', 'rain', 'toxic_rain', 'pollution', 'sandstorm'];

export default function LivePage({ settings, setSettings, notify, mods, setPage }) {
  const t = useT();
  const [tab, setTab] = useState('menu');
  return (
    <div className="settings-page page-enter">
      <div className="toolbar">
        <h2 className="page-title">{t('live.title')}</h2>
        <div className="toolbar-spacer" />
        <div className="segmented">
          {['menu', 'sessions'].map((x) => (
            <button key={x} className={tab === x ? 'active' : ''} onClick={() => setTab(x)}>
              {t(`live.tab.${x}`)}
            </button>
          ))}
        </div>
      </div>
      {tab === 'menu' ? <ModMenu settings={settings} setSettings={setSettings} notify={notify} mods={mods} setPage={setPage} /> : <Sessions notify={notify} />}
    </div>
  );
}

function ModMenu({ settings, setSettings, notify, mods, setPage }) {
  const t = useT();
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(12 * 60); // minutos desde a meia-noite
  const [speed, setSpeed] = useState(100);
  const [money, setMoney] = useState(10000);
  const [num, setNum] = useState({ level: 10, streetcred: 10, attributes: 1, perks: 1 });
  const [place, setPlace] = useState('');
  const [confirm, setConfirm] = useState(null);
  const synced = useRef(false);

  useEffect(() => {
    let alive = true;
    const poll = () =>
      api.live
        .state()
        .then((s) => {
          if (!alive) return;
          setSt(s);
          if (s.playing && !synced.current) {
            synced.current = true;
            setClock((s.hour ?? 12) * 60 + (s.hour == null ? 0 : s.minute || 0));
            setSpeed(Math.round((s.speed ?? 1) * 100));
          }
        })
        .catch(() => {});
    poll();
    const id = setInterval(poll, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (!st) return null;
  if (!st.overlay)
    return (
      <div className="tip warn-tip">
        {t('live.needOverlay')}{' '}
        <button className="ghost-btn small" onClick={() => setPage('tools')}>
          {t('nav.tools')}
        </button>
      </div>
    );

  const ready = st.running && st.playing && !busy;
  const send = async (action, args) => {
    setBusy(true);
    try {
      await api.live.send(action, args);
      notify(t('live.done'));
    } catch (e) {
      notify(t.server(e.message), 'error');
    } finally {
      setBusy(false);
    }
  };
  const ask = (key, action, args) => setConfirm({ text: t(key, { n: args?.a }), go: () => send(action, args) });
  const Btn = ({ k, onClick, disabled }) => (
    <button className="ghost-btn" disabled={!ready || disabled} onClick={onClick}>
      {t(k)}
    </button>
  );
  const teleports = settings.teleports || [];
  const setTeleports = async (list) => setSettings(await api.settings.set({ teleports: list }));
  const commands = mods.filter((m) => m.enabled).flatMap((m) => (m.commands || []).filter((c) => c.type === 'console').map((c) => ({ ...c, mod: m.nexus?.name || m.name })));
  const int = (v, max) => Math.max(1, Math.min(max, Math.round(Number(v) || 1)));

  return (
    <>
      <div className={`live-status ${st.playing ? 'on' : ''}`}>
        <span className="dot" />
        <strong>{t(st.playing ? 'live.playing' : st.running ? 'live.noSave' : 'live.closed')}</strong>
        {st.playing && (
          <span className="live-facts">
            {[
              st.hour != null && `${String(st.hour).padStart(2, '0')}:${String(st.minute).padStart(2, '0')}`,
              st.district && (st.area && st.area !== st.district ? `${st.district}, ${st.area}` : st.district),
              st.level && t('sv.level', { n: st.level }),
              st.fps > 0 && `${Math.round(st.fps)} FPS`,
              st.money != null && `€$ ${st.money.toLocaleString(t.locale)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
      </div>
      {!st.running && <p className="muted">{t('live.howto')}</p>}

      <section className="settings-section">
        <h3>{t('live.world')}</h3>
        <Row label={t('live.time')}>
          <input type="range" min="0" max="1439" step="1" value={clock} onChange={(e) => setClock(Math.min(1435, Math.round(Number(e.target.value) / 5) * 5))} aria-label={t('live.time')} />
          <input
            type="time"
            className="clock-input"
            value={`${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`}
            onChange={(e) => {
              const [h, m] = e.target.value.split(':').map(Number);
              if (Number.isInteger(h) && Number.isInteger(m)) setClock(h * 60 + m);
            }}
            aria-label={t('live.clock')}
          />
          <Btn k="live.apply" onClick={() => send('time', { a: Math.floor(clock / 60), b: clock % 60 })} />
        </Row>
        <Row label={t('live.weather')} hint={st.running && !st.codeware ? t('live.codeware') : null}>
          <div className="chips-row">
            {['reset', ...WEATHER.map((w) => `24h_weather_${w}`)].map((w) => (
              <button key={w} className={`chip-btn ${st.playing && st.weather === w ? 'warn' : ''}`} disabled={!ready} onClick={() => send('weather', { s: w })}>
                {t(`live.w.${w.replace('24h_weather_', '')}`)}
              </button>
            ))}
          </div>
        </Row>
        <Row label={t('live.speed')} hint={t('live.speedHint')}>
          <input type="range" min="10" max="100" step="5" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('live.speed')} />
          <span className="range-value">{speed}%</span>
          <Btn k="live.apply" onClick={() => send('speed', { a: speed / 100 })} />
        </Row>
      </section>

      <section className="settings-section">
        <h3>{t('live.character')}</h3>
        <Row label={t('live.quick')}>
          <Btn k="live.heal" onClick={() => send('heal')} />
          <Btn k="live.ammo" onClick={() => send('ammo')} />
          <Btn k="live.wanted" onClick={() => send('wanted')} />
          <button className={`switch ${st.god ? 'on' : ''}`} disabled={!ready} onClick={() => send('god', { a: st.god ? 0 : 1 })}>
            <span className="knob" />
            {t('live.god')}
          </button>
        </Row>
        <Row label={t('live.arcade')} hint={t('live.arcadeHint')}>
          <button className={`switch ${st.arcade ? 'on' : ''}`} disabled={!ready} onClick={() => send('arcade', { a: st.arcade ? 0 : 1 })}>
            <span className="knob" />
            {t('live.god')}
          </button>
        </Row>
        <Row label={t('live.locks')} hint={t('live.locksHint')}>
          <div className="lock-grid">
            {['ammo', 'ram', 'stamina', 'heals', 'grenades', 'cyberware'].map((k) => {
              const on = !!st.cheats?.[k];
              return (
                <button key={k} className={`switch ${on ? 'on' : ''}`} disabled={!ready} onClick={() => send('cheat', { s: k, a: on ? 0 : 1 })}>
                  <span className="knob" />
                  {t(`live.lock.${k}`)}
                </button>
              );
            })}
          </div>
        </Row>
        <Row label={t('live.money')}>
          <input type="number" min="1" step="1000" value={money} onChange={(e) => setMoney(e.target.value)} aria-label={t('live.money')} />
          <Btn k="live.add" onClick={() => send('money', { a: int(money, 100_000_000) })} />
        </Row>
        {[
          ['level', 60],
          ['streetcred', 50],
          ['attributes', 100],
          ['perks', 100],
        ].map(([k, max]) => (
          <Row key={k} label={t(`live.${k}`)}>
            <input type="number" min="1" max={max} value={num[k]} onChange={(e) => setNum({ ...num, [k]: e.target.value })} aria-label={t(`live.${k}`)} />
            <Btn k={['level', 'streetcred'].includes(k) ? 'live.set' : 'live.add'} onClick={() => ask(`live.ask.${k}`, k, { a: int(num[k], max) })} />
          </Row>
        ))}
        <Row label={t('live.vehicles')}>
          <Btn k="live.car" onClick={() => send('summon', { s: 'car' })} />
          <Btn k="live.bike" onClick={() => send('summon', { s: 'bike' })} />
          <Btn k="live.unlock" onClick={() => ask('live.ask.vehicles', 'vehicles')} />
        </Row>
      </section>

      <section className="settings-section">
        <h3>{t('live.places')}</h3>
        <p className="muted small">{t('live.placesHint')}</p>
        {teleports.map((p) => (
          <div key={p.id} className="gfx-row">
            <span>{p.name}</span>
            <div className="path-row">
              <Btn k="live.go" onClick={() => send('teleport', { a: p.x, b: p.y, c: p.z, d: p.yaw })} />
              <button className="ghost-btn" onClick={() => setTeleports(teleports.filter((x) => x.id !== p.id))}>
                {t('set.remove')}
              </button>
            </div>
          </div>
        ))}
        <div className="path-row live-place">
          <input value={place} maxLength={60} onChange={(e) => setPlace(e.target.value)} placeholder={t('live.placeName')} />
          <Btn
            k="live.savePlace"
            disabled={!place.trim() || st.x == null}
            onClick={async () => {
              await setTeleports([...teleports, { id: Date.now(), name: place.trim(), x: st.x, y: st.y, z: st.z, yaw: st.yaw || 0 }]);
              setPlace('');
            }}
          />
        </div>
      </section>

      {commands.length > 0 && (
        <section className="settings-section">
          <h3>{t('live.commands')}</h3>
          {commands.map((c, i) => (
            <div key={i} className="gfx-row">
              <span>
                {c.desc || <code>{c.code}</code>} <small className="muted">{c.mod}</small>
              </span>
              <Btn k="live.run" onClick={() => send('run', { s: c.code })} />
            </div>
          ))}
        </section>
      )}
      {confirm && (
        <Confirm
          title={t('live.ask.title')}
          text={confirm.text}
          confirmLabel={t('live.ask.go')}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            confirm.go();
          }}
        />
      )}
    </>
  );
}

function Row({ label, hint, children }) {
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        {hint && <small className="muted">{hint}</small>}
      </div>
      <div className="path-row live-row">{children}</div>
    </div>
  );
}

function Sessions({ notify }) {
  const t = useT();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    const load = () => api.sessions.list().then(setList).catch((e) => notify(t.server(e.message), 'error'));
    load();
    return api.sessions.onNew(load);
  }, []);
  if (!list) return null;
  if (!list.length)
    return (
      <div className="empty">
        <h2>{t('ses.empty')}</h2>
        <p>{t('ses.emptyHint')}</p>
      </div>
    );
  const sum = (k) => list.reduce((n, s) => n + (s[k] || 0), 0);
  return (
    <>
      <div className="ses-totals">
        <Stat value={formatDuration(sum('played'))} label={t('ses.total')} />
        <Stat value={list.length} label={t('ses.count')} />
        <Stat value={`€$ ${sum('earned').toLocaleString(t.locale)}`} label={t('ses.earned')} />
      </div>
      {list.map((s) => (
        <section key={s.id} className="settings-section">
          <div className="ses-head">
            <h3>{formatDate(s.start, t.locale, true)}</h3>
            <button className="ghost-btn small" onClick={() => setOpen(s)}>
              {t('rev.open')}
            </button>
          </div>
          <SessionStats s={s} />
        </section>
      ))}
      {open && <SessionReview session={open} onClose={() => setOpen(null)} notify={notify} />}
    </>
  );
}

const Stat = ({ value, label }) => (
  <div className="ses-stat">
    <strong>{value}</strong>
    <span className="muted small">{label}</span>
  </div>
);

function SessionStats({ s }) {
  const t = useT();
  const places = Object.entries(s.districts || {}).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="ses-stats">
        <Stat value={formatDuration(s.played)} label={t('ses.played')} />
        {s.fps > 0 && <Stat value={Math.round(s.fps)} label={t('rev.avg')} />}
        {s.v === 2 && <Stat value={(s.kills || 0).toLocaleString(t.locale)} label={t('rev.kills')} />}
        {s.v === 2 && <Stat value={s.quests?.length || 0} label={t('rev.quests')} />}
        <Stat value={`€$ ${(s.earned || 0).toLocaleString(t.locale)}`} label={t('ses.earned')} />
        <Stat value={`€$ ${(s.spent || 0).toLocaleString(t.locale)}`} label={t('ses.spent')} />
        <Stat value={`+${s.levels || 0}`} label={t('ses.levels')} />
        <Stat value={`+${s.creds || 0}`} label={t('ses.creds')} />
      </div>
      {places.length > 0 && <p className="muted small">{places.slice(0, 5).map(([d, sec]) => `${d} ${formatDuration(sec)}`).join(' · ')}</p>}
    </>
  );
}
