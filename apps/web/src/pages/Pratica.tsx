import { DOC_LABELS, LEVELS, MODE_LABELS, STEPS, stepsOfLevel, type DocType } from '@cargonova/core';
import { AlertTriangle, ArrowLeft, Bot, Check, Copy, FileText, Hash, Mail, Paperclip, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ApiError, type PraticaFull } from '../api';
import { PhaseProgress } from '../components/Phases';
import { ActorTag, ask, EngineNote, ErrorNote, Lane, ModeIcon, Spinner, fmtDate, fmtNum, modeLabel, money, useAsync, useToast } from '../components/ui';

type Tab = 'dati' | 'documenti' | 'economia' | 'bozze';

export function PraticaPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const q = useAsync(() => api.pratica(id), [id]);
  const [tab, setTab] = useState<Tab>('dati');
  const [docIntent, setDocIntent] = useState<DocType | undefined>();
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
          <span className="font-semibold">{p.clienteAzienda ?? p.clienteNome ?? 'Cliente da definire'}</span>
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
              {p.origine?.city ?? '?'} → {p.destinazione?.city ?? '?'} · {modeLabel(p.modalita)} · {p.incoterm ?? 'Incoterm da definire'} ·{' '}
              <span className="num">{fmtNum(p.pesoKg, 0)} kg</span> · <span className="num">{fmtNum(p.cbm)} m³</span>
            </p>
          </div>
          <div className="text-right">
            <div className="text-[13px] font-semibold text-muted">Offerta al cliente</div>
            <div className="num text-[28px] font-semibold">{money(p.totaleOfferta, p.valuta)}</div>
            <div className="mt-2 w-56">
              <PhaseProgress done={done.length} />
            </div>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_440px]">
        {/* ----------------------------- Checklist ----------------------------- */}
        <section aria-label="Checklist 15 step">
          {LEVELS.map((lv) => (
            <div key={lv.n} className="mb-6">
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
                                      setDocIntent(b.ref as DocType);
                                      setTab('documenti');
                                    }}
                                  >
                                    <Paperclip size={13} aria-hidden /> {b.message}
                                  </button>
                                ) : b.kind === 'field' ? (
                                  <button className="inline-flex items-center gap-1 rounded border border-amber/40 bg-white px-2 py-1 text-[13px] font-semibold text-amber hover:border-amber" onClick={() => setTab('dati')}>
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
                              <button className="btn-primary" disabled={bl.length > 0 || busy === `c${s.n}`} onClick={() => act(`c${s.n}`, () => api.completeStep(id, s.n), `Step ${s.n} completato`)}>
                                <Check size={16} aria-hidden /> Completa step
                              </button>
                              <StepHelpers stepN={s.n} data={q.data!} busy={busy} act={act} go={(t) => setTab(t)} onPreventivo={() => nav(`/preventivo?pratica=${id}`)} />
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
        <aside className="xl:sticky xl:top-6 xl:self-start">
          <div role="tablist" className="mb-3 grid grid-cols-4 gap-1 rounded-md bg-mint p-1">
            {(
              [
                ['dati', 'Dati'],
                ['documenti', `Documenti ${q.data.documenti.length}`],
                ['economia', 'Economia'],
                ['bozze', 'Bozze AI'],
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded px-2 py-1.5 text-[13px] font-semibold ${tab === k ? 'bg-white shadow-sm' : 'text-muted'}`}>
                {l}
              </button>
            ))}
          </div>
          {tab === 'dati' && <DatiPanel data={q.data} onSaved={set} />}
          {tab === 'documenti' && <DocumentiPanel data={q.data} intent={docIntent} onChanged={q.reload} />}
          {tab === 'economia' && <EconomiaPanel data={q.data} onChanged={set} reload={q.reload} />}
          {tab === 'bozze' && <BozzePanel praticaId={id} email={p.clienteEmail} />}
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
    </>
  );
}

function StepHelpers({ stepN, data, busy, act, go, onPreventivo }: { stepN: number; data: PraticaFull; busy?: string; act: (k: string, fn: () => Promise<PraticaFull | void>, ok?: string) => void; go: (t: Tab) => void; onPreventivo: () => void }) {
  const id = data.pratica.id;
  const toast = useToast();
  if (stepN === 2 || stepN === 3)
    return (
      <button className="btn-ghost" onClick={onPreventivo}>
        Calcola preventivo
      </button>
    );
  if (stepN === 4 && !data.pratica.numeroFile)
    return (
      <button className="btn-ghost" disabled={busy === 'nf'} onClick={() => act('nf', () => api.numeroFile(id), 'Numero file generato')}>
        <Hash size={15} aria-hidden /> Genera numero file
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

/* --------------------------------- Dati --------------------------------- */

function DatiPanel({ data, onSaved }: { data: PraticaFull; onSaved: (d: PraticaFull) => void }) {
  const p = data.pratica;
  const toast = useToast();
  const [saving, setSaving] = useState(false);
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
    body.modalita = fd.get('modalita') || null;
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

function DocumentiPanel({ data, intent, onChanged }: { data: PraticaFull; intent?: DocType; onChanged: () => void }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<DocType>(intent ?? 'commercial_invoice');
  const [estrai, setEstrai] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | undefined>();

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
                  {d.estrattoDa && <span className="text-amber"> · letto da {d.estrattoDa.split('/')[1]}</span>}
                </div>
              </div>
              {d.estratto && (
                <button className="text-[13px] font-semibold text-pine" onClick={() => setOpen(open === d.id ? undefined : d.id)} aria-expanded={open === d.id}>
                  {open === d.id ? 'Chiudi' : 'Dati'}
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
    const fd = new FormData(e.currentTarget);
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
          categoria: 'other',
        }),
      );
      e.currentTarget.reset();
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
                      <div className="text-[11px] text-muted">{[v.fornitore, v.fonte].filter(Boolean).join(' · ')}</div>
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

      <form onSubmit={add} className="panel grid grid-cols-2 gap-2 p-4">
        <h3 className="col-span-2 text-[14px] font-bold">Registra voce a consuntivo</h3>
        <select name="tipo" className="field" aria-label="Tipo">
          <option value="costo">Costo (fattura passiva)</option>
          <option value="ricavo">Ricavo (addebito cliente)</option>
        </select>
        <input name="fornitore" className="field" placeholder="Fornitore / cliente" />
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

/* --------------------------------- Bozze --------------------------------- */

const KINDS: [string, string][] = [
  ['richiesta_dati_mancanti', 'Richiesta dati mancanti al cliente'],
  ['offerta', 'Offerta commerciale'],
  ['pickup', 'Ordine di ritiro al trasportatore'],
  ['pre_alert', "Pre-Alert all'agente estero"],
  ['avviso_cliente', 'Aggiornamento al cliente'],
];

function BozzePanel({ praticaId, email }: { praticaId: string; email: string | null }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string>();
  const [draft, setDraft] = useState<{ subject: string; body: string; provider: string; model: string; fallback: boolean }>();

  async function gen(kind: string) {
    setBusy(kind);
    try {
      const r = await api.bozza(praticaId, kind);
      if (r.clientSide) toast('Le bozze sono assegnate al modello locale: esecuzione dal browser in arrivo nel prossimo sprint', 'ai');
      else setDraft({ ...r.data, provider: r.provider, model: r.model, fallback: r.fallback });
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
          <div className="mt-3 flex gap-2">
            <button
              className="btn-ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`);
                toast('Bozza copiata');
              }}
            >
              <Copy size={15} aria-hidden /> Copia
            </button>
            <a className="btn-primary" href={`mailto:${email ?? ''}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`}>
              <Mail size={15} aria-hidden /> Apri nel client email
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
