import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { TopBar, BottomBar } from './components/Bars.jsx';
import ModDetail from './components/ModDetail.jsx';
import HomePage from './pages/HomePage.jsx';
import ModsPage from './pages/ModsPage.jsx';
import DownloadsPage from './pages/DownloadsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

const FINISHED = ['concluido', 'erro', 'cancelado'];

export default function App() {
  const [page, setPage] = useState('home');
  const [mods, setMods] = useState([]);
  const [stats, setStats] = useState({ count: 0, enabled: 0, size: 0 });
  const [settings, setSettings] = useState({});
  const [activity, setActivity] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [launching, setLaunching] = useState(false);

  const notify = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind }].slice(-3));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);

  const refreshMods = useCallback(async () => {
    const [list, st] = await Promise.all([api.mods.list(), api.mods.stats()]);
    setMods([...list]);
    setStats(st);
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
      if (item.status === 'concluido') notify(`${item.name} instalado.`);
      if (item.status === 'erro') notify(`${item.name}: ${item.message}`, 'error');
      if (item.status === 'aguardando') notify(`${item.name} precisa de confirmação (conflito).`, 'warn');
    });
    return () => {
      offMods();
      offAct();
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
      if (!settings.gameDir) return notify('Configure a pasta do jogo antes de instalar.', 'error');
      const paths = files.map((f) => api.install.pathForFile(f)).filter(Boolean);
      try {
        await api.install.start(paths);
        setPage('downloads');
      } catch (err) {
        notify(err.message, 'error');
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
      notify('Iniciando Cyberpunk 2077…');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setTimeout(() => setLaunching(false), 3000);
    }
  };

  const openMod = mods.find((m) => m.id === openId);
  const busyCount = activity.filter((a) => !FINISHED.includes(a.status)).length;
  const gameReady = !!settings.gameDir;

  return (
    <div className="app">
      <TopBar page={page} setPage={setPage} stats={stats} busyCount={busyCount} />
      <main className="content">
        {page === 'home' && <HomePage setPage={setPage} settings={settings} stats={stats} />}
        {page === 'mods' && <ModsPage mods={mods} onOpen={setOpenId} notify={notify} gameReady={gameReady} />}
        {page === 'downloads' && (
          <DownloadsPage
            activity={activity}
            notify={notify}
            gameReady={gameReady}
            onOpenMod={(id) => {
              setPage('mods');
              setOpenId(id);
            }}
          />
        )}
        {page === 'settings' && <SettingsPage settings={settings} setSettings={setSettings} notify={notify} />}
      </main>
      <BottomBar settings={settings} onLaunch={launch} launching={launching} />

      {openMod && <ModDetail mod={openMod} onClose={() => setOpenId(null)} notify={notify} hasApiKey={!!settings.apiKey} />}

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-box">Solte para instalar</div>
        </div>
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
