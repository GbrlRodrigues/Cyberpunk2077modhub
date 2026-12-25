import { useEffect, useMemo, useState } from 'react';
import { api, formatSize } from '../api.js';
import { useT } from '../i18n.js';
import { Confirm } from '../components/ModDetail.jsx';
import { StackIcon } from '../components/Icons.jsx';
import Overlay from '../components/Overlay.jsx';

const coverOf = (c) => (c.cover ? (c.cover.startsWith('data:') ? c.cover : `modhub://collections/${c.cover}`) : null);
const BUSY = ['baixando', 'na-fila', 'instalando'];

export default function CollectionsPage({ list, reload, focus, clearFocus, notify, gameReady, hasApiKey, setPage, onOpenMod }) {
  const t = useT();
  const [openSlug, setOpenSlug] = useState(null);
  const [link, setLink] = useState('');
  const [adding, setAdding] = useState(false);
  const fail = (e) => notify(t.server(e.message), 'error');

  useEffect(() => {
    if (!focus) return;
    setOpenSlug(focus);
    clearFocus();
  }, [focus]);

  // Revisão nova: consulta o Nexus no máximo a cada 12 horas.
  useEffect(() => {
    if (!hasApiKey) return;
    (async () => {
      for (const c of list) if (c.status !== 'nova' && !c.running) await api.collections.check(c.slug, false).catch(() => {});
      reload();
    })();
  }, []);

  if (!gameReady) return <div className="empty">{t('app.needGameDir')}</div>;
  if (!hasApiKey)
    return (
      <div className="empty">
        <StackIcon width={64} height={64} />
        <h2>{t('col.title')}</h2>
        <p>{t('col.needKey')}</p>
        <button className="pill-btn small" onClick={() => setPage('settings')}>
          {t('nav.settings')}
        </button>
      </div>
    );

  const add = async (url) => {
    setAdding(true);
    try {
      const c = await api.collections.add(url);
      setLink('');
      await reload();
      setOpenSlug(c.slug);
    } catch (e) {
      fail(e);
    } finally {
      setAdding(false);
    }
  };

  const open = list.find((c) => c.slug === openSlug);
  if (open) return <Detail key={open.slug} c={open} back={() => setOpenSlug(null)} reload={reload} notify={notify} fail={fail} add={add} adding={adding} onOpenMod={onOpenMod} setPage={setPage} />;

  return (
    <div className="page-enter col-page">
      <div className="toolbar">
        <h2 className="page-title">{t('col.title')}</h2>
      </div>
      <form
        className="path-row col-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) add(link.trim());
        }}
      >
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.nexusmods.com/games/cyberpunk2077/collections/…" aria-label={t('col.paste')} />
        <button className="pill-btn small" disabled={adding || !link.trim()}>
          {adding ? t('col.loading') : t('col.add')}
        </button>
      </form>
      <p className="muted small">{t('col.addHint')}</p>

      {!list.length && (
        <div className="empty">
          <StackIcon width={64} height={64} />
          <h2>{t('col.empty')}</h2>
        </div>
      )}
      <div className="col-list">
        {list.map((c) => (
          <button key={c.slug} className="col-card" onClick={() => setOpenSlug(c.slug)}>
            <Cover c={c} />
            <div className="col-card-text">
              <strong>{c.name}</strong>
              <span className="muted small">{t('col.by', { author: c.author })}</span>
              <span className="small">{statusText(t, c)}</span>
              {c.running && <Bar c={c} />}
            </div>
            {c.latest > c.revision && <span className="badge-pill upd" title={t('col.newRevision', { n: c.latest })}>⬆</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function Cover({ c }) {
  const src = coverOf(c);
  return <div className="col-cover">{src ? <img src={src} alt="" /> : <StackIcon width={40} height={40} />}</div>;
}

const Bar = ({ c }) => (
  <div className="progress">
    <div className="progress-fill" style={{ width: `${c.total ? (c.done / c.total) * 100 : 0}%` }} />
  </div>
);

function statusText(t, c) {
  if (c.running) return t('col.st.running', { done: c.done, total: c.total });
  if (c.status === 'pausada') return t('col.st.paused', { done: c.done, total: c.total });
  if (c.status === 'nova') return c.done ? t('col.st.paused', { done: c.done, total: c.total }) : t('col.st.new', { total: c.total });
  if (c.canEnable) return t(c.canDisable ? 'col.st.part' : 'col.st.off');
  return t('col.st.ready', { done: c.done, total: c.total });
}

function Detail({ c, back, reload, notify, fail, add, adding, onOpenMod, setPage }) {
  const t = useT();
  const [working, setWorking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const run = async (fn) => {
    setWorking(true);
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      await reload().catch(() => {});
      setWorking(false);
    }
  };

  const manual = c.mods.filter((m) => m.kind === 'externo' && m.selected && m.state !== 'ok');
  const optional = c.mods.filter((m) => m.optional && m.kind !== 'externo');
  const required = c.mods.filter((m) => !m.optional && m.kind !== 'externo');
  const extras = c.mods.filter((m) => m.kind === 'externo' && !manual.includes(m));
  const waiting = c.waiting && c.mods.find((m) => m.key === c.waiting);
  const todo = c.mods.filter((m) => m.selected && m.kind !== 'externo' && m.state !== 'ok').length;
  const installed = c.mods.some((m) => m.state === 'ok');
  const allOptional = optional.every((m) => m.selected);

  return (
    <div className="page-enter col-page">
      <button className="link" onClick={back}>
        ← {t('col.back')}
      </button>
      <div className="col-head">
        <Cover c={c} />
        <div className="col-head-text">
          <h2 className="page-title">{c.name}</h2>
          <span className="muted small">
            {t('col.by', { author: c.author })} · {t('col.revision', { n: c.revision })} · {t('col.mods', { n: c.total })}
            {c.size > 0 && ` · ${formatSize(c.size, t.locale)}`} ·{' '}
            <a href={c.url} target="_blank" rel="noreferrer">
              Nexus
            </a>
          </span>
          {c.summary && <p>{c.summary}</p>}
          <div className="col-actions">
            {c.running ? (
              <button className="ghost-btn" disabled={working} onClick={() => run(() => api.collections.pause(c.slug))}>
                {t('col.pause')}
              </button>
            ) : (
              <>
                {todo > 0 && (
                  <button className="pill-btn small" disabled={working || adding} onClick={() => run(() => api.collections.start(c.slug))}>
                    {t(!installed ? 'col.install' : c.failed && c.status === 'pronta' ? 'col.retry' : 'col.continue', { n: todo })}
                  </button>
                )}
                {c.canEnable && (
                  <button className="ghost-btn" disabled={working} onClick={() => run(() => api.collections.toggle(c.slug, true))}>
                    {t(c.canDisable ? 'col.onAll' : 'col.on')}
                  </button>
                )}
                {c.canDisable && (
                  <button className="ghost-btn" disabled={working} onClick={() => run(() => api.collections.toggle(c.slug, false))}>
                    {t('col.off')}
                  </button>
                )}
                <button className="ghost-btn" disabled={working} onClick={() => setRemoving(true)}>
                  {t('col.remove')}
                </button>
              </>
            )}
          </div>
          {(c.running || working) && <span className="small">{c.running ? statusText(t, c) : t('col.working')}</span>}
          {!c.running && !working && !c.canDisable && c.keptOn > 0 && <span className="muted small">{t('col.keptOn', { n: c.keptOn })}</span>}
          {c.running && <Bar c={c} />}
        </div>
      </div>

      {c.error && <div className="tip col-warn">{t.server(c.error)}</div>}
      {c.latest > c.revision && !c.running && (
        <div className="tip nxm-tip">
          <span>{t('col.newRevision', { n: c.latest })}</span>
          <button className="pill-btn small" disabled={adding || working} onClick={() => add(c.url)}>
            {adding ? t('col.loading') : t('col.update')}
          </button>
        </div>
      )}
      {waiting && (
        <div className="tip col-free">
          <div>
            <strong>{t('col.free.title', { name: waiting.name })}</strong>
            <p className="small">{t('col.free.text')}</p>
          </div>
          <button className="ghost-btn small" onClick={() => api.collections.free(c.slug, 'skip').catch(fail)}>
            {t('col.free.skip')}
          </button>
          <button className="pill-btn small" onClick={() => api.collections.free(c.slug, 'open').catch(fail)}>
            {t('col.free.open')}
          </button>
        </div>
      )}
      {c.instructions && (
        <details className="col-instructions" open={!installed}>
          <summary>{t('col.instructions')}</summary>
          <p>{c.instructions}</p>
        </details>
      )}

      {manual.length > 0 && (
        <>
          <h3 className="section-title">{t('col.manual')}</h3>
          <p className="muted small">{t('col.manualHint')}</p>
          <div className="col-mods">
            {manual.map((m) => (
              <div key={m.key} className={`col-mod ${m.state}`}>
                <div className="col-mod-name">
                  <span>
                    {m.name}
                    {m.optional && <em className="muted small"> · {t('col.optionalTag')}</em>}
                  </span>
                  {m.instructions && <small className="muted">{m.instructions}</small>}
                  {m.message && <small className="col-msg">{t.server(m.message)}</small>}
                </div>
                {m.url && (
                  <a className="ghost-btn small" href={m.url} target="_blank" rel="noreferrer">
                    {t('col.openSite')}
                  </a>
                )}
                <button className="ghost-btn small" disabled={working || BUSY.includes(m.state)} onClick={() => run(() => api.collections.external(c.slug, m.key))}>
                  {t('col.pickFile')}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {optional.length > 0 && (
        <>
          <div className="col-section">
            <h3 className="section-title">{t('col.optional')}</h3>
            {!c.running && optional.some((m) => m.state !== 'ok') && (
              <button className="link" onClick={() => run(() => api.collections.select(c.slug, optional.map((m) => m.key), !allOptional))}>
                {t(allOptional ? 'col.none' : 'col.all')}
              </button>
            )}
          </div>
          <ModList mods={optional} c={c} t={t} onOpenMod={onOpenMod} pick={(m) => run(() => api.collections.select(c.slug, [m.key], !m.selected))} />
        </>
      )}

      <h3 className="section-title">{t('col.required')}</h3>
      <ModList mods={[...required, ...extras]} c={c} t={t} onOpenMod={onOpenMod} />

      {removing && <Remove c={c} close={() => setRemoving(false)} go={(uninstall) => (setRemoving(false), run(async () => (await api.collections.remove(c.slug, { uninstall }), back(), notify(t('col.removed')))))} />}
    </div>
  );
}

function ModList({ mods, c, t, onOpenMod, pick }) {
  const [onlyIssues, setOnlyIssues] = useState(false);
  const issues = useMemo(() => mods.filter((m) => m.state === 'erro' || (m.message && !m.had)), [mods]);
  const shown = onlyIssues && issues.length ? issues : mods;
  return (
    <>
      {issues.length > 0 && mods.length > 12 && (
        <button className="link small" onClick={() => setOnlyIssues(!onlyIssues)}>
          {t(onlyIssues ? 'col.showAll' : 'col.showIssues', { n: issues.length })}
        </button>
      )}
      <div className="col-mods">
        {shown.map((m) => (
          <div key={m.key} className={`col-mod ${m.state} ${m.selected ? '' : 'skipped'}`}>
            {pick && <input type="checkbox" checked={m.selected} disabled={c.running || m.state === 'ok'} onChange={() => pick(m)} aria-label={m.name} />}
            <div className="col-mod-name">
              {m.state === 'ok' ? (
                <button className="link" onClick={() => onOpenMod(m.installed)}>
                  {m.name}
                </button>
              ) : (
                <span>{m.name}</span>
              )}
              {m.message && <small className="col-msg">{t.server(m.message)}</small>}
              {m.state === 'baixando' && (
                <div className="progress">
                  <div className="progress-fill" style={{ width: `${m.percent || 0}%` }} />
                </div>
              )}
            </div>
            <span className="muted small">{m.version}</span>
            <span className="status">{m.selected || m.state === 'ok' ? (m.state === 'ok' && m.enabled === false ? t('col.m.off') : t(`col.m.${m.state}`)) : t('col.m.skipped')}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function Remove({ c, close, go }) {
  const t = useT();
  if (!c.mods.some((m) => m.state === 'ok')) return <Confirm title={t('col.removeTitle', { name: c.name })} text={t('col.removeEmpty')} confirmLabel={t('col.remove')} onCancel={close} onConfirm={() => go(false)} />;
  return (
    <Overlay onClose={close}>
      <div className="dialog pop" onClick={(e) => e.stopPropagation()}>
        <h2>{t('col.removeTitle', { name: c.name })}</h2>
        <p className="dialog-text">{t('col.removeText')}</p>
        <div className="dialog-actions">
          <button className="ghost-btn" onClick={close}>
            {t('cancel')}
          </button>
          <button className="ghost-btn" onClick={() => go(false)}>
            {t('col.removeKeep')}
          </button>
          <button className="danger-btn solid" onClick={() => go(true)}>
            {t('col.removeAll')}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
