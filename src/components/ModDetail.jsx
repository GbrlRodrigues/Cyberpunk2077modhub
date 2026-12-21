import { useEffect, useState } from 'react';
import { api, coverUrl, formatDate, formatSize, KIND_LABEL } from '../api.js';
import { CloseIcon, PuzzleIcon } from './Icons.jsx';

export default function ModDetail({ mod, onClose, notify, hasApiKey }) {
  const [tab, setTab] = useState('sobre');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(mod.notes || '');
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [relink, setRelink] = useState(false);
  const [enableConflicts, setEnableConflicts] = useState(null);

  useEffect(() => setNotes(mod.notes || ''), [mod.id]);

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      await fn();
      if (okMsg) notify(okMsg);
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    if (mod.enabled) return run(() => api.mods.disable(mod.id), 'Mod desligado.');
    const conflicts = await api.mods.enableConflicts(mod.id).catch(() => []);
    if (conflicts.length) setEnableConflicts(conflicts);
    else run(() => api.mods.enable(mod.id), 'Mod ligado.');
  };

  const uninstall = () =>
    run(async () => {
      await api.mods.uninstall(mod.id);
      onClose();
    }, 'Mod desinstalado.');

  const cover = coverUrl(mod);
  const nx = mod.nexus;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="detail" onClick={(e) => e.stopPropagation()}>
        <button className="detail-close" onClick={onClose} title="Fechar">
          <CloseIcon width={22} height={22} />
        </button>

        <div className="detail-head">
          <div className="detail-cover">{cover ? <img src={cover} alt="" /> : <PuzzleIcon width={72} height={72} />}</div>
          <div className="detail-info">
            <h1>{nx?.name || mod.name}</h1>
            <div className="chips">
              {nx?.category && <span className="chip strong">{nx.category}</span>}
              {mod.kinds.map((k) => (
                <span key={k} className="chip">
                  {KIND_LABEL[k] || k}
                </span>
              ))}
            </div>
            <dl className="facts">
              {nx?.author && (
                <>
                  <dt>Autor</dt>
                  <dd>{nx.author}</dd>
                </>
              )}
              {nx?.version && (
                <>
                  <dt>Versão</dt>
                  <dd>{nx.version}</dd>
                </>
              )}
              <dt>Instalado em</dt>
              <dd>{formatDate(mod.installedAt, true)}</dd>
              <dt>Tamanho</dt>
              <dd>
                {formatSize(mod.size)} · {mod.files.length} arquivo(s)
              </dd>
              {mod.sourceFile && (
                <>
                  <dt>Origem</dt>
                  <dd className="mono">{mod.sourceFile}</dd>
                </>
              )}
            </dl>
            <div className="detail-actions">
              <button className={`switch ${mod.enabled ? 'on' : ''}`} disabled={busy} onClick={toggle}>
                <span className="knob" />
                {mod.enabled ? 'Ligado' : 'Desligado'}
              </button>
              {nx?.url && (
                <a className="ghost-btn" href={nx.url} target="_blank" rel="noreferrer">
                  Abrir no Nexus
                </a>
              )}
              {nx?.status === 'ok' && hasApiKey && !relink && (
                <button className="ghost-btn" onClick={() => setRelink(true)} title="Vincular a outra página do Nexus">
                  Trocar vínculo
                </button>
              )}
              {nx?.modId && hasApiKey && (
                <button className="ghost-btn" disabled={busy} onClick={() => run(() => api.mods.refreshNexus(mod.id), 'Informações atualizadas.')}>
                  Atualizar informações
                </button>
              )}
              <button className="ghost-btn" onClick={() => api.mods.openFolder(mod.id)}>
                Mostrar arquivos
              </button>
              {mod.source === 'importado' && mod.enabled && (
                <button className="ghost-btn" disabled={busy} onClick={() => setConfirmForget(true)} title="Remove do ModHub sem apagar arquivos">
                  Parar de gerenciar
                </button>
              )}
              <button className="danger-btn" disabled={busy} onClick={() => setConfirmUninstall(true)}>
                Desinstalar
              </button>
            </div>
          </div>
        </div>

        {(!nx || nx.status !== 'ok' || relink) && (
          <div className="link-box">
            <div>
              <strong>
                {relink ? 'Vincular a outra página do Nexus.' : nx?.status === 'falhou' ? 'Não consegui buscar os dados no Nexus.' : 'Mod sem vínculo com o Nexus.'}
              </strong>
              <span className="muted">
                {hasApiKey
                  ? ' Cole o link da página do mod para buscar capa, categoria e descrição.'
                  : ' Configure sua chave da API do Nexus nas Configurações para buscar capa e categoria.'}
              </span>
            </div>
            {hasApiKey && (
              <div className="link-row">
                <input placeholder="https://www.nexusmods.com/cyberpunk2077/mods/…" value={link} onChange={(e) => setLink(e.target.value)} />
                <button className="pill-btn small" disabled={!link || busy} onClick={() =>
                    run(async () => {
                      await api.mods.linkNexus(mod.id, link);
                      setRelink(false);
                      setLink('');
                    }, 'Vinculado ao Nexus.')
                  }
                >
                  VINCULAR
                </button>
              </div>
            )}
          </div>
        )}

        <nav className="tabs">
          {[
            ['sobre', 'Sobre'],
            ['arquivos', `Arquivos (${mod.files.length})`],
            ['notas', 'Anotações'],
          ].map(([id, label]) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>

        <div className="tab-body">
          {tab === 'sobre' && (
            <div>
              {nx?.summary ? <p className="summary">{nx.summary}</p> : <p className="muted">Sem descrição ainda.</p>}
              <p className="muted small">Comandos, galeria de imagens e requisitos entram na próxima etapa.</p>
            </div>
          )}
          {tab === 'arquivos' && (
            <ul className="file-list mono">
              {mod.files.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          {tab === 'notas' && (
            <div className="notes">
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Cole aqui os comandos ou qualquer anotação sobre o mod…" />
              <button className="pill-btn small" disabled={notes === (mod.notes || '')} onClick={() => run(() => api.mods.update(mod.id, { notes }), 'Anotações salvas.')}>
                SALVAR
              </button>
            </div>
          )}
        </div>

        {confirmUninstall && (
          <Confirm
            title="Desinstalar este mod?"
            text="Todos os arquivos que ele instalou serão apagados, inclusive configurações que ele criou. Se ele tinha substituído arquivos de outro mod, esses arquivos voltam para o lugar."
            confirmLabel="DESINSTALAR"
            danger
            onCancel={() => setConfirmUninstall(false)}
            onConfirm={() => {
              setConfirmUninstall(false);
              uninstall();
            }}
          />
        )}
        {confirmForget && (
          <Confirm
            title="Parar de gerenciar?"
            text="O mod sai do ModHub, mas nenhum arquivo é apagado do jogo. Ele volta a aparecer em Importar existentes, e você pode arrastar o zip dele para reconhecê-lo direito."
            confirmLabel="PARAR DE GERENCIAR"
            onCancel={() => setConfirmForget(false)}
            onConfirm={() => {
              setConfirmForget(false);
              run(async () => {
                await api.mods.forget(mod.id);
                onClose();
              }, 'O ModHub parou de gerenciar este mod.');
            }}
          />
        )}
        {enableConflicts && (
          <Confirm
            title="Ligar e sobrescrever?"
            text={<ConflictList conflicts={enableConflicts} intro="Ao ligar este mod, ele vai substituir arquivos de:" />}
            confirmLabel="LIGAR"
            onCancel={() => setEnableConflicts(null)}
            onConfirm={() => {
              setEnableConflicts(null);
              run(() => api.mods.enable(mod.id), 'Mod ligado.');
            }}
          />
        )}
      </div>
    </div>
  );
}

export function ConflictList({ conflicts, intro }) {
  return (
    <div className="conflicts">
      <p>{intro}</p>
      {conflicts.map((c) => (
        <details key={c.owner}>
          <summary>
            <b>{c.name}</b> — {c.files.length} arquivo(s)
          </summary>
          <ul className="mono small">
            {c.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </details>
      ))}
      <p className="muted small">Nada é perdido: os arquivos substituídos ficam guardados e voltam se você desligar ou desinstalar este mod.</p>
    </div>
  );
}

export function Confirm({ title, text, confirmLabel, danger, onCancel, onConfirm }) {
  return (
    <div className="overlay inner" onClick={onCancel}>
      <div className="dialog small" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <div className="dialog-text">{text}</div>
        <div className="dialog-actions">
          <button className="ghost-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button className={danger ? 'danger-btn solid' : 'pill-btn small'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
