import { useEffect, useState } from 'react';
import { api, KIND_LABEL } from '../api.js';

/** Lista mods instalados à mão e deixa escolher quais passar a gerenciar. */
export default function ImportDialog({ onClose, notify }) {
  const [entries, setEntries] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.scan
      .unmanaged()
      .then((list) => {
        setEntries(list);
        setPicked(new Set(list.map((e) => e.rel)));
      })
      .catch((e) => {
        notify(e.message, 'error');
        onClose();
      });
  }, []);

  const toggle = (rel) => {
    const next = new Set(picked);
    next.has(rel) ? next.delete(rel) : next.add(rel);
    setPicked(next);
  };

  const adopt = async () => {
    setBusy(true);
    try {
      const chosen = entries.filter((e) => picked.has(e.rel));
      await api.scan.adopt(chosen);
      notify(`${chosen.length} mod(s) importado(s). Vincule cada um ao Nexus pela página de detalhes.`);
      onClose();
    } catch (e) {
      notify(e.message, 'error');
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Importar mods já instalados</h2>
        <p className="muted">
          Estes itens estão na pasta do jogo mas o ModHub ainda não os conhece. Depois de importados, você pode desligar e
          desinstalar pelo app normalmente.
        </p>
        {!entries ? (
          <p>Procurando…</p>
        ) : entries.length === 0 ? (
          <p>Nada para importar: todos os mods da pasta já estão no ModHub.</p>
        ) : (
          <div className="import-list">
            {entries.map((e) => (
              <label key={e.rel} className="import-row">
                <input type="checkbox" checked={picked.has(e.rel)} onChange={() => toggle(e.rel)} />
                <span className="import-name">{e.name}</span>
                <span className="chip">{KIND_LABEL[e.kind] || e.kind}</span>
                <span className="muted mono">{e.rel}</span>
              </label>
            ))}
          </div>
        )}
        <div className="dialog-actions">
          <button className="ghost-btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="pill-btn small" disabled={!entries?.length || !picked.size || busy} onClick={adopt}>
            IMPORTAR {picked.size || ''}
          </button>
        </div>
      </div>
    </div>
  );
}
