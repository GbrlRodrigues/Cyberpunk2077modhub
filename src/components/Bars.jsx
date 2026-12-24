import { GearIcon, HomeIcon, GridIcon, DownloadIcon, ToolsIcon, SaveIcon, SlidersIcon, GamepadIcon, PictureIcon, StackIcon } from './Icons.jsx';
import { useEffect, useState } from 'react';
import { api, formatSize, timeAgo } from '../api.js';
import { useT } from '../i18n.js';

export function TopBar({ page, setPage, stats, busyCount, toolsAlert }) {
  const t = useT();
  const NavBtn = ({ id, title, children }) => (
    <button className={`icon-btn ${page === id ? 'active' : ''}`} title={title} onClick={() => setPage(id)}>
      {children}
    </button>
  );
  return (
    <header className="topbar">
      <div className="topbar-left">
        <NavBtn id="settings" title={t('nav.settings')}>
          <GearIcon />
        </NavBtn>
        <NavBtn id="home" title={t('nav.home')}>
          <HomeIcon />
        </NavBtn>
        <NavBtn id="mods" title={t('nav.mods')}>
          <GridIcon />
        </NavBtn>
        <NavBtn id="collections" title={t('col.title')}>
          <StackIcon />
        </NavBtn>
        <NavBtn id="saves" title={t('nav.saves')}>
          <SaveIcon />
        </NavBtn>
        <NavBtn id="graphics" title={t('nav.graphics')}>
          <SlidersIcon />
        </NavBtn>
        <NavBtn id="live" title={t('nav.live')}>
          <GamepadIcon />
        </NavBtn>
        <NavBtn id="textures" title={t('nav.textures')}>
          <PictureIcon />
        </NavBtn>
        <NavBtn id="tools" title={t('nav.tools')}>
          <ToolsIcon />
          {toolsAlert && <span className="badge">!</span>}
        </NavBtn>
      </div>
      <div className="topbar-right">
        <div className="stats" title={t('stats.title', { enabled: stats.enabled, count: stats.count })}>
          <span>Mods: {stats.count}</span>
          <span className="stats-sep">·</span>
          <span>{formatSize(stats.size, t.locale)}</span>
        </div>
        <NavBtn id="downloads" title={t('nav.downloads')}>
          <DownloadIcon />
          {busyCount > 0 && <span className="badge">{busyCount}</span>}
        </NavBtn>
      </div>
    </header>
  );
}

export function BottomBar({ settings, onLaunch, launching, update, onUpdate }) {
  const t = useT();
  const [dl, setDl] = useState(null);
  useEffect(() => api.app?.onUpdateStatus?.((st) => setDl(st.state === 'downloading' ? st : null)), []);
  const ready = settings.gameDir && settings.exePath;
  return (
    <footer className="bottombar">
      <div className="bottom-info">
        {update ? (
          <span className="update-note">
            {t('update.ready', { version: update.version })}
            <button className="ghost-btn small" onClick={onUpdate}>
              {t('update.restart')}
            </button>
          </span>
        ) : dl ? (
          <span>{t('upd.app.downloading', { v: dl.version || '', p: dl.percent ?? 0 })}</span>
        ) : !settings.gameDir ? (
          <span className="warn">{t('bottom.configure')}</span>
        ) : (
          <span>{t('bottom.lastSession', { when: settings.lastSession ? timeAgo(settings.lastSession, t.lang) : t('bottom.never') })}</span>
        )}
      </div>
      <button className="launch-btn" disabled={!ready || launching} onClick={onLaunch}>
        {launching ? t('launching') : t('launch')}
      </button>
    </footer>
  );
}
