import { api, appearanceUrl, formatDate, timeAgo } from '../api.js';
import { useT } from '../i18n.js';
import { useLogo } from '../logo.js';
import defaultBg from '../assets/default-bg.jpg';

export default function HomePage({ setPage, settings, stats }) {
  const t = useT();
  const v = settings.appearanceVersion;
  const bg = appearanceUrl(settings.bgFile, v) || defaultBg;
  const logo = useLogo(() => (settings.logoFile ? api.appearance.logoData() : Promise.resolve(null)), `${v}-${settings.logoFile}`, settings.logoRecolor !== false);

  return (
    <div className="home page-enter">
      <div className="home-card">
        <div className="home-bg" style={{ backgroundImage: `url("${bg}")` }} />
        <div className="home-tint" />
        <div className="home-scan" />

        <div className="home-logo">
          {logo ? (
            <LogoArt logo={logo} />
          ) : (
            <div className="text-logo">
              <span className="text-logo-main" data-text="MODHUB">
                MODHUB
              </span>
              <span className="text-logo-sub">{t('home.for')}</span>
            </div>
          )}
        </div>

        <div className="home-session glass">
          {settings.lastSession ? (
            <>
              <span className="label">{t('home.lastSession')}</span>
              <strong>{timeAgo(settings.lastSession, t.lang)}</strong>
              <span className="muted small">{formatDate(settings.lastSession, t.locale, true)}</span>
            </>
          ) : (
            <span className="muted small">{t('home.noSession')}</span>
          )}
        </div>

        {!settings.logoFile && (
          <button className="home-customize" onClick={() => setPage('settings')}>
            {t('home.customize')} →
          </button>
        )}

        <div className="home-actions">
          <div className="home-buttons">
            <button className="pill-btn big" onClick={() => setPage('mods')}>
              {t('home.mods')}
            </button>
            <button className="pill-btn big outline" onClick={() => setPage('downloads')}>
              {t('home.downloads')}
            </button>
          </div>
          <div className="home-count">{t('home.count', { enabled: stats.enabled, count: stats.count })}</div>
        </div>
      </div>
    </div>
  );
}

/** Logo do usuário: em duas camadas coloridas pelo tema, ou com as cores originais. */
export function LogoArt({ logo, className = '' }) {
  if (!logo.masks) return <img className={`logo-img ${className}`} src={logo.src} alt="" />;
  const layer = (url) => ({ WebkitMaskImage: `url(${url})`, maskImage: `url(${url})` });
  return (
    <div className={`logo-art ${className}`} style={{ aspectRatio: String(logo.masks.width / logo.masks.height) }}>
      {logo.masks.second && <div className="logo-layer second" style={layer(logo.masks.second)} />}
      <div className="logo-layer main" style={layer(logo.masks.main)} />
    </div>
  );
}
