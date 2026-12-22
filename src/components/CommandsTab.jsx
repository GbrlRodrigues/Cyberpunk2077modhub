import { useState } from 'react';
import { api } from '../api.js';
import { useT } from '../i18n.js';

const uid = () => Math.random().toString(36).slice(2, 10);

/** Aba "Comandos": colar texto, organizar, revisar e salvar. Vai para o overlay do jogo. */
export default function CommandsTab({ mod, notify }) {
  const t = useT();
  const commands = mod.commands || [];
  const [paste, setPaste] = useState('');
  const [preview, setPreview] = useState(null); // { items, notes, keepNotes }
  const [manual, setManual] = useState({ type: 'hotkey', a: '', desc: '' });
  const hasDescription = !!mod.nexus?.description;

  const save = async (next, msgKey) => {
    try {
      await api.mods.update(mod.id, { commands: next });
      if (msgKey) notify(t(msgKey));
    } catch (e) {
      notify(t.server(e.message), 'error');
    }
  };

  const toPreview = (parsed, withNotes) => {
    const known = new Set(commands.map((c) => (c.type === 'console' ? c.code : `${c.keys}|${c.desc}`).toLowerCase()));
    const items = [
      ...parsed.hotkeys.map((h) => ({ id: uid(), type: 'hotkey', keys: h.keys, desc: h.desc })),
      ...parsed.console.map((c) => ({ id: uid(), type: 'console', code: c.code, desc: c.desc })),
    ].map((x) => ({ ...x, pick: !known.has((x.type === 'console' ? x.code : `${x.keys}|${x.desc}`).toLowerCase()) }));
    setPreview({ items, notes: withNotes ? parsed.notes : '', keepNotes: false });
    if (!items.length) notify(t('cmd.nothingFound'), 'warn');
  };

  const organize = async () => toPreview(await api.commands.parse(paste), true);
  const suggest = async () => toPreview(await api.commands.suggest(mod.id), false);

  const addPicked = async () => {
    const picked = preview.items.filter((x) => x.pick).map(({ pick, ...x }) => x);
    await save([...commands, ...picked], 'cmd.added');
    if (preview.keepNotes && preview.notes) {
      await api.mods.update(mod.id, { notes: [mod.notes, preview.notes].filter(Boolean).join('\n\n') });
    }
    setPreview(null);
    setPaste('');
  };

  const addManual = () => {
    if (!manual.a.trim()) return;
    const item =
      manual.type === 'hotkey'
        ? { id: uid(), type: 'hotkey', keys: manual.a.trim(), desc: manual.desc.trim() }
        : { id: uid(), type: 'console', code: manual.a.trim(), desc: manual.desc.trim() };
    save([...commands, item], 'cmd.added');
    setManual({ ...manual, a: '', desc: '' });
  };

  const update = (id, patch) => save(commands.map((c) => ((c.id || c.code || c.keys) === id ? { ...c, ...patch } : c)));
  const remove = (id) => save(commands.filter((c) => (c.id || c.code || c.keys) !== id));
  const copy = (text) => {
    navigator.clipboard.writeText(text);
    notify(t('cmd.copied'));
  };

  const hotkeys = commands.filter((c) => c.type === 'hotkey');
  const consoleCmds = commands.filter((c) => c.type === 'console');

  return (
    <div className="commands">
      <p className="muted small">{t('cmd.intro')}</p>

      {hotkeys.length > 0 && (
        <section>
          <h4 className="cmd-title">{t('cmd.hotkeys')}</h4>
          {hotkeys.map((c) => {
            const id = c.id || c.keys;
            return (
              <div key={id} className="cmd-row">
                <span className="kbd">{c.keys}</span>
                <input className="cmd-desc" defaultValue={c.desc} onBlur={(e) => e.target.value !== c.desc && update(id, { desc: e.target.value })} />
                <button className="ghost-btn small" onClick={() => remove(id)} title={t('cmd.remove')}>
                  ✕
                </button>
              </div>
            );
          })}
        </section>
      )}

      {consoleCmds.length > 0 && (
        <section>
          <h4 className="cmd-title">{t('cmd.console')}</h4>
          {consoleCmds.map((c) => {
            const id = c.id || c.code;
            return (
              <div key={id} className="cmd-row console">
                <code className="cmd-code">{c.code}</code>
                <input className="cmd-desc" defaultValue={c.desc} placeholder={t('cmd.descPlaceholder')} onBlur={(e) => e.target.value !== c.desc && update(id, { desc: e.target.value })} />
                <button className="ghost-btn small" onClick={() => copy(c.code)}>
                  {t('cmd.copy')}
                </button>
                <button className="ghost-btn small" onClick={() => remove(id)} title={t('cmd.remove')}>
                  ✕
                </button>
              </div>
            );
          })}
        </section>
      )}

      {!commands.length && !preview && <p className="muted">{t('cmd.empty')}</p>}

      {preview ? (
        <div className="cmd-preview">
          <h4 className="cmd-title">{t('cmd.review')}</h4>
          {preview.items.map((x) => (
            <label key={x.id} className="cmd-row pick">
              <input type="checkbox" checked={x.pick} onChange={() => setPreview({ ...preview, items: preview.items.map((y) => (y.id === x.id ? { ...y, pick: !y.pick } : y)) })} />
              {x.type === 'hotkey' ? <span className="kbd">{x.keys}</span> : <code className="cmd-code">{x.code}</code>}
              <span className="cmd-desc-text">{x.desc}</span>
            </label>
          ))}
          {preview.notes && (
            <label className="cmd-keepnotes">
              <input type="checkbox" checked={preview.keepNotes} onChange={() => setPreview({ ...preview, keepNotes: !preview.keepNotes })} />
              {t('cmd.keepNotes')}
            </label>
          )}
          <div className="dialog-actions">
            <button className="ghost-btn" onClick={() => setPreview(null)}>
              {t('cancel')}
            </button>
            <button className="pill-btn small" disabled={!preview.items.some((x) => x.pick) && !preview.keepNotes} onClick={addPicked}>
              {t('cmd.addPicked')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="cmd-paste">
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t('cmd.pastePlaceholder')} />
            <div className="cmd-paste-actions">
              <button className="pill-btn small" disabled={!paste.trim()} onClick={organize}>
                {t('cmd.organize')}
              </button>
              {hasDescription && (
                <button className="ghost-btn" onClick={suggest}>
                  {t('cmd.suggest')}
                </button>
              )}
            </div>
          </div>
          <div className="cmd-manual">
            <select value={manual.type} onChange={(e) => setManual({ ...manual, type: e.target.value })}>
              <option value="hotkey">{t('cmd.type.hotkey')}</option>
              <option value="console">{t('cmd.type.console')}</option>
            </select>
            <input
              className={manual.type === 'console' ? 'mono' : ''}
              value={manual.a}
              onChange={(e) => setManual({ ...manual, a: e.target.value })}
              placeholder={manual.type === 'hotkey' ? 'Ctrl + F5' : 'Game.AddToInventory("Items.money", 1000)'}
            />
            <input value={manual.desc} onChange={(e) => setManual({ ...manual, desc: e.target.value })} placeholder={t('cmd.descPlaceholder')} />
            <button className="ghost-btn" disabled={!manual.a.trim()} onClick={addManual}>
              {t('cmd.add')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
