import { useEffect, useMemo, useState } from 'react';
import { api, formatDate, formatDuration, isMock } from '../api.js';
import { useT } from '../i18n.js';
import { SaveIcon } from '../components/Icons.jsx';
import Overlay from '../components/Overlay.jsx';

const shotUrl = (s) => (isMock ? window.__mockCover : `modhub://saves/${encodeURIComponent(s.folder)}/screenshot.png?v=${Date.parse(s.date)}`);
const TYPES = ['manual', 'auto', 'quick', 'pointofnoreturn', 'endgame', 'outro'];

export default function SavesPage({ notify }) {
  const t = useT();
  const [saves, setSaves] = useState(null);
  const [type, setType] = useState('all');
  const [open, setOpen] = useState(null);

  const load = () =>
    api.saves
      .list()
      .then(setSaves)
      .catch((e) => {
        setSaves([]);
        notify(t.server(e.message), 'error');
      });
  useEffect(() => {
    load();
    window.addEventListener('focus', load); // voltou do jogo: pode haver save novo
    return () => window.removeEventListener('focus', load);
  }, []);

  const types = useMemo(() => TYPES.filter((x) => saves?.some((s) => s.type === x)), [saves]);
  const list = (saves || []).filter((s) => type === 'all' || (type === 'warn' ? s.missing.length : s.type === type));
  const warnings = (saves || []).filter((s) => s.missing.length).length;

  return (
    <div className="mods-page page-enter">
      <div className="toolbar">
        <h2 className="page-title">{t('sv.title')}</h2>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">{t('sv.all')}</option>
          {types.map((x) => (
            <option key={x} value={x}>
              {t(`sv.type.${x}`)}
            </option>
          ))}
          <option value="warn">{t('sv.onlyMissing')}</option>
        </select>
        <div className="toolbar-spacer" />
        <button className="ghost-btn" onClick={() => api.saves.open('saves').catch((e) => notify(t.server(e.message), 'error'))}>
          {t('saves.open')}
        </button>
      </div>
      {warnings > 0 && (
        <div className="summary-chips">
          <button className="chip-btn warn" onClick={() => setType('warn')}>
            ! {t('sv.warnings', { n: warnings })}
          </button>
        </div>
      )}
      {saves && !saves.length && (
        <div className="empty">
          <SaveIcon width={64} height={64} />
          <h2>{t('sv.empty')}</h2>
          <p>{t('sv.emptyHint')}</p>
        </div>
      )}
      <div className="grid">
        {list.map((s, i) => (
          <button key={s.folder} className="card" style={{ animationDelay: `${Math.min(i, 20) * 25}ms` }} onClick={() => setOpen(s)}>
            <div className="card-img">
              {s.screenshot && shotUrl(s) ? <img src={shotUrl(s)} alt="" loading="lazy" /> : <SaveIcon className="card-placeholder" width={54} height={54} />}
              <span className="tag cat">{t(`sv.type.${s.type}`)}</span>
              {s.missing.length > 0 && (
                <span className="card-badges">
                  <span className="badge-pill warn" title={t('sv.missingHint')}>
                    !
                  </span>
                </span>
              )}
            </div>
            <div className="card-name">
              <span className="card-title">{s.name || (s.level ? t('sv.level', { n: s.level }) : s.folder)}</span>
              <span className="card-kinds">
                {formatDate(s.date, t.locale, true)}
                {s.playTime ? ` · ${formatDuration(s.playTime)}` : ''}
              </span>
            </div>
          </button>
        ))}
      </div>
      {open && <SaveDetail save={open} onClose={() => setOpen(null)} notify={notify} />}
    </div>
  );
}

function SaveDetail({ save: s, onClose, notify }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const facts = [
    ['sv.f.level', s.level],
    ['sv.f.cred', s.streetCred],
    ['sv.f.time', s.playTime && formatDuration(s.playTime)],
    ['sv.f.path', s.lifePath],
    ['sv.f.difficulty', s.difficulty],
    ['sv.f.quest', s.quest],
    ['sv.f.version', s.gameVersion],
    ['sv.f.date', formatDate(s.date, t.locale, true)],
    ['sv.f.folder', s.folder],
  ].filter(([, v]) => v);
  return (
    <Overlay onClose={onClose}>
      <div className="dialog wide pop" onClick={(e) => e.stopPropagation()}>
        <h2>{s.name || t(`sv.type.${s.type}`)}</h2>
        <div className="save-head">
          {s.screenshot && shotUrl(s) && <img className="save-shot" src={shotUrl(s)} alt="" />}
          <dl className="facts">
            {facts.map(([k, v]) => [<dt key={k}>{t(k)}</dt>, <dd key={`${k}v`}>{v}</dd>])}
          </dl>
        </div>
        {!s.mods ? (
          <p className="muted">{t('sv.unknown')}</p>
        ) : (
          <>
            {s.missing.length > 0 && (
              <div className="tip warn-tip">
                <b>{t('sv.missing')}</b>
                <ul>
                  {s.missing.map((m) => (
                    <li key={m.name}>
                      {m.name} <span className="muted">({t(`sv.state.${m.state}`)})</span>
                    </li>
                  ))}
                </ul>
                {t('sv.missingText')}
              </div>
            )}
            <h4 className="cmd-title">{t('sv.modsThen', { n: s.mods.length })}</h4>
            <div className="chips">
              {s.mods.map((m) => (
                <span key={m} className="chip">
                  {m}
                </span>
              ))}
            </div>
            {s.added.length > 0 && <p className="muted small">{t('sv.added', { list: s.added.join(', ') })}</p>}
          </>
        )}
        <div className="dialog-actions">
          <button className="ghost-btn" onClick={() => api.saves.show(s.folder).catch((e) => notify(t.server(e.message), 'error'))}>
            {t('saves.open')}
          </button>
          <button className="pill-btn small" onClick={onClose}>
            {t('detail.close')}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
