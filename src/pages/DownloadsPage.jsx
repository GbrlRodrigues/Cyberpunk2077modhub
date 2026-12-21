import { api, formatSize, timeAgo } from '../api.js';
import { ConflictList } from '../components/ModDetail.jsx';
import { DownloadIcon } from '../components/Icons.jsx';

const STATUS = {
  'na-fila': 'Na fila',
  extraindo: 'Extraindo',
  analisando: 'Analisando',
  aguardando: 'Aguardando confirmação',
  instalando: 'Instalando',
  concluido: 'Instalado',
  erro: 'Erro',
  cancelado: 'Cancelado',
};
const FINISHED = ['concluido', 'erro', 'cancelado'];

export default function DownloadsPage({ activity, notify, onOpenMod, gameReady }) {
  const active = activity.filter((a) => !FINISHED.includes(a.status));
  const done = activity.filter((a) => FINISHED.includes(a.status));

  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <div className="downloads-page">
      <div className="toolbar">
        <h2 className="page-title">Instalações</h2>
        <div className="toolbar-spacer" />
        <button className="ghost-btn" disabled={!done.length} onClick={() => run(() => api.activity.clear())}>
          Limpar histórico
        </button>
        <button className="pill-btn small" disabled={!gameReady} onClick={() => run(() => api.install.pick())}>
          + INSTALAR
        </button>
      </div>

      {activity.length === 0 && (
        <div className="empty">
          <DownloadIcon width={64} height={64} />
          <h2>Nada por aqui</h2>
          <p>Arraste arquivos de mods para a janela para instalar.</p>
        </div>
      )}

      {active.length > 0 && <h3 className="section-title">Em andamento</h3>}
      {active.map((a) => (
        <div key={a.id} className={`activity ${a.status}`}>
          <div className="activity-head">
            <strong>{a.name}</strong>
            <span className="status">{STATUS[a.status] || a.status}</span>
          </div>
          {['extraindo', 'analisando', 'instalando', 'na-fila'].includes(a.status) && (
            <div className="progress">
              <div className={`progress-fill ${a.percent ? '' : 'indeterminate'}`} style={{ width: a.percent ? `${a.percent}%` : undefined }} />
            </div>
          )}
          {a.status === 'aguardando' && a.plan && (
            <div className="activity-confirm">
              {a.plan.absorb?.count > 0 && (
                <p className="muted small">{a.plan.absorb.count} arquivo(s) idênticos já estavam no jogo e só serão reconhecidos, sem copiar.</p>
              )}
              <ConflictList conflicts={a.plan.conflicts} intro={`Este mod (${a.plan.fileCount} arquivo(s), ${formatSize(a.plan.size)}) vai substituir arquivos de:`} />
              <div className="dialog-actions">
                <button className="ghost-btn" onClick={() => run(() => api.install.cancel(a.id))}>
                  Cancelar
                </button>
                <button className="pill-btn small" onClick={() => run(() => api.install.confirm(a.id))}>
                  INSTALAR MESMO ASSIM
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {done.length > 0 && <h3 className="section-title">Últimos instalados</h3>}
      {done.map((a) => (
        <div key={a.id} className={`activity ${a.status}`}>
          <div className="activity-head">
            {a.modId ? (
              <button className="link" onClick={() => onOpenMod(a.modId)}>
                {a.name}
              </button>
            ) : (
              <strong>{a.name}</strong>
            )}
            <span className="status">{STATUS[a.status]}</span>
            <span className="muted small">{timeAgo(a.finishedAt || a.startedAt)}</span>
          </div>
          {a.message && <div className="activity-msg">{a.message}</div>}
        </div>
      ))}
    </div>
  );
}
