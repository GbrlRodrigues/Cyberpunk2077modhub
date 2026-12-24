import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, formatDate, formatDuration } from '../api.js';
import { useT } from '../i18n.js';

const km = (m, t) => `${(m / 1000).toLocaleString(t.locale, { maximumFractionDigits: m < 10000 ? 1 : 0 })} km`;
const top = (obj, n) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n);

/** Tela cheia com tudo o que aconteceu numa sessão. */
export default function SessionReview({ session, onClose, onHistory, notify }) {
  const t = useT();
  const [r, setR] = useState(null);
  const box = useRef(null);
  useEffect(() => {
    api.sessions
      .review(session.id)
      .then(setR)
      .catch((e) => (notify(t.server(e.message), 'error'), onClose()));
  }, [session.id]);
  useEffect(() => {
    const key = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    box.current?.focus();
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (!r) return null;

  const s = r.session;
  const full = s.v === 2;
  const active = Math.max(1, s.played - (s.menu || 0));
  const place = top(s.districts, 1)[0];
  const int = (n) => Math.round(n || 0).toLocaleString(t.locale);
  const delta = s.fps && r.compare.fps ? Math.round((s.fps / r.compare.fps - 1) * 100) : null;
  const problems = Object.keys(s.problems || {}).filter((p) => !p.startsWith('cheat:'));

  // Fora da página atual: as animações dela prenderiam a tela cheia lá dentro.
  return createPortal(
    <div className="review" role="dialog" aria-modal="true" aria-label={t('rev.label')} tabIndex={-1} ref={box}>
      <header className="rev-hero">
        <div>
          <span className="rev-date">
            {formatDate(s.start, t.locale, true)} – {new Date(s.end).toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' })}
          </span>
          <h1>{t(`rev.title.${r.title}`)}</h1>
          <p>{t(`rev.title.${r.title}.text`)}</p>
          {r.records.length > 0 && (
            <div className="chips-row">
              {r.records.map((k) => (
                <span key={k} className="rev-record">
                  ★ {t(`rev.record.${k}`)}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="rev-time">
          <strong>{formatDuration(s.played)}</strong>
          <span>{place ? t('ses.top', { place: place[0] }) : t('ses.played')}</span>
        </div>
        <button className="notice-x rev-close" onClick={onClose} title={t('detail.close')}>
          ✕
        </button>
      </header>

      <div className="rev-body">
        <div className="rev-tiles">
          {s.fps > 0 && <Tile big value={int(s.fps)} unit="FPS" label={t('rev.avg')} note={delta ? t(delta > 0 ? 'rev.faster' : 'rev.slower', { n: Math.abs(delta) }) : null} />}
          {full && <Tile value={int(s.kills)} label={t('rev.kills')} note={s.kills ? t('rev.perHour', { n: int(s.kills / (active / 3600)) }) : null} />}
          {full && <Tile value={s.quests?.length || 0} label={t('rev.quests')} />}
          {full && <Tile value={int(s.deaths)} label={t('rev.deaths')} />}
          <Tile value={`€$ ${int(s.earned)}`} label={t('ses.earned')} note={s.spent ? t('rev.spent', { n: int(s.spent) }) : null} />
          <Tile value={`+${s.levels || 0}`} label={t('ses.levels')} note={s.level ? t('rev.nowLevel', { n: s.level }) : null} />
          <Tile value={`+${s.creds || 0}`} label={t('ses.creds')} note={s.streetCred ? t('rev.nowLevel', { n: s.streetCred }) : null} />
        </div>

        {s.minutes?.some((m) => m.f > 0) && <Fps s={s} t={t} />}

        <div className="rev-grid">
          {full && (
            <Card title={t('rev.missions')} wide={(s.quests?.length || 0) > 6}>
              {s.quests?.length ? (
                <ul className="rev-quests">
                  {s.quests.map((q) => (
                    <li key={q.h}>
                      <span className="rev-kind">{t(`rev.q.${QUESTS[q.k] || 'other'}`)}</span>
                      <span>{q.n}</span>
                      <time className="muted small">{clock(q.t)}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{t('rev.noQuests')}</p>
              )}
            </Card>
          )}
          {full && s.kills > 0 && (
            <Card title={t('rev.combat')}>
              <div className="rev-facts">
                <Fact value={`${Math.round((s.headshots / s.kills) * 100)}%`} label={t('rev.headshots')} />
                <Fact value={int(s.nonlethal)} label={t('rev.nonlethal')} />
                {s.bosses > 0 && <Fact value={int(s.bosses)} label={t('rev.bosses')} />}
              </div>
              <Bars rows={top(s.ways, 5).map(([k, v]) => [t(`rev.way.${k}`), v])} format={int} />
            </Card>
          )}
          {top(s.weapons, 1).length > 0 && (
            <Card title={t('rev.weapons')}>
              <Bars rows={top(s.weapons, 5)} format={int} />
            </Card>
          )}
          {top(s.factions, 1).length > 0 && (
            <Card title={t('rev.factions')}>
              <Bars rows={top(s.factions, 5)} format={int} />
            </Card>
          )}
          {place && (
            <Card title={t('rev.places')}>
              <Bars rows={top(s.districts, 6)} format={formatDuration} />
            </Card>
          )}
          {full && s.drive + s.foot > 100 && (
            <Card title={t('rev.travel')}>
              <div className="rev-facts">
                <Fact value={km(s.drive, t)} label={t('rev.drive')} />
                <Fact value={km(s.foot, t)} label={t('rev.foot')} />
                {s.topSpeed > 5 && <Fact value={`${int(s.topSpeed * 3.6)} km/h`} label={t('rev.speed')} />}
              </div>
              <Bars rows={top(s.vehicles, 4)} format={formatDuration} />
            </Card>
          )}
          {r.mods && (
            <Card title="Mods">
              <p>{t('rev.modsOn', { n: r.mods.count })}</p>
              {r.mods.changes && (r.mods.changes.added.length > 0 || r.mods.changes.removed.length > 0) ? (
                <ul className="rev-mods">
                  {r.mods.changes.added.slice(0, 6).map((m) => (
                    <li key={`a${m}`}>+ {m}</li>
                  ))}
                  {r.mods.changes.removed.slice(0, 6).map((m) => (
                    <li key={`r${m}`} className="muted">
                      − {m}
                    </li>
                  ))}
                  {r.mods.changes.added.length + r.mods.changes.removed.length > 12 && <li className="muted">…</li>}
                </ul>
              ) : (
                <p className="muted small">{t('rev.modsSame')}</p>
              )}
            </Card>
          )}
        </div>

        {!full && <p className="muted">{t('rev.old')}</p>}
        {problems.length > 0 && <p className="muted small">{t('rev.problems', { list: problems.map((p) => t(`rev.p.${p}`)).join(', ') })}</p>}
        <div className="dialog-actions">
          {onHistory && (
            <button className="ghost-btn" onClick={onHistory}>
              {t('ses.history')}
            </button>
          )}
          <button className="pill-btn small" onClick={onClose}>
            {t('detail.close')}
          </button>
        </div>
      </div>
    </div>,
    document.querySelector('.app') || document.body,
  );
}

const QUESTS = { MainQuest: 'main', SideQuest: 'side', MinorQuest: 'side', StreetStory: 'gig', Contract: 'gig', CyberPsycho: 'psycho', VehicleQuest: 'vehicle', ApartmentQuest: 'apartment', CourierQuest: 'courier', CourierSideQuest: 'courier' };
const clock = (sec) => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;

const Tile = ({ value, unit, label, note, big }) => (
  <div className={`rev-tile ${big ? 'big' : ''}`}>
    <strong>
      {value}
      {unit && <small> {unit}</small>}
    </strong>
    <span>{label}</span>
    {note && <em className="muted small">{note}</em>}
  </div>
);
const Fact = ({ value, label }) => (
  <div>
    <strong>{value}</strong>
    <span className="muted small">{label}</span>
  </div>
);
const Card = ({ title, wide, children }) => (
  <section className={`rev-card ${wide ? 'wide' : ''}`}>
    <h3>{title}</h3>
    {children}
  </section>
);

function Bars({ rows, format }) {
  const max = Math.max(...rows.map(([, v]) => v), 1);
  return (
    <div className="rev-bars">
      {rows.map(([name, v]) => (
        <div key={name}>
          <span className="rev-bar-name" title={name}>
            {name}
          </span>
          <span className="rev-bar-value">{format(v)}</span>
          <div className="rev-bar">
            <div style={{ width: `${(v / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const ICON = { quest: '◆', death: '✕', level: '▲', boss: '★' };

/** FPS por minuto, com o que aconteceu em cada momento. */
function Fps({ s, t }) {
  const [hover, setHover] = useState(null);
  const [W, setW] = useState(1000);
  const box = useRef(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  // No máximo um ponto a cada ~4 px: junta minutos vizinhos nas sessões longas.
  const src = s.minutes.filter((m) => m.f > 0);
  const step = Math.max(1, Math.ceil(src.length / Math.max(30, W / 5)));
  const pts = [];
  for (let i = 0; i < src.length; i += step) {
    const g = src.slice(i, i + step);
    pts.push({ t: g[g.length - 1].t, f: g.reduce((n, m) => n + m.f, 0) / g.length, l: Math.min(...g.map((m) => m.l)), k: g.reduce((n, m) => n + m.k, 0), d: g[0].d });
  }
  const H = 210;
  const L = 34;
  const B = 24;
  const P = 26;
  const end = Math.max(s.played, pts[pts.length - 1].t);
  const tickStep = [10, 20, 30, 60].find((x) => Math.max(...pts.map((p) => p.f)) / x <= 5) || 100;
  const max = Math.ceil((Math.max(...pts.map((p) => p.f)) * 1.05) / tickStep) * tickStep;
  const x = (sec) => L + (sec / end) * (W - L - 8);
  const y = (f) => P + (1 - f / max) * (H - P - B);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.f).toFixed(1)}`).join('');
  const events = [...(s.quests || []).map((q) => ({ t: q.t, k: 'quest', n: q.n })), ...(Array.isArray(s.events) ? s.events : [])].sort((a, b) => a.t - b.t);
  const every = [300, 600, 900, 1800, 3600, 7200].find((v) => end / v <= Math.max(3, W / 110)) || 14400;
  const marks = Array.from({ length: Math.floor(end / every) + 1 }, (_, i) => i * every);
  const half = end / pts.length;
  const near = hover ? events.filter((e) => Math.abs(e.t - hover.t) <= Math.max(60, half)).slice(0, 5) : [];
  const move = (e) => {
    const r = box.current.getBoundingClientRect();
    const sec = ((e.clientX - r.left - L) / (W - L - 8)) * end;
    setHover(pts.reduce((a, b) => (Math.abs(b.t - sec) < Math.abs(a.t - sec) ? b : a)));
  };
  return (
    <section className="rev-card rev-fps">
      <h3>{t('rev.fps')}</h3>
      <p className="muted small">
        {s.fpsLow ? `${t('rev.low', { n: Math.round(s.fpsLow) })} ` : ''}
        {t('rev.fpsNote')}
      </p>
      <div className="rev-chart" ref={box} onMouseMove={move} onMouseLeave={() => setHover(null)}>
        <svg width={W} height={H} role="img" aria-label={t('rev.fpsAria', { avg: Math.round(s.fps), min: Math.round(Math.min(...pts.map((p) => p.f))), max: Math.round(Math.max(...pts.map((p) => p.f))) })}>
          {Array.from({ length: Math.round(max / tickStep) + 1 }, (_, i) => i * tickStep).map((v) => (
            <g key={v}>
              <line className="grid" x1={L} x2={W - 8} y1={y(v)} y2={y(v)} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {marks.map((v) => (
            <text key={v} x={x(v)} y={H - 6} textAnchor={v ? 'middle' : 'start'}>
              {clock(v)}
            </text>
          ))}
          <path className="area" d={`${line}L${x(pts[pts.length - 1].t)} ${y(0)}L${x(pts[0].t)} ${y(0)}Z`} />
          <path className="line" d={line} />
          {events.map((e, i) => (
            <text key={i} className={`ev ${e.k}`} x={x(e.t)} y={14} textAnchor="middle">
              {ICON[e.k]}
            </text>
          ))}
          {hover && (
            <>
              <line className="cross" x1={x(hover.t)} x2={x(hover.t)} y1={P - 6} y2={H - B} />
              <circle cx={x(hover.t)} cy={y(hover.f)} r="5" />
            </>
          )}
        </svg>
        {hover && (
          <div className="rev-tip" style={hover.t > end / 2 ? { right: W - x(hover.t) + 14 } : { left: x(hover.t) + 14 }}>
            <strong>{Math.round(hover.f)} FPS</strong> <span className="muted">{clock(hover.t)}</span>
            {hover.d && <div>{hover.d}</div>}
            {hover.k > 0 && <div>{t('rev.tipKills', { n: hover.k })}</div>}
            {near.map((e, i) => (
              <div key={i}>
                {ICON[e.k]} {e.k === 'level' ? t('rev.nowLevel', { n: e.n }) : e.k === 'death' ? t('rev.ev.death') : e.n || t(`rev.ev.${e.k}`)}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="rev-legend small muted">
        {[...new Set(events.map((e) => e.k))].map((k) => (
          <span key={k}>
            <b className={k}>{ICON[k]}</b> {t(`rev.ev.${k}`)}
          </span>
        ))}
      </div>
    </section>
  );
}
