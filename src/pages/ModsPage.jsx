import { useMemo, useState } from 'react';
import { api, coverUrl, KIND_LABEL } from '../api.js';
import { SearchIcon, PuzzleIcon } from '../components/Icons.jsx';
import ImportDialog from '../components/ImportDialog.jsx';

const categoryOf = (m) => m.nexus?.category || 'Sem categoria';

export default function ModsPage({ mods, onOpen, notify, gameReady }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recentes');
  const [category, setCategory] = useState('todas');
  const [status, setStatus] = useState('todos');
  const [importing, setImporting] = useState(false);

  const categories = useMemo(() => [...new Set(mods.map(categoryOf))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [mods]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = mods.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q) && !(m.nexus?.name || '').toLowerCase().includes(q)) return false;
      if (category !== 'todas' && categoryOf(m) !== category) return false;
      if (status === 'ativos' && !m.enabled) return false;
      if (status === 'desligados' && m.enabled) return false;
      return true;
    });
    const byName = (a, b) => (a.nexus?.name || a.name).localeCompare(b.nexus?.name || b.name, 'pt-BR');
    const byDate = (a, b) => new Date(b.installedAt) - new Date(a.installedAt);
    if (sort === 'recentes') list.sort(byDate);
    if (sort === 'antigos') list.sort((a, b) => -byDate(a, b));
    if (sort === 'az') list.sort(byName);
    if (sort === 'za') list.sort((a, b) => -byName(a, b));
    if (sort === 'categoria') list.sort((a, b) => categoryOf(a).localeCompare(categoryOf(b), 'pt-BR') || byName(a, b));
    return list;
  }, [mods, query, sort, category, status]);

  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <div className="mods-page">
      <div className="toolbar">
        <label className="search">
          <SearchIcon width={18} height={18} />
          <input placeholder="Buscar mod…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select value={sort} onChange={(e) => setSort(e.target.value)} title="Ordenar">
          <option value="recentes">Mais recentes</option>
          <option value="antigos">Mais antigos</option>
          <option value="az">Nome (A–Z)</option>
          <option value="za">Nome (Z–A)</option>
          <option value="categoria">Categoria</option>
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} title="Categoria">
          <option value="todas">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} title="Situação">
          <option value="todos">Todos</option>
          <option value="ativos">Ativos</option>
          <option value="desligados">Desligados</option>
        </select>
        <div className="toolbar-spacer" />
        <button className="ghost-btn" disabled={!gameReady} onClick={() => setImporting(true)}>
          Importar existentes
        </button>
        <button className="ghost-btn" disabled={!gameReady} onClick={() => run(() => api.install.pickFolder())}>
          Instalar pasta
        </button>
        <button className="pill-btn small" disabled={!gameReady} onClick={() => run(() => api.install.pick())}>
          + INSTALAR
        </button>
      </div>

      {mods.length === 0 ? (
        <div className="empty">
          <PuzzleIcon width={64} height={64} />
          <h2>Nenhum mod por aqui ainda</h2>
          <p>
            Arraste um arquivo <b>.zip</b>, <b>.7z</b> ou <b>.rar</b> para a janela, ou use <b>+ Instalar</b>.
            <br />
            Já tem mods instalados à mão? Use <b>Importar existentes</b>.
          </p>
        </div>
      ) : (
        <div className="grid">
          {visible.map((m) => (
            <ModCard key={m.id} mod={m} onClick={() => onOpen(m.id)} />
          ))}
          {visible.length === 0 && <div className="muted no-results">Nenhum mod com esses filtros.</div>}
        </div>
      )}

      {importing && <ImportDialog onClose={() => setImporting(false)} notify={notify} />}
    </div>
  );
}

function ModCard({ mod, onClick }) {
  const cover = coverUrl(mod);
  return (
    <button className={`card ${mod.enabled ? '' : 'disabled'}`} onClick={onClick}>
      <div className="card-img">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <PuzzleIcon className="card-placeholder" width={54} height={54} />}
        {!mod.enabled && <span className="tag off">DESLIGADO</span>}
        {mod.nexus?.category && <span className="tag cat">{mod.nexus.category}</span>}
      </div>
      <div className="card-name">
        <span className="card-title">{mod.nexus?.name || mod.name}</span>
        <span className="card-kinds">{mod.kinds.map((k) => KIND_LABEL[k] || k).join(' · ')}</span>
      </div>
    </button>
  );
}
