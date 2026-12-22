import { useEffect, useState } from 'react';
import { api, formatDate, formatSize } from '../api.js';
import { useT } from '../i18n.js';

export default function ToolsPage({ settings, setSettings, notify, mods, onOpenMod }) {
  const t = useT();
  const [overlay, setOverlay] = useState(null);
  const [saves, setSaves] = useState(null);
  const [backingUp, setBackingUp] = useState(false);
  const [diag, setDiag] = useState(null);
  const [diagBusy, setDiagBusy] = useState(false);

  const err = (e) => notify(t.server(e.message), 'error');
  const loadOverlay = () => api.overlay.status().then(setOverlay).catch(() => {});
  const loadSaves = () => api.saves.info().then(setSaves).catch(() => {});

  useEffect(() => {
    loadOverlay();
    loadSaves();
    if (settings.crashNotice) runDiag();
  }, [settings.gameDir]);

  const runDiag = async () => {
    setDiagBusy(true);
    try {
      setDiag(await api.diag.run());
    } catch (e) {
      err(e);
    } finally {
      setDiagBusy(false);
    }
  };

  const backup = async () => {
    setBackingUp(true);
    try {
      const meta = await api.saves.backup();
      notify(t('saves.done', { n: meta.files, size: formatSize(meta.size, t.locale) }));
      loadSaves();
    } catch (e) {
      err(e);
    } finally {
      setBackingUp(false);
    }
  };

  const cmdCount = mods.filter((m) => m.enabled).reduce((n, m) => n + (m.commands || []).length, 0);

  return (
    <div className="settings-page page-enter">
      <h2 className="page-title">{t('tools.title')}</h2>

      {/* ---------- Overlay ---------- */}
      <section className="settings-section">
        <h3>{t('ov.title')}</h3>
        <p className="muted">{t('ov.text')}</p>
        {overlay && !overlay.cet && <div className="tip warn-tip">{t('ov.noCet')}</div>}
        <div className="field">
          <div className="field-label">
            <span>{t('ov.enabled')}</span>
            <small className="muted">{t('ov.count', { n: cmdCount })}</small>
          </div>
          <div className="path-row">
            <button
              className={`switch ${settings.overlay ? 'on' : ''}`}
              onClick={async () => {
                try {
                  setSettings(await api.overlay.set(!settings.overlay));
                  setTimeout(loadOverlay, 600);
                } catch (e) {
                  err(e);
                }
              }}
            >
              <span className="knob" />
              {settings.overlay ? t('set.yes') : t('set.no')}
            </button>
          </div>
        </div>
        <div className="field">
          <div className="field-label">
            <span>{t('ov.how')}</span>
          </div>
          <ol className="how">
            <li>{t('ov.step1')}</li>
            <li>{t('ov.step2')}</li>
            <li>{t('ov.step3')}</li>
          </ol>
        </div>
      </section>

      {/* ---------- Backup dos saves ---------- */}
      <section className="settings-section">
        <h3>{t('saves.title')}</h3>
        <p className="muted">{t('saves.text')}</p>
        {saves && (
          <>
            <div className="field">
              <div className="field-label">
                <span>{t('saves.backupDir')}</span>
                <small className="muted">{t('saves.backupDir.hint')}</small>
              </div>
              <div className="path-row">
                <span className="path">{saves.backupDir}</span>
                <button className="ghost-btn" disabled={!saves.backup} onClick={() => api.saves.open('backup').catch(err)}>
                  {t('saves.open')}
                </button>
                <button
                  className="ghost-btn"
                  onClick={async () => {
                    try {
                      const s = await api.saves.pickDir('backup');
                      if (s) setSettings(s);
                      loadSaves();
                    } catch (e) {
                      err(e);
                    }
                  }}
                >
                  {t('set.choose')}
                </button>
              </div>
            </div>
            <div className="field">
              <div className="field-label">
                <span>{t('saves.last')}</span>
              </div>
              <div className="path-row">
                <span className={saves.backup ? '' : 'muted'}>
                  {saves.backup
                    ? t('saves.lastInfo', { date: formatDate(saves.backup.date, t.locale, true), n: saves.backup.files, size: formatSize(saves.backup.size, t.locale) })
                    : t('saves.none')}
                </span>
                <div className="toolbar-spacer" />
                <button className="pill-btn small" disabled={backingUp || !saves.savesExists} onClick={backup}>
                  {backingUp ? t('saves.working') : t('saves.now')}
                </button>
              </div>
            </div>
            <div className="field">
              <div className="field-label">
                <span>{t('saves.auto')}</span>
                <small className="muted">{t('saves.auto.hint')}</small>
              </div>
              <div className="path-row">
                <button
                  className={`switch ${settings.autoBackup ? 'on' : ''}`}
                  onClick={async () => {
                    try {
                      setSettings(await api.settings.set({ autoBackup: !settings.autoBackup }));
                    } catch (e) {
                      err(e);
                    }
                  }}
                >
                  <span className="knob" />
                  {settings.autoBackup ? t('set.yes') : t('set.no')}
                </button>
              </div>
            </div>
            <div className="field">
              <div className="field-label">
                <span>{t('saves.savesDir')}</span>
              </div>
              <div className="path-row">
                <span className={`path ${saves.savesExists ? '' : 'empty'}`}>{saves.savesDir}</span>
                <button className="ghost-btn" disabled={!saves.savesExists} onClick={() => api.saves.open('saves').catch(err)}>
                  {t('saves.open')}
                </button>
                <button
                  className="ghost-btn"
                  onClick={async () => {
                    try {
                      const s = await api.saves.pickDir('saves');
                      if (s) setSettings(s);
                      loadSaves();
                    } catch (e) {
                      err(e);
                    }
                  }}
                >
                  {t('set.choose')}
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* ---------- Diagnóstico ---------- */}
      <section className="settings-section">
        <h3>{t('diag.title')}</h3>
        <p className="muted">{t('diag.text')}</p>
        <div className="path-row">
          <button className="pill-btn small" disabled={diagBusy || !settings.gameDir} onClick={runDiag}>
            {diagBusy ? t('diag.running') : t('diag.run')}
          </button>
          {diag?.since && <span className="muted small">{t('diag.since', { date: formatDate(diag.since, t.locale, true) })}</span>}
        </div>

        {diag && (
          <div className="diag">
            {diag.crash ? (
              <div className="diag-card bad">
                <strong>{t('diag.crash', { date: formatDate(diag.crash.date, t.locale, true) })}</strong>
                <button className="ghost-btn small" onClick={() => api.diag.open(diag.crash.path).catch(err)}>
                  {t('diag.openReport')}
                </button>
              </div>
            ) : (
              <div className="diag-card good">{t('diag.noCrash')}</div>
            )}

            {diag.recentMods.length > 0 && (
              <div className="diag-card">
                <strong>{t('diag.recent')}</strong>
                <div className="diag-mods">
                  {diag.recentMods.map((m) => (
                    <button key={m.id} className="chip-btn" onClick={() => onOpenMod(m.id)}>
                      {m.name} · {formatDate(m.installedAt, t.locale, true)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {diag.totalErrors === 0 && <div className="diag-card good">{t('diag.noErrors')}</div>}
            {diag.sources
              .filter((s) => s.errors.length)
              .map((s) => (
                <div key={s.file} className="diag-card">
                  <div className="diag-head">
                    <span className="chip strong">{s.source}</span>
                    <span className="mono small">{s.file}</span>
                    <span className="muted small">{t('diag.counts', { e: s.errors.length, w: s.warnings })}</span>
                    <div className="toolbar-spacer" />
                    <button className="ghost-btn small" onClick={() => api.diag.open(s.file).catch(err)}>
                      {t('diag.openLog')}
                    </button>
                  </div>
                  <ul className="diag-lines">
                    {s.errors.map((e, i) => (
                      <li key={i}>
                        {e.mod && (
                          <button className="chip-btn small" onClick={() => onOpenMod(e.mod.id)}>
                            {e.mod.name}
                          </button>
                        )}
                        <span className="mono">{e.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* ---------- Versão do jogo ---------- */}
      <section className="settings-section">
        <h3>{t('game.title')}</h3>
        <div className="path-row">
          <span>{settings.gameVersion?.version ? t('game.version', { v: settings.gameVersion.version }) : t('game.unknown')}</span>
        </div>
        <p className="muted small">{t('game.text')}</p>
      </section>
    </div>
  );
}
