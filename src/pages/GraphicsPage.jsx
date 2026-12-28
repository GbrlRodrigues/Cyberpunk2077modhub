import { useEffect, useMemo, useState } from 'react';
import { api, formatDate } from '../api.js';
import { useT } from '../i18n.js';
import Optimize from './Optimize.jsx';
import { groupName, optionName, valueName } from '../graphicsNames.js';

const ORDER = ['/graphics', '/graphics/raytracing', '/graphics/dynamicresolution', '/graphics/basic', '/graphics/advanced', '/gameplay/performance', '/video/display'];
const rank = (g) => (ORDER.indexOf(g) + 1 || 99);

export default function GraphicsPage({ notify }) {
  const t = useT();
  const [tab, setTab] = useState('optimize');
  return (
    <div className="settings-page page-enter">
      <div className="toolbar">
        <h2 className="page-title">{t('gfx.title')}</h2>
        <div className="toolbar-spacer" />
        <div className="segmented">
          {['optimize', 'settings', 'bench'].map((x) => (
            <button key={x} className={tab === x ? 'active' : ''} onClick={() => setTab(x)}>
              {t(`gfx.tab.${x}`)}
            </button>
          ))}
        </div>
      </div>
      {tab === 'optimize' ? <Optimize notify={notify} /> : tab === 'settings' ? <Settings notify={notify} /> : <Bench notify={notify} />}
    </div>
  );
}

function Settings({ notify }) {
  const t = useT();
  const en = t.lang === 'en';
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState({});
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.graphics
      .get()
      .then((s) => (setState(s), setError('')))
      .catch((e) => setError(t.server(e.message)));
  useEffect(() => {
    load();
    window.addEventListener('focus', load); // pode ter mudado no jogo
    return () => window.removeEventListener('focus', load);
  }, []);

  const options = state?.options || [];
  const current = useMemo(() => Object.fromEntries(options.map((o) => [o.key, o.value])), [options]);
  const changed = Object.keys(draft).filter((k) => k in current && draft[k] !== current[k]);
  const groups = useMemo(() => [...new Set(options.map((o) => o.group))].sort((a, b) => rank(a) - rank(b)), [options]);
  const valueOf = (o) => (o.key in draft ? draft[o.key] : o.value);

  if (error) return <div className="tip warn-tip">{error}</div>;
  if (!state) return null;

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(t.server(e.message), 'error');
    } finally {
      setBusy(false);
    }
  };
  const apply = () =>
    run(async () => {
      const r = await api.graphics.apply(Object.fromEntries(changed.map((k) => [k, draft[k]])));
      setState(r.state);
      setDraft({});
      notify(t('gfx.applied', { n: r.applied }));
    });
  const undo = () =>
    run(async () => {
      setState(await api.graphics.undo());
      setDraft({});
      notify(t('gfx.undone'));
    });
  const savePreset = () =>
    run(async () => {
      // Tela e monitor ficam fora: um preset não deve trocar a resolução da janela.
      const values = Object.fromEntries(options.filter((o) => o.editable && !o.group.startsWith('/video/')).map((o) => [o.key, valueOf(o)]));
      setState(await api.graphics.savePreset(name, values));
      setName('');
      notify(t('gfx.presetSaved'));
    });
  const matches = (p) => Object.entries(p.values).every(([k, v]) => !(k in current) || (k in draft ? draft[k] : current[k]) === v);

  return (
    <>
      {state.running && <div className="tip warn-tip">{t('gfx.running')}</div>}
      <section className="settings-section">
        <h3>{t('gfx.presets')}</h3>
        <div className="preset-list">
          {state.presets.map((p) => (
            <span key={p.name} className={`preset ${matches(p) ? 'active' : ''}`}>
              <button onClick={() => setDraft({ ...draft, ...Object.fromEntries(Object.entries(p.values).filter(([k]) => k in current)) })} title={formatDate(p.savedAt, t.locale, true)}>
                {p.name}
              </button>
              <button className="preset-x" title={t('set.remove')} onClick={() => run(async () => setState(await api.graphics.deletePreset(p.name)))}>
                ✕
              </button>
            </span>
          ))}
          {!state.presets.length && <span className="muted small">{t('gfx.noPresets')}</span>}
        </div>
        <div className="path-row">
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('gfx.presetName')} onKeyDown={(e) => e.key === 'Enter' && name.trim() && savePreset()} />
          <button className="ghost-btn" disabled={!name.trim() || busy} onClick={savePreset}>
            {state.presets.some((p) => p.name.toLowerCase() === name.trim().toLowerCase()) ? t('gfx.replacePreset') : t('gfx.savePreset')}
          </button>
        </div>
      </section>

      {groups.map((g) => (
        <section key={g} className="settings-section">
          <h3>{groupName(g, en)}</h3>
          {options
            .filter((o) => o.group === g)
            .map((o) => (
              <div key={o.key} className={`gfx-row ${changed.includes(o.key) ? 'changed' : ''}`}>
                <span>{optionName(o.name, en)}</span>
                <Control option={o} value={valueOf(o)} en={en} onChange={(v) => setDraft({ ...draft, [o.key]: v })} />
              </div>
            ))}
        </section>
      ))}
      <p className="muted small">{t('gfx.inGameOnly')}</p>

      <div className="gfx-bar">
        <span>{changed.length ? t('gfx.pending', { n: changed.length }) : t('gfx.nothing')}</span>
        <div className="toolbar-spacer" />
        {state.undo && !changed.length && (
          <button className="ghost-btn" disabled={busy || state.running} onClick={undo}>
            {t('gfx.undo')}
          </button>
        )}
        {changed.length > 0 && (
          <button className="ghost-btn" onClick={() => setDraft({})}>
            {t('gfx.discard')}
          </button>
        )}
        <button className="pill-btn small" disabled={!changed.length || busy || state.running} onClick={apply}>
          {t('gfx.apply')}
        </button>
      </div>
    </>
  );
}

function Control({ option: o, value, onChange, en }) {
  const t = useT();
  const label = optionName(o.name, en);
  if (!o.editable) return <span className="muted">{valueName(value, en) || '—'}</span>;
  if (o.type === 'bool')
    return (
      <button className={`switch ${value ? 'on' : ''}`} aria-label={label} onClick={() => onChange(!value)}>
        <span className="knob" />
        {value ? t('set.yes') : t('set.no')}
      </button>
    );
  const list = o.type === 'list';
  const i = list ? Math.max(0, o.values.indexOf(value)) : value;
  const digits = o.type === 'float' && o.step < 1 ? 2 : 0;
  return (
    <div className="gfx-slider">
      <input
        type="range"
        aria-label={label}
        aria-valuetext={list ? valueName(value, en) : undefined}
        min={list ? 0 : o.min}
        max={list ? o.values.length - 1 : o.max}
        step={list ? 1 : o.step || 1}
        value={i}
        onChange={(e) => onChange(list ? o.values[Number(e.target.value)] : Number(e.target.value))}
      />
      <span className="range-value">{list ? valueName(value, en) : Number(value).toLocaleString(t.locale, { maximumFractionDigits: digits })}</span>
    </div>
  );
}

function Bench({ notify }) {
  const t = useT();
  const [runs, setRuns] = useState(null);
  useEffect(() => {
    const load = () => api.bench.list().then(setRuns).catch((e) => notify(t.server(e.message), 'error'));
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);
  if (!runs) return null;
  if (!runs.length)
    return (
      <div className="empty">
        <h2>{t('bn.empty')}</h2>
        <p>{t('bn.how')}</p>
      </div>
    );
  const top = Math.max(...runs.map((r) => r.avg));
  const n = (v) => v.toLocaleString(t.locale, { maximumFractionDigits: 1 });
  return (
    <>
      <p className="muted">{t('bn.how')}</p>
      {runs.map((r) => {
        const c = r.changes;
        return (
          <div key={r.id} className="bench">
            <div className="bench-head">
              <strong className="bench-fps">
                {n(r.avg)} <small>FPS</small>
              </strong>
              {c && Math.abs(c.fps) >= 0.05 && (
                <span className={c.fps > 0 ? 'up' : 'down'}>
                  {c.fps > 0 ? '▲ +' : '▼ '}
                  {n(c.fps)}
                </span>
              )}
              <span className="muted small">
                {r.min != null && `${t('bn.min')} ${n(r.min)} · ${t('bn.max')} ${n(r.max)}`}
                {r.width ? ` · ${r.width}×${r.height}` : ''}
                {r.gameVersion ? ` · ${r.gameVersion}` : ''}
              </span>
              <div className="toolbar-spacer" />
              <span className="muted small">{formatDate(r.date, t.locale, true)}</span>
              <button className="ghost-btn small" onClick={() => api.bench.open(r.id).catch((e) => notify(t.server(e.message), 'error'))}>
                {t('saves.open')}
              </button>
            </div>
            <div className="bench-track">
              <div style={{ width: `${(r.avg / top) * 100}%` }} />
            </div>
            {c && (
              <div className="small bench-changes">
                {c.mods?.added.length > 0 && <div>{t('bn.added', { list: c.mods.added.join(', ') })}</div>}
                {c.mods?.removed.length > 0 && <div>{t('bn.removed', { list: c.mods.removed.join(', ') })}</div>}
                {c.settings.length > 0 && (
                  <div>{t('bn.settings', { list: c.settings.map((s) => `${optionName(s.name, t.lang === 'en')}: ${fmt(s.from, t)} → ${fmt(s.to, t)}`).join('; ') })}</div>
                )}
                {!c.settings.length && c.mods && !c.mods.added.length && !c.mods.removed.length && <div className="muted">{t('bn.same')}</div>}
                {!c.mods && <div className="muted">{t('bn.noMods')}</div>}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
const fmt = (v, t) => (v === null ? '—' : typeof v === 'boolean' ? t(v ? 'set.yes' : 'set.no') : valueName(v, t.lang === 'en'));
