import { useMemo, useState } from 'react';
import { api, coverUrl } from '../api.js';
import { useT } from '../i18n.js';
import { SearchIcon, PuzzleIcon } from '../components/Icons.jsx';
import ImportDialog from '../components/ImportDialog.jsx';

const categoryOf = (m) => m.nexus?.category || '';

export default function ModsPage({ mods, onOpen, notify, gameReady, requirements = {}, hasApiKey, collections = [] }) {
  const t = useT();
  const [checking, setChecking] = useState(false);
  const updates = mods.filter((m) => m.updateInfo?.available).length;
  const withMissing = mods.filter((m) => m.enabled && (requirements[m.id] || []).some((r) => r.ok === false && !r.optional)).length;
  const checkUpdates = async () => {
    setChecking(true);
    try {
      const r = await api.mods.checkUpdates();
      notify(r.available ? t('upd.found', { n: r.available }) : t('upd.none', { n: r.checked }));
    } catch (e) {
      notify(t.server(e.message), 'error');
    } finally {
      setChecking(false);
    }
  };
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recentes');
  const [category, setCategory] = useState('todas');
  const [status, setStatus] = useState('todos');
  const [collection, setCollection] = useState('todas');
  const inCollection = useMemo(() => new Set(collections.find((c) => c.slug === collection)?.mods.map((m) => m.installed)), [collections, collection]);
  const withMods = collections.filter((c) => c.mods.some((m) => m.installed));
  const [importing, setImporting] = useState(false);

  const categories = useMemo(() => [...new Set(mods.map(categoryOf))].sort((a, b) => a.localeCompare(b, t.locale)), [mods]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = mods.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q) && !(m.nexus?.name || '').toLowerCase().includes(q)) return false;
      if (category !== 'todas' && categoryOf(m) !== category) return false;
      if (collection !== 'todas' && !inCollection.has(m.id)) return false;
      if (status === 'ativos' && !m.enabled) return false;
      if (status === 'desligados' && m.enabled) return false;
      if (status === 'atualizacao' && !m.updateInfo?.available) return false;
      if (status === 'requisitos' && !(requirements[m.id] || []).some((r) => r.ok === false && !r.optional)) return false;
      return true;
    });
    const byName = (a, b) => (a.nexus?.name || a.name).localeCompare(b.nexus?.name || b.name, t.locale);
    const byDate = (a, b) => new Date(b.installedAt) - new Date(a.installedAt);
    if (sort === 'recentes') list.sort(byDate);
    if (sort === 'antigos') list.sort((a, b) => -byDate(a, b));
    if (sort === 'az') list.sort(byName);
    if (sort === 'za') list.sort((a, b) => -byName(a, b));
    if (sort === 'categoria') list.sort((a, b) => categoryOf(a).localeCompare(categoryOf(b), t.locale) || byName(a, b));
    return list;
  }, [mods, query, sort, category, status, requirements, collection, inCollection]);

  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      notify(t.server(e.message), 'error');
    }
  };

  return (
    <div className="mods-page page-enter">
      <div className="toolbar">
        <label className="search">
          <SearchIcon width={18} height={18} />
          <input placeholder={t('mods.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select value={sort} onChange={(e) => setSort(e.target.value)} title={t('mods.sort')}>
          <option value="recentes">{t('mods.sort.recent')}</option>
          <option value="antigos">{t('mods.sort.old')}</option>
          <option value="az">{t('mods.sort.az')}</option>
          <option value="za">{t('mods.sort.za')}</option>
          <option value="categoria">{t('mods.sort.category')}</option>
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} title={t('mods.category')}>
          <option value="todas">{t('mods.allCategories')}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c || t('mods.noCategory')}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} title={t('mods.status')}>
          <option value="todos">{t('mods.status.all')}</option>
          <option value="ativos">{t('mods.status.on')}</option>
          <option value="desligados">{t('mods.status.off')}</option>
          <option value="atualizacao">{t('mods.status.updates')}</option>
          <option value="requisitos">{t('mods.status.reqs')}</option>
        </select>
        {withMods.length > 0 && (
          <select value={collection} onChange={(e) => setCollection(e.target.value)} title={t('col.title')}>
            <option value="todas">{t('col.filterAll')}</option>
            {withMods.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <div className="toolbar-spacer" />
        {hasApiKey && (
          <button className="ghost-btn" disabled={checking} onClick={checkUpdates}>
            {checking ? t('upd.checking') : t('upd.check')}
          </button>
        )}
        <button className="ghost-btn" disabled={!gameReady} onClick={() => setImporting(true)}>
          {t('mods.import')}
        </button>
        <button className="ghost-btn" disabled={!gameReady} onClick={() => run(() => api.install.pickFolder())}>
          {t('mods.installFolder')}
        </button>
        <button className="pill-btn small" disabled={!gameReady} onClick={() => run(() => api.install.pick())}>
          {t('mods.install')}
        </button>
      </div>

      {(updates > 0 || withMissing > 0) && (
        <div className="summary-chips">
          {updates > 0 && (
            <button className="chip-btn upd" onClick={() => setStatus('atualizacao')}>
              ⬆ {t('upd.summary', { n: updates })}
            </button>
          )}
          {withMissing > 0 && (
            <button className="chip-btn warn" onClick={() => setStatus('requisitos')}>
              ! {t('req.summary', { n: withMissing })}
            </button>
          )}
        </div>
      )}

      {mods.length === 0 ? (
        <div className="empty">
          <PuzzleIcon width={64} height={64} />
          <h2>{t('mods.empty.title')}</h2>
          <p dangerouslySetInnerHTML={{ __html: `${t('mods.empty.text1')}<br/>${t('mods.empty.text2')}` }} />
        </div>
      ) : (
        <div className="grid">
          {visible.map((m, i) => (
            <ModCard key={m.id} mod={m} index={i} onClick={() => onOpen(m.id)} missing={m.enabled && (requirements[m.id] || []).some((r) => r.ok === false && !r.optional)} />
          ))}
          {visible.length === 0 && <div className="muted no-results">{t('mods.noResults')}</div>}
        </div>
      )}

      {importing && <ImportDialog onClose={() => setImporting(false)} notify={notify} />}
    </div>
  );
}

function ModCard({ mod, onClick, index, missing }) {
  const t = useT();
  const cover = coverUrl(mod);
  return (
    <button className={`card ${mod.enabled ? '' : 'disabled'}`} onClick={onClick} style={{ animationDelay: `${Math.min(index, 20) * 25}ms` }}>
      <div className="card-img">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <PuzzleIcon className="card-placeholder" width={54} height={54} />}
        {!mod.enabled && <span className="tag off">{t('mods.off')}</span>}
        {mod.nexus?.category && <span className="tag cat">{mod.nexus.category}</span>}
        <span className="card-badges">
          {mod.updateInfo?.available && (
            <span className="badge-pill upd" title={t('upd.available', { from: mod.installedVersion || '?', to: mod.updateInfo.latestVersion })}>
              ⬆
            </span>
          )}
          {missing && (
            <span className="badge-pill warn" title={t('req.cardHint')}>
              !
            </span>
          )}
        </span>
      </div>
      <div className="card-name">
        <span className="card-title">{mod.nexus?.name || mod.name}</span>
        <span className="card-kinds">{mod.kinds.map((k) => t(`kind.${k}`)).join(' · ')}</span>
      </div>
    </button>
  );
}
