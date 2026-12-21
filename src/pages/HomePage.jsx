import { formatDate, timeAgo } from '../api.js';

export default function HomePage({ setPage, settings, stats }) {
  return (
    <div className="home">
      <div className="home-card">
        <div className="home-bg" />
        <div className="home-logo">
          <span className="logo-main">CYBERPUNK</span>
          <span className="logo-sub">2077 · MODHUB</span>
        </div>
        <div className="home-session">
          {settings.lastSession ? (
            <>
              <span className="label">Última sessão</span>
              <strong>{timeAgo(settings.lastSession)}</strong>
              <span className="muted">{formatDate(settings.lastSession, true)}</span>
            </>
          ) : (
            <span className="muted">Nenhuma sessão iniciada pelo ModHub ainda</span>
          )}
        </div>
        <div className="home-actions">
          <button className="pill-btn" onClick={() => setPage('mods')}>
            MODS
          </button>
          <button className="pill-btn" onClick={() => setPage('downloads')}>
            DOWNLOADS
          </button>
          <div className="home-count">
            {stats.enabled} de {stats.count} mods ativos
          </div>
        </div>
      </div>
    </div>
  );
}
