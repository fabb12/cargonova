import { CATEGORY_LABELS, DOC_LABELS, LEVELS, MODE_LABELS, STEPS, isSimulato, macroOf, parseAwb, stepsOfLevel, trackingAereo, type DocType } from '@cargonova/core';
import { AlertTriangle, ArrowLeft, ArrowUp, Bot, Check, CircleAlert, Contact, Copy, Download, ExternalLink, FileText, FolderOpen, Mail, Paperclip, Plane, RotateCcw, Save, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ApiError, type PraticaFull } from '../api';
import { CargoWisePanel, prossimoDa } from '../components/CargoWisePanel';
import { AnteprimaPdf, OffertaPanel } from '../components/OffertaPanel';
import { PhaseProgress } from '../components/Phases';
import { ActorTag, ask, DirezioneTag, EngineNote, ErrorNote, Lane, ModeIcon, Modal, SimulatoTag, Spinner, fmtDate, fmtNum, modeLabel, money, useAsync, useToast } from '../components/ui';

type Tab = 'dati' | 'offerta' | 'cargowise' | 'documenti' | 'economia' | 'bozze';

export function PraticaPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const q = useAsync(() => api.pratica(id), [id]);
  const { reload } = q;
  useEffect(() => {
    window.addEventListener('cn:pratica', reload);
    return () => window.removeEventListener('cn:pratica', reload);
  }, [reload]);
  const [sp] = useSearchParams();
  const [tab, setTab] = useState<Tab>(sp.get('tab') === 'offerta' ? 'offerta' : 'dati');
  // Oggetto e non stringa: chiedere due volte lo stesso documento deve riselezionarlo
  const [docIntent, setDocIntent] = useState<{ tipo: DocType }>();
  const [apertura, setApertura] = useState(false);
  const pannelli = useRef<HTMLElement>(null);
  /** Su telefono e tablet i pannelli sono sotto la checklist: senza scorrere sembrerebbe non succedere nulla. */
  const mostra = (t: Tab) => {
    setTab(t);
    if (window.matchMedia('(max-width: 1279px)').matches) requestAnimationFrame(() => pannelli.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  const caricata = !!q.data;
  useEffect(() => {
    if (caricata && sp.get('tab') === 'offerta') mostra('offerta');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caricata]);
  const [busy, setBusy] = useState<string | undefined>();

  const set = (d: PraticaFull) => q.setData(d);

  async function act(key: string, fn: () => Promise<PraticaFull | void>, okMsg?: string) {
    setBusy(key);
    try {
      const r = await fn();
      if (r) set(r);
      if (okMsg) toast(okMsg);
    } catch (e) {
      const err = e as ApiError;
      toast(err.data?.blockers ? err.data.blockers.map((b: { message: string }) => b.message).join(' · ') : err.message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  if (q.loading && !q.data) return <Spinner label="Carico la pratica" />;
  if (!q.data) return <ErrorNote error={q.error ?? 'Pratica non trovata'} onRetry={q.reload} />;
  const { pratica: p, steps, blockers } = q.data;
  const done = steps.filter((s) => s.stato === 'completato').map((s) => s.step);
  const next = STEPS.find((s) => !done.includes(s.n));

  return (
    <>
      <Link to="/pratiche" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft size={16} aria-hidden /> Pratiche
      </Link>

      <header className="mb-8 border-b border-rule pb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[14px]">
          <span className="code font-semibold">{p.numeroFile ?? 'Bozza senza numero file'}</span>
          <span className="text-muted">·</span>
          {p.clienteId ? (
            <Link to={`/clienti/${p.clienteId}`} className="inline-flex items-center gap-1 font-semibold text-pine hover:underline" title="Apri il profilo e lo storico del cliente">
              <Contact size={15} aria-hidden /> {p.clienteAzienda ?? p.clienteNome ?? p.clienteEmail ?? 'Cliente'}
            </Link>
          ) : (
            <span className="font-semibold">{p.clienteAzienda ?? p.clienteNome ?? 'Cliente da definire'}</span>
          )}
          {p.cargowiseId && (
            <span className="code text-[13px] text-muted" title="Numero CargoWise">
              {p.cargowiseId}
            </span>
          )}
          {isSimulato(p.cargowiseId) && <SimulatoTag />}
          {p.adr && (
            <span className="inline-flex items-center gap-1 rounded bg-red-50 px-1.5 py-0.5 text-[12px] font-bold text-red-700">
              <AlertTriangle size={12} aria-hidden /> Merce pericolosa {p.merce?.adr.unNumber ? `UN${p.merce.adr.unNumber}` : ''}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="flex items-center gap-3">
              <ModeIcon mode={p.modalita} size={30} className="text-pine" />
              <Lane from={p.origine} to={p.destinazione} big />
            </div>
            <p className="mt-2 text-muted">
              <DirezioneTag direzione={p.direzione} /> {p.origine?.city ?? '?'} → {p.destinazione?.city ?? '?'} · {modeLabel(p.modalita)} · {p.incoterm ?? 'Incoterm da definire'} ·{' '}
              <span className="num">{fmtNum(p.pesoKg, 0)} kg</span> · <span className="num">{fmtNum(p.cbm)} m³</span>
            </p>
          </div>
          <div className="text-right">
            <div className="text-[13px] font-semibold text-muted">Offerta al cliente</div>
            <div className="num text-[28px] font-semibold">{money(p.totaleOfferta, p.valuta)}</div>
            {q.data.pl.preventivo.costi > 0 && (
              <div className="num text-[13px] text-muted">
                costo {money(q.data.pl.preventivo.costi, p.valuta)} · margine <span className={q.data.pl.preventivo.margine < 0 ? 'text-red-700' : 'font-semibold text-pine'}>{money(q.data.pl.preventivo.margine, p.valuta)}</span>
              </div>
            )}
            <div className="mt-2 w-56">
              <PhaseProgress done={done.length} />
            </div>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_440px] 3xl:grid-cols-[minmax(0,1fr)_600px]">
        {/* ----------------------------- Checklist ----------------------------- */}
        <section aria-label="Checklist 15 step" className="3xl:grid 3xl:grid-cols-2 3xl:content-start 3xl:gap-x-6">
          {LEVELS.map((lv) => (
            <div key={lv.n} className="mb-6 min-w-0">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h2 className="flex items-center gap-2 text-[16px] font-bold">
                  <span className="num flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[12px] text-paper">{lv.n}</span>
                  {lv.area}
                  <span className="hidden text-[13px] font-normal text-muted sm:inline">· {lv.name}</span>
                </h2>
                <span className="text-[13px] text-muted">
                  {stepsOfLevel(lv.n).filter((x) => done.includes(x.n)).length} di {stepsOfLevel(lv.n).length} · {lv.output}
                </span>
              </div>
              <ol className="panel divide-y divide-rule">
                {stepsOfLevel(lv.n).map((s) => {
                  const row = steps.find((r) => r.step === s.n);
                  const isDone = row?.stato === 'completato';
                  const isNext = next?.n === s.n;
                  const bl = blockers[s.n] ?? [];
                  return (
                    <li key={s.n} className={`flex gap-4 px-4 py-4 ${isNext ? 'bg-peach/60' : ''}`}>
                      <span
                        className={`num mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[14px] font-semibold ${
                          isDone ? 'bg-pine text-paper' : isNext ? 'bg-amber text-paper' : 'bg-stone-100 text-stone-500'
                        }`}
                      >
                        {isDone ? <Check size={16} aria-label="Completato" /> : s.n}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold">{s.title}</h3>
                          {s.actors.map((a) => (
                            <ActorTag key={a} actor={a} />
                          ))}
                        </div>
                        <p className="text-[14px] text-muted">{s.description}</p>

                        {row?.alertAi?.length ? (
                          <ul className="mt-2 space-y-1">
                            {row.alertAi.map((a, i) => (
                              <li key={i} className="flex items-start gap-1.5 text-[13px] text-amber">
                                <Bot size={14} className="mt-0.5 shrink-0" aria-hidden /> {a.message}
                              </li>
                            ))}
                          </ul>
                        ) : null}

                        {!isDone && isNext && bl.length > 0 && (
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {bl.map((b, i) => (
                              <li key={i}>
                                {b.kind === 'document' ? (
                                  <button
                                    className="inline-flex items-center gap-1 rounded border border-amber/40 bg-white px-2 py-1 text-[13px] font-semibold text-amber hover:border-amber"
                                    onClick={() => {
                                      setDocIntent({ tipo: b.ref as DocType });
                                      mostra('documenti');
                                    }}
                                  >
                                    <Paperclip size={13} aria-hidden /> {b.message}
                                  </button>
                                ) : b.kind === 'field' ? (
                                  <button className="inline-flex items-center gap-1 rounded border border-amber/40 bg-white px-2 py-1 text-[13px] font-semibold text-amber hover:border-amber" onClick={() => mostra(b.ref === 'fatture_verificate' ? 'economia' : 'dati')}>
                                    {b.message}
                                  </button>
                                ) : (
                                  <span className="text-[13px] text-muted">{b.message}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {isDone ? (
                            <>
                              <span className="text-[13px] text-muted">Completato il {fmtDate(row?.completatoAt)}</span>
                              <button className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted hover:text-ink" onClick={() => act(`r${s.n}`, () => api.reopenStep(id, s.n), `Step ${s.n} riaperto`)}>
                                <RotateCcw size={13} aria-hidden /> Riapri
                              </button>
                            </>
                          ) : isNext ? (
                            <>
                              {s.n === 4 && bl.length > 0 ? (
                                <button className="btn-primary" onClick={() => setApertura(true)}>
                                  <FolderOpen size={16} aria-hidden /> Registra conferma e apri
                                </button>
                              ) : (
                                <button className="btn-primary" disabled={bl.length > 0 || busy === `c${s.n}`} onClick={() => act(`c${s.n}`, () => api.completeStep(id, s.n), `Step ${s.n} completato`)}>
                                  <Check size={16} aria-hidden /> Completa step
                                </button>
                              )}
                              {prossimoDa(q.data!).evento?.step === s.n && (
                                <button className="btn-ghost" onClick={() => mostra('cargowise')}>
                                  <Download size={15} aria-hidden /> Ricevi da CargoWise
                                </button>
                              )}
                              <StepHelpers stepN={s.n} data={q.data!} busy={busy} act={act} go={mostra} onPreventivo={() => nav(`/preventivo?pratica=${id}`)} />
                            </>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </section>

        {/* ------------------------------ Pannelli ------------------------------ */}
        <aside ref={pannelli} className="scroll-mt-4 xl:sticky xl:top-6 xl:self-start">
          <button className="mb-3 inline-flex items-center gap-1 text-[13px] font-semibold text-muted hover:text-ink xl:hidden" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <ArrowUp size={14} aria-hidden /> Torna agli step
          </button>
          <div role="tablist" className="mb-3 flex gap-0.5 overflow-x-auto rounded-md bg-mint p-1">
            {(
              [
                ['dati', 'Dati'],
                ['offerta', 'Offerta'],
                ['cargowise', 'CargoWise'],
                ['documenti', `Documenti ${q.data.documenti.length}`],
                ['economia', 'Economia'],
                ['bozze', 'Bozze'],
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 whitespace-nowrap rounded px-1.5 py-1.5 text-[13px] font-semibold ${tab === k ? 'bg-white shadow-sm' : 'text-muted'}`}>
                {l}
              </button>
            ))}
          </div>
          {tab === 'dati' && <TrackingAereo data={q.data} />}
          {tab === 'dati' && <DatiPanel data={q.data} onSaved={set} />}
          {tab === 'offerta' && <OffertaPanel data={q.data} onChanged={set} />}
          {tab === 'cargowise' && <CargoWisePanel data={q.data} onChanged={set} />}
          {tab === 'documenti' && <DocumentiPanel data={q.data} intent={docIntent} onChanged={q.reload} />}
          {tab === 'economia' && <EconomiaPanel data={q.data} onChanged={set} reload={q.reload} />}
          {tab === 'bozze' && <BozzePanel praticaId={id} email={p.clienteEmail} onChanged={q.reload} />}
          <button
            className="mt-6 inline-flex items-center gap-1 text-[13px] font-semibold text-red-700 hover:underline"
            onClick={async () => {
              if (!ask('Eliminare definitivamente la pratica con documenti e voci economiche?')) return;
              await api.deletePratica(id);
              toast('Pratica eliminata');
              nav('/pratiche');
            }}
          >
            <Trash2 size={14} aria-hidden /> Elimina pratica
          </button>
        </aside>
      </div>
      {apertura && (
        <AperturaModal
          numeroFile={p.numeroFile}
          onClose={() => setApertura(false)}
          onConferma={async (b) => {
            const r = await api.apriPratica(id, b);
            set(r);
            setApertura(false);
            toast(`Pratica ${r.pratica.numeroFile} aperta`);
          }}
        />
      )}
    </>
  );
}

/** Step 4 senza CargoWise: basta sapere che il cliente ha confermato l'ordine. */
function AperturaModal({ numeroFile, onClose, onConferma }: { numeroFile: string | null; onClose: () => void; onConferma: (b: { riferimento?: string; note?: string }) => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Apri la pratica" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          setBusy(true);
          try {
            await onConferma({ riferimento: String(fd.get('riferimento') || ''), note: String(fd.get('note') || '') });
          } catch (err) {
            toast((err as Error).message, 'error');
            setBusy(false);
          }
        }}
      >
        <p className="text-[14px] text-muted">
          Registri la conferma d’ordine arrivata per mail o telefono. {numeroFile ? <>Il numero file resta <span className="code font-semibold text-ink">{numeroFile}</span>.</> : 'Il numero file si genera da solo.'}
        </p>
        <div>
          <label className="label" htmlFor="rif-ordine">
            Riferimento ordine del cliente (facoltativo)
          </label>
          <input id="rif-ordine" name="riferimento" className="field" maxLength={80} placeholder="Es. PO 4711" />
        </div>
        <div>
          <label className="label" htmlFor="nota-ordine">
            Nota (facoltativa)
          </label>
          <input id="nota-ordine" name="note" className="field" maxLength={1000} placeholder="Es. confermato al telefono da Marco Rossi" />
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          <FolderOpen size={16} aria-hidden /> {busy ? 'Apro…' : 'Conferma e apri'}
        </button>
      </form>
    </Modal>
  );
}

function StepHelpers({ stepN, data, busy, act, go, onPreventivo }: { stepN: number; data: PraticaFull; busy?: string; act: (k: string, fn: () => Promise<PraticaFull | void>, ok?: string) => void; go: (t: Tab) => void; onPreventivo: () => void }) {
  const id = data.pratica.id;
  const toast = useToast();
  if (stepN === 2 || stepN === 3)
    return (
      <>
        <button className="btn-ghost" onClick={onPreventivo}>
          {data.pratica.totaleOfferta == null ? 'Calcola preventivo' : 'Riquota'}
        </button>
        {data.pratica.totaleOfferta != null && (
          <button className="btn-ghost" onClick={() => go('offerta')}>
            <FileText size={15} aria-hidden /> Offerta in PDF
          </button>
        )}
      </>
    );
  if (stepN === 11 && macroOf(data.pratica.modalita) === 'aereo')
    return (
      <button className="btn-ghost" onClick={() => go('dati')}>
        <Plane size={15} aria-hidden /> Tracking volo
      </button>
    );
  if (stepN === 13)
    return (
      <button className="btn-ghost" onClick={() => go('economia')}>
        <ShieldCheck size={15} aria-hidden /> Controllo fatture
      </button>
    );
  if ([1, 6, 10].includes(stepN))
    return (
      <button className="btn-ghost" onClick={() => go('bozze')}>
        <Bot size={15} className="text-amber" aria-hidden /> Bozza con AI
      </button>
    );
  if (stepN === 8)
    return (
      <button
        className="btn-ai"
        disabled={busy === 'xc'}
        onClick={() =>
          act('xc', async () => {
            const r = await api.crossCheck(id);
            if (!r.clientSide) toast(r.data.summary, 'ai');
            return api.pratica(id);
          })
        }
      >
        <Bot size={15} aria-hidden /> Controllo incrociato
      </button>
    );
  return null;
}

/* ---------------------------- Tracking aereo ---------------------------- */

function TrackingAereo({ data }: { data: PraticaFull }) {
  const p = data.pratica;
  if (macroOf(p.modalita) !== 'aereo') return null;
  const links = trackingAereo(p.volo, p.awb);
  const awb = parseAwb(p.awb);
  return (
    <section className="panel mb-3 p-4" aria-label="Tracking aereo">
      <h3 className="flex items-center gap-2 text-[14px] font-bold">
        <Plane size={16} className="text-pine" aria-hidden /> Tracking aereo
      </h3>
      {links.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {links.map((l) => (
            <a key={l.label} className="btn-ghost px-2.5 py-1.5 text-[13px]" href={l.url} target="_blank" rel="noreferrer">
              {l.label} <ExternalLink size={13} aria-hidden />
            </a>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-[13px] text-muted">Inserisci qui sotto il numero di volo o l’AWB per seguire la spedizione su Flightradar24, FlightAware o Track-Trace.</p>
      )}
      {awb?.compagnia && <p className="mt-2 text-[13px] text-muted">AWB {awb.compagnia}</p>}
      {p.awb && !awb?.valido && <p className="mt-2 text-[13px] text-amber">L’AWB {p.awb} non sembra corretto: controlla le cifre (3 di prefisso + 8).</p>}
      {p.volo && !links.some((l) => l.label === 'Flightradar24') && <p className="mt-2 text-[13px] text-amber">Il volo {p.volo} non è nel formato della compagnia, es. TG970.</p>}
    </section>
  );
}

/* --------------------------------- Dati --------------------------------- */

function DatiPanel({ data, onSaved }: { data: PraticaFull; onSaved: (d: PraticaFull) => void }) {
  const p = data.pratica;
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const clienti = useAsync(() => api.clienti());
  const fields: { k: string; l: string; type?: string; v: unknown; col?: number }[] = [
    { k: 'clienteAzienda', l: 'Azienda', v: p.clienteAzienda, col: 2 },
    { k: 'clienteNome', l: 'Referente', v: p.clienteNome },
    { k: 'clienteEmail', l: 'Email', type: 'email', v: p.clienteEmail },
    { k: 'origine.city', l: 'Origine', v: p.origine?.city },
    { k: 'origine.unlocode', l: 'UN/LOCODE origine', v: p.origine?.unlocode },
    { k: 'destinazione.city', l: 'Destinazione', v: p.destinazione?.city },
    { k: 'destinazione.unlocode', l: 'UN/LOCODE destino', v: p.destinazione?.unlocode },
    { k: 'pesoKg', l: 'Peso lordo kg', type: 'number', v: p.pesoKg },
    { k: 'cbm', l: 'Volume m³', type: 'number', v: p.cbm },
    { k: 'vettore', l: 'Vettore', v: p.vettore },
    { k: 'bookingRef', l: 'Rif. booking', v: p.bookingRef },
    ...(macroOf(p.modalita) === 'aereo' ? [{ k: 'volo', l: 'Numero di volo', v: p.volo }, { k: 'awb', l: 'AWB', v: p.awb }] : []),
    { k: 'etd', l: 'ETD', type: 'date', v: p.etd },
    { k: 'eta', l: 'ETA', type: 'date', v: p.eta },
    { k: 'atd', l: 'ATD (partenza reale)', type: 'date', v: p.atd },
    { k: 'ata', l: 'ATA (arrivo reale)', type: 'date', v: p.ata },
  ];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body: Record<string, any> = { origine: { ...(p.origine ?? {}) }, destinazione: { ...(p.destinazione ?? {}) } };
    for (const f of fields) {
      const raw = String(fd.get(f.k) ?? '').trim();
      const val = raw === '' ? null : f.type === 'number' ? Number(raw.replace(',', '.')) : f.k.endsWith('unlocode') || f.k === 'incoterm' ? raw.toUpperCase() : raw;
      if (f.k.includes('.')) {
        const [a, b] = f.k.split('.');
        body[a][b] = val;
      } else body[f.k] = val;
    }
    body.clienteId = fd.get('clienteId') || null;
    body.modalita = fd.get('modalita') || null;
    body.direzione = fd.get('direzione') || null;
    body.incoterm = String(fd.get('incoterm') ?? '').trim().toUpperCase() || null;
    body.adr = fd.get('adr') === 'on';
    body.note = String(fd.get('note') ?? '') || null;
    setSaving(true);
    try {
      onSaved(await api.updatePratica(p.id, body));
      toast('Dati salvati');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel grid grid-cols-2 gap-3 p-4" key={p.updatedAt}>
      {!!clienti.data?.clienti.length && (
        <div className="col-span-2">
          <label className="label" htmlFor="clienteId">
            Profilo cliente
          </label>
          <select id="clienteId" name="clienteId" className="field" defaultValue={p.clienteId ?? ''} key={p.clienteId}>
            {!clienti.data.clienti.some((c) => c.id === p.clienteId) && <option value={p.clienteId ?? ''}>Assegna in automatico</option>}
            {[...clienti.data.clienti].sort((a, b) => a.nome.localeCompare(b.nome)).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className="label" htmlFor="modalita">
          Modalità
        </label>
        <select id="modalita" name="modalita" className="field" defaultValue={p.modalita ?? ''}>
          <option value="">Da definire</option>
          {Object.entries(MODE_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="incoterm">
          Incoterm
        </label>
        <input id="incoterm" name="incoterm" defaultValue={p.incoterm ?? ''} className="field code uppercase" />
      </div>
      <div className="col-span-2">
        <label className="label" htmlFor="direzione">
          Direzione
        </label>
        <select id="direzione" name="direzione" className="field" defaultValue={p.direzione ?? ''}>
          <option value="">Da definire</option>
          <option value="import">Import</option>
          <option value="export">Export</option>
        </select>
      </div>
      {fields.map((f) => (
        <div key={f.k} className={f.col === 2 ? 'col-span-2' : ''}>
          <label className="label" htmlFor={f.k}>
            {f.l}
          </label>
          <input id={f.k} name={f.k} type={f.type === 'number' ? 'text' : (f.type ?? 'text')} inputMode={f.type === 'number' ? 'decimal' : undefined} defaultValue={(f.v as string) ?? ''} className={`field ${f.k.endsWith('unlocode') || f.k === 'incoterm' ? 'code uppercase' : ''}`} />
        </div>
      ))}
      <label className="col-span-2 flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="adr" defaultChecked={p.adr} className="h-4 w-4 accent-amber" /> Merce pericolosa (ADR / IMDG / DGR)
      </label>
      <div className="col-span-2">
        <label className="label" htmlFor="note">
          Note interne
        </label>
        <textarea id="note" name="note" rows={3} className="field" defaultValue={p.note ?? ''} />
      </div>
      {p.rfq?.missingFields?.length ? (
        <p className="col-span-2 rounded-md bg-peach px-3 py-2 text-[13px] text-amber">Mancavano nella richiesta: {p.rfq.missingFields.join(', ')}</p>
      ) : null}
      <button className="btn-primary col-span-2" disabled={saving}>
        {saving ? 'Salvo…' : 'Salva dati'}
      </button>
    </form>
  );
}

/* ------------------------------- Documenti ------------------------------- */

function DocumentiPanel({ data, intent, onChanged }: { data: PraticaFull; intent?: { tipo: DocType }; onChanged: () => void }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<DocType>(intent?.tipo ?? 'commercial_invoice');
  useEffect(() => {
    if (intent) setTipo(intent.tipo);
  }, [intent]);
  const [estrai, setEstrai] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | undefined>();
  const [pdf, setPdf] = useState<PraticaFull['offerte'][number]>();

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        const r = await api.upload(data.pratica.id, f, tipo, estrai);
        if (r.note) toast(r.note, 'ai');
        else if (r.documento.estratto) toast(`${f.name}: dati estratti da ${r.documento.estrattoDa}`, 'ai');
      }
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="space-y-3">
      <div className="panel space-y-3 p-4">
        <div>
          <label className="label" htmlFor="tipo">
            Tipo documento
          </label>
          <select id="tipo" className="field" value={tipo} onChange={(e) => setTipo(e.target.value as DocType)}>
            {Object.entries(DOC_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={estrai} onChange={(e) => setEstrai(e.target.checked)} className="h-4 w-4 accent-amber" />
          Leggi i dati con l'AI (PDF e immagini)
        </label>
        <label
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-md border-2 border-dashed border-rule px-4 py-6 text-center text-sm text-muted hover:border-pine ${busy ? 'opacity-60' : ''}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            upload(e.dataTransfer.files);
          }}
        >
          <Upload size={20} aria-hidden />
          <span className="font-semibold text-ink">{busy ? 'Carico e leggo…' : 'Trascina qui o scegli i file'}</span>
          <span>PDF, immagini o testo, fino a 15 MB</span>
          <input ref={fileRef} type="file" multiple className="sr-only" onChange={(e) => upload(e.target.files)} disabled={busy} />
        </label>
      </div>

      <ul className="panel divide-y divide-rule">
        {data.documenti.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">Ancora nessun documento.</li>}
        {data.documenti.map((d) => (
          <li key={d.id} className="px-4 py-3">
            <div className="flex items-center gap-3">
              <FileText size={18} className="shrink-0 text-stone-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{DOC_LABELS[d.tipo as DocType] ?? d.tipo}</div>
                <div className="truncate text-[12px] text-muted">
                  {d.nomeFile} · {fmtDate(d.createdAt)}
                  {d.fonte === 'cargowise' ? ` · da CargoWise${isSimulato(d.cargowiseRef) ? ' (simulato)' : ''}` : d.cargowiseRef ? ` · allineato a CargoWise${isSimulato(d.cargowiseRef) ? ' (simulato)' : ''}` : ''}
                  {d.estrattoDa && <span className="text-amber"> · letto da {d.estrattoDa.split('/')[1]}</span>}
                </div>
              </div>
              {d.estratto && (
                <button className="text-[13px] font-semibold text-pine" onClick={() => setOpen(open === d.id ? undefined : d.id)} aria-expanded={open === d.id}>
                  {open === d.id ? 'Chiudi' : 'Dati'}
                </button>
              )}
              {d.tipo === 'offerta' && data.offerte.some((o) => o.id === d.estratto?.offertaId) && (
                <button className="text-[13px] font-semibold text-pine" onClick={() => setPdf(data.offerte.find((o) => o.id === d.estratto?.offertaId))}>
                  PDF
                </button>
              )}
              {d.storageKey && (
                <a className="text-[13px] font-semibold text-muted hover:text-ink" href={`/api/documenti/${d.id}/file`} target="_blank" rel="noreferrer">
                  Apri
                </a>
              )}
              <button
                aria-label={`Elimina ${d.nomeFile}`}
                className="text-stone-400 hover:text-red-700"
                onClick={async () => {
                  if (!ask(`Eliminare ${d.nomeFile}?`)) return;
                  await api.deleteDocumento(d.id);
                  onChanged();
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
            {open === d.id && d.estratto && <ExtractedView data={d.estratto} />}
          </li>
        ))}
      </ul>
      {pdf && <AnteprimaPdf offerta={pdf} onClose={() => setPdf(undefined)} />}
    </div>
  );
}

function ExtractedView({ data }: { data: Record<string, any> }) {
  const rows = Object.entries(data).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && v.length === 0));
  return (
    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-mint/50 p-3 text-[13px]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="num break-words">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------- Economia ------------------------------- */

function EconomiaPanel({ data, onChanged, reload }: { data: PraticaFull; onChanged: (d: PraticaFull) => void; reload: () => void }) {
  const toast = useToast();
  const ccy = data.pratica.valuta;
  const groups = useMemo(() => ({ preventivo: data.voci.filter((v) => v.fase === 'preventivo'), consuntivo: data.voci.filter((v) => v.fase === 'consuntivo') }), [data.voci]);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    try {
      onChanged(
        await api.addVoce(data.pratica.id, {
          tipo: fd.get('tipo') as 'costo',
          fase: 'consuntivo',
          descrizione: String(fd.get('descrizione')),
          importo: Number(String(fd.get('importo')).replace(',', '.')),
          valuta: String(fd.get('valuta')).toUpperCase(),
          fornitore: String(fd.get('fornitore') || '') || null,
          extra: fd.get('extra') === 'on',
          categoria: String(fd.get('categoria')),
          numeroDocumento: String(fd.get('numeroDocumento') || '') || null,
        }),
      );
      form.reset();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-3">
      <div className="panel grid grid-cols-3 divide-x divide-rule text-center">
        {(['preventivo', 'consuntivo'] as const).map((f) => (
          <div key={f} className="px-2 py-3">
            <div className="text-[12px] font-semibold capitalize text-muted">Margine {f}</div>
            <div className={`num text-[18px] font-semibold ${data.pl[f].margine < 0 ? 'text-red-700' : 'text-pine'}`}>{money(data.pl[f].margine, ccy)}</div>
          </div>
        ))}
        <div className="px-2 py-3">
          <div className="text-[12px] font-semibold text-muted">Scostamento costi</div>
          <div className="num text-[18px] font-semibold">{data.pl.scostamentoCosti === null ? '—' : `${data.pl.scostamentoCosti > 0 ? '+' : ''}${data.pl.scostamentoCosti}%`}</div>
        </div>
      </div>

      {(['preventivo', 'consuntivo'] as const).map((f) => (
        <div key={f} className="panel">
          <h3 className="border-b border-rule px-4 py-2 text-[14px] font-bold capitalize">{f}</h3>
          {groups[f].length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted">{f === 'preventivo' ? 'Calcola il preventivo per generare le voci.' : 'Registra qui fatture passive ed extra.'}</p>
          ) : (
            <table className="w-full text-[13px]">
              <tbody className="divide-y divide-rule">
                {groups[f].map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-2">
                      <span className={v.tipo === 'ricavo' ? 'font-semibold text-pine' : ''}>{v.descrizione}</span>
                      {v.extra && <span className="ml-1 rounded bg-peach px-1 text-[11px] font-semibold text-amber">extra</span>}
                      <div className="text-[11px] text-muted">{[v.fornitore, v.numeroDocumento && `n. ${v.numeroDocumento}`, v.fase === 'consuntivo' && v.tipo === 'costo' ? CATEGORY_LABELS[v.categoria as 'freight'] : null, v.fonte].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="num px-2 py-2 text-right text-muted">{v.valuta !== ccy ? money(v.importo, v.valuta) : ''}</td>
                    <td className={`num px-4 py-2 text-right ${v.tipo === 'ricavo' ? 'text-pine' : ''}`}>{v.tipo === 'costo' ? '−' : '+'} {money(v.importoPratica, ccy)}</td>
                    <td className="pr-3">
                      <button aria-label="Elimina voce" className="text-stone-300 hover:text-red-700" onClick={async () => { await api.deleteVoce(v.id); reload(); }}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}

      <ControlloFatture data={data} onChanged={onChanged} />

      <form onSubmit={add} className="panel grid grid-cols-2 gap-2 p-4">
        <h3 className="col-span-2 text-[14px] font-bold">Registra voce a consuntivo</h3>
        <select name="tipo" className="field" aria-label="Tipo">
          <option value="costo">Costo (fattura passiva)</option>
          <option value="ricavo">Ricavo (addebito cliente)</option>
        </select>
        <input name="fornitore" className="field" placeholder="Fornitore / cliente" />
        <input name="numeroDocumento" className="field" placeholder="Numero fattura" />
        <select name="categoria" className="field" aria-label="Categoria">
          {Object.entries(CATEGORY_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <input name="descrizione" className="field col-span-2" placeholder="Descrizione, es. Demurrage 3 giorni" required />
        <input name="importo" className="field num" placeholder="Importo" inputMode="decimal" required />
        <input name="valuta" className="field code uppercase" defaultValue={ccy} maxLength={3} aria-label="Valuta" />
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="extra" className="h-4 w-4 accent-amber" /> Extra non preventivato (soste, demurrage/detention)
        </label>
        <button className="btn-primary col-span-2">Aggiungi voce</button>
      </form>
    </div>
  );
}

/* ------------------------ Controllo fatture passive ------------------------ */

function ControlloFatture({ data, onChanged }: { data: PraticaFull; onChanged: (d: PraticaFull) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const p = data.pratica;
  const esiti = data.checkFatture;
  const vuoto = !data.voci.some((v) => v.tipo === 'costo' && v.fase === 'consuntivo');
  const blocco = esiti.some((e) => e.severity === 'bloccante');
  const colore = { bloccante: 'text-red-700', da_verificare: 'text-amber', informativa: 'text-muted' };
  return (
    <section className="panel p-4" aria-label="Controllo fatture passive">
      <h3 className="flex items-center gap-2 text-[14px] font-bold">
        <ShieldCheck size={16} className="text-pine" aria-hidden /> Controllo fatture passive
      </h3>
      {vuoto ? (
        <p className="mt-1 text-[13px] text-muted">Registra le fatture dei fornitori: qui trovi doppioni, scostamenti dal preventivo e fatture mancanti.</p>
      ) : (
        <>
          {esiti.length ? (
            <ul className="mt-2 space-y-1.5">
              {esiti.map((e, i) => (
                <li key={i} className={`flex items-start gap-1.5 text-[13px] ${colore[e.severity]}`}>
                  <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {e.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[13px] text-pine">Le fatture corrispondono al preventivo.</p>
          )}
          {p.fattureVerificateAt ? (
            <p className="mt-3 rounded-md bg-mint px-3 py-2 text-[13px] font-semibold text-pine">
              Controllate da {p.fattureVerificateDa} il {fmtDate(p.fattureVerificateAt)}
            </p>
          ) : (
            <button
              className="btn-primary mt-3 w-full"
              disabled={busy || blocco}
              onClick={async () => {
                if (esiti.length && !ask('Ci sono segnalazioni aperte. Confermi di averle controllate?')) return;
                setBusy(true);
                try {
                  onChanged(await api.verificaFatture(p.id));
                  toast('Fatture passive controllate');
                } catch (e) {
                  toast((e as Error).message, 'error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Check size={16} aria-hidden /> {blocco ? 'Risolvi prima le anomalie in rosso' : 'Conferma il controllo'}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/* --------------------------------- Bozze --------------------------------- */

const KINDS: [string, string][] = [
  ['richiesta_dati_mancanti', 'Richiesta dati mancanti al cliente'],
  ['pickup', 'Ordine di ritiro al trasportatore'],
  ['pre_alert', "Pre-Alert all'agente estero"],
  ['avviso_cliente', 'Aggiornamento al cliente'],
];

/** Bozze che coincidono con il documento richiesto da uno step. */
const BOZZA_DOC: Record<string, { tipo: DocType; file: string }> = { pickup: { tipo: 'pickup_order', file: 'ordine-di-ritiro.txt' }, pre_alert: { tipo: 'pre_alert', file: 'pre-alert.txt' } };

function BozzePanel({ praticaId, email, onChanged }: { praticaId: string; email: string | null; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string>();
  const [draft, setDraft] = useState<{ kind: string; subject: string; body: string; provider: string; model: string; fallback: boolean }>();

  async function gen(kind: string) {
    setBusy(kind);
    try {
      const r = await api.bozza(praticaId, kind);
      if (r.clientSide) toast('Le bozze sono assegnate al modello locale: esecuzione dal browser in arrivo nel prossimo sprint', 'ai');
      else setDraft({ ...r.data, kind, provider: r.provider, model: r.model, fallback: r.fallback });
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="space-y-3">
      <ul className="panel divide-y divide-rule">
        {KINDS.map(([k, l]) => (
          <li key={k}>
            <button className="flex w-full items-center justify-between px-4 py-3 text-left text-[14px] font-semibold hover:bg-mint/40" onClick={() => gen(k)} disabled={!!busy}>
              {l}
              {busy === k ? <Spinner /> : <Bot size={16} className="text-amber" aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
      {draft && (
        <div className="panel p-4">
          <EngineNote provider={draft.provider} model={draft.model} fallback={draft.fallback} />
          <label className="label mt-3" htmlFor="subj">
            Oggetto
          </label>
          <input id="subj" className="field mb-3" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
          <label className="label" htmlFor="body">
            Testo
          </label>
          <textarea id="body" className="field min-h-64 text-[14px]" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          <div className="mt-3 flex flex-wrap gap-2">
            {BOZZA_DOC[draft.kind] && (
              <button
                className="btn-primary"
                onClick={async () => {
                  const d = BOZZA_DOC[draft.kind];
                  try {
                    await api.upload(praticaId, new File([`${draft.subject}\n\n${draft.body}`], d.file, { type: 'text/plain' }), d.tipo, false);
                    toast(`${DOC_LABELS[d.tipo]} salvato nella pratica: ora puoi completare lo step`);
                    onChanged();
                  } catch (e) {
                    toast((e as Error).message, 'error');
                  }
                }}
              >
                <Save size={15} aria-hidden /> Salva nella pratica
              </button>
            )}
            <button
              className="btn-ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`);
                toast('Bozza copiata');
              }}
            >
              <Copy size={15} aria-hidden /> Copia
            </button>
            <a className={BOZZA_DOC[draft.kind] ? 'btn-ghost' : 'btn-primary'} href={`mailto:${email ?? ''}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`}>
              <Mail size={15} aria-hidden /> Apri nel client email
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
