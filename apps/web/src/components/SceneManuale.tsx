import { DOC_LABELS, LEVELS, STEPS, stepsOfLevel, direzioneDi, priceQuote, vociOfferta, type QuoteInput } from '@cargonova/core';
import { AlertTriangle, Bot, Check, CircleAlert, FilePlus2, FileText, FolderOpen, LoaderCircle, Mail, MapPin, Paperclip, PartyPopper, Plane, Trash2, Truck, FileCheck2, Mails, ReceiptText, PackageCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { t, ts } from '../i18n';
import { Scena, Scrivi, V, useScorri, type Passo } from './Scena';
import { ActorTag, DirezioneTag, Lane, ModeIcon, fmtNum, money } from './ui';

/** Le schermate animate del manuale, una per sezione. Solo dati inventati; prezzi e direzioni li calcola il motore vero. */

/* Dentro `.manuale` paragrafi ed elenchi hanno i margini del testo: qui si usano solo div e span */

function Campo({ label, nome, children }: { label: string; nome?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="label">{label}</div>
      <div data-p={nome} className="field min-h-[38px] truncate text-[14px]">{children}</div>
    </div>
  );
}

const Fatto = ({ children }: { children: ReactNode }) => (
  <span className="flex items-center gap-2">
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-azione text-white">
      <Check size={12} />
    </span>
    {children}
  </span>
);

const SHA = { unlocode: 'CNSHA', city: 'Shanghai' };
const ZRH = { unlocode: 'CHZRH', city: 'Zurigo' };

const PREZZO: QuoteInput = {
  mode: 'air', grossKg: 250, cbm: 2, quoteCurrency: 'CHF', fx: { USD: 0.86 }, fxMarkupPct: 2, marginPct: 10, marginFixed: 50,
  lines: [
    { code: 'A', label: 'Nolo aereo', category: 'freight', basis: 'per_kg', rate: 3, currency: 'USD', source: 'manuale' },
    { code: 'B', label: 'Sbarco', category: 'destination', basis: 'flat', rate: 120, currency: 'CHF', source: 'manuale' },
  ],
};
const BASE = priceQuote(PREZZO);
const RIALZATO = priceQuote({ ...PREZZO, marginPct: 15 });
const OFFERTA = 'OFF-2026-0042';

/* ----------------------------- schema: le 5 fasi ----------------------------- */

const ICONA_FASE = [Mails, PackageCheck, FileCheck2, Truck, ReceiptText];

function SchemaPercorso() {
  const passi: Passo[] = [
    { testo: t('Quotazione: l’app legge la mail e prepara l’offerta. Tu la controlli e la invii.') },
    { testo: t('Booking: con la conferma d’ordine nasce il numero file, poi prenotazione e ritiro.') },
    { testo: t('Documenti e dogana: si raccolgono i documenti e l’app li confronta tra loro.') },
    { testo: t('In viaggio: la merce parte e la segui fino alla consegna firmata.') },
    { testo: t('Fatturazione: controlli le fatture dei fornitori, emetti la tua e chiudi la pratica.') },
  ];
  return (
    <Scena titolo={t('Il percorso di una pratica')} finestra={() => t('Il percorso di una pratica')} passi={passi}>
      {(n) => (
        <div>
          <div className="relative grid grid-cols-5">
            {/* La linea unisce i centri della prima e dell'ultima fase */}
            <div className="absolute left-[10%] right-[10%] top-[21px] h-1 rounded-full bg-stone-200">
              <div className="h-full rounded-full bg-linear-to-r from-azione to-teal transition-[width] duration-1000 ease-in-out" style={{ width: `${n * 25}%` }} />
            </div>
            {LEVELS.map((l, i) => {
              const Icona = ICONA_FASE[i];
              return (
                <div key={l.n} className="relative flex min-w-0 flex-col items-center gap-1.5 text-center">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ring-4 ring-paper transition duration-500 ${i <= n ? 'bg-azione text-white delay-500' : 'bg-stone-200 text-stone-600'} ${i === n ? 'scale-115 shadow-lg shadow-azione/40' : ''}`}>
                    {i < n ? <Check size={20} /> : <Icona size={20} />}
                  </span>
                  <span className={`px-0.5 text-[11px] font-semibold leading-tight transition-colors duration-500 @lg:text-[13px] ${i === n ? 'text-ink' : 'text-muted'}`}>{ts(l.area)}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-4 grid">
            {LEVELS.map((l, i) => (
              <V key={l.n} se={i === n} dopo={400} className="panel divide-y divide-rule self-start [grid-area:1/1]">
                {stepsOfLevel(l.n).map((s) => (
                  <div key={s.n} className="flex items-center gap-3 px-3 py-2">
                    <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-mint text-[12px] font-semibold text-pine">{s.n}</span>
                    <span className="flex-1 font-semibold">{ts(s.title)}</span>
                    <span className="flex flex-wrap justify-end gap-1">
                      {s.actors.map((a) => (
                        <ActorTag key={a} actor={a} />
                      ))}
                    </span>
                  </div>
                ))}
              </V>
            ))}
          </div>
        </div>
      )}
    </Scena>
  );
}

/* ----------------------------------- mail ----------------------------------- */

function SceneMail() {
  const passi: Passo[] = [
    { testo: t('L’app controlla Gmail ogni minuto. Le mail di lavoro compaiono nell’Inbox.') },
    { testo: t('Un cliente chiede un prezzo: la lavorazione parte da sola.') },
    { testo: t('L’AI legge il testo e i PDF allegati e ricava tratta, merce, peso e resa.') },
    { testo: t('Poi l’app apre la pratica, calcola il preventivo e genera l’offerta in PDF.') },
    { testo: t('Qui cominci tu: apri l’offerta e controllala.'), punta: 'apri', clic: true },
    { testo: t('Guarda prezzo e dati. Al cliente non parte nulla finché non la invii tu.') },
  ];
  return (
    <Scena titolo={t('Dalla mail all’offerta')} finestra={(n) => (n < 5 ? 'Inbox' : t('Offerta {0}', OFFERTA))} passi={passi}>
      {(n) => (
        <div className="grid gap-3 @lg:grid-cols-2">
          <div className="panel self-start overflow-hidden">
            <V se={n >= 1}>
              <div className={`px-3 py-2.5 ${n >= 2 ? 'bg-mint/60 shadow-[inset_3px_0_0_var(--color-teal)]' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">Richiesta Shanghai - Zurigo</span>
                  <DirezioneTag direzione="import" />
                </div>
                <div className="truncate text-[12px] text-muted">anna.bianchi@orologi.example</div>
                <div className={`mt-0.5 flex items-center gap-1.5 text-[12px] font-semibold ${n < 3 ? 'text-amber' : 'text-pine'}`}>
                  {n < 3 ? (
                    <>
                      <LoaderCircle size={12} className="animate-spin" /> {t('In lavorazione…')}
                    </>
                  ) : (
                    ts(`Offerta ${OFFERTA} pronta da controllare`)
                  )}
                </div>
              </div>
            </V>
            <div className="border-t border-rule px-3 py-2.5 text-muted">
              <div className="truncate font-semibold">Richiesta Milano - Dubai</div>
              <div className="truncate text-[12px]">marco.rossi@meccanica.example</div>
              <div className="mt-0.5 text-[12px] font-semibold text-pine">{ts('Pratica aperta')}</div>
            </div>
          </div>
          <div className="grid">
            <div className={`[grid-area:1/1] space-y-3 transition-opacity duration-500 ${n >= 5 ? 'opacity-0' : ''}`}>
              <div className="grid grid-cols-2 gap-2">
                {[
                  [t('Tratta'), 'CNSHA → CHZRH'],
                  [t('Merce'), 'Orologi'],
                  [t('Peso'), '250 kg · 2 m³'],
                  ['Incoterm', 'EXW'],
                ].map(([l, v], i) => (
                  <V key={l} se={n >= 2} dopo={300 + i * 350}>
                    <div className="rounded-xl bg-peach px-3 py-1.5">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-amber">
                        <Bot size={11} /> {l}
                      </div>
                      <div className="truncate text-[13px] font-semibold">{v}</div>
                    </div>
                  </V>
                ))}
              </div>
              <div className="space-y-1.5 text-[13px] font-semibold">
                {[t('Pratica aperta'), t('Preventivo calcolato'), t('Offerta in PDF generata')].map((x, i) => (
                  <V key={x} se={n >= 3} dopo={200 + i * 500}>
                    <Fatto>{x}</Fatto>
                  </V>
                ))}
              </div>
              <V se={n >= 4}>
                <span data-p="apri" className="btn-primary w-full">
                  {t('Controlla l’offerta')}
                </span>
              </V>
            </div>
            <V se={n >= 5} className="[grid-area:1/1]">
              <Foglio />
            </V>
          </div>
        </div>
      )}
    </Scena>
  );
}

/** L'offerta in PDF in miniatura. Come quella vera è sempre in italiano e su carta bianca. */
function Foglio({ accetta = false }: { accetta?: boolean }) {
  return (
    <div className="mx-auto max-w-[270px] rounded-lg bg-white p-4 text-[12px] text-navy shadow-lg ring-1 ring-navy/10">
      <div className="flex items-start justify-between border-b-2 border-[#1993d1] pb-2">
        <span className="text-[16px] font-extrabold">OFFERTA</span>
        <span className="code text-[11px]">{OFFERTA}</span>
      </div>
      <div className="mt-2 font-semibold">Shanghai - Zurigo · 250 kg · EXW</div>
      {vociOfferta(BASE, 'air').map((v) => (
        <div key={v.codice} className="mt-1 flex justify-between gap-2">
          <span>
            {v.codice} {v.label}
          </span>
          <span className="num shrink-0">{money(v.importo)}</span>
        </div>
      ))}
      <div className="mt-2 flex justify-between gap-2 rounded bg-[#e2f0fa] px-2 py-1 font-bold">
        <span>Totale</span>
        <span className="num">{money(BASE.sellTotal)}</span>
      </div>
      {accetta && (
        <span data-p="accetta" className="mt-3 block rounded bg-[#0b6aa6] py-1.5 text-center font-bold text-white">
          ACCETTA OFFERTA
        </span>
      )}
    </div>
  );
}

/* ------------------------------ nuova richiesta ------------------------------ */

function SceneNuova() {
  const passi: Passo[] = [
    { testo: t('Incolla il testo ricevuto, per esempio da WhatsApp.'), punta: 'testo' },
    { testo: t('Premi «Leggi la richiesta».'), punta: 'leggi', clic: true },
    { testo: t('L’AI compila la scheda. Controlla che i dati siano giusti.') },
    { testo: t('Il riquadro arancione dice cosa manca: qui il volume.'), punta: 'manca' },
    { testo: t('Puoi aprire la pratica anche se non è completa.'), punta: 'apri', clic: true },
    { testo: t('La pratica è aperta in bozza: il dato mancante lo aggiungi quando arriva.') },
  ];
  return (
    <Scena titolo={t('Nuova richiesta')} finestra={() => t('Nuova richiesta')} passi={passi}>
      {(n) => (
        <div className="grid gap-3 @lg:grid-cols-2">
          <div className="space-y-3">
            <div data-p="testo" className="field code min-h-28 text-[13px] leading-6">
              <Scrivi testo="Buongiorno, ci serve un prezzo via aerea da Shanghai a Zurigo, 4 casse, 250 kg, resa EXW, merce pronta il 10 gennaio. Anna Bianchi" attivo={n === 0} fatto={n > 0} ms={2600} />
            </div>
            <span data-p="leggi" className="btn-ai">
              <Bot size={16} /> {t('Leggi la richiesta')}
            </span>
          </div>
          <div className="grid">
            <V se={n >= 2 && n < 5} className="panel p-3 [grid-area:1/1]">
              <Lane from={SHA} to={ZRH} />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Campo label={t('Referente')}>Anna Bianchi</Campo>
                <Campo label="Incoterm">EXW</Campo>
                <Campo label={t('Peso lordo kg')}>250</Campo>
                <Campo label={t('Volume m³')}>
                  <span className="opacity-0">0</span>
                </Campo>
              </div>
              <V se={n >= 3}>
                <div data-p="manca" className="mt-3 rounded-xl border border-amber/30 bg-peach px-3 py-2 text-[13px]">
                  <span className="flex items-center gap-1.5 font-bold text-amber">
                    <AlertTriangle size={14} /> {t('Dati mancanti')}
                  </span>
                  {ts('Dimensioni o volume')}
                </div>
              </V>
              <span data-p="apri" className="btn-primary mt-3 w-full">
                <FilePlus2 size={16} /> {t('Apri la pratica')}
              </span>
            </V>
            <V se={n >= 5} className="panel self-center p-4 [grid-area:1/1]">
              <span className="flex items-center gap-2 text-[15px] font-bold">
                <FolderOpen size={18} className="text-pine" /> {t('Nuova pratica')}
                <span className="rounded-full bg-peach px-2 py-0.5 text-[11px] font-semibold text-amber">{t('bozza')}</span>
              </span>
              <span className="mt-2 flex items-center gap-2">
                <ModeIcon mode="air" className="text-pine" /> <Lane from={SHA} to={ZRH} />
              </span>
            </V>
          </div>
        </div>
      )}
    </Scena>
  );
}

/* ------------------------------ import o export ------------------------------ */

const TRATTE = [
  { da: 'CN', a: 'CH', nome: 'Shanghai → Zurigo' },
  { da: 'IT', a: 'CN', nome: 'Milano → Shanghai' },
  { da: 'IT', a: 'CH', nome: 'Milano → Zurigo' },
];

/** Merce che scorre verso destra: entra nella sede (import) o ne esce (export). */
function Freccia({ attiva, label }: { attiva: boolean; label: string }) {
  return (
    <span className={`transition-opacity duration-500 ${attiva ? '' : 'opacity-35'}`}>
      <span className={attiva ? 'text-pine' : 'text-muted'}>{label}</span>
      <svg viewBox="0 0 120 20" className="mt-1 block w-full" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 10H112" strokeDasharray="1 8" className={`stroke-teal ${attiva ? 'scena-scorre' : ''}`} />
        <path d="M106 4l8 6-8 6" className="stroke-teal" />
      </svg>
    </span>
  );
}

function SceneDirezione() {
  const passi: Passo[] = [
    { testo: t('L’app parte dal paese della vostra sede. Qui è la Svizzera.'), punta: 'paese' },
    { testo: t('La merce arriva in Svizzera: è un import.') },
    { testo: t('La merce parte e non arriva in Svizzera: è un export.') },
    { testo: t('Proviamo a mettere l’Italia come sede.'), punta: 'paese', clic: true },
    { testo: t('Milano → Zurigo cambia: per una sede italiana è un export.') },
    { testo: t('Il paese si imposta nella carta intestata e vale per le pratiche nuove.'), punta: 'paese' },
  ];
  const evidenza = [[], [0, 2], [1], [], [2], []];
  return (
    <Scena titolo={t('Import o export')} finestra={() => t('Import o export')} passi={passi}>
      {(n) => {
        const sede = n >= 4 ? 'IT' : 'CH';
        const verso = [null, 'import', 'export', null, 'export', null][n];
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-[1fr_1.2fr_1fr] items-center gap-2 text-center text-[13px] font-semibold">
              <Freccia attiva={verso === 'import'} label="Import" />
              <span className="abisso rounded-2xl px-2 py-3 text-white">
                <span className="block text-[11px] text-sky-100/80">{t('La vostra sede')}</span>
                {sede === 'CH' ? t('Svizzera') : t('Italia')}
              </span>
              <Freccia attiva={verso === 'export'} label="Export" />
            </div>
            <div className="grid gap-3 @lg:grid-cols-[150px_1fr]">
              <Campo label={t('Paese (CH, IT…)')} nome="paese">
                <span className="code font-semibold">{sede}</span>
              </Campo>
              <div className="panel divide-y divide-rule overflow-hidden">
                {TRATTE.map((x, i) => (
                  <div key={x.nome} className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors duration-500 ${evidenza[n].includes(i) ? 'bg-mint' : ''}`}>
                    <span className="font-semibold">{x.nome}</span>
                    <span key={sede + (n >= 1)} className="scena-entra">
                      {n >= 1 && <DirezioneTag direzione={direzioneDi(x.da, x.a, sede)} />}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      }}
    </Scena>
  );
}

/* -------------------------------- preventivo -------------------------------- */

function ScenePreventivo() {
  const passi: Passo[] = [
    { testo: t('Il peso tassabile è il maggiore tra lordo e volumetrico. Per via aerea 2 m³ valgono 334 kg: vince il volume.') },
    { testo: t('Ogni tariffa si moltiplica per la sua base: 3 USD per 334 kg.') },
    { testo: t('I dollari diventano franchi al cambio del giorno, più la maggiorazione del 2%.') },
    { testo: t('Si aggiungono il margine in percentuale e l’addizionale fissa.') },
    { testo: t('Se cambi il margine, il prezzo si aggiorna subito.'), punta: 'margine', clic: true },
    { testo: t('Il cliente vede solo le voci già comprensive di margine.') },
  ];
  return (
    <Scena titolo={t('Come si forma il prezzo')} finestra={() => t('Preventivo')} passi={passi}>
      {(n) => <Prezzo n={n} />}
    </Scena>
  );
}

function Prezzo({ n }: { n: number }) {
  const r = n >= 5 ? RIALZATO : BASE;
  const totale = useScorri(n >= 3 ? r.sellTotal : n >= 2 ? r.costTotal : 0);
  const nolo = r.lines[0];
  return (
    <div className="grid gap-3 @lg:grid-cols-[1fr_230px]">
      <div className="space-y-3">
        <div className="panel space-y-2 p-3">
          {[
            { l: t('Peso lordo'), kg: PREZZO.grossKg },
            { l: t('Peso volumetrico'), kg: BASE.chargeableKg },
          ].map(({ l, kg }) => (
            <div key={l}>
              <div className="flex justify-between text-[13px]">
                <span className="text-muted">{l}</span>
                <span className="num font-semibold">{fmtNum(kg)} kg</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100">
                <div className={`scena-barra h-full rounded-full ${kg === BASE.chargeableKg ? 'bg-teal' : 'bg-stone-300'}`} style={{ width: `${(kg / BASE.chargeableKg) * 100}%` }} />
              </div>
            </div>
          ))}
          <div className="text-[13px] font-bold text-pine">
            {t('Peso tassabile')}: {fmtNum(BASE.chargeableKg)} kg
          </div>
        </div>
        <V se={n >= 1}>
          <div className="panel divide-y divide-rule text-[13px]">
            <div className="px-3 py-2">
              <div className="flex justify-between gap-2 font-semibold">
                <span>{t('Nolo aereo')}</span>
                <span className="num">{n >= 2 ? money(nolo.amountQuote) : money(PREZZO.lines[0].rate * BASE.chargeableKg, 'USD')}</span>
              </div>
              <div className="num text-[12px] text-muted">
                3 USD × {fmtNum(BASE.chargeableKg)} kg
                {n >= 2 && ` × ${fmtNum(0.86 * 1.02, 4)}`}
              </div>
            </div>
            <div className="flex justify-between gap-2 px-3 py-2 font-semibold">
              <span>{t('Sbarco')}</span>
              <span className="num">{money(120)}</span>
            </div>
          </div>
        </V>
      </div>
      <div className="abisso rounded-2xl p-4 text-white">
        <div className="text-[12px] font-semibold text-sky-100/80">{n >= 3 ? t('Prezzo al cliente') : t('Costi')}</div>
        <div className="num text-[26px] font-extrabold leading-tight">{money(totale)}</div>
        <V se={n >= 3} className="mt-3">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-ember/15 p-2 text-[12px] ring-1 ring-ember/60">
            <span className="text-orange-100">
              {t('Margine %')}
              <span data-p="margine" className="field num mt-1 block text-[14px]">
                {n >= 5 ? 15 : 10}
              </span>
            </span>
            <span className="text-orange-100">
              {t('Addizionale {0}', 'CHF')}
              <span className="field num mt-1 block text-[14px]">50</span>
            </span>
          </div>
        </V>
        <V se={n >= 5} className="mt-3 text-[12px]">
          <div className="mb-1 font-semibold text-sky-100/80">{t('Come lo vede il cliente')}</div>
          {vociOfferta(RIALZATO, 'air').map((v) => (
            <div key={v.codice} className="flex justify-between gap-2">
              <span>
                <span className="mr-1 font-bold text-sky">{v.codice}</span>
                {v.label}
              </span>
              <span className="num shrink-0">{money(v.importo)}</span>
            </div>
          ))}
        </V>
      </div>
    </div>
  );
}

/** La scala del prezzo: ogni voce parte da dove finisce la precedente. */
function SchemaPrezzo() {
  const passi: Passo[] = [
    { testo: t('Si parte dai costi: nolo e spese, già convertiti nella valuta dell’offerta.') },
    { testo: t('Sopra i costi si aggiunge il margine in percentuale: qui il 10%.') },
    { testo: t('Poi l’addizionale fissa, uguale per spedizioni grandi e piccole.') },
    { testo: t('La somma è il prezzo al cliente.') },
  ];
  const [nolo, sbarco] = BASE.lines.map((l) => l.amountQuote);
  const pct = BASE.margin - 50;
  const voci = [
    { l: t('Nolo'), da: 0, v: nolo, dal: 0, cls: 'bg-azione' },
    { l: t('Sbarco'), da: nolo, v: sbarco, dal: 0, cls: 'bg-teal' },
    { l: t('Margine %'), da: BASE.costTotal, v: pct, dal: 1, cls: 'bg-ember' },
    { l: t('Addizionale'), da: BASE.costTotal + pct, v: 50, dal: 2, cls: 'bg-ember' },
    { l: t('Prezzo'), da: 0, v: BASE.sellTotal, dal: 3, cls: 'bg-linear-to-r from-azione to-teal' },
  ];
  return (
    <Scena titolo={t('La scala del prezzo')} finestra={() => t('La scala del prezzo')} passi={passi}>
      {(n) => (
        <div className="space-y-2.5">
          {voci.map((x, i) => (
            <div key={x.l} className={`grid grid-cols-[84px_1fr_96px] items-center gap-2 text-[13px] ${i === 4 ? 'border-t border-rule pt-2.5 font-bold' : ''}`}>
              <span className={n >= x.dal ? 'font-semibold' : 'text-muted'}>{x.l}</span>
              <span className="relative h-6 overflow-hidden rounded-lg bg-stone-100">
                <span
                  className={`absolute inset-y-0 rounded-md transition-[width] duration-1000 ease-out ${x.cls}`}
                  style={{ left: `${(x.da / BASE.sellTotal) * 100}%`, width: n >= x.dal ? `${(x.v / BASE.sellTotal) * 100}%` : 0 }}
                />
              </span>
              <span className={`num text-right transition-opacity duration-500 ${n >= x.dal ? '' : 'opacity-0'}`}>{money(x.v)}</span>
            </div>
          ))}
        </div>
      )}
    </Scena>
  );
}

/* ---------------------------------- offerta ---------------------------------- */

function SceneOfferta() {
  const passi: Passo[] = [
    { testo: t('Nella pratica, scheda «Offerta», controlla i dati e premi «Genera offerta».'), punta: 'genera', clic: true },
    { testo: t('Il PDF è pronto sulla vostra carta intestata. Premi «Prepara mail».'), punta: 'mail', clic: true },
    { testo: t('Il testo è già scritto e il PDF allegato. Con Gmail collegato crei la bozza.'), punta: 'bozza', clic: true },
    { testo: t('La bozza ti aspetta in Gmail: la rileggi e la invii tu.') },
    { testo: t('Il cliente apre il PDF e preme «Accetta offerta», poi conferma nella pagina che si apre.'), punta: 'accetta', clic: true },
    { testo: t('L’app ti avvisa, registra la conferma e salva i contatti nelle note della pratica.') },
  ];
  const cella = '[grid-area:1/1] self-center';
  return (
    <Scena titolo={t('Offerta e accettazione')} finestra={(n) => (n < 2 ? t('Offerta') : n < 4 ? t('Mail al cliente') : n === 4 ? t('Quello che vede il cliente') : t('Panoramica'))} passi={passi}>
      {(n) => (
        <div className="grid">
          <V se={n < 2} className={`${cella} grid gap-3 @lg:grid-cols-2`}>
            <div className="panel space-y-3 self-center p-3">
              <div className="grid grid-cols-2 gap-2">
                <Campo label={t('Valida fino al')}>31/01/2027</Campo>
                <Campo label="Transit time">7/10 giorni</Campo>
              </div>
              <span data-p="genera" className="btn-primary w-full">
                <FileText size={16} /> {t('Genera offerta')}
              </span>
              <V se={n >= 1}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="code text-[13px] font-semibold">{OFFERTA}</span>
                  <span data-p="mail" className="btn-primary px-2.5 py-1.5 text-[13px]">
                    <Mail size={14} /> {t('Prepara mail')}
                  </span>
                </div>
              </V>
            </div>
            <V se={n >= 1 && n < 2}>
              <Foglio />
            </V>
          </V>
          <V se={n === 2 || n === 3} className={`${cella} panel mx-auto w-full max-w-[420px] space-y-3 p-4`}>
            <Campo label={t('A')}>anna.bianchi@orologi.example</Campo>
            <div className="field text-[13px]">
              Gentile Anna Bianchi,
              <br />
              in allegato la nostra offerta per Shanghai - Zurigo…
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-mint px-3 py-2 text-[13px] font-semibold">
              <FileText size={16} className="shrink-0" /> <span className="truncate">Offerta-{OFFERTA}.pdf</span>
            </div>
            {n < 3 ? (
              <span data-p="bozza" className="btn-primary">
                <Mail size={15} /> {t('Crea bozza in Gmail')}
              </span>
            ) : (
              <span className="flex min-h-9 items-center text-[13px] font-semibold text-pine">
                <Fatto>{t('Bozza creata in Gmail')}</Fatto>
              </span>
            )}
          </V>
          <V se={n === 4} className={cella}>
            <Foglio accetta />
          </V>
          <V se={n >= 5} className={`${cella} panel mx-auto w-full max-w-[420px] p-5`}>
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-800">
                <PartyPopper size={22} />
              </span>
              <div>
                <div className="text-[17px] font-bold">{t('Offerta accettata')}</div>
                <div className="text-muted">
                  {OFFERTA} · <span className="num font-semibold text-ink">{money(BASE.sellTotal)}</span>
                </div>
              </div>
            </div>
            <span className="btn-primary mt-4">{t('Apri la pratica')}</span>
          </V>
        </div>
      )}
    </Scena>
  );
}

/* ------------------------------------ step ------------------------------------ */

function SceneStep() {
  const passi: Passo[] = [
    { testo: t('Lo step da fare è evidenziato. In arancione c’è quello che manca per chiuderlo.') },
    { testo: t('Tocca una voce: si apre la scheda «Documenti» e carichi il file.'), punta: 'doc0', clic: true },
    { testo: t('L’AI legge il documento e la voce sparisce. Fai lo stesso con la seconda.'), punta: 'doc1', clic: true },
    { testo: t('Non manca più nulla: «Completa step» si accende.'), punta: 'completa', clic: true },
    { testo: t('Lo step è chiuso e la pratica passa al successivo.') },
  ];
  const documenti = ['commercial_invoice', 'packing_list'] as const;
  return (
    <Scena titolo={t('Come si chiude uno step')} finestra={() => t('Checklist 15 step')} passi={passi}>
      {(n) => (
        <div className="panel divide-y divide-rule overflow-hidden">
          {[6, 7, 8].map((k) => {
            const s = STEPS.find((x) => x.n === k)!;
            const prossimo = n >= 4 ? 8 : 7;
            const fatto = k < prossimo;
            return (
              <div key={k} className={`flex gap-3 px-3 py-3 transition-colors duration-500 ${k === prossimo ? 'bg-peach/60' : ''}`}>
                <span className={`num flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-semibold transition-colors duration-500 ${fatto ? 'bg-azione text-white' : k === prossimo ? 'bg-llm text-white' : 'bg-stone-100 text-stone-600'}`}>{fatto ? <Check size={16} /> : k}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{ts(s.title)}</span>
                    {s.actors.map((a) => (
                      <ActorTag key={a} actor={a} />
                    ))}
                  </div>
                  {k === 7 && (
                    <>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {documenti.map((d, i) => {
                          const caricato = n >= i + 2;
                          return (
                            <span key={d} data-p={`doc${i}`} className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[13px] font-semibold transition-colors duration-500 ${caricato ? 'border-transparent bg-mint text-pine' : 'border-amber/40 bg-surface text-amber'}`}>
                              {caricato ? <Check size={13} /> : <Paperclip size={13} />} {caricato ? ts(DOC_LABELS[d]) : ts(`Allega ${DOC_LABELS[d]}`)}
                            </span>
                          );
                        })}
                      </div>
                      <span data-p="completa" className={`btn-primary mt-3 ${n >= 3 ? '' : 'opacity-40'}`}>
                        <Check size={16} /> {n >= 4 ? t('Completato') : t('Completa step')}
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Scena>
  );
}

/* ---------------------------------- tracking ---------------------------------- */

/** Rotta disegnata: curva quadratica tra partenza e arrivo, in unità del viewBox. */
const DA = [520, 165] as const;
const PER = [300, 5] as const;
const A = [90, 95] as const;
const sulla = (f: number) => [0, 1].map((i) => (1 - f) ** 2 * DA[i] + 2 * f * (1 - f) * PER[i] + f ** 2 * A[i]);

function SceneTracking() {
  const passi: Passo[] = [
    { testo: t('Nella scheda «Dati» scrivi il numero di volo. Per una nave serve l’MMSI, 9 cifre.'), punta: 'volo' },
    { testo: t('Premi «Segui sulla mappa».'), punta: 'segui', clic: true },
    { testo: t('In testa alla pratica compare la mappa con la posizione reale e la rotta percorsa.') },
    { testo: t('A pagina aperta si aggiorna ogni 2 minuti; altrimenti ogni mezz’ora.') },
    { testo: t('Dove manca il segnale resta l’ultima posizione nota, con la sua età.') },
    { testo: t('Quando registri l’arrivo reale (ATA) la ricerca finisce.') },
  ];
  return (
    <Scena titolo={t('Tracking sulla mappa')} finestra={(n) => (n < 2 ? t('Dati') : t('Tracking in tempo reale'))} passi={passi}>
      {(n) => <Volo n={n} />}
    </Scena>
  );
}

function Volo({ n }: { n: number }) {
  const f = useScorri([0, 0, 0.35, 0.6, 0.6, 1][n], 2200);
  const [x, y] = sulla(f);
  const [x2, y2] = sulla(Math.min(1, f + 0.01));
  const [x1, y1] = sulla(Math.max(0, f - 0.01));
  const rotta = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const curva = `M${DA.join(' ')} Q${PER.join(' ')} ${A.join(' ')}`;
  return (
    <div className="grid">
      <V se={n < 2} className="panel mx-auto w-full max-w-[380px] self-center p-4 [grid-area:1/1]">
        <span className="mb-3 flex items-center gap-2 font-bold">
          <Plane size={16} className="text-pine" /> {t('Tracking aereo')}
        </span>
        <Campo label={t('Numero di volo')} nome="volo">
          <span className="code">
            <Scrivi testo="TG970" attivo={n === 0} fatto={n > 0} />
          </span>
        </Campo>
        <span data-p="segui" className="btn-primary mt-3 w-full">
          <MapPin size={16} /> {t('Segui sulla mappa')}
        </span>
      </V>
      <V se={n >= 2} className="panel self-center overflow-hidden [grid-area:1/1]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <span className="flex items-center gap-2 font-bold">
            <Plane size={16} className="text-pine" /> TG970
          </span>
          <span className={`flex items-center gap-1.5 text-[12px] font-semibold ${n === 4 ? 'text-amber' : 'text-pine'}`}>
            {n < 4 && <span className="h-2 w-2 rounded-full bg-ember motion-safe:animate-pulse" />}
            {n >= 5 ? t('Arrivata') : n === 4 ? t('Ultima posizione: 25 minuti fa') : t('In diretta')}
          </span>
        </div>
        <svg viewBox="0 0 600 200" className="block w-full bg-mint">
          {[50, 100, 150].map((k) => (
            <path key={k} d={`M0 ${k}H600`} className="stroke-rule" />
          ))}
          {[100, 200, 300, 400, 500].map((k) => (
            <path key={k} d={`M${k} 0V200`} className="stroke-rule" />
          ))}
          <path d={curva} fill="none" strokeWidth="2" strokeDasharray="4 7" className="stroke-pine opacity-60" />
          <path d={curva} fill="none" strokeWidth="3.5" pathLength={1} strokeDasharray={`${avanzamento(f)} 1`} strokeLinecap="butt" className="stroke-pine" />
          {[
            { p: DA, l: 'Bangkok' },
            { p: A, l: 'Zurigo' },
          ].map(({ p, l }) => (
            <g key={l}>
              <circle cx={p[0]} cy={p[1]} r="6" strokeWidth="2" className="mappa-luogo" />
              <text x={p[0]} y={p[1] + 24} textAnchor="middle" fontSize="15" fontWeight="600" className="fill-ink">
                {l}
              </text>
            </g>
          ))}
          {/* La sagoma punta in alto, la rotta si misura da destra */}
          <g transform={`translate(${x} ${y}) rotate(${rotta + 90}) scale(1.5) translate(-12 -12)`} className={`transition-opacity duration-500 ${n === 4 ? 'opacity-50' : ''}`}>
            <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" fill="#c2410c" stroke="#fff" strokeWidth="1.2" />
          </g>
        </svg>
      </V>
    </div>
  );
}

/** Quota di lunghezza della curva percorsa al parametro `f`: i due non coincidono. */
function avanzamento(f: number) {
  const lungo = (fino: number) => {
    let s = 0;
    for (let i = 0; i < 40; i++) {
      const [a, b] = [sulla((fino * i) / 40), sulla((fino * (i + 1)) / 40)];
      s += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return s;
  };
  return lungo(f) / lungo(1);
}

/* ---------------------------------- fatture ---------------------------------- */

function SceneFatture() {
  const passi: Passo[] = [
    { testo: t('Nella scheda «Economia» registri le fatture dei fornitori accanto al preventivo.') },
    { testo: t('In rosso un’anomalia che blocca: la stessa fattura registrata due volte. Togli il doppione.'), punta: 'togli', clic: true },
    { testo: t('In arancione qualcosa da guardare: il nolo costa più del previsto.'), punta: 'avviso' },
    { testo: t('Dopo aver verificato, premi «Conferma il controllo».'), punta: 'conferma', clic: true },
    { testo: t('Ora lo step 13 si può chiudere. Il margine consuntivo usa i costi veri.') },
  ];
  return (
    <Scena titolo={t('Fatture e margine')} finestra={() => t('Economia')} passi={passi}>
      {(n) => <Conti n={n} />}
    </Scena>
  );
}

function Conti({ n }: { n: number }) {
  const margine = useScorri(n >= 4 ? 300 : 500);
  const doppia = n === 1;
  const riga = (extra = '') => `flex items-center justify-between gap-2 px-3 py-2 ${extra}`;
  return (
    <div className="grid gap-3 @lg:grid-cols-2">
      <div className="panel self-start overflow-hidden text-[13px]">
        <div className={riga('bg-mint/50 text-[12px] font-semibold text-muted')}>
          <span>{t('Preventivo')}</span>
          <span className="num">{t('Nolo')} {money(1000)}</span>
        </div>
        <div className={riga()}>
          <span className="font-semibold">{t('Fattura {0}', '1042')}</span>
          <span className="num">{money(1200)}</span>
        </div>
        <V se={n < 2}>
          <div className={riga(`border-t border-rule transition-colors duration-500 ${doppia ? 'bg-red-50 text-red-700' : ''}`)}>
            <span className="font-semibold">{t('Fattura {0}', '1042')}</span>
            <span className="num flex items-center gap-2">
              {money(1200)}
              <span data-p="togli">
                <Trash2 size={14} />
              </span>
            </span>
          </div>
        </V>
      </div>
      <div className="space-y-3">
        <div className="panel p-3">
          <div className="text-[13px] font-bold">{t('Controllo fatture passive')}</div>
          <div className="mt-2 grid text-[13px]">
            <V se={doppia} className="flex items-start gap-1.5 text-red-700 [grid-area:1/1]">
              <CircleAlert size={14} className="mt-0.5 shrink-0" /> {ts('Fattura 1042 di Swiss Cargo registrata due volte (Nolo)')}
            </V>
            <V se={n === 2 || n === 3} className="[grid-area:1/1]">
              <span data-p="avviso" className="flex items-start gap-1.5 text-amber">
                <CircleAlert size={14} className="mt-0.5 shrink-0" /> {ts('Nolo: 1200.00 CHF contro 1000.00 preventivati (+20%)')}
              </span>
            </V>
            <V se={n >= 4} className="font-semibold text-pine [grid-area:1/1]">
              <Fatto>{t('Fatture passive controllate')}</Fatto>
            </V>
          </div>
          <span data-p="conferma" className={`btn-primary mt-3 w-full ${n === 2 || n === 3 ? '' : 'opacity-40'}`}>
            <Check size={16} /> {doppia ? t('Risolvi prima le anomalie in rosso') : t('Conferma il controllo')}
          </span>
        </div>
        <div className="panel flex items-center justify-between gap-2 px-3 py-2.5">
          <span className="text-[13px] font-semibold text-muted">{n >= 4 ? t('Margine consuntivo') : t('Margine preventivo')}</span>
          <span className="num text-[18px] font-extrabold text-pine">{money(margine)}</span>
        </div>
      </div>
    </div>
  );
}

/** Sezione del manuale → animazioni */
export const SCENE: Record<string, () => ReactNode> = {
  'in-breve': SchemaPercorso,
  mail: SceneMail,
  'nuova-richiesta': SceneNuova,
  direzione: SceneDirezione,
  preventivo: () => (
    <>
      <ScenePreventivo />
      <SchemaPrezzo />
    </>
  ),
  offerta: SceneOfferta,
  step: SceneStep,
  tracking: SceneTracking,
  fatture: SceneFatture,
};
