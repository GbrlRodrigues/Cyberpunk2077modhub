import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useT } from '../i18n.js';
import { optionName, valueName } from '../graphicsNames.js';

const PROFILES = ['bonito', 'equilibrado', 'fluido'];

/** Perfis gráficos para este PC, com o teste automático no benchmark do jogo. */
export default function Optimize({ notify }) {
  const t = useT();
  const en = t.lang === 'en';
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState('equilibrado');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.tune
      .get()
      .then((s) => (setState(s), setError('')))
      .catch((e) => setError(t.server(e.message)));
  useEffect(() => {
    load();
    const off = api.tune.onUpdate((run) => (run ? setState((s) => s && { ...s, run }) : load()));
    window.addEventListener('focus', load);
    return () => {
      off();
      window.removeEventListener('focus', load);
    };
  }, []);

  if (error) return <div className="tip warn-tip">{error}</div>;
  if (!state) return <p className="muted">{t('opt.reading')}</p>;

  const { hw, options, plans, run, warnings } = state;
  const results = state.saved.results || {};
  const now = Object.fromEntries(options.map((o) => [o.key, o]));
  const diff = (id) => Object.entries(plans[id].changes).filter(([k, v]) => now[k] && now[k].value !== v);
  const n = (v) => Number(v).toLocaleString(t.locale, { maximumFractionDigits: 0 });
  const show = (v) => (typeof v === 'boolean' ? t(v ? 'set.yes' : 'set.no') : typeof v === 'number' ? v.toLocaleString(t.locale, { maximumFractionDigits: 2 }) : valueName(v, en));
  const locked = busy || !!run || state.running;
  const manual = [...new Set(plans[picked].manual)];
  const changes = diff(picked);
  const facts = [hw.gpu && `${hw.gpu.replace(/^NVIDIA GeForce |^AMD Radeon /i, '')}${hw.vram ? ` ${hw.vram} GB` : ''}`, hw.cpu, `${hw.ram} GB RAM`, `${hw.width}×${hw.height} · ${hw.hz} Hz`].filter(Boolean);

  const act = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(t.server(e.message), 'error');
    } finally {
      await load();
      setBusy(false);
    }
  };
  const apply = () =>
    act(async () => {
      const r = await api.graphics.apply(Object.fromEntries(changes));
      notify(t('gfx.applied', { n: r.applied }));
    });
  const undo = () => act(async () => (await api.graphics.undo(), notify(t('gfx.undone'))));
  const test = () =>
    act(async () => {
      const s = await api.tune.start();
      if (s?.error) notify(t.server(s.error), 'error');
      else if (s) notify(t('opt.done'));
    });

  const Fps = ({ r }) =>
    r ? (
      <div className="opt-fps">
        <strong>{n(r.avg)}</strong> FPS
        <span className="muted small">
          {t('opt.min', { n: n(r.min) })}
          {r.frameGen ? ` · ${t('opt.fg')}` : ''}
        </span>
      </div>
    ) : (
      <div className="opt-fps muted small">{t('opt.untested')}</div>
    );

  return (
    <>
      <div className="opt-pc">
        {facts.map((f) => (
          <span key={f} className="chip">
            {f}
          </span>
        ))}
      </div>
      {state.running && <div className="tip warn-tip">{t('gfx.running')}</div>}

      <section className="settings-section">
        <h3>{t('opt.test')}</h3>
        {run ? (
          <>
            <p>
              <b>{run.cancelled ? t('opt.cancelling') : t('opt.step', { i: run.step + 1, n: run.steps.length, name: t(`opt.${run.steps[run.step]}`) })}</b>
            </p>
            <div className="bench-track">
              <div style={{ width: `${((run.step + 0.5) / run.steps.length) * 100}%` }} />
            </div>
            <p className="muted small">{t('opt.runningHint')}</p>
            <button className="ghost-btn" disabled={run.cancelled} onClick={() => api.tune.cancel()}>
              {t('opt.cancel')}
            </button>
          </>
        ) : (
          <>
            <p className="muted small">{t('opt.testHint')}</p>
            <div className="path-row">
              <button className="pill-btn small" disabled={locked} onClick={test}>
                {t(state.saved.at ? 'opt.again' : 'opt.start')}
              </button>
              {results.atual && (
                <span className="muted small">
                  {t('opt.before')}: {n(results.atual.avg)} FPS · {t('opt.min', { n: n(results.atual.min) })}
                  {results.atual.frameGen ? ` · ${t('opt.fg')}` : ''}
                </span>
              )}
            </div>
          </>
        )}
      </section>

      <div className="opt-cards">
        {PROFILES.map((id) => (
          <button key={id} className={`opt-card ${picked === id ? 'active' : ''}`} aria-pressed={picked === id} onClick={() => setPicked(id)}>
            <span className="opt-name">
              {t(`opt.${id}`)}
              {!diff(id).length && <span className="chip">{t('opt.inUse')}</span>}
            </span>
            <span className="muted small">{t(`opt.${id}Hint`)}</span>
            <Fps r={results[id]} />
          </button>
        ))}
      </div>

      <section className="settings-section">
        <h3>{t('opt.changes', { name: t(`opt.${picked}`) })}</h3>
        {changes.length ? (
          <div className="opt-list">
            {changes.map(([k, v]) => (
              <div key={k}>
                <span>{optionName(now[k].name, en)}</span>
                <span>
                  <span className="muted">{show(now[k].value)} →</span> <b>{show(v)}</b>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">{t('opt.same')}</p>
        )}
        <div className="path-row opt-actions">
          <button className="pill-btn small" disabled={locked || !changes.length} onClick={apply}>
            {t('opt.use', { name: t(`opt.${picked}`) })}
          </button>
          {state.undo && (
            <button className="ghost-btn" disabled={locked} onClick={undo}>
              {t('gfx.undo')}
            </button>
          )}
        </div>
      </section>

      {(manual.length > 0 || warnings.length > 0) && (
        <section className="settings-section">
          <h3>{t('opt.byHand')}</h3>
          <ul className="opt-tips">
            {manual.map((m) => (
              <li key={m}>{t(`opt.m.${m}`)}</li>
            ))}
            {warnings.map((w) => (
              <li key={w}>{t(`opt.w.${w}`)}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
