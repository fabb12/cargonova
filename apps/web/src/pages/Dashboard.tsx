import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CircleCheck, FilePlus2, Inbox } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, type Dashboard } from '../api';
import { Manifest } from '../components/Manifest';
import { Pipeline } from '../components/Phases';
import { ErrorNote, Lane, MacroTabs, ModeIcon, Spinner, fmtDate, money, useAsync } from '../components/ui';

const raw = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const today = raw.charAt(0).toUpperCase() + raw.slice(1);

export function DashboardPage() {
  const [level, setLevel] = useState<number | undefined>();
  const [macro, setMacro] = useState('');
  const dash = useAsync(() => api.dashboard(macro), [macro]);
  const list = useAsync(() => api.pratiche({ ...(level ? { livello: String(level) } : {}), ...(macro ? { macro } : {}) }), [level, macro]);
  const d = dash.data;
  const phase = d?.livelli.find((l) => l.n === level);

  return (
    <>
      <section className="sea relative -mx-4 -mt-6 mb-8 overflow-hidden px-4 pb-8 pt-7 text-white md:-mx-8 md:-mt-10 md:rounded-b-[28px] md:px-8 md:pt-10 2xl:-mx-10 2xl:px-10">
        <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full opacity-25" viewBox="0 0 1200 80" preserveAspectRatio="none" aria-hidden>
          <path d="M0 50 C150 20 300 80 450 50 S750 20 900 50 S1100 70 1200 45 V80 H0Z" fill="#7CC8EF" />
          <path d="M0 62 C200 40 350 85 520 60 S820 38 1000 62 S1150 70 1200 60 V80 H0Z" fill="#fff" opacity="0.35" />
        </svg>
        <div className="relative flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[14px] font-medium text-sky">{today}</p>
            <h1 className="mt-1 text-[30px] font-extrabold leading-tight tracking-tight md:text-[38px]">Panoramica operativa</h1>
            <p className="mt-1 max-w-[60ch] text-[15px] text-sky-100/80">Pratiche, scadenze e margini di tutte le spedizioni aperte.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/inbox" className="btn border border-white/25 bg-white/10 text-white backdrop-blur hover:bg-white/20">
              <Inbox size={16} aria-hidden /> Inbox
              {d?.kpi.emailDaGestire ? <span className="num rounded-full bg-ember px-1.5 text-[12px] text-white">{d.kpi.emailDaGestire}</span> : null}
            </Link>
            <Link to="/nuova" className="btn bg-white text-ink shadow-lg shadow-ink/20 hover:bg-sky-50">
              <FilePlus2 size={16} aria-hidden /> Nuova richiesta
            </Link>
          </div>
        </div>
        {d && <Kpis d={d} />}
      </section>
      <ErrorNote error={dash.error} onRetry={dash.reload} />
      {!d ? (
        <Spinner label="Carico la panoramica" />
      ) : (
        <>
          <section className="mb-8" aria-labelledby="pipeline">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 id="pipeline" className="text-[17px] font-bold">
                Pratiche aperte per fase
              </h2>
              <MacroTabs value={macro} onChange={setMacro} counts={d.macro} />
            </div>
            <Pipeline levels={d.livelli} selected={level} onSelect={setLevel} />
          </section>
        </>
      )}

      <div className="3xl:grid 3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] 3xl:items-start 3xl:gap-8">
        {d && (
          <div className="mb-10 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] 3xl:mb-0 3xl:mt-[38px] 3xl:grid-cols-1">
            <Attention items={d.attenzione} />
            <Agenda items={d.agenda} />
          </div>
        )}

        <section className="min-w-0 3xl:col-start-2">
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
      </div>
    </>
  );
}

function Kpis({ d }: { d: Dashboard }) {
  const t = d.kpi.tempoRispostaRfqOre;
  const items = [
    { label: 'Pratiche aperte', value: String(d.kpi.attive), note: `${d.stati.chiusa ?? 0} chiuse` },
    { label: 'Offerte in preparazione', value: String(d.kpi.inQuotazione), note: t === null ? 'Tempo di risposta da misurare' : `Risposta media ${t < 1 ? '< 1 h' : `${t} h`}` },
    { label: 'Merce in viaggio', value: String(d.kpi.inViaggio), note: `${d.kpi.arrivi} arrivi in calendario` },
    { label: 'Margine preventivato', value: money(d.kpi.marginePreventivato), note: d.kpi.winRate === null ? 'Nessuna offerta chiusa' : `Offerte accettate ${d.kpi.winRate}%` },
  ];
  return (
    <dl className="relative mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicatori">
      {items.map((k) => (
        <div key={k.label} className="rounded-2xl bg-white/10 px-4 py-3.5 ring-1 ring-white/15 backdrop-blur-sm md:px-5 md:py-4">
          <dt className="text-[13px] font-medium text-sky-100/80">{k.label}</dt>
          <dd className="num mt-1 text-[24px] font-bold leading-tight md:text-[28px]">{k.value}</dd>
          <dd className="mt-0.5 text-[12px] text-sky-100/70">{k.note}</dd>
        </div>
      ))}
    </dl>
  );
}

function Attention({ items }: { items: Dashboard['attenzione'] }) {
  return (
    <section className="panel min-w-0" aria-labelledby="todo">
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
              <Link to={`/pratiche/${a.praticaId}`} className="flex items-start gap-3 px-5 py-3 hover:bg-mint/40">
                <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${a.bloccata ? 'bg-ember' : 'bg-teal'}`} aria-label={a.bloccata ? 'In attesa' : 'Pronta'} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold">{a.cliente ?? 'Cliente da definire'}</span>
                    <span className="code text-[12px] text-muted">{a.numeroFile ?? 'nuova'}</span>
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
    <section className="panel min-w-0" aria-labelledby="agenda">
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
              <Link to={`/pratiche/${a.praticaId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-mint/40">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${a.tipo === 'partenza' ? 'bg-mint text-pine' : 'bg-orange-50 text-ember'}`}>
                  {a.tipo === 'partenza' ? <ArrowUpRight size={18} aria-label="Partenza" /> : <ArrowDownLeft size={18} aria-label="Arrivo" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{a.cliente ?? '—'}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {a.tipo === 'partenza' ? 'Partenza' : 'Arrivo'} · {a.vettore ?? 'vettore da definire'}
                  </span>
                </span>
                <span className="shrink-0 text-right">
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
