import { LEVELS } from '@cargonova/core';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { Manifest } from '../components/Manifest';
import { ErrorNote, PageHeader, Spinner, useAsync } from '../components/ui';

export function PratichePage() {
  const [q, setQ] = useState('');
  const [stato, setStato] = useState('');
  const [livello, setLivello] = useState('');
  const list = useAsync(() => api.pratiche(Object.fromEntries(Object.entries({ q, stato, livello }).filter(([, v]) => v))), [q, stato, livello]);

  return (
    <>
      <PageHeader title="Pratiche" subtitle="Cerca per cliente o numero file, filtra per stato e livello." />
      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_180px_240px]">
        <label className="relative">
          <span className="sr-only">Cerca</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden />
          <input className="field pl-9" placeholder="Cliente o numero file" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select className="field" value={stato} onChange={(e) => setStato(e.target.value)} aria-label="Stato">
          <option value="">Tutti gli stati</option>
          <option value="bozza">Bozza</option>
          <option value="attiva">Attiva</option>
          <option value="chiusa">Chiusa</option>
          <option value="persa">Persa</option>
        </select>
        <select className="field" value={livello} onChange={(e) => setLivello(e.target.value)} aria-label="Livello">
          <option value="">Tutti i livelli</option>
          {LEVELS.map((l) => (
            <option key={l.n} value={l.n}>
              {l.n}. {l.area} · {l.name}
            </option>
          ))}
        </select>
      </div>
      <ErrorNote error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Spinner label="Carico" /> : <Manifest rows={list.data ?? []} />}
    </>
  );
}
