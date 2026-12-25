import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useT } from '../i18n.js';
import { compose, crop, loadOriginal, partRect, texUrl, toPng } from '../texRender.js';
import { Confirm } from '../components/ModDetail.jsx';
import Overlay from '../components/Overlay.jsx';

const pretty = (s) => s.replace(/_+/g, ' ').replace(/ ?atlas ?/i, ' ').trim() || s;
const dims = (r) => `${r.width ?? r.w} × ${r.height ?? r.h}`;

export default function TexturesPage({ notify, dropRef, gameReady, setPage }) {
  const t = useT();
  const [status, setStatus] = useState(null); // { ready, projects }
  const [progress, setProgress] = useState(null);
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const fail = useCallback((e) => notify(t.server(e.message), 'error'), [notify, t]);

  useEffect(() => api.tex.onProgress(setProgress), []);
  const load = useCallback(async () => {
    setError('');
    setProgress(null);
    try {
      const s = await api.tex.status();
      setStatus(s);
      if (s.ready && gameReady) setItems(await api.tex.index());
    } catch (e) {
      setError(t.server(e.message));
    }
  }, [gameReady]);
  useEffect(() => {
    load();
  }, [load]);

  if (!gameReady) return <div className="empty">{t('app.needGameDir')}</div>;
  if (error)
    return (
      <div className="empty">
        <p>{error}</p>
        <button className="ghost-btn" onClick={load}>
          {t('tex.retry')}
        </button>
      </div>
    );
  if (!status) return null;
  if (!status.ready)
    return (
      <div className="tex-intro page-enter">
        <h2 className="page-title">{t('tex.title')}</h2>
        <p>{t('tex.intro')}</p>
        <p className="muted small">{t('tex.introTools')}</p>
        {progress ? (
          <Progress value={progress.percent} label={t(progress.step === 'extract' ? 'tex.step.extract' : 'tex.step.download')} />
        ) : (
          <button
            className="pill-btn"
            onClick={() => {
              setProgress({ step: 'download', percent: 0 });
              api.tex
                .install()
                .then(load)
                .catch((e) => (setProgress(null), fail(e)));
            }}
          >
            {t('tex.prepare')}
          </button>
        )}
      </div>
    );
  if (!items)
    return (
      <div className="tex-intro page-enter">
        <h2 className="page-title">{t('tex.title')}</h2>
        <Progress value={progress?.percent || 0} label={t('tex.step.index')} />
      </div>
    );
  return <Editor items={items} first={status.projects[0]?.id} notify={notify} fail={fail} dropRef={dropRef} setPage={setPage} />;
}

function Progress({ value, label }) {
  return (
    <div className="tex-progress">
      <div className="small">
        {label} {value}%
      </div>
      <div className="progress">
        <div className="progress-fill" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function Editor({ items, first, notify, fail, dropRef, setPage }) {
  const t = useT();
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [itemId, setItemId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [part, setPart] = useState(null);
  const [original, setOriginal] = useState(false);
  const [busy, setBusy] = useState(null); // texto do que está acontecendo
  const [percent, setPercent] = useState(0);
  const [built, setBuilt] = useState(false);
  const [asking, setAsking] = useState(false);

  const refreshProjects = () => api.tex.status().then((s) => setProjects(s.projects));
  useEffect(() => {
    refreshProjects().catch(() => {});
    if (first) api.tex.project(first).then(setProject).catch(() => {});
    return api.tex.onProgress((p) => setPercent(p.percent));
  }, []);

  useEffect(() => {
    if (!itemId) return;
    let alive = true;
    setDetail(null);
    setPart(null);
    setOriginal(false);
    api.tex
      .open(itemId)
      .then((d) => alive && setDetail(d))
      .catch((e) => alive && (setItemId(null), fail(e)));
    return () => (alive = false);
  }, [itemId]);

  const edits = project?.edits || [];
  const withUrls = useCallback((p, id) => (p?.edits || []).filter((e) => e.item === id).map((e) => ({ ...e, url: texUrl(`projects/${p.id}/img/${e.file}`) })), []);
  const mine = useMemo(() => withUrls(project, itemId), [project, itemId]);
  const current = mine.find((e) => e.part === part);

  const run = async (label, fn) => {
    setBusy(label);
    try {
      return await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const ensureProject = async () => {
    if (project) return project;
    const names = projects.map((p) => p.name.toLowerCase());
    let name = t('tex.newName');
    for (let i = 2; names.includes(name.toLowerCase()); i++) name = `${t('tex.newName')} ${i}`;
    return api.tex.create(name);
  };
  const replace = (source) =>
    run(t('tex.busy.image'), async () => {
      const src = source || (await api.tex.pick());
      if (!src) return;
      const p = await ensureProject();
      setProject(await api.tex.edit(p.id, { item: itemId, part, source: src }));
      setOriginal(false);
      refreshProjects();
    });
  const setFit = (fit) => run(null, async () => setProject(await api.tex.edit(project.id, { item: itemId, part, fit })));
  const undo = (item, p) => run(null, async () => setProject(await api.tex.unedit(project.id, { item, part: p })));

  // Soltar uma imagem na janela troca a textura (ou o recorte) selecionada.
  useEffect(() => {
    dropRef.current = detail ? (paths) => replace(paths[0]) : () => notify(t('tex.pickFirst'), 'warn');
    return () => (dropRef.current = null);
  });

  const exportPng = () =>
    run(t('tex.busy.export'), async () => {
      const tex = detail.textures[0];
      let canvas = original || !mine.length ? await loadOriginal(tex) : await compose(detail, tex, mine);
      const rect = part && detail.parts.find((p) => p.name === part)?.rects[tex.path];
      if (rect) canvas = crop(canvas, partRect(rect, tex.width, tex.height));
      const saved = await api.tex.exportPng(part ? `${detail.name}_${part}` : detail.name, await toPng(canvas));
      if (saved) notify(t('tex.exported'));
    });

  const build = () =>
    run(t('tex.busy.build'), async () => {
      setPercent(0);
      const renders = [];
      for (const id of new Set(edits.map((e) => e.item))) {
        const d = id === itemId && detail ? detail : await api.tex.open(id);
        for (const tex of d.textures) renders.push({ path: tex.path, data: await toPng(await compose(d, tex, withUrls(project, id))) });
      }
      await api.tex.build(project.id, renders);
      setBuilt(true);
    });

  const openProject = async (id) => {
    if (id === '+') {
      setProject(null);
      return;
    }
    run(null, async () => setProject(await api.tex.project(id)));
  };

  const main = detail?.textures[0];
  const target = part && detail ? detail.parts.find((p) => p.name === part) : null;
  const sizes = detail?.textures
    .map((x) => (target ? target.rects[x.path] && partRect(target.rects[x.path], x.width, x.height) : x))
    .filter(Boolean);

  return (
    <div className="tex-page">
      <Tree items={items} edits={edits} itemId={itemId} setItemId={setItemId} detail={detail} part={part} setPart={setPart} />

      <section className="tex-main">
        <div className="tex-head">
          {detail ? (
            <>
              <div className="tex-name">
                <strong>{part || pretty(detail.name)}</strong>
                <span className="muted small">
                  {sizes?.length ? t('tex.size', { size: dims(sizes[0]) }) : ''}
                  {sizes?.length > 1 && ` · ${t('tex.auto', { list: sizes.slice(1).map(dims).join(', ') })}`}
                </span>
              </div>
              <div className="toolbar-spacer" />
              {mine.length > 0 && (
                <button className={`ghost-btn small ${original ? 'on' : ''}`} onClick={() => setOriginal(!original)}>
                  {t(original ? 'tex.showMine' : 'tex.showOriginal')}
                </button>
              )}
              <button className="ghost-btn small" disabled={!!busy} onClick={exportPng}>
                {t('tex.export')}
              </button>
              <button className="pill-btn small" disabled={!!busy} onClick={() => replace()}>
                {t(current ? 'tex.replaceAgain' : 'tex.replace')}
              </button>
            </>
          ) : (
            <span className="muted">{itemId ? t('tex.opening') : t('tex.pickHint')}</span>
          )}
        </div>

        <Viewer key={itemId} detail={detail} edits={original ? NONE : mine} part={part} setPart={setPart} onError={fail} />

        {current && (
          <div className="tex-fit">
            <span className="muted small">{t('tex.fit')}</span>
            <div className="segmented">
              {['cover', 'contain', 'stretch'].map((f) => (
                <button key={f} className={current.fit === f ? 'active' : ''} title={t(`tex.fit.${f}.hint`)} onClick={() => setFit(f)}>
                  {t(`tex.fit.${f}`)}
                </button>
              ))}
            </div>
            <div className="toolbar-spacer" />
            <button className="ghost-btn small" onClick={() => undo(itemId, part)}>
              {t('tex.undo')}
            </button>
          </div>
        )}

        <div className="tex-project">
          <select value={project?.id || '+'} onChange={(e) => openProject(e.target.value)} title={t('tex.project')}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === project?.id ? project.name : p.name}
              </option>
            ))}
            {project && !projects.some((p) => p.id === project.id) && <option value={project.id}>{project.name}</option>}
            <option value="+">{t('tex.newProject')}</option>
          </select>
          {project && (
            <input
              key={project.id}
              defaultValue={project.name}
              maxLength={60}
              title={t('tex.name')}
              onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (!name || name === project.name) return (e.target.value = project.name);
                const el = e.target;
                api.tex
                  .rename(project.id, name)
                  .then((p) => (setProject(p), refreshProjects()))
                  .catch((err) => ((el.value = project.name), fail(err)));
              }}
            />
          )}
          {project && (
            <button className="ghost-btn small" onClick={() => setAsking(true)}>
              {t('tex.delete')}
            </button>
          )}
          <span className="muted small tex-count">{busy ? `${busy} ${busy === t('tex.busy.build') ? `${percent}%` : ''}` : edits.length ? t(edits.length === 1 ? 'tex.count1' : 'tex.count', { n: edits.length }) : t('tex.none')}</span>
          <div className="toolbar-spacer" />
          <button className="pill-btn" disabled={!edits.length || !!busy} onClick={build}>
            {t('tex.build')}
          </button>
        </div>
      </section>

      {built && (
        <Overlay onClose={() => setBuilt(false)}>
          <div className="dialog pop" onClick={(e) => e.stopPropagation()}>
            <h2>{t('tex.built', { name: project.name })}</h2>
            <p className="dialog-text">{t('tex.builtText')}</p>
            <div className="dialog-actions">
              <button className="ghost-btn" onClick={() => setBuilt(false)}>
                {t('tex.later')}
              </button>
              <button className="ghost-btn" onClick={() => api.tex.saveZip(project.id).then((p) => p && setBuilt(false)).catch(fail)}>
                {t('tex.saveZip')}
              </button>
              <button
                className="pill-btn"
                onClick={() =>
                  api.tex
                    .installMod(project.id)
                    .then(() => (setBuilt(false), setPage('downloads')))
                    .catch(fail)
                }
              >
                {t('tex.installMod')}
              </button>
            </div>
          </div>
        </Overlay>
      )}
      {asking && (
        <Confirm
          title={t('tex.deleteTitle', { name: project.name })}
          text={t('tex.deleteText')}
          confirmLabel={t('tex.delete')}
          danger
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            run(null, async () => {
              setProjects(await api.tex.remove(project.id));
              setProject(null);
            });
          }}
        />
      )}
    </div>
  );
}
const NONE = [];

/** Categorias → marca/lugar → textura → recortes. */
function Tree({ items, edits, itemId, setItemId, detail, part, setPart }) {
  const t = useT();
  const [open, setOpen] = useState({ contacts: true });
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const changed = useMemo(() => new Set(edits.map((e) => e.item)), [edits]);

  const cats = useMemo(() => {
    const out = new Map();
    for (const it of items) {
      if (q && !`${it.group} ${it.name}`.replace(/_/g, ' ').toLowerCase().includes(q.replace(/_/g, ' '))) continue;
      if (!out.has(it.cat)) out.set(it.cat, new Map());
      const groups = out.get(it.cat);
      if (!groups.has(it.group)) groups.set(it.group, []);
      groups.get(it.group).push(it);
    }
    return [...out];
  }, [items, q]);

  const isOpen = (k) => !!q || !!open[k];
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));

  const Leaf = ({ it, label, depth }) => (
    <>
      <button className={`tree-row d${depth} ${itemId === it.id && !part ? 'active' : ''}`} title={it.id} onClick={() => (itemId === it.id ? setPart(null) : setItemId(it.id))}>
        <span className="tree-label">{label}</span>
        {changed.has(it.id) && <span className="tree-dot" title={t('tex.changed')} />}
      </button>
      {itemId === it.id && detail?.id === it.id && detail.parts.length > 1 && (
        <div className="tree-parts">
          {detail.parts.map((p) => (
            <button key={p.name} className={`tree-row d${depth + 1} ${part === p.name ? 'active' : ''}`} title={p.name} onClick={() => setPart(p.name)}>
              <span className="tree-label">{pretty(p.name)}</span>
              {edits.some((e) => e.item === it.id && e.part === p.name) && <span className="tree-dot" />}
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <aside className="tex-tree">
      <input className="tex-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('tex.search')} />
      <div className="tree-scroll">
        {cats.map(([cat, groups]) => (
          <div key={cat}>
            <button className="tree-row tree-cat" onClick={() => toggle(cat)}>
              <span className={`tree-arrow ${isOpen(cat) ? 'open' : ''}`}>▸</span>
              <span className="tree-label">{t(`tex.cat.${cat}`)}</span>
              <span className="muted small">{[...groups.values()].reduce((n, l) => n + l.length, 0)}</span>
            </button>
            {isOpen(cat) &&
              [...groups].map(([group, list]) =>
                !group || list.length === 1 ? (
                  list.map((it) => <Leaf key={it.id} it={it} depth={1} label={pretty(group && list.length === 1 ? group : it.name)} />)
                ) : (
                  <div key={group}>
                    <button className="tree-row d1" onClick={() => toggle(`${cat}/${group}`)}>
                      <span className={`tree-arrow ${isOpen(`${cat}/${group}`) ? 'open' : ''}`}>▸</span>
                      <span className="tree-label">{pretty(group)}</span>
                    </button>
                    {isOpen(`${cat}/${group}`) && list.map((it) => <Leaf key={it.id} it={it} depth={2} label={pretty(it.name)} />)}
                  </div>
                ),
              )}
          </div>
        ))}
        {!cats.length && <p className="muted small tree-empty">{t('tex.noResults')}</p>}
      </div>
    </aside>
  );
}

/** Imagem com zoom na roda do mouse, arrastar para mover e clique para escolher um recorte. */
function Viewer({ detail, edits, part, setPart, onError }) {
  const t = useT();
  const box = useRef(null);
  const holder = useRef(null);
  const [view, setView] = useState(null);
  const [hover, setHover] = useState(null);
  const drag = useRef(null);
  const main = detail?.textures[0];

  const fitTo = useCallback((r) => {
    const el = box.current;
    if (!el || !r) return;
    const k = Math.min((el.clientWidth - 40) / r.w, (el.clientHeight - 40) / r.h, 8);
    setView({ k, x: (el.clientWidth - r.w * k) / 2 - r.x * k, y: (el.clientHeight - r.h * k) / 2 - r.y * k });
  }, []);
  const fitAll = useCallback(() => main && fitTo({ x: 0, y: 0, w: main.width, h: main.height }), [main, fitTo]);
  useEffect(fitAll, [fitAll]);

  useEffect(() => {
    if (!main) return;
    let alive = true;
    compose(detail, main, edits)
      .then((c) => alive && holder.current?.replaceChildren(c))
      .catch((e) => alive && onError(e));
    return () => (alive = false);
  }, [detail, main, edits]);

  const zoom = useCallback((f, cx, cy) => {
    setView((v) => {
      if (!v) return v;
      const k = Math.min(32, Math.max(0.02, v.k * f));
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
    });
  }, []);
  useEffect(() => {
    const el = box.current;
    const wheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoom]);
  const center = (f) => zoom(f, box.current.clientWidth / 2, box.current.clientHeight / 2);

  const rects = useMemo(
    () => (main && detail.parts.length > 1 ? detail.parts.filter((p) => p.rects[main.path]).map((p) => ({ name: p.name, ...partRect(p.rects[main.path], main.width, main.height) })) : []),
    [detail],
  );
  const at = (e) => {
    if (!view) return null;
    const r = box.current.getBoundingClientRect();
    const x = (e.clientX - r.left - view.x) / view.k;
    const y = (e.clientY - r.top - view.y) / view.k;
    // O menor recorte embaixo do mouse, para alcançar os que ficam dentro de outros.
    return rects.filter((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h).sort((a, b) => a.w * a.h - b.w * b.h)[0] || null;
  };

  return (
    <div
      className="tex-view"
      ref={box}
      onMouseDown={(e) => e.button === 0 && view && (drag.current = { x: e.clientX, y: e.clientY, from: view, moved: false })}
      onMouseMove={(e) => {
        const d = drag.current;
        if (!d) return setHover(at(e)?.name || null);
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
        if (d.moved) setView({ ...d.from, x: d.from.x + dx, y: d.from.y + dy });
      }}
      onMouseUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved && rects.length) setPart(at(e)?.name || null);
      }}
      onMouseLeave={() => ((drag.current = null), setHover(null))}
    >
      {detail && view && (
        <div className="tex-stage" style={{ width: main.width, height: main.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          <div ref={holder} className={`tex-canvas ${view.k >= 3 ? 'pixel' : ''}`} />
          <svg width={main.width} height={main.height}>
            {rects.map((r) => (
              <rect key={r.name} x={r.x} y={r.y} width={r.w} height={r.h} className={part === r.name ? 'sel' : hover === r.name ? 'hov' : ''} />
            ))}
          </svg>
        </div>
      )}
      {!detail && <div className="tex-wait" />}
      {hover && hover !== part && <div className="tex-hover">{hover}</div>}
      {detail && view && (
        <div className="tex-zoom" onMouseDown={(e) => e.stopPropagation()} onMouseUp={(e) => e.stopPropagation()}>
          <button onClick={() => center(1 / 1.4)}>−</button>
          <span>{Math.round(view.k * 100)}%</span>
          <button onClick={() => center(1.4)}>+</button>
          <button onClick={() => (part ? fitTo(rects.find((r) => r.name === part)) : fitAll())}>{t('tex.fitView')}</button>
          <button onClick={() => center(1 / view.k)}>1:1</button>
        </div>
      )}
    </div>
  );
}
