import { useEffect, useState } from 'react';
import { api, appearanceUrl } from '../api.js';
import { useT, LANGS } from '../i18n.js';
import { THEMES, FONTS, SYSTEM_FONT, themeById } from '../themes.js';
import { useLogo } from '../logo.js';
import { LogoArt } from './HomePage.jsx';
import defaultBg from '../assets/default-bg.jpg';

export default function SettingsPage({ settings, setSettings, notify }) {
  const t = useT();
  const [apiKey, setApiKey] = useState(settings.apiKey || '');
  const [args, setArgs] = useState(settings.launchArgs || '');
  const [showKey, setShowKey] = useState(false);
  const [checking, setChecking] = useState(false);
  const [tint, setTint] = useState(settings.tint ?? 45);
  const [version, setVersion] = useState('');

  useEffect(() => {
    setApiKey(settings.apiKey || '');
    setArgs(settings.launchArgs || '');
  }, [settings.apiKey, settings.launchArgs]);
  useEffect(() => setTint(settings.tint ?? 45), [settings.tint]);
  useEffect(() => {
    api.app?.version().then(setVersion).catch(() => {});
  }, []);

  const run = async (fn, okKey) => {
    try {
      const r = await fn();
      if (r) setSettings(r);
      if (okKey) notify(t(okKey));
    } catch (e) {
      notify(t.server(e.message), 'error');
    }
  };
  const set = (patch) => run(() => api.settings.set(patch));

  const saveKey = async () => {
    setChecking(true);
    try {
      const s = await api.settings.set({ apiKey: apiKey.trim() });
      setSettings(s);
      if (apiKey.trim()) {
        const user = await api.nexus.validate();
        notify(t('set.msg.keyOk', { name: user.name }));
      } else notify(t('set.msg.keyRemoved'));
    } catch (e) {
      notify(t.server(e.message), 'error');
    } finally {
      setChecking(false);
    }
  };

  const v = settings.appearanceVersion;
  const bg = appearanceUrl(settings.bgFile, v) || defaultBg;
  const logo = useLogo(() => (settings.logoFile ? api.appearance.logoData() : Promise.resolve(null)), `${v}-${settings.logoFile}`, settings.logoRecolor !== false);
  const theme = themeById(settings.theme);
  const autoFont = FONTS.find((f) => f.id === theme.font)?.name;
  const customFonts = settings.customFonts || [];
  const titleChoice = settings.titleFont || settings.font || 'auto';
  const bodyChoice = settings.bodyFont || 'auto';
  const fontOptions = (withSystem) => (
    <>
      <option value="auto">{t('set.font.auto', { name: autoFont })}</option>
      {withSystem && <option value="system">{SYSTEM_FONT.name}</option>}
      {FONTS.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
      {customFonts.length > 0 && (
        <optgroup label={t('set.fonts.mine')}>
          {customFonts.map((f) => (
            <option key={f.file} value={`custom:${f.file}`}>
              {f.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );

  return (
    <div className="settings-page page-enter">
      <h2 className="page-title">{t('set.title')}</h2>

      {/* ---------- Aparência ---------- */}
      <section className="settings-section">
        <h3>{t('set.appearance')}</h3>

        <div className="field column">
          <div className="field-label">
            <span>{t('set.theme')}</span>
          </div>
          <div className="theme-grid">
            {THEMES.map((th) => (
              <button key={th.id} className={`theme-card ${settings.theme === th.id ? 'active' : ''}`} onClick={() => set({ theme: th.id })}>
                <div className="theme-preview" style={{ background: th.vars.bg }}>
                  <div className="tp-bar" style={{ background: th.vars.bar }}>
                    <span style={{ background: th.vars.accent }} />
                  </div>
                  <div className="tp-cards">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="tp-card" style={{ background: th.vars['card-top'] }}>
                        <div style={{ background: th.vars['card-bottom'] }} />
                      </div>
                    ))}
                  </div>
                  <div className="tp-btn" style={{ background: th.vars.accent }} />
                  <div className="tp-logo">
                    <span style={{ color: th.vars['logo-main'], textShadow: `2px 2px 0 ${th.vars['logo-shadow']}` }}>Aa</span>
                  </div>
                </div>
                <span className="theme-name">{th.name[t.lang === 'en' ? 'en' : 'pt']}</span>
              </button>
            ))}
          </div>
        </div>

        <Field label={t('set.font.title')} hint={t('set.font.title.hint')}>
          <div className="path-row">
            <select value={titleChoice} onChange={(e) => set({ titleFont: e.target.value })}>
              {fontOptions(false)}
            </select>
            <span className="font-sample">Night City 2077</span>
          </div>
        </Field>

        <Field label={t('set.font.body')} hint={t('set.font.body.hint')}>
          <div className="path-row">
            <select value={bodyChoice} onChange={(e) => set({ bodyFont: e.target.value })}>
              {fontOptions(true)}
            </select>
            <span className="font-sample body">Ação, configuração 123</span>
          </div>
        </Field>

        <Field label={t('set.fonts.mine')} hint={t('set.fonts.hint')}>
          <div className="font-list">
            {customFonts.map((f) => (
              <div key={f.file} className="font-item">
                <span className="font-item-sample" style={{ fontFamily: `'MH-${f.file.replace(/[^\w]/g, '_')}', var(--font-body)` }}>
                  {f.name}
                </span>
                <span className="muted mono small">{f.file}</span>
                <button className="ghost-btn small" onClick={() => run(() => api.appearance.removeFont(f.file))}>
                  {t('set.remove')}
                </button>
              </div>
            ))}
            <div>
              <button className="ghost-btn" onClick={() => run(() => api.appearance.addFonts(), null)}>
                {t('set.fonts.add')}
              </button>
            </div>
          </div>
        </Field>

        <Field label={t('set.language')}>
          <select value={settings.language || 'pt-BR'} onChange={(e) => set({ language: e.target.value })}>
            {LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label={t('set.logo')} hint={t('set.logo.hint')}>
          <div className="asset-row">
            <div className="asset-preview logo-preview" style={{ backgroundImage: `url("${bg}")` }}>
              <div className="asset-tint" />
              {logo ? <LogoArt logo={logo} className="small" /> : <span className="muted small">{t('set.logo.none')}</span>}
            </div>
            <div className="asset-actions">
              <button className="ghost-btn" onClick={() => run(() => api.appearance.pick('logo'))}>
                {t('set.choose')}
              </button>
              {settings.logoFile && (
                <>
                  <button className="ghost-btn" onClick={() => run(() => api.appearance.clear('logo'))}>
                    {t('set.remove')}
                  </button>
                  <div className="segmented">
                    <button className={settings.logoRecolor !== false ? 'active' : ''} onClick={() => set({ logoRecolor: true })}>
                      {t('set.logo.recolor')}
                    </button>
                    <button className={settings.logoRecolor === false ? 'active' : ''} onClick={() => set({ logoRecolor: false })}>
                      {t('set.logo.original')}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </Field>

        <Field label={t('set.bg')} hint={t('set.bg.hint')}>
          <div className="asset-row">
            <div className="asset-preview" style={{ backgroundImage: `url("${bg}")` }}>
              <div className="asset-tint" />
            </div>
            <div className="asset-actions">
              <button className="ghost-btn" onClick={() => run(() => api.appearance.pick('bg'))}>
                {t('set.choose')}
              </button>
              {settings.bgFile && (
                <button className="ghost-btn" onClick={() => run(() => api.appearance.clear('bg'))}>
                  {t('set.bg.default')}
                </button>
              )}
            </div>
          </div>
        </Field>

        <Field label={t('set.tint')} hint={t('set.tint.hint')}>
          <div className="path-row">
            <input
              type="range"
              min="0"
              max="100"
              value={tint}
              onChange={(e) => {
                setTint(Number(e.target.value));
                document.documentElement.style.setProperty('--tint-strength', String(Number(e.target.value) / 100));
              }}
              onMouseUp={() => set({ tint })}
              onKeyUp={() => set({ tint })}
            />
            <span className="range-value">{tint}%</span>
          </div>
        </Field>
      </section>

      {/* ---------- Jogo ---------- */}
      <section className="settings-section">
        <h3>{t('set.game')}</h3>
        <Field label={t('set.gameDir')} hint={t('set.gameDir.hint')}>
          <div className="path-row">
            <span className={`path ${settings.gameDir ? '' : 'empty'}`}>{settings.gameDir || t('set.notSet')}</span>
            <button className="ghost-btn" onClick={() => run(() => api.settings.pickGameDir(), 'set.msg.gameDir')}>
              {t('set.choose')}
            </button>
          </div>
        </Field>
        <Field label={t('set.exe')} hint={t('set.exe.hint')}>
          <div className="path-row">
            <span className={`path ${settings.exePath ? '' : 'empty'}`}>{settings.exePath || t('set.notSetM')}</span>
            <button className="ghost-btn" onClick={() => run(() => api.settings.pickExe(), 'set.msg.exe')}>
              {t('set.choose')}
            </button>
          </div>
        </Field>
        <Field label={t('set.args')} hint={t('set.args.hint')}>
          <div className="path-row">
            <input value={args} onChange={(e) => setArgs(e.target.value)} placeholder="-modded" />
            <button className="ghost-btn" disabled={args === (settings.launchArgs || '')} onClick={() => run(() => api.settings.set({ launchArgs: args }), 'set.msg.args')}>
              {t('set.save')}
            </button>
          </div>
        </Field>
        <Field label={t('set.closeOnLaunch')}>
          <button className={`switch ${settings.closeOnLaunch ? 'on' : ''}`} onClick={() => set({ closeOnLaunch: !settings.closeOnLaunch })}>
            <span className="knob" />
            {settings.closeOnLaunch ? t('set.yes') : t('set.no')}
          </button>
        </Field>
        <Field label={t('set.reopen')} hint={t('set.reopenHint')}>
          <button className={`switch ${settings.reopenAfterGame !== false ? 'on' : ''}`} onClick={() => set({ reopenAfterGame: settings.reopenAfterGame === false })}>
            <span className="knob" />
            {settings.reopenAfterGame !== false ? t('set.yes') : t('set.no')}
          </button>
        </Field>
        <Field label={t('set.windows')} hint={t('set.windowsHint')}>
          <button className={`switch ${settings.startWithWindows ? 'on' : ''}`} onClick={() => api.startWithWindows(!settings.startWithWindows).then(setSettings).catch((e) => notify(t.server(e.message), 'error'))}>
            <span className="knob" />
            {settings.startWithWindows ? t('set.yes') : t('set.no')}
          </button>
        </Field>
      </section>

      {/* ---------- Nexus ---------- */}
      <section className="settings-section">
        <h3>Nexus Mods</h3>
        <Field
          label={t('set.nexus.key')}
          hint={
            <>
              {t('set.nexus.hint1')}{' '}
              <a href="https://next.nexusmods.com/settings/api-keys" target="_blank" rel="noreferrer">
                nexusmods.com → Settings → API Keys
              </a>
              {t('set.nexus.hint2')}
            </>
          }
        >
          <div className="path-row">
            <input type={showKey ? 'text' : 'password'} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={t('set.nexus.placeholder')} />
            <button className="ghost-btn" onClick={() => setShowKey(!showKey)}>
              {showKey ? t('set.hide') : t('set.show')}
            </button>
            <button className="pill-btn small" disabled={checking || apiKey === (settings.apiKey || '')} onClick={saveKey}>
              {checking ? t('set.checking') : t('set.saveCaps')}
            </button>
          </div>
        </Field>
        <NxmField notify={notify} />
      </section>

      <AppUpdate version={version} />
    </div>
  );
}

/** Quem recebe o botão "Mod Manager Download" do site: só um programa por vez. */
function NxmField({ notify }) {
  const t = useT();
  const [st, setSt] = useState(null);
  useEffect(() => {
    const load = () => api.nxm.status().then(setSt).catch(() => {});
    load();
    window.addEventListener('focus', load); // outro programa pode ter assumido
    return () => window.removeEventListener('focus', load);
  }, []);
  if (!st) return null;
  return (
    <Field label={t('nxm.set')} hint={`${t('nxm.setHint')}${!st.on && st.other ? ` ${t('nxm.now', { app: st.other })}` : ''}`}>
      <button
        className={`switch ${st.on ? 'on' : ''}`}
        onClick={() =>
          api.nxm
            .set(!st.on)
            .then(setSt)
            .catch((e) => notify(t.server(e.message), 'error'))
        }
      >
        <span className="knob" />
        {st.on ? t('set.yes') : t('set.no')}
      </button>
    </Field>
  );
}

function Field({ label, hint, children }) {
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        {hint && <small className="muted">{hint}</small>}
      </div>
      <div className="field-control">{children}</div>
    </div>
  );
}

/** Versão do app e atualização automática, com o andamento visível. */
function AppUpdate({ version }) {
  const t = useT();
  const [st, setSt] = useState({ state: 'idle' });
  useEffect(() => {
    api.app?.updateStatus?.().then(setSt).catch(() => {});
    return api.app?.onUpdateStatus?.((s) => setSt((cur) => ({ ...cur, ...s })));
  }, []);
  const text = {
    idle: t('upd.app.idle'),
    dev: t('upd.app.dev'),
    checking: t('upd.app.checking'),
    latest: t('upd.app.latest'),
    downloading: t('upd.app.downloading', { v: st.version || '', p: st.percent ?? 0 }),
    ready: t('upd.app.ready', { v: st.version || '' }),
    error: t('upd.app.error', { msg: st.message || '' }),
  }[st.state];
  return (
    <section className="settings-section">
      <h3>{t('upd.app.title')}</h3>
      <div className="field">
        <div className="field-label">
          <span>{t('set.version', { v: version || '…' })}</span>
          {st.log && <small className="muted mono">{st.log}</small>}
        </div>
        <div className="field-control">
          <div className="path-row">
            <span className={st.state === 'error' ? 'err-text' : ''}>{text}</span>
            <div className="toolbar-spacer" />
            {st.state === 'ready' ? (
              <button className="pill-btn small" onClick={() => api.app.installUpdate()}>
                {t('update.restart')}
              </button>
            ) : (
              <button className="ghost-btn" disabled={['checking', 'downloading', 'dev'].includes(st.state)} onClick={() => api.app.checkUpdate().catch(() => {})}>
                {t('upd.app.check')}
              </button>
            )}
          </div>
          {st.state === 'downloading' && (
            <div className="progress">
              <div className="progress-fill" style={{ width: `${st.percent || 0}%` }} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
