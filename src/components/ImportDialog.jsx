import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useT } from '../i18n.js';
import Overlay from './Overlay.jsx';

/**
 * Lista mods instalados à mão (já agrupados pelo app) e deixa:
 *  - escolher quais passar a gerenciar;
 *  - juntar itens que são do mesmo mod mas o app não agrupou.
 */
export default function ImportDialog({ onClose, notify }) {
  const t = useT();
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
        notify(t.server(e.message), 'error');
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
      notify(t('import.done', { n: chosen.length }));
      onClose();
    } catch (e) {
      notify(t.server(e.message), 'error');
      setBusy(false);
    }
  };

  return (
    <Overlay onClose={onClose}>
      <div className="dialog wide pop" onClick={(e) => e.stopPropagation()}>
        <h2>{t('import.title')}</h2>
        <p className="muted" dangerouslySetInnerHTML={{ __html: t('import.text') }} />
        <div className="tip" dangerouslySetInnerHTML={{ __html: t('import.tip') }} />
        {!entries ? (
          <p>{t('import.searching')}</p>
        ) : entries.length === 0 ? (
          <p>{t('import.nothing')}</p>
        ) : (
          <div className="import-list">
            {entries.map((e) => (
              <label key={e.id} className={`import-row ${e.merged ? 'merged' : ''}`}>
                <input type="checkbox" checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
                <span className="import-name">{e.name}</span>
                <span className="import-meta">
                  {e.kinds.map((k) => (
                    <span key={k} className="chip">
                      {t(`kind.${k}`)}
                    </span>
                  ))}
                  <span className="muted small">{t('import.files', { n: e.files.length })}</span>
                </span>
                <span className="muted mono import-rels">{e.rels.join('  ·  ')}</span>
              </label>
            ))}
          </div>
        )}
        <div className="dialog-actions">
          <button className="ghost-btn" disabled={!entries || picked.size < 2} onClick={merge} title={t('import.mergeHint')}>
            {t('import.merge')}
          </button>
          <div className="toolbar-spacer" />
          <button className="ghost-btn" onClick={onClose}>
            {t('import.cancel')}
          </button>
          <button className="pill-btn small" disabled={!entries?.length || !picked.size || busy} onClick={adopt}>
            {t('import.go', { n: picked.size || '' })}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
