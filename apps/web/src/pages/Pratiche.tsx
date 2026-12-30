import { t, ts } from '../i18n';
import { VaiAlManuale } from '../components/Aiuto';
import { LEVELS } from '@cargonova/core';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { Manifest } from '../components/Manifest';
import { ErrorNote, MacroTabs, PageHeader, Scheletro, useAsync } from '../components/ui';

export function PratichePage() {
  const [q, setQ] = useState('');
  const [stato, setStato] = useState('');
  const [livello, setLivello] = useState('');
  const [macro, setMacro] = useState('');
  const [direzione, setDirezione] = useState('');
  const list = useAsync(() => api.pratiche(Object.fromEntries(Object.entries({ q, stato, livello, macro, direzione }).filter(([, v]) => v))), [q, stato, livello, macro, direzione]);

  return (
    <>
      <PageHeader title={t('Pratiche')} subtitle={t('Mare, aereo, terra e treno: cerca per cliente o numero file, filtra per direzione, stato e fase.')} actions={<VaiAlManuale sezione="step" />} />
      <div className="mb-4">
        <MacroTabs value={macro} onChange={setMacro} />
      </div>
      <div className="mb-4 grid gap-3 md:grid-cols-3 xl:grid-cols-[1fr_170px_170px_220px]">
        <label className="relative md:col-span-3 xl:col-span-1">
          <span className="sr-only">{t('Cerca')}</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden />
          <input className="field pl-9" placeholder={t('Cliente o numero file')} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select className="field" value={direzione} onChange={(e) => setDirezione(e.target.value)} aria-label={t('Direzione')}>
          <option value="">{t('Import ed export')}</option>
          <option value="import">Import</option>
          <option value="export">Export</option>
        </select>
        <select className="field" value={stato} onChange={(e) => setStato(e.target.value)} aria-label={t('Stato')}>
          <option value="">{t('Tutti gli stati')}</option>
          <option value="bozza">{t('Bozza')}</option>
          <option value="attiva">{t('Attiva')}</option>
          <option value="chiusa">{t('Chiusa')}</option>
          <option value="persa">{t('Persa')}</option>
        </select>
        <select className="field" value={livello} onChange={(e) => setLivello(e.target.value)} aria-label={t('Fase')}>
          <option value="">{t('Tutte le fasi')}</option>
          {LEVELS.map((l) => (
            <option key={l.n} value={l.n}>
              {l.n}. {ts(l.area)}
            </option>
          ))}
        </select>
      </div>
      <ErrorNote error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Scheletro label={t('Carico')} /> : <Manifest rows={list.data ?? []} />}
    </>
  );
}
