/**
 * Modalità demo (build con VITE_DEMO=1): le API /api/* sono simulate nel browser
 * con la stessa logica del core (workflow, preventivi, parser a regole).
 * I dati restano nel browser di chi la apre. Serve a provare interfaccia e flusso
 * senza Worker, database né chiavi API.
 */
import {
  DEFAULT_AZIENDA,
  DEFAULT_SCELTA_AGENTI,
  codiceRichiesta,
  confrontaQuotazioni,
  leggiMittente,
  mancaPerAgenti,
  proponiAgenti,
  sitoAgente,
  nomeProvvisorio,
  daCompletare,
  type Agente,
  type PraticaDaChiedere,
  type TransportMode,
  DEFAULT_ROUTING,
  abbinaCliente,
  chiaveAzienda,
  dominioAziendale,
  identitaCliente,
  storicoCliente,
  valoreAccettato,
  DOC_LABELS,
  classificaMail,
  inputAutomatico,
  mancaPerQuotare,
  noloMigliore,
  riferimentiMail,
  vociDaQuotazione,
  type PraticaDaQuotare,
  EVENTI_CW,
  campiVuoti,
  coordinate,
  lungoRotta,
  mezzoDi,
  statoTracking,
  type DatiTracking,
  type PraticaTracking,
  confrontaDocumenti,
  prossimoEventoCw,
  simulaCargowise,
  simulaNoli,
  stepAutomatici,
  DEFAULT_ZRH,
  LEVELS,
  MACROS,
  PROVIDERS,
  STEPS,
  buildAirExwZrhLines,
  chargeableWeight,
  checkFatturePassive,
  creaOffertaDati,
  currentLevel,
  dataIt,
  demoExtractCarrierQuote,
  demoExtractRfq,
  direzioneDi,
  fxRate,
  importo,
  macroOf,
  numeroOfferta,
  priceQuote,
  rebaseFx,
  rfqMissingFields,
  stepBlockers,
  type Azienda,
  type Candidato,
  type CostLine,
  type DatiStorico,
  type DocType,
  type QuoteInput,
  type RfqExtraction,
} from '@cargonova/core';
import { DEMO_RFQS, GENERIC_LINES, LEGACY_QUOTE } from './seed-data';

type Row = Record<string, any>;
interface Store {
  clienti: Row[];
  pratiche: Row[];
  steps: Row[];
  documenti: Row[];
  voci: Row[];
  offerte: Row[];
  agenti: Row[];
  richieste: Row[];
  eventi: Row[];
  inbox: Row[];
  runs: Row[];
  settings: Row;
}

const KEY = 'cn.demo.v6';
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const r2 = (n: number) => Math.round(n * 100) / 100;

let db: Store;

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage non disponibile: i dati restano in memoria */
  }
}

const DEMO_AZIENDA: Azienda = {
  ...DEFAULT_AZIENDA, nome: 'Azienda di esempio SA', indirizzo: 'Via del Porto 1', localita: '6900 Lugano', email: 'spedizioni@example.com', web: 'www.example.com', piede: 'Dati dimostrativi: carta intestata e logo si impostano in Impostazioni.',
};

const DEMO_AGENTI: Agente[] = [
  { id: 'ag-1', nome: 'Orient Bridge Logistics', email: 'rates@orient-bridge.example', lingua: 'en', modalita: [], paesi: ['CN', 'HK'], attivo: true, note: null },
  { id: 'ag-2', nome: 'Silk Rail Forwarding', email: 'quotes@silk-rail.example', lingua: 'en', modalita: ['rail', 'sea_lcl', 'sea_fcl'], paesi: ['CN'], attivo: true, note: null },
  { id: 'ag-3', nome: 'Alpina Trasporti', email: 'noli@alpina-trasporti.example', lingua: 'it', modalita: ['road', 'air', 'rail'], paesi: ['IT', 'CH', 'DE'], attivo: true, note: null },
];

function fresh(): Store {
  return {
    clienti: [],
    pratiche: [],
    steps: [],
    documenti: [],
    voci: [],
    offerte: [],
    agenti: DEMO_AGENTI.map((a) => ({ ...a })),
    richieste: [],
    eventi: [],
    inbox: [],
    runs: [],
    settings: { llm_routing: DEFAULT_ROUTING, pricing: { quoteCurrency: 'CHF', fx: { USD: 0.86, EUR: 0.94 }, fxMarkupPct: 2, marginPct: 10, marginFixed: 0, zrh: DEFAULT_ZRH }, azienda: DEMO_AZIENDA, connettori: { noli: 'simulato', cargowise: 'simulato' } },
  };
}

/* ------------------------------- logica ---------------------------------- */

/** Come assegnaCliente nell'API: trova il cliente o lo crea. Nella demo i contatti stanno dentro al cliente. */
function assegnaCliente(chi: { azienda?: string | null; nome?: string | null; email?: string | null }): string | null {
  const id = identitaCliente(chi);
  if (!id) return null;
  let c = abbinaCliente(db.clienti as (Candidato & Row)[], id);
  if (!c) {
    c = { id: uid(), nome: id.nome, chiave: id.chiave, telefono: null, indirizzo: null, piva: null, note: null, contatti: [], createdAt: now(), updatedAt: now() };
    db.clienti.push(c);
  } else if (!c.chiave && id.chiave) Object.assign(c, { nome: id.nome, chiave: id.chiave });
  if (id.email && !contattoDi(id.email)) c.contatti.push({ id: uid(), email: id.email, dominio: id.dominio, nome: id.referente } as Candidato['contatti'][number]);
  return c.id;
}
const contattoDi = (email: string) => db.clienti.find((c) => c.contatti.some((k: Row) => k.email === email));
const clienteDaMittente = (m?: string | null) => {
  const id = identitaCliente({ email: m });
  return id ? (abbinaCliente(db.clienti as (Candidato & Row)[], id)?.id ?? null) : null;
};
function spostaPratica(id: string, clienteId: string | null) {
  db.pratiche.find((p) => p.id === id)!.clienteId = clienteId;
  for (const m of db.inbox) if (m.praticaId === id) m.clienteId = clienteId;
}

function createPratica(data: Row): string {
  const id = uid();
  db.pratiche.push({
    clienteId: assegnaCliente({ azienda: data.clienteAzienda, nome: data.clienteNome, email: data.clienteEmail }),
    id, numeroFile: null, stato: 'bozza', livello: 1, clienteNome: null, clienteAzienda: null, clienteEmail: null, modalita: null, direzione: null, incoterm: null,
    origine: null, destinazione: null, merce: null, pesoKg: null, cbm: null, adr: false, vettore: null, bookingRef: null, volo: null, awb: null, nave: null, mmsi: null, preventivo: null, fattureVerificateAt: null, fattureVerificateDa: null, etd: null, atd: null, eta: null, ata: null,
    valuta: 'CHF', totaleOfferta: null, rfq: null, origineRichiesta: 'manuale', note: null, cargowiseId: null, createdAt: now(), updatedAt: now(), ...data,
  });
  for (const s of STEPS) db.steps.push({ id: uid(), praticaId: id, step: s.n, stato: 'da_fare', completatoAt: null, completatoDa: null, alertAi: null });
  return id;
}

function fromRfq(rfq: RfqExtraction): Row {
  return {
    clienteNome: rfq.customer.name, clienteAzienda: rfq.customer.company, clienteEmail: rfq.customer.email,
    modalita: rfq.mode === 'unknown' ? null : rfq.mode, direzione: direzioneDi(rfq.origin.country, rfq.destination.country, db.settings.azienda.paese), incoterm: rfq.incoterm, origine: rfq.origin, destinazione: rfq.destination,
    merce: rfq.cargo, pesoKg: rfq.cargo.totalGrossKg, cbm: rfq.cargo.totalCbm, adr: rfq.cargo.adr.dangerous, rfq,
  };
}

function addDoc(praticaId: string, tipo: string, nomeFile: string, extra: Row = {}) {
  const d = { id: uid(), praticaId, tipo, nomeFile, mime: 'text/plain', dimensione: 1200, storageKey: null, estratto: null, estrattoDa: null, fonte: null, cargowiseRef: null, createdAt: now(), ...extra };
  db.documenti.push(d);
  return d;
}

function full(id: string) {
  const p = db.pratiche.find((x) => x.id === id);
  if (!p) return null;
  const steps = db.steps.filter((s) => s.praticaId === id).sort((a, b) => a.step - b.step);
  const documenti = db.documenti.filter((d) => d.praticaId === id).reverse();
  const voci = db.voci.filter((v) => v.praticaId === id);
  const completed = steps.filter((s) => s.stato === 'completato').map((s) => s.step);
  const ctx = {
    completedSteps: completed,
    documents: documenti.map((d) => ({ tipo: d.tipo as DocType })),
    fields: {
      cliente: p.clienteAzienda || p.clienteNome || p.clienteEmail, modalita: p.modalita, incoterm: p.incoterm, origine: p.origine?.city,
      destinazione: p.destinazione?.city, peso_kg: p.pesoKg, numero_file: p.numeroFile, booking_ref: p.bookingRef, etd: p.etd, atd: p.atd, ata: p.ata, fatture_verificate: p.fattureVerificateAt,
    },
  };
  const blockers = Object.fromEntries(STEPS.map((s) => [s.n, completed.includes(s.n) ? [] : stepBlockers(s.n, ctx)]));
  const sum = (t: string, f: string) => r2(voci.filter((v) => v.tipo === t && v.fase === f).reduce((a, v) => a + v.importoPratica, 0));
  const pc = sum('costo', 'preventivo'), pr = sum('ricavo', 'preventivo'), cc = sum('costo', 'consuntivo'), cr = sum('ricavo', 'consuntivo');
  return {
    pratica: p, steps, documenti, voci, blockers, ctx,
    eventi: db.eventi.filter((e) => e.praticaId === id),
    offerte: db.offerte.filter((o) => o.praticaId === id).sort((a, b) => b.revisione - a.revisione),
    checkFatture: checkFatturePassive(voci as Parameters<typeof checkFatturePassive>[0], documenti as Parameters<typeof checkFatturePassive>[1], { valuta: p.valuta }),
    pl: { preventivo: { costi: pc, ricavi: pr, margine: r2(pr - pc) }, consuntivo: { costi: cc, ricavi: cr, margine: r2(cr - cc) }, scostamentoCosti: pc ? Math.round(((cc - pc) / pc) * 1000) / 10 : null },
  };
}

class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Row = {}) {
    super(message);
  }
}

function completeStep(id: string, n: number, da = 'operatore') {
  const f = full(id);
  if (!f) throw new HttpError(404, 'Pratica non trovata');
  const bl = f.blockers[n] ?? [];
  if (bl.length) throw new HttpError(409, 'Step bloccato', { blockers: bl });
  const row = db.steps.find((s) => s.praticaId === id && s.step === n)!;
  row.stato = 'completato';
  row.completatoAt = now();
  row.completatoDa = da;
  const done = db.steps.filter((s) => s.praticaId === id && s.stato === 'completato').map((s) => s.step);
  const lv = currentLevel(done);
  const p = f.pratica;
  p.livello = Math.min(lv, 5);
  p.stato = lv === 6 ? 'chiusa' : p.stato === 'bozza' ? 'attiva' : p.stato;
  p.updatedAt = now();
}

/** Chiude gli step coperti dall'accettazione del cliente o dagli eventi CargoWise, come nell'API. */
function avanza(id: string) {
  const f = full(id)!;
  if (['chiusa', 'persa'].includes(f.pratica.stato)) return;
  for (const n of stepAutomatici(f.ctx, { eventi: f.eventi.filter((e) => e.direzione === 'in').map((e) => e.evento), offertaAccettata: f.offerte.some((o) => o.stato === 'accettata') })) completeStep(id, n, n <= 3 ? 'Offerta accettata' : 'CargoWise');
}

function riapriDa(id: string, n: number) {
  for (const s of db.steps) if (s.praticaId === id && s.step >= n) Object.assign(s, { stato: 'da_fare', completatoAt: null, completatoDa: null });
  const p = db.pratiche.find((x) => x.id === id)!;
  p.livello = Math.min(currentLevel(db.steps.filter((s) => s.praticaId === id && s.stato === 'completato').map((s) => s.step)), 5);
  p.stato = 'attiva';
}

function numeroFile(id: string) {
  const p = db.pratiche.find((x) => x.id === id)!;
  if (!p.numeroFile) {
    const y = new Date().getFullYear();
    const n = db.pratiche.filter((x) => x.numeroFile?.startsWith(`CN-${y}-`)).length + 1;
    p.numeroFile = `CN-${y}-${String(n).padStart(4, '0')}`;
    p.stato = 'attiva';
  }
}

function savePreventivo(id: string, input: QuoteInput) {
  const r = priceQuote(input);
  if (r.lines.length !== input.lines.length) throw new HttpError(400, r.warnings[0] ?? 'Preventivo incompleto');
  db.voci = db.voci.filter((v) => !(v.praticaId === id && v.fase === 'preventivo'));
  for (const l of r.lines)
    db.voci.push({ id: uid(), praticaId: id, tipo: 'costo', fase: 'preventivo', codice: l.code, descrizione: l.label, categoria: l.category, importo: l.amount, valuta: l.currency, importoPratica: l.amountQuote, fornitore: null, fonte: l.source, extra: false, createdAt: now() });
  db.voci.push({ id: uid(), praticaId: id, tipo: 'ricavo', fase: 'preventivo', codice: 'OFFERTA', descrizione: 'Totale offerta cliente', categoria: 'other', importo: r.sellTotal, valuta: r.currency, importoPratica: r.sellTotal, fornitore: null, fonte: 'calcolo', extra: false, createdAt: now() });
  const p = db.pratiche.find((x) => x.id === id)!;
  p.totaleOfferta = r.sellTotal;
  p.valuta = r.currency;
  p.preventivo = input;
  return r;
}

const giorno = (piu = 0) => new Date(Date.now() + piu * 864e5).toLocaleDateString('sv-SE');

function creaOfferta(id: string, b: { validaFino?: string; transitTime?: string; note?: string }) {
  const p = db.pratiche.find((x) => x.id === id)!;
  if (!p.preventivo) throw new HttpError(400, 'Calcola prima il preventivo');
  const r = priceQuote(p.preventivo);
  const prec = db.offerte.filter((o) => o.praticaId === id);
  const numero = prec[0]?.numero ?? `OFF-${giorno().slice(0, 4)}-${String(new Set(db.offerte.map((o) => o.numero)).size + 1).padStart(4, '0')}`;
  const revisione = prec.length + 1;
  const validaFino = b.validaFino ?? giorno(db.settings.azienda.validitaGiorni);
  const dati = creaOffertaDati(p as Parameters<typeof creaOffertaDati>[0], p.preventivo, r, db.settings.azienda, { numero, revisione, data: giorno(), validaFino, transitTime: b.transitTime, note: b.note, linkAccettazione: location.href.split('#')[0] });
  for (const o of prec) if (o.stato === 'generata') o.stato = 'superata';
  const o = { id: uid(), praticaId: id, numero, revisione, stato: 'generata', dati, costo: r.costTotal, margine: r.margin, totale: r.sellTotal, valuta: r.currency, validaFino, accettataAt: null, accettataDa: null, accettataVia: null, notificaVista: false, creataDa: 'Utente demo', createdAt: now() };
  db.offerte.push(o);
  addDoc(id, 'offerta', `Offerta ${numeroOfferta(o)}.pdf`, { mime: 'application/pdf', estratto: { offertaId: o.id, numero: numeroOfferta(o), totale: importo(o.totale, o.valuta), validaFino } });
  return o;
}

const carrierLines = (text: string, grossKg?: number, cbm?: number) => {
  const q = demoExtractCarrierQuote(text);
  return { q, ...vociDaQuotazione(q, db.settings.pricing.zrh, grossKg, cbm) };
};

function logRun(task: string, praticaId?: string) {
  db.runs.push({ id: uid(), task, provider: 'demo', model: 'regole-v1', inputTokens: 0, outputTokens: 0, latencyMs: 3, ok: true, praticaId, createdAt: now() });
}

/** Bozze a modello: in demo nessun LLM, ma testi realistici costruiti dai dati della pratica. */
function draft(p: Row, kind: string) {
  const who = p.clienteNome ? `Gentile ${p.clienteNome}` : 'Buongiorno';
  const lane = `${p.origine?.city ?? '?'} → ${p.destinazione?.city ?? '?'}`;
  const merce = `${p.merce?.packages?.map((k: Row) => `${k.count} ${k.type ?? 'colli'}`).join(', ') || 'colli'} · ${p.pesoKg ?? '?'} kg · ${p.cbm ?? '?'} m³`;
  const ref = p.numeroFile ?? 'in apertura';
  const firma = '\n\nCordiali saluti\nUfficio Spedizioni';
  switch (kind) {
    case 'richiesta_dati_mancanti': {
      const miss = p.rfq?.missingFields?.length ? p.rfq.missingFields : ['Nessun dato mancante'];
      return { subject: `Quotazione ${lane}: dati necessari`, body: `${who},\n\ngrazie per la richiesta di quotazione per la spedizione ${lane}. Per prepararvi un'offerta precisa ci servono ancora:\n\n${miss.map((m: string) => `• ${m}`).join('\n')}\n\nAppena li riceviamo vi inviamo il preventivo.${firma}` };
    }
    case 'offerta':
      return { subject: `Offerta trasporto ${lane}`, body: `${who},\n\ncome richiesto vi inviamo la nostra migliore offerta:\n\nTratta: ${lane}\nResa: ${p.incoterm ?? 'da concordare'}\nMerce: ${merce}\nTotale: ${p.totaleOfferta ? `${p.totaleOfferta.toFixed(2)} ${p.valuta}` : 'da calcolare'}\nValidità: 14 giorni, salvo disponibilità di spazio\n\nRestiamo a disposizione per confermare il booking.${firma}` };
    case 'pickup':
      return { subject: `Ordine di ritiro – pratica ${ref}`, body: `Buongiorno,\n\nvi chiediamo di ritirare la seguente merce:\n\nRitiro presso: ${p.clienteAzienda ?? '—'}, ${p.origine?.city ?? '—'}\nColli: ${merce}${p.adr ? `\nATTENZIONE: merce pericolosa ADR${p.merce?.adr?.unNumber ? ` UN${p.merce.adr.unNumber}` : ''}` : ''}\nRiferimento: ${ref}\nFinestra oraria: 08:00–12:00\n\nGrazie per la conferma.${firma}` };
    case 'pre_alert':
      return { subject: `Pre-Alert ${ref} – ${lane}`, body: `Dear partner,\n\nplease find our pre-alert:\n\nFile: ${ref}\nCarrier: ${p.vettore ?? 'TBA'} · Booking ${p.bookingRef ?? 'TBA'}\nETD ${p.etd ?? 'TBA'} / ETA ${p.eta ?? 'TBA'}\nCargo: ${merce}\n\nDocuments attached: commercial invoice, packing list, transport document.\n\nBest regards\nUfficio Spedizioni` };
    default:
      return { subject: `Aggiornamento spedizione ${ref}`, body: `${who},\n\nvi aggiorniamo sulla spedizione ${lane}: ${p.atd ? `la merce è partita il ${p.atd}` : 'la merce è in preparazione per la partenza'}${p.eta ? `, arrivo previsto il ${p.eta}` : ''}.${firma}` };
  }
}

/* -------------------------------- seed ----------------------------------- */

function seed() {
  for (const r of DEMO_RFQS) {
    const rfq = demoExtractRfq(r.text);
    const id = createPratica({ ...fromRfq(rfq), origineRichiesta: 'email' });
    addDoc(id, 'rfq_email', 'richiesta-cliente.txt', { estratto: { testo: r.text, mittente: rfq.customer.email } });
    db.inbox.push({ id: uid(), messageId: `demo-rfq-${id}`, mittente: rfq.customer.email, oggetto: `Richiesta quotazione ${rfq.origin.city} → ${rfq.destination.city}`, corpo: r.text, ricevutaAt: new Date(Date.now() - (r.ageH ?? 6) * 3600e3).toISOString(), stato: 'elaborata', direzione: null, classificazione: 'rfq_cliente', praticaId: id, clienteId: db.pratiche.find((x) => x.id === id)!.clienteId, esito: 'Pratica aperta', createdAt: now() });
    const done = (n: number) => completeStep(id, n);
    if (r.upTo >= 1) done(1);
    if (r.upTo >= 2) {
      const toZrh = rfq.mode === 'air' && rfq.destination.unlocode === 'CHZRH';
      const lines = toZrh ? carrierLines(LEGACY_QUOTE, rfq.cargo.totalGrossKg ?? 0, rfq.cargo.totalCbm ?? 0).lines : (GENERIC_LINES[rfq.mode] ?? GENERIC_LINES.air);
      done(2);
      const s = db.settings.pricing;
      savePreventivo(id, { mode: rfq.mode === 'unknown' ? 'air' : rfq.mode, grossKg: rfq.cargo.totalGrossKg ?? 0, cbm: rfq.cargo.totalCbm ?? 0, goodsValue: rfq.cargo.goodsValue ?? undefined, goodsCurrency: rfq.cargo.goodsCurrency ?? 'EUR', quoteCurrency: s.quoteCurrency, fx: s.fx, marginPct: s.marginPct, lines });
      creaOfferta(id, { transitTime: rfq.mode === 'air' ? DEMO_AZIENDA.transitAereo : undefined });
      done(3);
    }
    const p = db.pratiche.find((x) => x.id === id)!;
    if (r.upTo >= 4) {
      addDoc(id, 'conferma_ordine', 'conferma-ordine.pdf');
      numeroFile(id);
      done(4);
      Object.assign(p, rfq.mode === 'air' ? { volo: r.volo, awb: r.awb } : {});
      Object.assign(db.offerte.find((o) => o.praticaId === id)!, { stato: 'accettata', accettataAt: now(), accettataDa: rfq.customer.name ?? 'cliente', accettataVia: 'operatore', notificaVista: true });
      Object.assign(p, { vettore: r.carrier, bookingRef: `BK${Math.floor(Math.random() * 9e5 + 1e5)}`, ...(r.volo && r.upTo < 10 ? { etd: giorno(), eta: giorno(2) } : { etd: '2027-01-14', eta: '2027-01-19' }) });
      addDoc(id, 'booking_confirmation', 'booking.pdf');
      done(5);
      addDoc(id, 'pickup_order', 'ordine-ritiro.pdf');
      done(6);
    }
    if (r.upTo >= 7) {
      addDoc(id, 'commercial_invoice', 'fattura-commerciale.pdf');
      addDoc(id, 'packing_list', 'packing-list.pdf');
      done(7);
      addDoc(id, r.mode === 'sea' ? 'bl_draft' : 'awb_draft', r.mode === 'sea' ? 'bozza-bl.pdf' : 'bozza-awb.pdf');
      done(8);
      addDoc(id, 'dae', 'dae.pdf');
      done(9);
    }
    if (r.upTo >= 10) {
      addDoc(id, 'pre_alert', 'pre-alert.pdf');
      done(10);
      Object.assign(p, { atd: '2026-12-15', ata: '2026-12-19' });
      done(11);
      addDoc(id, 'pod', 'pod-firmata.jpg');
      done(12);
      db.voci.push({ id: uid(), praticaId: id, tipo: 'costo', fase: 'consuntivo', codice: null, descrizione: 'Fattura vettore aereo', categoria: 'freight', importo: 410, valuta: 'EUR', importoPratica: r2(410 * 0.94), fornitore: 'Air cargo carrier', numeroDocumento: 'AC-7781', fonte: 'llm', extra: false, createdAt: now() });
    }
    // date di creazione distribuite negli ultimi giorni, per KPI realistici
    p.createdAt = new Date(Date.now() - (r.ageH ?? 6) * 3600e3).toISOString();
  }
  for (const c of db.clienti) c.createdAt = db.pratiche.find((p) => p.clienteId === c.id)?.createdAt ?? c.createdAt;
  db.inbox.push(
    { id: uid(), messageId: 'demo-1', mittente: 'rates@dongguan-forwarding.cn', oggetto: 'RE: rate request Dongguan - ZRH', corpo: LEGACY_QUOTE, ricevutaAt: now(), stato: 'nuova', direzione: 'import', classificazione: 'quotazione_agente', praticaId: null, esito: null, createdAt: now() },
    {
      id: uid(), messageId: 'demo-2', mittente: 'acquisti@ottica-veneta.it', oggetto: 'Richiesta quotazione Verona → Amburgo',
      corpo: 'Buongiorno, ci servirebbe una quotazione camion da Verona a Amburgo, 3 bancali 120x80x120 cm, peso lordo totale 950 kg, resa DAP. Merce pronta il 15/01/2027.\nCordiali saluti\nLuca Bianchi\nOttica Veneta Srl\nacquisti@ottica-veneta.it',
      ricevutaAt: now(), stato: 'nuova', direzione: 'export', classificazione: 'rfq_cliente', praticaId: null, createdAt: now(),
    },
  );
  db.runs = DEMO_RFQS.map(() => ({ id: uid(), task: 'rfq_extraction', provider: 'demo', model: 'regole-v1', inputTokens: 0, outputTokens: 0, latencyMs: 4, ok: true, createdAt: now() }));
}

/* -------------------------------- router --------------------------------- */

type Handler = (m: RegExpMatchArray, body: any, url: URL) => unknown;
const routes: [string, RegExp, Handler][] = [];
const on = (method: string, path: string, h: Handler) => routes.push([method, new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`), h]);

on('GET', '/api/health', () => ({ ok: true, demo: true }));
const DEMO_USER = { id: 'demo', email: 'demo@cargonova.app', nome: 'Utente demo', ruolo: 'admin', attivo: true, cambioPassword: false, ultimoAccesso: null, createdAt: '2026-12-01' };
on('GET', '/api/auth/status', () => ({ setupRequired: false }));
on('GET', '/api/auth/me', () => ({ utente: DEMO_USER }));
on('POST', '/api/auth/logout', () => ({ ok: true }));
on('GET', '/api/utenti', () => [DEMO_USER]);
/* Credenziali: la demo non conserva password né chiavi, solo il fatto che ci sono */
const credenzialiDemo = () => ({ cifrate: true, cargowise: null, vettori: [], ...db.settings.credenziali });
const salvaCredenziali = (x: Row) => (db.settings.credenziali = { ...credenzialiDemo(), ...x });
on('PUT', '/api/credenziali/cargowise', (_m, b) => salvaCredenziali({ cargowise: { ...b, password: true } }));
on('DELETE', '/api/credenziali/cargowise', () => salvaCredenziali({ cargowise: null }));
on('POST', '/api/credenziali/cargowise/prova', () => ({ ok: false, messaggio: 'Nella demo non si chiamano server esterni.' }));
const vettoreDemo = (b: Row, prima?: Row) => ({ id: prima?.id ?? uid(), nome: b.nome, url: b.url, chiave: true, segreto: !!b.segreto || !!prima?.segreto });
on('POST', '/api/credenziali/vettori', (_m, b) => salvaCredenziali({ vettori: [...credenzialiDemo().vettori, vettoreDemo(b)] }));
on('PUT', '/api/credenziali/vettori/:id', (m, b) => salvaCredenziali({ vettori: credenzialiDemo().vettori.map((v: Row) => (v.id === m[1] ? vettoreDemo(b, v) : v)) }));
on('DELETE', '/api/credenziali/vettori/:id', (m) => salvaCredenziali({ vettori: credenzialiDemo().vettori.filter((v: Row) => v.id !== m[1]) }));
on('GET', '/api/settings', () => ({ llm_routing: db.settings.llm_routing, pricing: db.settings.pricing, gmail: { configured: false, caselle: [], credenziali: false, ritorno: 'https://cargonova.example/api/gmail/ritorno', account: null, automazione: db.settings.automazione?.livello ?? 'offerta', valutaTutti: Boolean(db.settings.automazione?.tutti) }, connettori: { ...db.settings.connettori, vettori: [], tracking: { adsb: false, ais: false, ...db.settings.chiaviTracking }, credenziali: credenzialiDemo() } }));
on('GET', '/api/azienda', () => db.settings.azienda);
on('PUT', '/api/azienda', (_m, b) => (db.settings.azienda = b));
on('GET', '/api/fx', (_m, _b, url) => {
  const base = url.searchParams.get('base') ?? 'CHF';
  const s = db.settings.pricing;
  return { base, rates: rebaseFx(s.fx, s.quoteCurrency, base), fonte: 'esempio', data: null, lettiAt: null };
});
on('PUT', '/api/settings/tracking', (_m, b: Record<string, string>) => {
  // Nella demo la chiave non si conserva: basta sapere che c'è
  db.settings.chiaviTracking = { ...db.settings.chiaviTracking, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, !!v])) };
  return { ok: true };
});
on('PUT', '/api/settings/:key', (m, b) => ((db.settings[m[1]] = b), { ok: true }));
on('GET', '/api/llm/providers', () => PROVIDERS.map((p) => ({ ...p, configured: p.id === 'demo' || p.id === 'local' })));
on('GET', '/api/llm/models/:p', (m) => ({ live: false, models: PROVIDERS.find((p) => p.id === m[1])?.models.map((x) => ({ id: x.id, label: x.label })) ?? [] }));
on('POST', '/api/llm/test', () => ({ ok: false, error: 'Nella demo online non ci sono chiavi API' }));
on('GET', '/api/llm/usage', () => {
  const g: Record<string, Row> = {};
  for (const r of db.runs) {
    const k = `${r.task}|${r.model}`;
    g[k] ??= { provider: r.provider, model: r.model, task: r.task, calls: 0, errors: 0, inputTokens: 0, outputTokens: 0, avgLatency: r.latencyMs };
    g[k].calls++;
  }
  return Object.values(g);
});

on('GET', '/api/dashboard', (_m, _b, url) => {
  const macro = url.searchParams.get('macro');
  const open = db.pratiche.filter((p) => p.stato === 'attiva' || p.stato === 'bozza');
  const vis = macro ? open.filter((p) => macroOf(p.modalita) === macro) : open;
  const st: Record<string, number> = {};
  for (const p of db.pratiche) st[p.stato] = (st[p.stato] ?? 0) + 1;
  const rfqT = db.steps.filter((s) => s.step === 3 && s.stato === 'completato').map((s) => {
    const p = db.pratiche.find((x) => x.id === s.praticaId)!;
    return (new Date(s.completatoAt).getTime() - new Date(p.createdAt).getTime()) / 3600e3;
  });
  const prev = db.voci.filter((v) => v.fase === 'preventivo');
  const won = (st.attiva ?? 0) + (st.chiusa ?? 0);
  const attenzione = vis
    .map((p) => {
      const f = full(p.id)!;
      const done = f.steps.filter((s) => s.stato === 'completato').map((s) => s.step);
      const next = STEPS.find((s) => !done.includes(s.n));
      if (!next) return null;
      const bl = f.blockers[next.n] ?? [];
      return { praticaId: p.id, numeroFile: p.numeroFile, cliente: p.clienteAzienda ?? p.clienteNome, origine: p.origine, destinazione: p.destinazione, modalita: p.modalita, adr: p.adr, step: { n: next.n, title: next.title }, motivo: bl[0]?.message ?? null, bloccata: bl.length > 0, createdAt: p.createdAt };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => Number(b.bloccata) - Number(a.bloccata) || a.createdAt.localeCompare(b.createdAt))
    .slice(0, 8);
  const agenda = vis
    .flatMap((p) => [
      p.etd && !p.atd ? { praticaId: p.id, numeroFile: p.numeroFile, cliente: p.clienteAzienda, tipo: 'partenza', data: p.etd, origine: p.origine, destinazione: p.destinazione, modalita: p.modalita, vettore: p.vettore } : null,
      p.eta && !p.ata ? { praticaId: p.id, numeroFile: p.numeroFile, cliente: p.clienteAzienda, tipo: 'arrivo', data: p.eta, origine: p.origine, destinazione: p.destinazione, modalita: p.modalita, vettore: p.vettore } : null,
    ])
    .filter(Boolean)
    .sort((a: any, b: any) => a.data.localeCompare(b.data))
    .slice(0, 8);
  return {
    macro: Object.fromEntries(MACROS.map((m) => [m.id, open.filter((p) => macroOf(p.modalita) === m.id).length])),
    livelli: LEVELS.map((l) => ({ ...l, pratiche: vis.filter((p) => p.livello === l.n).length, steps: STEPS.filter((s) => s.level === l.n).map((s) => s.n) })),
    stati: st,
    attenzione,
    agenda,
    kpi: {
      attive: open.length,
      inQuotazione: open.filter((p) => p.livello === 1).length,
      inViaggio: open.filter((p) => p.livello === 4).length,
      arrivi: open.filter((p) => p.eta && !p.ata).length,
      tempoRispostaRfqOre: rfqT.length ? Math.round((rfqT.reduce((a, b) => a + b, 0) / rfqT.length) * 10) / 10 : null,
      winRate: won + (st.persa ?? 0) ? Math.round((won / (won + (st.persa ?? 0))) * 100) : null,
      marginePreventivato: r2(prev.filter((v) => v.tipo === 'ricavo').reduce((a, v) => a + v.importoPratica, 0) - prev.filter((v) => v.tipo === 'costo').reduce((a, v) => a + v.importoPratica, 0)),
      emailDaGestire: db.inbox.filter((m) => m.stato === 'nuova').length,
      chiamateLlm24h: db.runs.length,
      tokenLlm24h: 0,
    },
  };
});

on('GET', '/api/pratiche', (_m, _b, url) => {
  const q = url.searchParams;
  return db.pratiche
    .filter((p) => (!q.get('cliente') || p.clienteId === q.get('cliente')) && (!q.get('livello') || p.livello === Number(q.get('livello'))) && (!q.get('stato') || p.stato === q.get('stato')) && (!q.get('macro') || macroOf(p.modalita) === q.get('macro')) && (!q.get('direzione') || p.direzione === q.get('direzione')))
    .filter((p) => !q.get('q') || [p.clienteAzienda, p.clienteNome, p.numeroFile].some((x) => x?.toLowerCase().includes(q.get('q')!.toLowerCase())))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((p) => {
      const costo = (fase: string) => {
        const v = db.voci.filter((x) => x.praticaId === p.id && x.tipo === 'costo' && x.fase === fase);
        return v.length ? r2(v.reduce((a, x) => a + x.importoPratica, 0)) : null;
      };
      return { ...p, stepCompletati: db.steps.filter((s) => s.praticaId === p.id && s.stato === 'completato').length, costoPreventivo: costo('preventivo'), costoConsuntivo: costo('consuntivo') };
    });
});
on('POST', '/api/pratiche', (_m, b) => {
  const rfq: RfqExtraction | undefined = b.rfq;
  const id = createPratica({ ...(rfq ? fromRfq(rfq) : {}), origineRichiesta: b.origine ?? 'manuale' });
  if (b.rfqText) addDoc(id, 'rfq_email', 'richiesta-cliente.txt', { estratto: { testo: b.rfqText } });
  return { id };
});
on('GET', '/api/pratiche/:id', (m) => full(m[1]) ?? (() => { throw new HttpError(404, 'Pratica non trovata'); })());
on('PATCH', '/api/pratiche/:id', (m, b) => {
  const p = db.pratiche.find((x) => x.id === m[1]);
  if (!p) throw new HttpError(404, 'Pratica non trovata');
  const prima = { ...p };
  Object.assign(p, b, { clienteId: p.clienteId, updatedAt: now() });
  if (b.clienteId && b.clienteId !== prima.clienteId) spostaPratica(p.id, b.clienteId);
  else if (!prima.clienteId || (p.clienteEmail && (p.clienteEmail !== prima.clienteEmail || (p.clienteAzienda && !prima.clienteAzienda)))) spostaPratica(p.id, assegnaCliente({ azienda: p.clienteAzienda, nome: p.clienteNome, email: p.clienteEmail }));
  return full(m[1]);
});
on('DELETE', '/api/pratiche/:id', (m) => {
  for (const x of db.inbox) if (x.praticaId === m[1]) Object.assign(x, { praticaId: null, esito: 'La pratica collegata è stata eliminata' });
  db.pratiche = db.pratiche.filter((p) => p.id !== m[1]);
  db.steps = db.steps.filter((s) => s.praticaId !== m[1]);
  db.documenti = db.documenti.filter((s) => s.praticaId !== m[1]);
  db.voci = db.voci.filter((s) => s.praticaId !== m[1]);
  db.offerte = db.offerte.filter((s) => s.praticaId !== m[1]);
  db.eventi = db.eventi.filter((s) => s.praticaId !== m[1]);
  return { ok: true };
});
on('POST', '/api/pratiche/:id/apri', (m, b) => {
  const f = full(m[1])!;
  const prima = f.blockers[4]?.find((x) => x.kind === 'previous_step');
  if (prima) throw new HttpError(409, prima.message);
  if (!f.documenti.some((d) => d.tipo === 'conferma_ordine')) addDoc(m[1], 'conferma_ordine', `Conferma d'ordine${b.riferimento ? ` ${b.riferimento}` : ''} (registrata a mano)`, { estratto: { riferimento: b.riferimento, note: b.note, registrataDa: 'Utente demo' } });
  numeroFile(m[1]);
  completeStep(m[1], 4, 'Utente demo');
  avanza(m[1]);
  return full(m[1]);
});
on('POST', '/api/pratiche/:id/steps/:n/complete', (m) => (completeStep(m[1], Number(m[2])), avanza(m[1]), full(m[1])));
on('POST', '/api/pratiche/:id/steps/:n/reopen', (m) => {
  riapriDa(m[1], Number(m[2]));
  return full(m[1]);
});

/* Tracking: nella demo il mezzo si muove da solo lungo la rotta, senza chiamare i servizi reali */
function trackingDemo(m: RegExpMatchArray): DatiTracking {
  const p = db.pratiche.find((x) => x.id === m[1]) as unknown as (PraticaTracking & { destinazione: { unlocode: string | null } | null }) | undefined;
  if (!p) throw new HttpError(404, 'Pratica non trovata');
  const mezzo = mezzoDi(p);
  const stato = statoTracking(p);
  const da = coordinate(p.origine?.unlocode);
  const a = coordinate(p.destinazione?.unlocode);
  const vuoto = { mezzo, stato, posizioni: [], avviso: null, simulato: true };
  if (!mezzo || !da || !a || stato !== 'in_viaggio') return vuoto;
  const durata = mezzo.tipo === 'aereo' ? 11 * 36e5 : 28 * 864e5;
  // Il viaggio di prova parte a un quarto e ricomincia, così c'è sempre qualcosa da vedere
  const f = 0.25 + 0.7 * ((Date.now() % durata) / durata);
  const N = 40;
  const punti = Array.from({ length: N + 1 }, (_, i) => lungoRotta(da, a, (f * i) / N));
  const [prima, qui] = punti.slice(-2);
  const rotta = (Math.atan2((qui[1] - prima[1]) * Math.cos((qui[0] * Math.PI) / 180), qui[0] - prima[0]) * 180) / Math.PI;
  return {
    ...vuoto,
    posizioni: punti.map(([lat, lon], i) => ({ lat, lon, rotta: (rotta + 360) % 360, velocitaKn: mezzo.tipo === 'aereo' ? 488 : 16.4, quotaFt: mezzo.tipo === 'aereo' ? 35000 : null, rilevataAt: new Date(Date.now() - ((N - i) / N) * f * durata).toISOString(), fonte: 'simulazione' })),
  };
}
on('GET', '/api/pratiche/:id/tracking', trackingDemo);
on('POST', '/api/pratiche/:id/tracking', trackingDemo);

/* CargoWise simulato: stessa logica di apps/api/src/connettori/cargowise.ts */
on('POST', '/api/quote/noli', (_m, b) => (db.settings.connettori.noli === 'simulato' ? { offerte: simulaNoli({ ...b, oggi: giorno() }), simulati: true, errori: [] } : { offerte: [], simulati: false, errori: [] }));
/* Agenti: come apps/api/src/agenti.ts. Nella demo non parte nessuna mail e le risposte sono inventate */
const inputPer = (p: Row, mode: string) => inputAutomatico({ ...(p as unknown as PraticaDaQuotare), modalita: mode }, db.settings.pricing, db.settings.pricing.fx, []);
const noliDemo = (p: Row, i: QuoteInput) => (db.settings.connettori.noli === 'simulato' && (i.grossKg || i.cbm) ? simulaNoli({ mode: i.mode, grossKg: i.grossKg, cbm: i.cbm, origine: p.origine?.city, destinazione: p.destinazione?.city, oggi: giorno() }) : []);
const praticaDi = (id: string) => db.pratiche.find((x) => x.id === id) ?? (() => { throw new HttpError(404, 'Pratica non trovata'); })();
on('GET', '/api/agenti', () => ({ agenti: db.agenti.map((a) => { const r = db.richieste.filter((x) => x.agenteId === a.id); return { ...a, richieste: r.length, risposte: r.filter((x) => x.quotazione).length, ultima: r.map((x) => x.createdAt).sort().at(-1) ?? null }; }), scelta: db.settings.agenti ?? DEFAULT_SCELTA_AGENTI }));
on('POST', '/api/agenti', (_m, b) => (db.agenti.push({ ...b, nome: b.nome || nomeProvvisorio(b.email), id: uid() }), db.agenti.at(-1)));
on('GET', '/api/agenti/:id', (m) => {
  const agente = db.agenti.find((a) => a.id === m[1]);
  if (!agente) throw new HttpError(404, 'Agente non trovato');
  return { agente, info: agente.info ?? null, mail: db.inbox.filter((x) => agenteDi(x.mittente) === agente), richieste: db.richieste.filter((r) => r.agenteId === m[1]).map((r) => { const p = db.pratiche.find((x) => x.id === r.praticaId); return { ...r, numeroFile: p?.numeroFile, origine: p?.origine, destinazione: p?.destinazione }; }) };
});
on('PUT', '/api/agenti/:id', (m, b) => Object.assign(db.agenti.find((a) => a.id === m[1])!, b));
on('POST', '/api/agenti/:id/info', (m, b) => {
  const a = db.agenti.find((x) => x.id === m[1])!;
  const sito = sitoAgente(a.email, b.sito);
  a.info = {
    sito, fonti: [], errore: 'Dati di esempio della demo', aggiornatoAt: now(),
    dati: { pertinente: true, ragioneSociale: 'Agente di esempio Ltd', descrizione: 'Spedizioniere con servizi aerei, marittimi e ferroviari tra Asia ed Europa.', modalita: ['air', 'sea_lcl', 'sea_fcl', 'rail'], tratte: ['Cina → Europa (treno)', 'Cina → Europa (aereo)'], paesiSedi: ['CN'], sedi: ['Shenzhen, CN'], servizi: ['Dogana', 'Magazzino', 'Ritiro'], reti: ['WCA'], telefono: null, indirizzo: null },
  };
  Object.assign(a, daCompletare(a as Agente, a.info.dati));
  return a.info;
});
on('POST', '/api/agenti/:id/ignora', (m, b) => {
  const dati = db.agenti.find((x) => x.id === m[1])!.info!.dati!;
  dati.ignorati = [...(dati.ignorati ?? []), ...b.voci];
  return { ok: true };
});
on('DELETE', '/api/agenti/:id', (m) => ((db.agenti = db.agenti.filter((a) => a.id !== m[1])), { ok: true }));
on('GET', '/api/pratiche/:id/noli', (m, _b, url) => {
  const p = praticaDi(m[1]);
  const mode = url.searchParams.get('mode') as TransportMode | null;
  const scelta = db.settings.agenti ?? DEFAULT_SCELTA_AGENTI;
  const richieste = db.richieste.filter((r) => r.praticaId === m[1]);
  const comune = { scelta, manca: mancaPerAgenti(p as unknown as PraticaDaChiedere), firma: db.settings.azienda.nome, gmail: false, richieste, errori: [] };
  if (!mode) return { ...comune, proposte: [], confronto: [], valuta: p.valuta };
  const input = inputPer(p, mode);
  const storico = db.richieste.filter((r) => r.praticaId !== m[1] && r.modalita === mode && r.costo).map((r) => ({ praticaId: r.praticaId, agenteId: r.agenteId, costo: r.costo, valuta: r.valuta }));
  return {
    ...comune, valuta: input.quoteCurrency,
    proposte: proponiAgenti(db.agenti as Agente[], storico, { mode, paesi: [p.origine?.country, p.destinazione?.country] }, scelta.quanti),
    confronto: confrontaQuotazioni(richieste.filter((r) => r.quotazione).map((r) => ({ id: r.id, nome: r.agenteNome, mode: r.modalita, quotazione: r.quotazione })), noliDemo(p, input), input, giorno()),
  };
});
on('POST', '/api/pratiche/:id/noli/richieste', (m, b) => {
  const p = praticaDi(m[1]);
  const input = inputPer(p, b.mode);
  b.messaggi.forEach((x: Row) => {
    const a = db.agenti.find((y) => y.id === x.agenteId)!;
    const [base] = simulaNoli({ mode: b.mode, grossKg: input.grossKg, cbm: input.cbm, origine: `${p.origine?.city}${a.id}`, destinazione: p.destinazione?.city, oggi: giorno() });
    const quotazione = { lines: base.lines.map((l) => ({ ...l, source: 'llm' as const })), mode: b.mode, vettore: null, transito: `${base.transitGiorni.join('-')} giorni`, validita: base.validaFino };
    const codice = codiceRichiesta(m[1], a.id, b.mode);
    const [riga] = confrontaQuotazioni([{ id: '', nome: a.nome, mode: b.mode, quotazione }], [], input, giorno());
    db.richieste = db.richieste.filter((r) => r.codice !== codice);
    db.richieste.push({ id: uid(), praticaId: m[1], agenteId: a.id, agenteNome: a.nome, email: a.email, codice, modalita: b.mode, oggetto: x.oggetto, corpo: x.corpo, stato: 'risposta', inviataAt: now(), scadenza: b.scadenza, rispostaAt: now(), quotazione, costo: riga.costo, valuta: input.quoteCurrency, nota: 'Risposta di esempio della demo', createdAt: now() });
  });
  return { ok: true, inviate: b.messaggi.length, errori: [] };
});
on('POST', '/api/pratiche/:id/noli/usa', (m, b) => {
  const p = praticaDi(m[1]);
  if (db.offerte.some((o) => o.praticaId === m[1] && o.stato === 'accettata')) throw new HttpError(409, 'L’offerta è già stata accettata: il prezzo non si cambia da qui');
  const r = db.richieste.find((x) => x.id === b.id);
  const input = inputPer(p, r?.modalita ?? b.mode);
  const nolo = r ? undefined : noliDemo(p, input).find((o) => o.id === b.id);
  savePreventivo(m[1], { ...input, lines: r?.quotazione.lines ?? nolo!.lines, vettore: r?.agenteNome ?? nolo!.vettore });
  p.modalita = input.mode;
  return full(m[1]);
});
on('POST', '/api/pratiche/:id/cargowise/ricevi', (m) => {
  const id = m[1];
  const f = full(id)!;
  const p = f.pratica;
  const fatti = f.ctx.completedSteps;
  if (!fatti.includes(3) && !f.offerte.some((o) => o.stato === 'accettata')) throw new HttpError(409, "CargoWise invia la conferma d'ordine dopo l'accettazione dell'offerta");
  const ev = prossimoEventoCw(f.eventi.filter((e) => e.direzione === 'in').map((e) => e.evento), fatti);
  if (!ev) throw new HttpError(409, 'Non ci sono altri eventi da ricevere');
  const a = simulaCargowise(ev.id, p as Parameters<typeof simulaCargowise>[1], { oggi: giorno(), voci: f.voci as Parameters<typeof simulaCargowise>[2]['voci'] });
  const campi: Row = campiVuoti(p as Parameters<typeof campiVuoti>[0], a.campi);
  Object.assign(p, campi, { cargowiseId: a.cargowiseId, updatedAt: now() });
  if (a.evento === 'conferma_ordine' && !p.numeroFile) {
    numeroFile(id);
    campi.numeroFile = p.numeroFile;
  }
  db.eventi.push({ id: uid(), praticaId: id, direzione: 'in', evento: a.evento, rif: a.rif, messaggio: a.messaggio, campi, simulato: true, createdAt: now() });
  for (const x of a.documenti) addDoc(id, x.tipo, x.nomeFile, { mime: 'application/pdf', estratto: x.estratto, fonte: 'cargowise', cargowiseRef: x.rif });
  for (const v of a.voci) db.voci.push({ id: uid(), praticaId: id, codice: null, fase: 'consuntivo', fonte: 'cargowise', createdAt: now(), ...v, importoPratica: r2(v.importo * fxRate(v.valuta, p.valuta, db.settings.pricing.fx)) });
  if (a.voci.some((v) => v.tipo === 'costo')) annullaVerifica(id);
  avanza(id);
  return { messaggio: a.messaggio, pratica: full(id) };
});
on('POST', '/api/pratiche/:id/cargowise/invia', (m) => {
  const da = db.documenti.filter((d) => d.praticaId === m[1] && !d.cargowiseRef);
  const messaggio = da.length === 1 ? '1 documento inviato' : `${da.length} documenti inviati`;
  const rif = `SIM-OUT-${uid()}`;
  for (const d of da) d.cargowiseRef = rif;
  db.eventi.push({ id: uid(), praticaId: m[1], direzione: 'out', evento: 'documenti', rif, messaggio, campi: null, simulato: true, createdAt: now() });
  return { messaggio, pratica: full(m[1]) };
});
on('DELETE', '/api/pratiche/:id/cargowise/simulazione', (m) => {
  const id = m[1];
  const p = db.pratiche.find((x) => x.id === id)!;
  const finti = db.eventi.filter((e) => e.praticaId === id);
  for (const e of finti) for (const [k, v] of Object.entries(e.campi ?? {})) if (p[k] === v) p[k] = null;
  p.cargowiseId = null;
  if (db.voci.some((v) => v.praticaId === id && v.fonte === 'cargowise' && v.tipo === 'costo')) annullaVerifica(id);
  db.documenti = db.documenti.filter((d) => !(d.praticaId === id && d.fonte === 'cargowise'));
  for (const d of db.documenti) if (d.praticaId === id) d.cargowiseRef = null;
  db.voci = db.voci.filter((v) => !(v.praticaId === id && v.fonte === 'cargowise'));
  db.eventi = db.eventi.filter((e) => e.praticaId !== id);
  const passi = finti.filter((e) => e.direzione === 'in').map((e) => EVENTI_CW.find((x) => x.id === e.evento)!.step);
  if (passi.length) riapriDa(id, Math.min(...passi));
  return { messaggio: 'Dati simulati eliminati', pratica: full(id) };
});
on('POST', '/api/pratiche/:id/documenti', (m, b: FormData) => {
  const f = b.get('file') as File;
  const d = addDoc(m[1], String(b.get('tipo') ?? 'altro'), f.name, { mime: f.type, dimensione: f.size });
  if (d.tipo === 'fattura_passiva') annullaVerifica(m[1]);
  return { documento: d, note: b.get('estrai') === '1' ? 'Demo online: la lettura AI dei PDF è attiva solo con una chiave API configurata' : undefined };
});
on('DELETE', '/api/documenti/:id', (m) => ((db.documenti = db.documenti.filter((d) => d.id !== m[1])), { ok: true }));
const annullaVerifica = (id: string) => Object.assign(db.pratiche.find((x) => x.id === id) ?? {}, { fattureVerificateAt: null, fattureVerificateDa: null });
on('POST', '/api/pratiche/:id/voci', (m, b) => {
  const p = db.pratiche.find((x) => x.id === m[1])!;
  db.voci.push({ id: uid(), praticaId: m[1], codice: null, categoria: 'other', fonte: 'manuale', createdAt: now(), ...b, importoPratica: r2(b.importo * fxRate(b.valuta, p.valuta, db.settings.pricing.fx)) });
  if (b.tipo === 'costo') annullaVerifica(m[1]);
  return full(m[1]);
});
on('DELETE', '/api/voci/:id', (m) => {
  const v = db.voci.find((x) => x.id === m[1]);
  if (v?.tipo === 'costo' && v.fase === 'consuntivo') annullaVerifica(v.praticaId);
  db.voci = db.voci.filter((x) => x.id !== m[1]);
  return { ok: true };
});
on('POST', '/api/pratiche/:id/verifica-fatture', (m) => {
  const blocco = full(m[1])!.checkFatture.find((x) => x.severity === 'bloccante');
  if (blocco) throw new HttpError(409, blocco.message);
  Object.assign(db.pratiche.find((x) => x.id === m[1])!, { fattureVerificateAt: now(), fattureVerificateDa: 'Utente demo' });
  return full(m[1]);
});
on('POST', '/api/pratiche/:id/offerte', (m, b) => ({ offertaId: creaOfferta(m[1], b).id, pratica: full(m[1]) }));
// Nella demo «Segna accettata» fa la parte del cliente che accetta dal PDF: così si vede anche il pop-up
on('POST', '/api/offerte/:id/accetta', (m) => {
  const o = db.offerte.find((x) => x.id === m[1])!;
  if (o.stato !== 'generata') throw new HttpError(409, 'Offerta già accettata o sostituita');
  const da = o.dati.cliente.nome ?? 'cliente';
  Object.assign(o, { stato: 'accettata', accettataAt: now(), accettataDa: da, accettataVia: 'link' });
  addDoc(o.praticaId, 'accettazione', `Accettazione ${numeroOfferta(o as { numero: string; revisione: number })}`, { estratto: { offertaId: o.id, accettataDa: da } });
  const p = db.pratiche.find((x) => x.id === o.praticaId)!;
  p.note = [p.note, `Offerta ${numeroOfferta(o as { numero: string; revisione: number })} accettata il ${dataIt(giorno())} da ${da}.\n\n${o.dati.note}`].filter(Boolean).join('\n\n');
  p.stato = 'attiva';
  avanza(o.praticaId);
  setTimeout(() => window.dispatchEvent(new Event('cn:notifiche')), 300);
  return full(o.praticaId);
});
on('GET', '/api/notifiche', () => db.offerte.filter((o) => o.stato === 'accettata' && !o.notificaVista));
on('POST', '/api/notifiche/:id/vista', (m) => (Object.assign(db.offerte.find((o) => o.id === m[1])!, { notificaVista: true }), { ok: true }));
on('POST', '/api/pratiche/:id/preventivo', (m, b) => ({ quote: savePreventivo(m[1], b), pratica: full(m[1]) }));
on('POST', '/api/pratiche/:id/bozza', (m, b) => {
  const p = db.pratiche.find((x) => x.id === m[1])!;
  logRun('drafting', p.id);
  return { clientSide: false, data: draft(p, b.kind), provider: 'demo', model: 'regole-v1', fallback: true, latencyMs: 3 };
});
on('POST', '/api/pratiche/:id/cross-check', (m) => {
  const docs = db.documenti.filter((d) => d.praticaId === m[1] && d.estratto && ['commercial_invoice', 'packing_list', 'bl_draft', 'awb_draft', 'cmr'].includes(d.tipo));
  if (docs.length < 2) throw new HttpError(400, 'Servono almeno due documenti con i dati: ricevili da CargoWise');
  const data = confrontaDocumenti(docs.map((d) => ({ name: DOC_LABELS[d.tipo as DocType], data: d.estratto })));
  db.steps.find((s) => s.praticaId === m[1] && s.step === 8)!.alertAi = data.discrepancies.map((x) => ({ severity: x.severity, message: `${x.field}: ${x.suggestion}` }));
  return { clientSide: false, data, provider: 'demo', model: 'regole-v1', fallback: true, latencyMs: 2 };
});
on('POST', '/api/rfq/parse', (_m, b) => {
  logRun('rfq_extraction');
  const data = demoExtractRfq(b.text);
  data.missingFields = rfqMissingFields(data);
  return { clientSide: false, data, provider: 'demo', model: 'regole-v1', fallback: true, latencyMs: 3 };
});
on('POST', '/api/quote/calculate', (_m, b) => priceQuote(b));
on('POST', '/api/quote/carrier-parse', (_m, b) => {
  logRun('carrier_quote');
  const r = carrierLines(b.text, b.grossKg, b.cbm);
  return { clientSide: false, data: r.q, provider: 'demo', model: 'regole-v1', fallback: true, latencyMs: 3, mode: r.mode, chargeableKg: r.chargeableKg, lines: r.lines };
});
on('GET', '/api/clienti', (_m, _b, url) => {
  const q = url.searchParams.get('q')?.toLowerCase();
  return {
    daCollegare: false,
    clienti: db.clienti
      .filter((c) => !q || [c.nome, ...c.contatti.flatMap((k: Row) => [k.email, k.nome])].some((x) => x?.toLowerCase().includes(q)))
      .map((c) => {
        const sue = db.pratiche.filter((p) => p.clienteId === c.id);
        const mail = db.inbox.filter((x) => x.clienteId === c.id);
        return {
          ...c, email: c.contatti[0]?.email ?? null, pratiche: sue.length, aperte: sue.filter((p) => ['bozza', 'attiva'].includes(p.stato)).length, mail: mail.length,
          ultima: [c.createdAt, ...sue.map((p) => p.updatedAt), ...mail.map((x) => x.ricevutaAt)].sort().at(-1),
          valore: valoreAccettato(db.offerte.filter((o) => sue.some((p) => p.id === o.praticaId)) as Parameters<typeof valoreAccettato>[0]),
        };
      })
      .sort((a, b) => b.ultima.localeCompare(a.ultima)),
  };
});
const clienteDi = (id: string) => db.clienti.find((c) => c.id === id) ?? (() => { throw new HttpError(404, 'Cliente non trovato'); })();
on('GET', '/api/clienti/:id', (m) => {
  const c = clienteDi(m[1]);
  const pratiche = db.pratiche.filter((p) => p.clienteId === c.id);
  const sue = (r: Row) => pratiche.some((p) => p.id === r.praticaId);
  const mail = db.inbox.filter((x) => x.clienteId === c.id).sort((a, b) => b.ricevutaAt.localeCompare(a.ricevutaAt));
  const offerte = db.offerte.filter(sue);
  const dati = { mail, pratiche, offerte, documenti: db.documenti.filter((d) => sue(d) && !d.estratto?.mittente), passi: db.steps.filter((s) => sue(s) && s.stato === 'completato'), eventi: db.eventi.filter(sue) } as unknown as DatiStorico;
  return { cliente: c, contatti: c.contatti, mail, valore: valoreAccettato(dati.offerte), offerte: { emesse: new Set(offerte.map((o) => o.numero)).size, accettate: offerte.filter((o) => o.accettataAt).length }, storico: storicoCliente(dati) };
});
on('PATCH', '/api/clienti/:id', (m, b) => (Object.assign(clienteDi(m[1]), b, b.nome ? { chiave: chiaveAzienda(b.nome) } : {}, { updatedAt: now() }), { ok: true }));
on('POST', '/api/clienti/:id/contatti', (m, b) => {
  const email = String(b.email).trim().toLowerCase();
  const altro = contattoDi(email);
  if (altro) throw new HttpError(409, `${email} è già tra i contatti di ${altro.nome}`);
  clienteDi(m[1]).contatti.push({ id: uid(), email, nome: b.nome || null, dominio: dominioAziendale(email) });
  return { ok: true };
});
on('DELETE', '/api/clienti/:id/contatti/:contatto', (m) => {
  const c = clienteDi(m[1]);
  c.contatti = c.contatti.filter((k: Row) => k.id !== m[2]);
  return { ok: true };
});
on('POST', '/api/clienti/:id/unisci', (m, b) => {
  const [da, verso] = [clienteDi(m[1]), clienteDi(b.con)];
  if (da === verso) throw new HttpError(400, 'Scegli un altro cliente');
  for (const r of [...db.pratiche, ...db.inbox]) if (r.clienteId === da.id) r.clienteId = verso.id;
  verso.contatti.push(...da.contatti);
  for (const k of ['chiave', 'telefono', 'indirizzo', 'piva']) verso[k] ??= da[k];
  verso.note = [verso.note, da.note].filter(Boolean).join('\n\n') || null;
  db.clienti = db.clienti.filter((c) => c !== da);
  return { id: verso.id };
});
const agenteDi = (mittente?: string | null) => db.agenti.find((a) => [a.email, ...(a.altreEmail ?? [])].includes(leggiMittente(mittente).email));
on('GET', '/api/inbox', () => [...db.inbox].sort((a, b) => b.ricevutaAt.localeCompare(a.ricevutaAt)).map((m) => ({ ...m, clienteNome: db.clienti.find((c) => c.id === m.clienteId)?.nome ?? null, agenteId: agenteDi(m.mittente)?.id ?? null, agenteNome: agenteDi(m.mittente)?.nome ?? null })));
on('POST', '/api/inbox', (_m, b) => {
  const row = { id: uid(), clienteId: clienteDaMittente(b.mittente), messageId: `manuale-${uid()}`, ricevutaAt: now(), stato: 'nuova', direzione: null, classificazione: classificaMail(b), praticaId: null, esito: null, createdAt: now(), ...b };
  db.inbox.push(row);
  return row;
});
on('POST', '/api/inbox/poll', () => {
  throw new HttpError(400, 'Gmail non è collegato nella demo online');
});
on('POST', '/api/inbox/prossima', () => ({ restano: 0 }));
on('DELETE', '/api/gmail', () => ({ ok: true }));
/* Stesso percorso di apps/api/src/posta.ts, con il parser a regole e i noli simulati */
on('POST', '/api/inbox/:id/avvia', (m) => {
  const mail = db.inbox.find((x) => x.id === m[1]);
  if (!mail || mail.praticaId) throw new HttpError(409, 'Questa mail è già stata elaborata: aggiorna la pagina');
  const rif = riferimentiMail(`${mail.oggetto ?? ''}\n${mail.corpo}`);
  const nota = db.offerte.find((o) => rif.offerte.includes(o.numero))?.praticaId ?? db.pratiche.find((p) => rif.pratiche.includes(p.numeroFile))?.id;
  if (nota) {
    addDoc(nota, 'altro', `Risposta - ${mail.oggetto || 'senza oggetto'}.txt`, { estratto: { testo: mail.corpo, mittente: mail.mittente } });
    Object.assign(mail, { stato: 'elaborata', praticaId: nota, clienteId: db.pratiche.find((x) => x.id === nota)!.clienteId, esito: 'Risposta collegata alla pratica' });
    return { praticaId: nota, esito: mail.esito };
  }
  const base = fromRfq(demoExtractRfq(mail.corpo));
  const id = createPratica({ ...base, direzione: mail.direzione ?? base.direzione, origineRichiesta: 'email' });
  addDoc(id, 'rfq_email', `${mail.oggetto || 'email'}.txt`, { estratto: { testo: mail.corpo, mittente: mail.mittente } });
  logRun('rfq_extraction', id);
  const p = db.pratiche.find((x) => x.id === id) as unknown as PraticaDaQuotare;
  const manca = mancaPerQuotare(p);
  let esito = 'Pratica aperta in bozza';
  if ((db.settings.automazione?.livello ?? 'offerta') === 'offerta') {
    if (p.adr) esito = 'Merce pericolosa: il preventivo va fatto a mano';
    else if (manca.length) esito = `Per il preventivo mancano: ${manca.join(', ')}`;
    else {
      const input = inputAutomatico(p, db.settings.pricing, db.settings.pricing.fx, []);
      const nolo = db.settings.connettori.noli === 'simulato' ? noloMigliore(simulaNoli({ mode: input.mode, grossKg: input.grossKg, cbm: input.cbm, origine: p.origine?.city, destinazione: p.destinazione?.city, oggi: giorno() }), input) : undefined;
      if (!nolo) esito = 'Manca il nolo: chiedi una quotazione o inserisci le voci nel preventivo';
      else {
        savePreventivo(id, { ...input, lines: nolo.lines, vettore: nolo.vettore });
        esito = `Offerta ${numeroOfferta(creaOfferta(id, {}) as unknown as { numero: string; revisione: number })} pronta da controllare (di prova: noli simulati)`;
      }
    }
  }
  Object.assign(mail, { stato: 'elaborata', praticaId: id, clienteId: db.pratiche.find((x) => x.id === id)!.clienteId, esito });
  return { praticaId: id, esito };
});

export function resetDemo() {
  db = fresh();
  seed();
  save();
}

export function installDemoApi() {
  try {
    const raw = localStorage.getItem(KEY);
    db = raw ? JSON.parse(raw) : (undefined as unknown as Store);
  } catch {
    /* ignora */
  }
  if (!db) resetDemo();

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : undefined;
    for (const [m, re, h] of routes) {
      const match = url.pathname.match(re);
      if (m !== method || !match) continue;
      try {
        const out = h(match, body, url);
        save();
        return new Response(JSON.stringify(out), { status: method === 'POST' && /\/pratiche$|\/inbox$/.test(url.pathname) ? 201 : 200, headers: { 'content-type': 'application/json' } });
      } catch (e) {
        const err = e as HttpError;
        return new Response(JSON.stringify({ error: err.message, ...(err.extra ?? {}) }), { status: err.status ?? 500 });
      }
    }
    return new Response(JSON.stringify({ error: `Non disponibile nella demo: ${method} ${url.pathname}` }), { status: 404 });
  };
}
