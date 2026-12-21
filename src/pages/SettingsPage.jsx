import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function SettingsPage({ settings, setSettings, notify }) {
  const [apiKey, setApiKey] = useState(settings.apiKey || '');
  const [args, setArgs] = useState(settings.launchArgs || '');
  const [showKey, setShowKey] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setApiKey(settings.apiKey || '');
    setArgs(settings.launchArgs || '');
  }, [settings.apiKey, settings.launchArgs]);

  const run = async (fn, ok) => {
    try {
      const r = await fn();
      if (r) setSettings(r);
      if (ok) notify(ok);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const saveKey = async () => {
    setChecking(true);
    try {
      const s = await api.settings.set({ apiKey: apiKey.trim() });
      setSettings(s);
      if (apiKey.trim()) {
        const user = await api.nexus.validate();
        notify(`Chave válida. Conectado como ${user.name}.`);
      } else notify('Chave removida.');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="settings-page">
      <h2 className="page-title">Configurações</h2>

      <section className="settings-section">
        <h3>Jogo</h3>
        <Field label="Pasta do jogo" hint="A pasta que contém bin, archive e r6.">
          <div className="path-row">
            <span className={`path ${settings.gameDir ? '' : 'empty'}`}>{settings.gameDir || 'Não configurada'}</span>
            <button className="ghost-btn" onClick={() => run(() => api.settings.pickGameDir(), 'Pasta do jogo salva.')}>
              Escolher…
            </button>
          </div>
        </Field>
        <Field label="Executável" hint="Preenchido automaticamente ao escolher a pasta (bin\x64\Cyberpunk2077.exe).">
          <div className="path-row">
            <span className={`path ${settings.exePath ? '' : 'empty'}`}>{settings.exePath || 'Não configurado'}</span>
            <button className="ghost-btn" onClick={() => run(() => api.settings.pickExe(), 'Executável salvo.')}>
              Escolher…
            </button>
          </div>
        </Field>
        <Field label="Argumentos de inicialização" hint="Use -modded se tiver mods do tipo REDmod.">
          <div className="path-row">
            <input value={args} onChange={(e) => setArgs(e.target.value)} placeholder="-modded" />
            <button className="ghost-btn" disabled={args === (settings.launchArgs || '')} onClick={() => run(() => api.settings.set({ launchArgs: args }), 'Argumentos salvos.')}>
              Salvar
            </button>
          </div>
        </Field>
        <Field label="Fechar o ModHub ao iniciar o jogo">
          <button
            className={`switch ${settings.closeOnLaunch ? 'on' : ''}`}
            onClick={() => run(() => api.settings.set({ closeOnLaunch: !settings.closeOnLaunch }))}
          >
            <span className="knob" />
            {settings.closeOnLaunch ? 'Sim' : 'Não'}
          </button>
        </Field>
      </section>

      <section className="settings-section">
        <h3>Nexus Mods</h3>
        <Field
          label="Chave pessoal da API"
          hint={
            <>
              Gere em{' '}
              <a href="https://next.nexusmods.com/settings/api-keys" target="_blank" rel="noreferrer">
                nexusmods.com → Settings → API Keys
              </a>
              . Fica salva só neste computador.
            </>
          }
        >
          <div className="path-row">
            <input type={showKey ? 'text' : 'password'} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Cole sua chave aqui" />
            <button className="ghost-btn" onClick={() => setShowKey(!showKey)}>
              {showKey ? 'Ocultar' : 'Mostrar'}
            </button>
            <button className="pill-btn small" disabled={checking || apiKey === (settings.apiKey || '')} onClick={saveKey}>
              {checking ? 'VERIFICANDO…' : 'SALVAR'}
            </button>
          </div>
        </Field>
      </section>

      <section className="settings-section muted-section">
        <h3>Aparência e idioma</h3>
        <p className="muted">Tema, fonte, idioma (PT-BR / EN) e imagem da página inicial chegam na próxima etapa.</p>
      </section>
    </div>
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
