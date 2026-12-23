import { useEffect, useState } from 'react';
import { api, formatSize, timeAgo } from '../api.js';
import { useT } from '../i18n.js';
import { ConflictList } from '../components/ModDetail.jsx';
import { DownloadIcon } from '../components/Icons.jsx';

const FINISHED = ['concluido', 'erro', 'cancelado'];

export default function DownloadsPage({ activity, setActivity, notify, onOpenMod, gameReady, hasApiKey, setPage }) {
  const t = useT();
  const active = activity.filter((a) => !FINISHED.includes(a.status));
  const done = activity.filter((a) => FINISHED.includes(a.status));

  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      notify(t.server(e.message), 'error');
    }
  };

  return (
    <div className="downloads-page page-enter">
      <div className="toolbar">
        <h2 className="page-title">{t('dl.title')}</h2>
        <div className="toolbar-spacer" />
        <button className="ghost-btn" disabled={!done.length} onClick={() => run(async () => setActivity([...(await api.activity.clear())]))}>
          {t('dl.clear')}
        </button>
        <button className="pill-btn small" disabled={!gameReady} onClick={() => run(() => api.install.pick())}>
          {t('mods.install')}
        </button>
      </div>

      <NxmTip notify={notify} hasApiKey={hasApiKey} setPage={setPage} />

      {activity.length === 0 && (
        <div className="empty">
          <DownloadIcon width={64} height={64} />
          <h2>{t('dl.empty.title')}</h2>
          <p>{t('dl.empty.text')}</p>
        </div>
      )}

      {active.length > 0 && <h3 className="section-title">{t('dl.active')}</h3>}
      {active.map((a) => (
        <div key={a.id} className={`activity ${a.status}`}>
          <div className="activity-head">
            <strong>{a.name}</strong>
            {a.status === 'baixando' && a.total > 0 && (
              <span className="muted small">
                {formatSize(a.received, t.locale)} / {formatSize(a.total, t.locale)}
              </span>
            )}
            <span className="status">{t(`status.${a.status}`)}</span>
            {(a.status === 'baixando' || (a.status === 'na-fila' && !a.source && !a.received)) && (
              <button className="ghost-btn small" onClick={() => run(() => api.install.cancel(a.id))}>
                {t('cancel')}
              </button>
            )}
          </div>
          {['baixando', 'extraindo', 'analisando', 'instalando', 'na-fila'].includes(a.status) && (
            <div className="progress">
              <div className={`progress-fill ${a.percent ? '' : 'indeterminate'}`} style={{ width: a.percent ? `${a.percent}%` : undefined }} />
            </div>
          )}
          {a.status === 'aguardando' && a.plan && (
            <div className="activity-confirm">
              {a.plan.absorb?.count > 0 && <p className="muted small">{t('dl.absorb', { n: a.plan.absorb.count })}</p>}
              <ConflictList conflicts={a.plan.conflicts} intro={t('dl.conflictIntro', { n: a.plan.fileCount, size: formatSize(a.plan.size, t.locale) })} />
              <div className="dialog-actions">
                <button className="ghost-btn" onClick={() => run(() => api.install.cancel(a.id))}>
                  {t('cancel')}
                </button>
                <button className="pill-btn small" onClick={() => run(() => api.install.confirm(a.id))}>
                  {t('dl.installAnyway')}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {done.length > 0 && <h3 className="section-title">{t('dl.recent')}</h3>}
      {done.map((a) => (
        <div key={a.id} className={`activity ${a.status}`}>
          <div className="activity-head">
            {a.modId ? (
              <button className="link" onClick={() => onOpenMod(a.modId)}>
                {a.name}
              </button>
            ) : (
              <strong>{a.name}</strong>
            )}
            <span className="status">{t(`status.${a.status}`)}</span>
            {a.canRetry && (
              <button className="ghost-btn small" onClick={() => run(() => api.install.retry(a.id))}>
                {t('dl.retry')}
              </button>
            )}
            <span className="muted small">{timeAgo(a.finishedAt || a.startedAt, t.lang)}</span>
          </div>
          {a.message && <div className="activity-msg">{t.server(a.message)}</div>}
        </div>
      ))}
    </div>
  );
}

/** Convite para receber os downloads do site, só enquanto está desligado. */
function NxmTip({ notify, hasApiKey, setPage }) {
  const t = useT();
  const [st, setSt] = useState(null);
  useEffect(() => {
    api.nxm.status().then(setSt).catch(() => {});
  }, []);
  if (!st || (st.on && hasApiKey)) return null;
  if (!hasApiKey)
    return (
      <div className="tip nxm-tip">
        <span>{t('nxm.needKey')}</span>
        <button className="ghost-btn small" onClick={() => setPage('settings')}>
          {t('nav.settings')}
        </button>
      </div>
    );
  return (
    <div className="tip nxm-tip">
      <span>
        {t('nxm.tip')}
        {st.other && ` ${t('nxm.now', { app: st.other })}`}
      </span>
      <button
        className="pill-btn small"
        onClick={() =>
          api.nxm
            .set(true)
            .then((s) => (setSt(s), notify(t('nxm.enabled'))))
            .catch((e) => notify(t.server(e.message), 'error'))
        }
      >
        {t('nxm.enable')}
      </button>
    </div>
  );
}
