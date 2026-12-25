import { useEffect, useMemo, useRef, useState } from 'react';
import { api, coverUrl, formatDate, formatSize, isMock } from '../api.js';
import { useT } from '../i18n.js';
import { bbcodeToHtml } from '../bbcode.js';
import { CloseIcon, PuzzleIcon } from './Icons.jsx';
import CommandsTab from './CommandsTab.jsx';
import { dependentsOf, orphansOf } from '../related.mjs';
import Overlay from './Overlay.jsx';

const galleryUrl = (mod, file) => (isMock ? file : `modhub://asset/${mod.id}/${file}`);

export default function ModDetail({ mod, onClose, notify, hasApiKey, mods = [], requirements: allReqs = {}, reqsError }) {
  const requirements = allReqs[mod.id] || [];
  const dependents = useMemo(() => dependentsOf(mod.id, mods, allReqs), [mod.id, mods, allReqs]);
  const t = useT();
  const [tab, setTab] = useState('sobre');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(mod.notes || '');
  const lightboxRef = useRef(null);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [relink, setRelink] = useState(false);
  const [enableConflicts, setEnableConflicts] = useState(null);
  const [showDesc, setShowDesc] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  useEffect(() => setNotes(mod.notes || ''), [mod.id]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (lightboxRef.current !== null) setLightbox(null);
      else onClose();
    };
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

  lightboxRef.current = lightbox;
  const cover = coverUrl(mod);
  const gallery = mod.nexus?.gallery || [];
  const upd = mod.updateInfo?.available ? mod.updateInfo : null;
  const missing = requirements.filter((r) => r.ok === false && !r.optional);
  const nx = mod.nexus;
  const showLink = !nx || nx.status !== 'ok' || relink;

  return (
    <Overlay onClose={onClose}>
      <div className="detail pop" onClick={(e) => e.stopPropagation()}>
        <button className="detail-close" onClick={onClose} title={t('detail.close')}>
          <CloseIcon width={22} height={22} />
        </button>

        <div className="detail-head">
          <div className="detail-cover">{cover ? <img src={cover} alt="" /> : <PuzzleIcon width={72} height={72} />}</div>
          <div className="detail-info">
            <h1>{nx?.name || mod.name}</h1>
            {upd && (
              <a className="update-pill" href={nx?.url ? `${nx.url}?tab=files` : undefined} target="_blank" rel="noreferrer">
                ⬆ {t('upd.available', { from: mod.installedVersion || '?', to: upd.latestVersion })}
              </a>
            )}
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
              {(mod.installedVersion || nx?.version) && (
                <>
                  <dt>{t('detail.version')}</dt>
                  <dd>{mod.installedVersion || nx.version}</dd>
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
            ['sobre', t('detail.tab.about'), missing.length ? '!' : null],
            ['comandos', t('detail.tab.commands'), (mod.commands || []).length || null],
            ['arquivos', t('detail.tab.files', { n: mod.files.length })],
            ['notas', t('detail.tab.notes')],
          ].map(([id, label, badge]) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {label}
              {badge && <span className={`tab-badge ${badge === '!' ? 'warn' : ''}`}>{badge}</span>}
            </button>
          ))}
        </nav>

        <div className="tab-body">
          {tab === 'sobre' && (
            <div className="about">
              {nx?.summary ? <p className="summary">{nx.summary}</p> : <p className="muted">{t('detail.noDescription')}</p>}

              {requirements.length > 0 && (
                <section className="reqs">
                  <h4 className="cmd-title">{t('req.title')}</h4>
                  {requirements.map((r) => (
                    <div key={r.key} className={`req ${r.ok ? 'ok' : r.external || r.optional ? 'info' : 'missing'}`}>
                      <span className="req-icon">{r.ok ? '✓' : r.external ? '↗' : r.optional ? '–' : '!'}</span>
                      <span className="req-name">{r.name}</span>
                      <span className="muted small">
                        {r.external ? t('req.external') : r.ok ? t('req.ok') : r.notes === 'args' ? t('req.args') : r.notes === 'off' ? t('req.off') : t('req.missing')}
                        {r.optional ? ` · ${t('req.optional')}` : ''}
                        {r.source === 'nexus' ? ` · ${t('req.fromNexus')}` : ''}
                      </span>
                      {!r.ok && r.url && (
                        <a className="ghost-btn small" href={r.url} target="_blank" rel="noreferrer">
                          {r.external ? t('req.open') : 'Nexus'}
                        </a>
                      )}
                    </div>
                  ))}
                  {missing.length > 0 && <p className="muted small">{t('req.never')}</p>}
                </section>
              )}
              {reqsError && nx?.status === 'ok' && <p className="muted small">{t('req.nexusFailed', { error: reqsError })}</p>}
              {dependents.length > 0 && (
                <section>
                  <h4 className="cmd-title">{t('dep.title')}</h4>
                  <p className="dep-list">
                    {dependents.map((d) => (
                      <span key={d.mod.id} className="chip">
                        {d.mod.name}
                        {d.optional ? ` (${t('req.optional')})` : ''}
                      </span>
                    ))}
                  </p>
                </section>
              )}
              {nx?.dlc?.length > 0 && <p className="muted small">{t('req.dlc', { list: nx.dlc.join(', ') })}</p>}

              {gallery.length > 0 && (
                <section>
                  <h4 className="cmd-title">{t('gallery.title')}</h4>
                  <div className="gallery">
                    {gallery.map((g, i) => (
                      <button key={g} className="gallery-item" onClick={() => setLightbox(i)}>
                        <img src={galleryUrl(mod, g)} alt="" loading="lazy" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {nx?.description && (
                <section>
                  <button className="ghost-btn small" onClick={() => setShowDesc(!showDesc)}>
                    {showDesc ? t('desc.hide') : t('desc.show')}
                  </button>
                  {showDesc && <div className="bb" dangerouslySetInnerHTML={{ __html: bbcodeToHtml(nx.description) }} />}
                </section>
              )}
            </div>
          )}
          {tab === 'comandos' && <CommandsTab mod={mod} notify={notify} />}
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

        {lightbox !== null && gallery[lightbox] && (
          <div className="lightbox" onClick={() => setLightbox(null)}>
            <img src={galleryUrl(mod, gallery[lightbox])} alt="" onClick={(e) => e.stopPropagation()} />
            {gallery.length > 1 && (
              <>
                <button className="lb-nav prev" onClick={(e) => (e.stopPropagation(), setLightbox((lightbox - 1 + gallery.length) % gallery.length))}>
                  ‹
                </button>
                <button className="lb-nav next" onClick={(e) => (e.stopPropagation(), setLightbox((lightbox + 1) % gallery.length))}>
                  ›
                </button>
              </>
            )}
          </div>
        )}

        {confirmUninstall && (
          <UninstallDialog
            mod={mod}
            mods={mods}
            requirements={allReqs}
            dependents={dependents}
            onCancel={() => setConfirmUninstall(false)}
            onConfirm={(extra) => {
              setConfirmUninstall(false);
              run(async () => {
                for (const id of extra) await api.mods.uninstall(id);
                await api.mods.uninstall(mod.id);
                onClose();
              }, extra.length ? 'dep.done' : 'detail.msg.uninstalled');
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
    </Overlay>
  );
}

/** Confirma a desinstalação e oferece levar junto os mods relacionados (nada vem marcado). */
function UninstallDialog({ mod, mods, requirements, dependents, onCancel, onConfirm }) {
  const t = useT();
  const [picked, setPicked] = useState(() => new Set());
  const flip = (ids, on) =>
    setPicked((old) => {
      const next = new Set(old);
      for (const id of ids) on ? next.add(id) : next.delete(id);
      return next;
    });
  const depIds = dependents.map((d) => d.mod.id);
  // O que fica sem uso depende do que já está marcado para sair.
  const orphans = [];
  for (let found = true; found; ) {
    const gone = [mod.id, ...depIds.filter((id) => picked.has(id)), ...orphans.filter((o) => picked.has(o.id)).map((o) => o.id)];
    const more = orphansOf(gone, mods, requirements).filter((o) => !depIds.includes(o.id) && !orphans.some((x) => x.id === o.id));
    orphans.push(...more);
    found = more.length > 0;
  }
  const extra = [...depIds, ...orphans.map((o) => o.id)].filter((id) => picked.has(id));
  const group = (title, hint, rows) => (
    <div className="rel-group">
      <div className="rel-head">
        <b>{title}</b>
        {rows.length > 1 && (
          <button className="ghost-btn small" onClick={() => flip(rows.map((r) => r.id), !rows.every((r) => picked.has(r.id)))}>
            {rows.every((r) => picked.has(r.id)) ? t('dep.none') : t('dep.all')}
          </button>
        )}
      </div>
      <p className="muted small">{hint}</p>
      <div className="rel-rows">
        {rows.map((r) => (
          <label key={r.id} className="rel-row">
            <input type="checkbox" checked={picked.has(r.id)} onChange={(e) => flip([r.id], e.target.checked)} />
            <span>{r.name}</span>
            {r.note && <span className="muted small">{r.note}</span>}
          </label>
        ))}
      </div>
    </div>
  );
  return (
    <Confirm
      title={t('detail.confirm.uninstall.title')}
      text={
        <>
          <p>{t('detail.confirm.uninstall.text')}</p>
          {dependents.length > 0 &&
            group(
              t('dep.needs', { n: dependents.length }),
              t('dep.needsHint'),
              dependents.map((d) => ({ id: d.mod.id, name: d.mod.name, note: d.optional ? t('req.optional') : d.via !== mod.name ? t('dep.via', { name: d.via }) : '' })),
            )}
          {orphans.length > 0 && group(t('dep.orphans'), t('dep.orphansHint'), orphans.map((o) => ({ id: o.id, name: o.name })))}
        </>
      }
      confirmLabel={extra.length ? t('dep.go', { n: extra.length + 1 }) : t('detail.confirm.uninstall.go')}
      danger
      onCancel={onCancel}
      onConfirm={() => onConfirm(extra)}
    />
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
    <Overlay onClose={onCancel}>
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
    </Overlay>
  );
}
