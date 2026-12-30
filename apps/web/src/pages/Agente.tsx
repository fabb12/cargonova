import { t, ts } from '../i18n';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import { STATO_RICHIESTA } from '../components/NoliPanel';
import { ErrorNote, Spinner, fmtDate, modeLabel, money, useAsync } from '../components/ui';
import { copertura } from './Agenti';

/** Scheda di un agente: dati, prezzi dati finora e mail ricevute. */
export function AgentePage() {
  const { id = '' } = useParams();
  const q = useAsync(() => api.agente(id), [id]);
  const [aperta, setAperta] = useState<string>();
  if (q.loading && !q.data) return <Spinner label={t('Carico')} />;
  if (!q.data) return <ErrorNote error={q.error ?? t('Agente non trovato')} onRetry={q.reload} />;
  const { agente: a, richieste, mail } = q.data;
  return (
    <>
      <Link to="/agenti" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft size={16} aria-hidden /> {t('Agenti')}
      </Link>
      <header className="mb-6">
        <h1 className="break-words text-[28px] font-extrabold leading-tight tracking-tight md:text-[32px]">{a.nome}</h1>
        <p className="mt-1 text-muted">
          <a href={`mailto:${a.email}`} className="text-pine hover:underline">{a.email}</a> · {a.lingua === 'it' ? 'Italiano' : 'English'} · {copertura(a)}
          {!a.attivo && ` · ${t('disattivato')}`}
        </p>
        {a.note && <p className="mt-3 max-w-2xl whitespace-pre-wrap text-[14px]">{a.note}</p>}
      </header>
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <section className="min-w-0">
          <h2 className="mb-3 text-[19px] font-bold">{t('Richieste e prezzi')}</h2>
          <ul className="panel divide-y divide-rule">
            {!richieste.length && <li className="px-4 py-8 text-center text-muted">{t('Nessuna richiesta')}</li>}
            {richieste.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <Link to={`/pratiche/${r.praticaId}?tab=noli`} className="font-semibold hover:text-pine hover:underline">
                    {r.origine?.city ?? '?'} → {r.destinazione?.city ?? '?'}
                  </Link>
                  <div className="text-[13px] text-muted">{[modeLabel(r.modalita), r.numeroFile, fmtDate(r.createdAt), STATO_RICHIESTA[r.stato]].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="num shrink-0 font-semibold">{r.costo && r.valuta ? money(r.costo, r.valuta) : '—'}</div>
              </li>
            ))}
          </ul>
        </section>
        <section className="min-w-0">
          <h2 className="mb-3 text-[19px] font-bold">{t('Mail {0}', mail.length)}</h2>
          <ul className="panel divide-y divide-rule">
            {!mail.length && <li className="px-4 py-8 text-center text-muted">{t('Nessuna mail da questo agente.')}</li>}
            {mail.map((m) => (
              <li key={m.id}>
                <button className="block w-full px-4 py-3 text-left hover:bg-mint/40" aria-expanded={aperta === m.id} onClick={() => setAperta(aperta === m.id ? undefined : m.id)}>
                  <span className="block font-semibold">{m.oggetto || t('(senza oggetto)')}</span>
                  <span className="block text-[13px] text-muted">{[fmtDate(m.ricevutaAt), ts(m.esito)].filter(Boolean).join(' · ')}</span>
                </button>
                {aperta === m.id && <pre className="code mx-4 mb-4 max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-md bg-mint/50 p-4 text-[13px] leading-6">{m.corpo}</pre>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
