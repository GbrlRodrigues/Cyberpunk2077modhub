import { useEffect, useState } from 'react';
import { api, coverUrl, formatDate, formatSize } from '../api.js';
import { useT } from '../i18n.js';
import { CloseIcon, PuzzleIcon } from './Icons.jsx';

export default function ModDetail({ mod, onClose, notify, hasApiKey }) {
  const t = useT();
  const [tab, setTab] = useState('sobre');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(mod.notes || '');
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [relink, setRelink] = useState(false);
  const [enableConflicts, setEnableConflicts] = useState(null);

  useEffect(() => setNotes(mod.notes || ''), [mod.id]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = async (fn, okKey) => {
    setBusy(true);
    try {
      await fn();
      if (okKey) notify(t(okKey));
    } catch (e) {
      notify(t.server(e.message), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    if (mod.enabled) return run(() => api.mods.disable(mod.id), 'detail.msg.disabled');
    const conflicts = await api.mods.enableConflicts(mod.id).catch(() => []);
    if (conflicts.length) setEnableConflicts(conflicts);
    else run(() => api.mods.enable(mod.id), 'detail.msg.enabled');
  };

  const cover = coverUrl(mod);
  const nx = mod.nexus;
  const showLink = !nx || nx.status !== 'ok' || relink;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="detail pop" onClick={(e) => e.stopPropagation()}>
        <button className="detail-close" onClick={onClose} title={t('detail.close')}>
          <CloseIcon width={22} height={22} />
        </button>

        <div className="detail-head">
          <div className="detail-cover">{cover ? <img src={cover} alt="" /> : <PuzzleIcon width={72} height={72} />}</div>
          <div className="detail-info">
            <h1>{nx?.name || mod.name}</h1>
            <div className="chips">
              {nx?.category && <span className="chip strong">{nx.category}</span>}
              {mod.kinds.map((k) => (
                <span key={k} className="chip">
                  {t(`kind.${k}`)}
                </span>
              ))}
            </div>
            <dl className="facts">
              {nx?.author && (
                <>
                  <dt>{t('detail.author')}</dt>
                  <dd>{nx.author}</dd>
                </>
              )}
              {nx?.version && (
                <>
                  <dt>{t('detail.version')}</dt>
                  <dd>{nx.version}</dd>
                </>
              )}
              <dt>{t('detail.installedAt')}</dt>
              <dd>{formatDate(mod.installedAt, t.locale, true)}</dd>
              <dt>{t('detail.size')}</dt>
              <dd>{t('detail.sizeFiles', { size: formatSize(mod.size, t.locale), n: mod.files.length })}</dd>
              {mod.sourceFile && (
                <>
                  <dt>{t('detail.source')}</dt>
                  <dd className="mono">{mod.sourceFile}</dd>
                </>
              )}
            </dl>
            <div className="detail-actions">
              <button className={`switch ${mod.enabled ? 'on' : ''}`} disabled={busy} onClick={toggle}>
                <span className="knob" />
                {mod.enabled ? t('detail.on') : t('detail.off')}
              </button>
              {nx?.url && (
                <a className="ghost-btn" href={nx.url} target="_blank" rel="noreferrer">
                  {t('detail.openNexus')}
                </a>
              )}
              {nx?.status === 'ok' && hasApiKey && !relink && (
                <button className="ghost-btn" onClick={() => setRelink(true)} title={t('detail.relinkHint')}>
                  {t('detail.relink')}
                </button>
              )}
              {nx?.modId && hasApiKey && (
                <button className="ghost-btn" disabled={busy} onClick={() => run(() => api.mods.refreshNexus(mod.id), 'detail.msg.refreshed')}>
                  {t('detail.refresh')}
                </button>
              )}
              <button className="ghost-btn" onClick={() => api.mods.openFolder(mod.id)}>
                {t('detail.showFiles')}
              </button>
              {mod.source === 'importado' && mod.enabled && (
                <button className="ghost-btn" disabled={busy} onClick={() => setConfirmForget(true)} title={t('detail.forgetHint')}>
                  {t('detail.forget')}
                </button>
              )}
              <button className="danger-btn" disabled={busy} onClick={() => setConfirmUninstall(true)}>
                {t('detail.uninstall')}
              </button>
            </div>
          </div>
        </div>

        {showLink && (
          <div className="link-box">
            <div>
              <strong>{relink ? t('detail.link.relink') : nx?.status === 'falhou' ? t('detail.link.failed') : t('detail.link.none')}</strong>
              <span className="muted">{hasApiKey ? t('detail.link.hintKey') : t('detail.link.hintNoKey')}</span>
            </div>
            {hasApiKey && (
              <div className="link-row">
                <input placeholder="https://www.nexusmods.com/cyberpunk2077/mods/…" value={link} onChange={(e) => setLink(e.target.value)} />
                <button
                  className="pill-btn small"
                  disabled={!link || busy}
                  onClick={() =>
                    run(async () => {
                      await api.mods.linkNexus(mod.id, link);
                      setRelink(false);
                      setLink('');
                    }, 'detail.msg.linked')
                  }
                >
                  {t('detail.link.go')}
                </button>
              </div>
            )}
          </div>
        )}

        <nav className="tabs">
          {[
            ['sobre', t('detail.tab.about')],
            ['arquivos', t('detail.tab.files', { n: mod.files.length })],
            ['notas', t('detail.tab.notes')],
          ].map(([id, label]) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>

        <div className="tab-body">
          {tab === 'sobre' && (
            <div>
              {nx?.summary ? <p className="summary">{nx.summary}</p> : <p className="muted">{t('detail.noDescription')}</p>}
              <p className="muted small">{t('detail.nextStage')}</p>
            </div>
          )}
          {tab === 'arquivos' && (
            <ul className="file-list mono">
              {mod.files.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          {tab === 'notas' && (
            <div className="notes">
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('detail.notesPlaceholder')} />
              <button className="pill-btn small" disabled={notes === (mod.notes || '')} onClick={() => run(() => api.mods.update(mod.id, { notes }), 'detail.msg.notesSaved')}>
                {t('detail.save')}
              </button>
            </div>
          )}
        </div>

        {confirmUninstall && (
          <Confirm
            title={t('detail.confirm.uninstall.title')}
            text={t('detail.confirm.uninstall.text')}
            confirmLabel={t('detail.confirm.uninstall.go')}
            danger
            onCancel={() => setConfirmUninstall(false)}
            onConfirm={() => {
              setConfirmUninstall(false);
              run(async () => {
                await api.mods.uninstall(mod.id);
                onClose();
              }, 'detail.msg.uninstalled');
            }}
          />
        )}
        {confirmForget && (
          <Confirm
            title={t('detail.confirm.forget.title')}
            text={t('detail.confirm.forget.text')}
            confirmLabel={t('detail.confirm.forget.go')}
            onCancel={() => setConfirmForget(false)}
            onConfirm={() => {
              setConfirmForget(false);
              run(async () => {
                await api.mods.forget(mod.id);
                onClose();
              }, 'detail.msg.forgotten');
            }}
          />
        )}
        {enableConflicts && (
          <Confirm
            title={t('detail.confirm.enable.title')}
            text={<ConflictList conflicts={enableConflicts} intro={t('detail.confirm.enable.intro')} />}
            confirmLabel={t('detail.confirm.enable.go')}
            onCancel={() => setEnableConflicts(null)}
            onConfirm={() => {
              setEnableConflicts(null);
              run(() => api.mods.enable(mod.id), 'detail.msg.enabled');
            }}
          />
        )}
      </div>
    </div>
  );
}

export function ConflictList({ conflicts, intro }) {
  const t = useT();
  return (
    <div className="conflicts">
      <p>{intro}</p>
      {conflicts.map((c) => (
        <details key={c.owner}>
          <summary>
            <b>{c.owner === '_base' ? t('conflict.base') : c.name}</b> — {t('conflict.files', { n: c.files.length })}
          </summary>
          <ul className="mono small">
            {c.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </details>
      ))}
      <p className="muted small">{t('conflict.safe')}</p>
    </div>
  );
}

export function Confirm({ title, text, confirmLabel, danger, onCancel, onConfirm }) {
  const t = useT();
  return (
    <div className="overlay inner" onClick={onCancel}>
      <div className="dialog small pop" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <div className="dialog-text">{text}</div>
        <div className="dialog-actions">
          <button className="ghost-btn" onClick={onCancel}>
            {t('cancel')}
          </button>
          <button className={danger ? 'danger-btn solid' : 'pill-btn small'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
