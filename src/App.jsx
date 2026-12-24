import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, fontUrl } from './api.js';
import { I18n, makeT } from './i18n.js';
import { applyAppearance, loadCustomFonts } from './themes.js';
import { TopBar, BottomBar } from './components/Bars.jsx';
import ModDetail from './components/ModDetail.jsx';
import HomePage from './pages/HomePage.jsx';
import ModsPage from './pages/ModsPage.jsx';
import DownloadsPage from './pages/DownloadsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import ToolsPage from './pages/ToolsPage.jsx';
import SavesPage from './pages/SavesPage.jsx';
import CollectionsPage from './pages/CollectionsPage.jsx';
import TexturesPage from './pages/TexturesPage.jsx';
import GraphicsPage from './pages/GraphicsPage.jsx';
import LivePage from './pages/LivePage.jsx';
import SessionReview from './pages/SessionReview.jsx';
import { formatDate } from './api.js';

const FINISHED = ['concluido', 'erro', 'cancelado'];

export default function App() {
  // Histórico de páginas, como num navegador (botões voltar/avançar do mouse).
  const [nav, setNav] = useState({ stack: ['home'], i: 0 });
  const page = nav.stack[nav.i];
  const setPage = useCallback(
    (p) => setNav((n) => (n.stack[n.i] === p ? n : { stack: [...n.stack.slice(0, n.i + 1), p].slice(-50), i: Math.min(n.i + 1, 49) })),
    [],
  );
  const [mods, setMods] = useState([]);
  const [stats, setStats] = useState({ count: 0, enabled: 0, size: 0 });
  const [settings, setSettings] = useState({});
  const [activity, setActivity] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [update, setUpdate] = useState(null);
  const [requirements, setRequirements] = useState({});
  const [summary, setSummary] = useState(null);

  const t = useMemo(() => makeT(settings.language || 'pt-BR'), [settings.language]);
  const [collections, setCollections] = useState([]);
  const [collectionFocus, setCollectionFocus] = useState(null);
  const refreshCollections = useCallback(() => api.collections.list().then(setCollections).catch(() => {}), []);
  // Página que recebe arquivos soltos na janela no lugar do instalador de mods.
  const dropRef = useRef(null);
  const openRef = useRef(null);
  openRef.current = openId;

  useEffect(() => {
    const back = () => {
      // Com a página de um mod aberta, "voltar" fecha ela primeiro.
      if (openRef.current) return setOpenId(null);
      setNav((n) => (n.i > 0 ? { ...n, i: n.i - 1 } : n));
    };
    const forward = () => setNav((n) => (n.i < n.stack.length - 1 ? { ...n, i: n.i + 1 } : n));
    const onMouse = (e) => {
      if (e.button === 3 || e.button === 4) e.preventDefault();
      if (e.type !== 'mouseup') return;
      if (e.button === 3) back();
      if (e.button === 4) forward();
    };
    const onKey = (e) => {
      if (!e.altKey) return;
      if (e.key === 'ArrowLeft') back();
      if (e.key === 'ArrowRight') forward();
    };
    window.addEventListener('mousedown', onMouse);
    window.addEventListener('mouseup', onMouse);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onMouse);
      window.removeEventListener('mouseup', onMouse);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  const tRef = useRef(t);
  tRef.current = t;

  // Tema, fonte e filtro de cor
  useEffect(() => {
    loadCustomFonts(settings.customFonts, fontUrl);
    if (settings.theme !== undefined) applyAppearance(settings);
    document.documentElement.lang = settings.language === 'en' ? 'en' : 'pt-BR';
  }, [settings.theme, settings.font, settings.titleFont, settings.bodyFont, settings.customFonts, settings.tint, settings.language]);

  const notify = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setToasts((list) => [...list, { id, text, kind }].slice(-3));
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);

  const refreshMods = useCallback(async () => {
    const [list, st] = await Promise.all([api.mods.list(), api.mods.stats()]);
    setMods([...list]);
    setStats(st);
    api.mods.requirements().then(setRequirements).catch(() => {});
  }, []);

  useEffect(() => {
    api.settings.get().then((s) => {
      setSettings(s);
      if (!s.gameDir) setPage('settings');
    });
    refreshMods().catch(() => {});
    api.activity.list().then((a) => setActivity([...a]));
    const offMods = api.mods.onChanged(() => refreshMods().catch(() => {}));
    const offAct = api.activity.onUpdate((item) => {
      setActivity((list) => {
        const i = list.findIndex((a) => a.id === item.id);
        if (i === -1) return [item, ...list];
        const next = [...list];
        next[i] = item;
        return next;
      });
      const tr = tRef.current;
      if (item.status === 'concluido') notify(tr('app.installed', { name: item.name }));
      if (item.status === 'erro') notify(`${item.name}: ${tr.server(item.message)}`, 'error');
      if (item.status === 'aguardando') notify(tr('app.needsConfirm', { name: item.name }), 'warn');
    });
    const offUpd = api.app?.onUpdateReady?.((info) => setUpdate(info));
    const takeSummary = () => api.sessions.pending().then((s) => s && setSummary(s)).catch(() => {});
    const takeNxm = () => api.nxm.pending().then((p) => {
        if (!p) return;
        setOpenId(null);
        if (p === 'collections') Promise.all([refreshCollections(), api.collections.opened()]).then(([, slug]) => slug && setCollectionFocus(slug));
        setPage(p);
      }).catch(() => {});
    refreshCollections();
    const running = {};
    const offCol = api.collections.onUpdate((c) => {
      setCollections((list) => (list.some((x) => x.slug === c.slug) ? list.map((x) => (x.slug === c.slug ? c : x)) : [c, ...list]));
      if (running[c.slug] && !c.running && c.status === 'pronta') notify(tRef.current(c.failed ? 'col.doneFail' : 'col.done', { name: c.name, n: c.failed }), c.failed ? 'warn' : 'ok');
      running[c.slug] = c.running;
    });
    const offRem = api.activity.onRemove((id) => setActivity((list) => list.filter((a) => a.id !== id)));
    const offNxm = api.nxm.onReceived(takeNxm);
    takeNxm();
    const offSes = api.sessions.onNew(takeSummary);
    takeSummary(); // o app pode ter acabado de voltar depois do jogo
    const offSet = api.notices?.onSettings?.((s) => setSettings(s));
    const offNotice = api.notices?.on?.((n) => {
      const tr = tRef.current;
      if (n.kind === 'backup') notify(tr('saves.autoDone', { path: n.path }));
      if (n.kind === 'backup-error') notify(tr.server(n.message), 'error');
    });
    return () => {
      offMods();
      offAct();
      offUpd?.();
      offSes();
      offNxm();
      offCol();
      offRem();
      offSet?.();
      offNotice?.();
    };
  }, []);

  // Arrastar e soltar em qualquer lugar da janela instala.
  useEffect(() => {
    let depth = 0;
    const enter = (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e) => e.preventDefault();
    const drop = async (e) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...(e.dataTransfer?.files || [])];
      if (!files.length) return;
      if (!settings.gameDir) return notify(tRef.current('app.needGameDir'), 'error');
      const paths = files.map((f) => api.install.pathForFile(f)).filter(Boolean);
      if (dropRef.current && files.every((f) => /\.(png|jpe?g|webp)$/i.test(f.name))) return dropRef.current(paths);
      try {
        await api.install.start(paths);
        setPage('downloads');
      } catch (err) {
        notify(tRef.current.server(err.message), 'error');
      }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [settings.gameDir]);

  const launch = async () => {
    setLaunching(true);
    try {
      const last = await api.game.launch();
      setSettings((s) => ({ ...s, lastSession: last }));
      notify(t('app.launching'));
    } catch (e) {
      notify(t.server(e.message), 'error');
    } finally {
      setTimeout(() => setLaunching(false), 3000);
    }
  };

  const openMod = mods.find((m) => m.id === openId);
  const busyCount = activity.filter((a) => !FINISHED.includes(a.status)).length;
  const gameReady = !!settings.gameDir;

  return (
    <I18n.Provider value={t}>
      <div className="app">
        <TopBar page={page} setPage={setPage} stats={stats} busyCount={busyCount} toolsAlert={!!settings.crashNotice} />
        <NoticeBar settings={settings} setSettings={setSettings} setPage={setPage} />
        <main className="content" key={page}>
          {page === 'home' && <HomePage setPage={setPage} settings={settings} stats={stats} />}
          {page === 'mods' && (
            <ModsPage mods={mods} collections={collections} onOpen={setOpenId} notify={notify} gameReady={gameReady} requirements={requirements} hasApiKey={!!settings.apiKey} />
          )}
          {page === 'collections' && (
            <CollectionsPage
              list={collections}
              reload={refreshCollections}
              focus={collectionFocus}
              clearFocus={() => setCollectionFocus(null)}
              notify={notify}
              gameReady={gameReady}
              hasApiKey={!!settings.apiKey}
              setPage={setPage}
              onOpenMod={(id) => {
                setPage('mods');
                setOpenId(id);
              }}
            />
          )}
          {page === 'saves' && <SavesPage notify={notify} />}
          {page === 'textures' && <TexturesPage notify={notify} dropRef={dropRef} gameReady={gameReady} setPage={setPage} />}
          {page === 'graphics' && <GraphicsPage notify={notify} />}
          {page === 'live' && <LivePage settings={settings} setSettings={setSettings} notify={notify} mods={mods} setPage={setPage} />}
          {page === 'tools' && (
            <ToolsPage
              settings={settings}
              setSettings={setSettings}
              notify={notify}
              mods={mods}
              onOpenMod={(id) => {
                setPage('mods');
                setOpenId(id);
              }}
            />
          )}
          {page === 'downloads' && (
            <DownloadsPage
              activity={activity}
              setActivity={setActivity}
              notify={notify}
              hasApiKey={!!settings.apiKey}
              setPage={setPage}
              gameReady={gameReady}
              onOpenMod={(id) => {
                setPage('mods');
                setOpenId(id);
              }}
            />
          )}
          {page === 'settings' && <SettingsPage settings={settings} setSettings={setSettings} notify={notify} />}
        </main>
        <BottomBar settings={settings} onLaunch={launch} launching={launching} update={update} onUpdate={() => api.app.installUpdate()} />

        {openMod && (
          <ModDetail mod={openMod} onClose={() => setOpenId(null)} notify={notify} hasApiKey={!!settings.apiKey} mods={mods} requirements={requirements} reqsError={settings.reqsError} />
        )}

        {summary && (
          <SessionReview
            notify={notify}
            session={summary}
            onClose={() => setSummary(null)}
            onHistory={() => {
              setSummary(null);
              setPage('live');
            }}
          />
        )}

        {dragging && (
          <div className="drop-overlay">
            <div className="drop-box">{t(page === 'textures' ? 'tex.drop' : 'app.drop')}</div>
          </div>
        )}

        <div className="toasts">
          {toasts.map((x) => (
            <div key={x.id} className={`toast ${x.kind}`}>
              {x.text}
            </div>
          ))}
        </div>
      </div>
    </I18n.Provider>
  );
}

/** Avisos importantes: patch do jogo e crash na última sessão. Nunca bloqueiam nada. */
function NoticeBar({ settings, setSettings, setPage }) {
  const t = useMemo(() => makeT(settings.language || 'pt-BR'), [settings.language]);
  const dismiss = async (kind) => setSettings(await api.notices.dismiss(kind));
  const items = [];
  if (settings.patchNotice)
    items.push({
      kind: 'patch',
      text: settings.patchNotice.to ? t('notice.patch', { to: settings.patchNotice.to }) : t('notice.patchUnknown'),
      action: null,
    });
  if (settings.crashNotice)
    items.push({ kind: 'crash', text: t('notice.crash', { date: formatDate(settings.crashNotice.date, t.locale, true) }), action: () => setPage('tools') });
  // Sempre renderiza o contêiner: ele ocupa uma linha fixa do layout (vazia quando não há aviso).
  return (
    <div className="notices">
      {items.map((n) => (
        <div key={n.kind} className={`notice ${n.kind}`}>
          <span>{n.text}</span>
          {n.action && (
            <button className="ghost-btn small" onClick={n.action}>
              {t('notice.see')}
            </button>
          )}
          <button className="notice-x" onClick={() => dismiss(n.kind)} title={t('notice.dismiss')}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
