import { useEffect, useState } from 'react';
import { api, KIND_LABEL } from '../api.js';

/**
 * Lista mods instalados à mão (já agrupados pelo app) e deixa:
 *  - escolher quais passar a gerenciar;
 *  - juntar itens que são do mesmo mod mas o app não agrupou.
 */
export default function ImportDialog({ onClose, notify }) {
  const [entries, setEntries] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.scan
      .unmanaged()
      .then((list) => {
        setEntries(list);
        setPicked(new Set(list.map((e) => e.id)));
      })
      .catch((e) => {
        notify(e.message, 'error');
        onClose();
      });
  }, []);

  const toggle = (id) => {
    const next = new Set(picked);
    next.has(id) ? next.delete(id) : next.add(id);
    setPicked(next);
  };

  /** Junta os selecionados num item só. */
  const merge = () => {
    const chosen = entries.filter((e) => picked.has(e.id));
    if (chosen.length < 2) return;
    const name = chosen.map((e) => e.name).sort((a, b) => (/\s/.test(b) ? 1 : 0) - (/\s/.test(a) ? 1 : 0) || b.length - a.length)[0];
    const merged = {
      id: chosen.map((e) => e.id).join('+'),
      name,
      kinds: [...new Set(chosen.flatMap((e) => e.kinds))],
      files: chosen.flatMap((e) => e.files),
      rels: chosen.flatMap((e) => e.rels),
      ownedDirs: chosen.flatMap((e) => e.ownedDirs || []),
      merged: true,
    };
    const rest = entries.filter((e) => !picked.has(e.id));
    setEntries([merged, ...rest]);
    setPicked(new Set([merged.id]));
  };

  const adopt = async () => {
    setBusy(true);
    try {
      const chosen = entries.filter((e) => picked.has(e.id));
      await api.scan.adopt(chosen);
      notify(`${chosen.length} mod(s) importado(s).`);
      onClose();
    } catch (e) {
      notify(e.message, 'error');
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog wide" onClick={(e) => e.stopPropagation()}>
        <h2>Importar mods já instalados</h2>
        <p className="muted">
          O app agrupou os arquivos que parecem ser do mesmo mod. Se algo ficou separado, marque os itens e use{' '}
          <b>Juntar selecionados</b>.
        </p>
        <div className="tip">
          💡 <b>Ainda tem os zips?</b> Arrastar o zip de um mod já instalado para a janela é o jeito mais preciso: o app
          compara arquivo por arquivo, reconhece o mod inteiro e não copia nada.
        </div>
        {!entries ? (
          <p>Procurando…</p>
        ) : entries.length === 0 ? (
          <p>Nada para importar: todos os mods da pasta já estão no ModHub.</p>
        ) : (
          <div className="import-list">
            {entries.map((e) => (
              <label key={e.id} className={`import-row ${e.merged ? 'merged' : ''}`}>
                <input type="checkbox" checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
                <span className="import-name">{e.name}</span>
                <span className="import-meta">
                  {e.kinds.map((k) => (
                    <span key={k} className="chip">
                      {KIND_LABEL[k] || k}
                    </span>
                  ))}
                  <span className="muted small">{e.files.length} arquivo(s)</span>
                </span>
                <span className="muted mono import-rels">{e.rels.join('  ·  ')}</span>
              </label>
            ))}
          </div>
        )}
        <div className="dialog-actions">
          <button className="ghost-btn" disabled={!entries || picked.size < 2} onClick={merge} title="Marque 2 ou mais itens do mesmo mod">
            Juntar selecionados
          </button>
          <div className="toolbar-spacer" />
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
