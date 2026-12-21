import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CircleCheck, FilePlus2, Inbox } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, type Dashboard } from '../api';
import { Manifest } from '../components/Manifest';
import { Pipeline } from '../components/Phases';
import { ErrorNote, Lane, ModeIcon, PageHeader, Spinner, fmtDate, money, useAsync } from '../components/ui';

const raw = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const today = raw.charAt(0).toUpperCase() + raw.slice(1);

export function DashboardPage() {
  const [level, setLevel] = useState<number | undefined>();
  const dash = useAsync(() => api.dashboard());
  const list = useAsync(() => api.pratiche(level ? { livello: String(level) } : {}), [level]);
  const d = dash.data;
  const phase = d?.livelli.find((l) => l.n === level);

  return (
    <>
      <PageHeader
        title="Panoramica"
        subtitle={today}
        actions={
          <>
            <Link to="/inbox" className="btn-ghost">
              <Inbox size={16} aria-hidden /> Inbox
              {d?.kpi.emailDaGestire ? <span className="num rounded-full bg-pine px-1.5 text-[12px] text-paper">{d.kpi.emailDaGestire}</span> : null}
            </Link>
            <Link to="/nuova" className="btn-primary">
              <FilePlus2 size={16} aria-hidden /> Nuova richiesta
            </Link>
          </>
        }
      />
      <ErrorNote error={dash.error} onRetry={dash.reload} />
      {!d ? (
        <Spinner label="Carico la panoramica" />
      ) : (
        <>
          <Kpis d={d} />

          <section className="mb-8" aria-labelledby="pipeline">
            <h2 id="pipeline" className="mb-3 text-[17px] font-bold">
              Pratiche aperte per fase
            </h2>
            <Pipeline levels={d.livelli} selected={level} onSelect={setLevel} />
          </section>

          <div className="mb-10 grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <Attention items={d.attenzione} />
            <Agenda items={d.agenda} />
          </div>
        </>
      )}

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[17px] font-bold">{phase ? `Spedizioni in fase ${phase.area}` : 'Tutte le spedizioni'}</h2>
          {level && (
            <button className="text-sm font-semibold text-pine underline" onClick={() => setLevel(undefined)}>
              Mostra tutte
            </button>
          )}
        </div>
        {list.loading && !list.data ? <Spinner label="Carico le spedizioni" /> : <Manifest rows={list.data ?? []} />}
      </section>
    </>
  );
}

function Kpis({ d }: { d: Dashboard }) {
  const lv = (n: number) => d.livelli.find((l) => l.n === n)?.pratiche ?? 0;
  const t = d.kpi.tempoRispostaRfqOre;
  const items = [
    { label: 'Pratiche aperte', value: String(d.kpi.attive), note: `${d.stati.chiusa ?? 0} chiuse` },
    { label: 'Offerte in preparazione', value: String(lv(1)), note: t === null ? 'Tempo di risposta non ancora misurato' : `Risposta media in ${t < 1 ? 'meno di 1 h' : `${t} h`}` },
    { label: 'Merce in viaggio', value: String(lv(4)), note: `${d.agenda.filter((a) => a.tipo === 'arrivo').length} arrivi in calendario` },
    { label: 'Margine preventivato', value: money(d.kpi.marginePreventivato), note: d.kpi.winRate === null ? '' : `Offerte accettate: ${d.kpi.winRate}%`, accent: true },
  ];
  return (
    <section className="panel mb-8 grid grid-cols-2 lg:grid-cols-4" aria-label="Indicatori">
      {items.map((k, i) => (
        <div key={k.label} className={`px-5 py-4 ${i % 2 ? 'border-l border-rule' : ''} ${i > 1 ? 'border-t border-rule lg:border-t-0 lg:border-l' : ''}`}>
          <div className="text-[13px] font-semibold text-muted">{k.label}</div>
          <div className={`num mt-1 text-[26px] font-semibold leading-tight ${k.accent ? 'text-pine' : 'text-ink'}`}>{k.value}</div>
          <div className="mt-0.5 text-[12px] text-muted">{k.note}</div>
        </div>
      ))}
    </section>
  );
}

function Attention({ items }: { items: Dashboard['attenzione'] }) {
  return (
    <section className="panel" aria-labelledby="todo">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-rule px-5 py-3">
        <h2 id="todo" className="text-[17px] font-bold">
          Da gestire
        </h2>
        <span className="text-[13px] text-muted">{items.filter((i) => i.bloccata).length} in attesa di dati o documenti</span>
      </header>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-6 text-muted">
          <CircleCheck size={18} className="text-pine" aria-hidden /> Nessuna attività in sospeso.
        </p>
      ) : (
        <ul className="divide-y divide-rule">
          {items.map((a) => (
            <li key={a.praticaId}>
              <Link to={`/pratiche/${a.praticaId}`} className="flex items-start gap-3 px-5 py-3 hover:bg-stone-50">
                <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${a.bloccata ? 'bg-ember' : 'bg-pine'}`} aria-label={a.bloccata ? 'In attesa' : 'Pronta'} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold">{a.cliente ?? 'Cliente da definire'}</span>
                    <span className="num text-[12px] text-muted">{a.numeroFile ?? 'senza n° file'}</span>
                    {a.adr && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700">
                        <AlertTriangle size={11} aria-hidden /> ADR
                      </span>
                    )}
                  </span>
                  <span className="block text-[14px]">
                    {a.step.title}
                    <span className="text-muted">{a.motivo ? ` · ${a.motivo}` : ' · pronto per essere completato'}</span>
                  </span>
                </span>
                <span className="hidden shrink-0 items-center gap-2 text-muted sm:flex">
                  <ModeIcon mode={a.modalita} size={14} />
                  <Lane from={a.origine} to={a.destinazione} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Agenda({ items }: { items: Dashboard['agenda'] }) {
  return (
    <section className="panel" aria-labelledby="agenda">
      <header className="border-b border-rule px-5 py-3">
        <h2 id="agenda" className="text-[17px] font-bold">
          Partenze e arrivi
        </h2>
      </header>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-muted">Nessuna partenza o arrivo in programma. Le date compaiono qui dopo il booking.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {items.map((a) => (
            <li key={a.praticaId + a.tipo}>
              <Link to={`/pratiche/${a.praticaId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-stone-50">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${a.tipo === 'partenza' ? 'bg-mint text-pine' : 'bg-sky-50 text-harbor'}`}>
                  {a.tipo === 'partenza' ? <ArrowUpRight size={18} aria-label="Partenza" /> : <ArrowDownLeft size={18} aria-label="Arrivo" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{a.cliente ?? '—'}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {a.tipo === 'partenza' ? 'Partenza' : 'Arrivo'} · {a.vettore ?? 'vettore da definire'}
                  </span>
                </span>
                <span className="text-right">
                  <span className="num block text-[14px] font-semibold">{fmtDate(a.data)}</span>
                  <Lane from={a.origine} to={a.destinazione} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
