import { FilePlus2, Inbox } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { Manifest } from '../components/Manifest';
import { Pyramid } from '../components/Pyramid';
import { ErrorNote, PageHeader, Spinner, money, useAsync } from '../components/ui';

export function DashboardPage() {
  const [level, setLevel] = useState<number | undefined>();
  const dash = useAsync(() => api.dashboard());
  const list = useAsync(() => api.pratiche(level ? { livello: String(level) } : {}), [level]);
  const d = dash.data;
  const open = d ? d.livelli.reduce((a, l) => a + l.pratiche, 0) : 0;

  return (
    <>
      <PageHeader
        title="Piramide operativa"
        subtitle={d ? `${open} pratiche aperte dalla richiesta alla chiusura contabile. Tocca un livello per filtrare.` : 'Carico le pratiche…'}
        actions={
          <>
            <Link to="/inbox" className="btn-ghost">
              <Inbox size={16} aria-hidden /> Inbox{d?.kpi.emailDaGestire ? <span className="num rounded bg-amber px-1.5 text-[12px] text-paper">{d.kpi.emailDaGestire}</span> : null}
            </Link>
            <Link to="/nuova" className="btn-primary">
              <FilePlus2 size={16} aria-hidden /> Nuova richiesta
            </Link>
          </>
        }
      />
      <ErrorNote error={dash.error} onRetry={dash.reload} />

      <section className="mb-10 grid gap-8 lg:grid-cols-[1fr_300px]">
        <div>{d ? <Pyramid levels={d.livelli} selected={level} onSelect={setLevel} /> : <Spinner label="Carico la piramide" />}</div>
        {d && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 self-center border-t border-rule pt-5 lg:grid-cols-1 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div>
              <dt className="text-[13px] font-semibold text-muted">Tempo medio di risposta RFQ</dt>
              <dd className="num text-[22px] font-semibold">{d.kpi.tempoRispostaRfqOre === null ? '—' : d.kpi.tempoRispostaRfqOre < 1 ? '< 1 h' : `${d.kpi.tempoRispostaRfqOre} h`}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted">Win rate offerte</dt>
              <dd className="num text-[22px] font-semibold">{d.kpi.winRate === null ? '—' : `${d.kpi.winRate}%`}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted">Margine preventivato</dt>
              <dd className="num text-[22px] font-semibold text-pine">{money(d.kpi.marginePreventivato)}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted">Chiamate LLM nelle ultime 24 h</dt>
              <dd className="num text-[22px] font-semibold text-amber">
                {d.kpi.chiamateLlm24h}
                <span className="ml-2 text-[13px] font-normal text-muted">{d.kpi.tokenLlm24h.toLocaleString('it-IT')} token</span>
              </dd>
            </div>
          </dl>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[19px] font-bold">{level ? `Pratiche al livello ${level}` : 'Tutte le pratiche'}</h2>
          {level && (
            <button className="text-sm font-semibold text-pine underline" onClick={() => setLevel(undefined)}>
              Mostra tutte
            </button>
          )}
        </div>
        {list.loading && !list.data ? <Spinner label="Carico il manifesto" /> : <Manifest rows={list.data ?? []} />}
      </section>
    </>
  );
}
