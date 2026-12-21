import { GearIcon, HomeIcon, GridIcon, DownloadIcon, DatabaseIcon } from './Icons.jsx';
import { formatSize, timeAgo } from '../api.js';

export function TopBar({ page, setPage, stats, busyCount }) {
  const NavBtn = ({ id, title, children }) => (
    <button className={`icon-btn ${page === id ? 'active' : ''}`} title={title} onClick={() => setPage(id)}>
      {children}
    </button>
  );
  return (
    <header className="topbar">
      <div className="topbar-left">
        <NavBtn id="settings" title="Configurações">
          <GearIcon />
        </NavBtn>
        <NavBtn id="home" title="Início">
          <HomeIcon />
        </NavBtn>
        <NavBtn id="mods" title="Mods">
          <GridIcon />
        </NavBtn>
      </div>
      <div className="topbar-right">
        <div className="stats" title={`${stats.enabled} ativos de ${stats.count}`}>
          <span>Mods: {stats.count}</span>
          <span className="stats-sep">·</span>
          <span>{formatSize(stats.size)}</span>
        </div>
        <DatabaseIcon className="db-icon" />
        <NavBtn id="downloads" title="Downloads e instalações">
          <DownloadIcon />
          {busyCount > 0 && <span className="badge">{busyCount}</span>}
        </NavBtn>
      </div>
    </header>
  );
}

export function BottomBar({ settings, onLaunch, launching }) {
  const ready = settings.gameDir && settings.exePath;
  return (
    <footer className="bottombar">
      <div className="bottom-info">
        {!settings.gameDir ? (
          <span className="warn">Configure a pasta do jogo nas Configurações ⚙</span>
        ) : (
          <span>Última sessão: {settings.lastSession ? timeAgo(settings.lastSession) : 'nenhuma ainda'}</span>
        )}
      </div>
      <button className="launch-btn" disabled={!ready || launching} onClick={onLaunch}>
        {launching ? 'INICIANDO…' : 'LAUNCH'}
      </button>
    </footer>
  );
}
