/**
 * CargoWise: dopo l'accettazione dell'offerta la pratica prosegue con ciò che arriva da CargoWise
 * (conferma d'ordine, booking, documenti, date, fatture).
 *
 * `AggiornamentoCw` è il contratto: oggi lo produce `simulaCargowise`, domani il traduttore dei messaggi
 * reali. Chi lo applica alla pratica non cambia. Ogni riferimento finto inizia con "SIM-".
 */
import { hash, piuGiorni } from './noli';
import { macroOf } from './macro';
import { round } from './pricing';
import type { TradeDocument } from './schemas';
import { STEPS, stepBlockers, type DocType, type GateContext } from './workflow';

export type EventoCw = 'conferma_ordine' | 'booking' | 'ritiro' | 'documenti_merce' | 'titolo_trasporto' | 'dogana' | 'pre_alert' | 'partenza' | 'consegna' | 'fatture_passive' | 'fattura_attiva';

export const EVENTI_CW: { id: EventoCw; step: number; label: string; descrizione: string }[] = [
  { id: 'conferma_ordine', step: 4, label: "Conferma d'ordine", descrizione: 'Apre la pratica con il numero CargoWise' },
  { id: 'booking', step: 5, label: 'Booking', descrizione: 'Vettore, riferimento, ETD ed ETA' },
  { id: 'ritiro', step: 6, label: 'Ordine di ritiro', descrizione: 'Istruzioni al trasportatore' },
  { id: 'documenti_merce', step: 7, label: 'Documenti merce', descrizione: 'Fattura commerciale e packing list' },
  { id: 'titolo_trasporto', step: 8, label: 'Titolo di trasporto', descrizione: 'Bozza AWB, B/L o CMR' },
  { id: 'dogana', step: 9, label: 'Dogana', descrizione: 'Dichiarazione doganale' },
  { id: 'pre_alert', step: 10, label: 'Pre-Alert', descrizione: 'Avviso all’agente a destino' },
  { id: 'partenza', step: 11, label: 'Partenza', descrizione: 'Data di partenza reale' },
  { id: 'consegna', step: 12, label: 'Consegna', descrizione: 'Data di arrivo e POD firmata' },
  { id: 'fatture_passive', step: 13, label: 'Fatture passive', descrizione: 'Costi dei fornitori a consuntivo' },
  { id: 'fattura_attiva', step: 14, label: 'Fattura attiva', descrizione: 'Fattura emessa al cliente' },
];

/** Step che restano sempre in mano all'operatore: cross-check dei titoli, controllo fatture passive, chiusura. */
export const STEP_OPERATORE = [8, 13, 15];

export const isSimulato = (rif?: string | null) => !!rif?.startsWith('SIM-');

export interface CampiCw {
  vettore: string;
  bookingRef: string;
  awb: string;
  etd: string;
  eta: string;
  atd: string;
  ata: string;
}

export interface VoceCw {
  tipo: 'costo' | 'ricavo';
  descrizione: string;
  categoria: string;
  importo: number;
  valuta: string;
  fornitore: string | null;
  numeroDocumento: string;
  extra: boolean;
}

export interface AggiornamentoCw {
  evento: EventoCw;
  /** Identificativo del messaggio: lo stesso messaggio non si applica due volte */
  rif: string;
  /** Numero della spedizione in CargoWise */
  cargowiseId: string;
  messaggio: string;
  campi: Partial<CampiCw>;
  documenti: { tipo: DocType; nomeFile: string; rif: string; estratto: TradeDocument | Record<string, unknown> }[];
  voci: VoceCw[];
}

export interface PraticaCw {
  id: string;
  cargowiseId?: string | null;
  clienteAzienda: string | null;
  clienteNome: string | null;
  modalita: string | null;
  incoterm: string | null;
  origine: { city: string | null } | null;
  destinazione: { city: string | null } | null;
  merce: { description?: string | null; packages?: { count: number }[]; hsCode?: string | null; goodsValue?: number | null; goodsCurrency?: string | null } | null;
  pesoKg: number | null;
  cbm: number | null;
  valuta: string;
  totaleOfferta: number | null;
  preventivo?: { vettore?: string } | null;
  vettore: string | null;
  bookingRef: string | null;
  awb: string | null;
  etd: string | null;
  eta: string | null;
  atd: string | null;
  ata: string | null;
}

/** Primo evento non ancora ricevuto il cui step è ancora aperto. */
export function prossimoEventoCw(ricevuti: string[], stepCompletati: number[]): (typeof EVENTI_CW)[number] | undefined {
  return EVENTI_CW.find((e) => !ricevuti.includes(e.id) && !stepCompletati.includes(e.step));
}

/**
 * Step da chiudere in automatico, in ordine: 1-3 quando il cliente ha accettato l'offerta, gli altri quando
 * è arrivato l'evento CargoWise. Ci si ferma al primo step bloccato o che spetta all'operatore.
 */
export function stepAutomatici(ctx: GateContext, o: { eventi: string[]; offertaAccettata: boolean }): number[] {
  const fatti = [...ctx.completedSteps];
  const out: number[] = [];
  for (const s of STEPS) {
    if (fatti.includes(s.n)) continue;
    const pronto = s.n <= 3 ? o.offertaAccettata : !STEP_OPERATORE.includes(s.n) && EVENTI_CW.some((e) => e.step === s.n && o.eventi.includes(e.id));
    if (!pronto || stepBlockers(s.n, { ...ctx, completedSteps: fatti }).length) break;
    fatti.push(s.n);
    out.push(s.n);
  }
  return out;
}

/* ------------------------------------ simulatore ------------------------------------ */

const DURATA: Record<string, number> = { air: 4, express: 2, sea_lcl: 30, sea_fcl: 28, road: 3, rail: 18 };
const FORNITORE: Record<string, string> = { freight: 'Vettore simulato', origin: 'Agente origine simulato', destination: 'Agente destino simulato', customs: 'Dogana simulata', transport: 'Trasportatore simulato', insurance: 'Assicurazione simulata', other: 'Fornitore simulato' };

/** AWB con cifra di controllo corretta e prefisso 000, che non appartiene a nessuna compagnia. */
const awbFinta = (n: number) => `000-${String(n).padStart(7, '0')}${n % 7}`;

export function simulaCargowise(
  evento: EventoCw,
  p: PraticaCw,
  o: { oggi: string; voci: { tipo: string; fase: string; descrizione: string; categoria: string; importo: number; valuta: string }[] },
): AggiornamentoCw {
  const n = hash(p.id);
  const num = String(n % 1e6).padStart(6, '0');
  const cargowiseId = p.cargowiseId ?? `SIM-S${String(n % 1e8).padStart(8, '0')}`;
  const aereo = macroOf(p.modalita) === 'aereo';
  const mare = macroOf(p.modalita) === 'mare';
  const titolo: DocType = aereo ? 'awb_draft' : mare ? 'bl_draft' : 'cmr';
  const etd = p.etd ?? piuGiorni(o.oggi, 2);
  const eta = p.eta ?? piuGiorni(etd, DURATA[p.modalita ?? 'air'] ?? 4);
  const awb = p.awb ?? awbFinta(n % 1e7);
  const vettore = p.vettore ?? p.preventivo?.vettore ?? 'Vettore simulato';
  const cliente = p.clienteAzienda ?? p.clienteNome ?? 'Cliente';
  const colli = p.merce?.packages?.reduce((a, k) => a + k.count, 0) || 1;
  const importoMerce = p.merce?.goodsValue ?? 10000;

  const base: TradeDocument = {
    docType: 'altro', number: null, date: o.oggi, shipper: `Mittente simulato, ${p.origine?.city ?? '-'}`, consignee: `Destinatario simulato, ${p.destinazione?.city ?? '-'}`, notify: null, incoterm: p.incoterm,
    currency: null, total: null, packagesCount: colli, grossKg: p.pesoKg, netKg: p.pesoKg ? round(p.pesoKg * 0.92, 1) : null, cbm: p.cbm, goodsDescription: p.merce?.description ?? 'Merce varia',
    hsCodes: p.merce?.hsCode ? [p.merce.hsCode] : [], portOfLoading: p.origine?.city ?? null, portOfDischarge: p.destinazione?.city ?? null, vesselOrFlight: null, containerNumbers: [], lines: [], signaturePresent: null,
  };
  const doc = (tipo: DocType, sigla: string, estratto: Partial<TradeDocument> = {}, coda = '') => {
    const numero = `SIM-${sigla}-${num}${coda}`;
    return { tipo, nomeFile: `${numero}.pdf`, rif: numero, estratto: { ...base, number: numero, ...estratto } };
  };
  const out = (messaggio: string, x: Partial<Pick<AggiornamentoCw, 'campi' | 'documenti' | 'voci'>>): AggiornamentoCw => ({ evento, rif: `SIM-${evento}`, cargowiseId, messaggio, campi: {}, documenti: [], voci: [], ...x });

  switch (evento) {
    case 'conferma_ordine':
      return out(`Conferma d'ordine di ${cliente}: aperta la spedizione ${cargowiseId}`, { documenti: [doc('conferma_ordine', 'ORD', { currency: p.valuta, total: p.totaleOfferta })] });
    case 'booking': {
      const bookingRef = p.bookingRef ?? `SIM-BK-${num}`;
      return out(`Booking ${bookingRef} confermato`, { campi: { vettore, bookingRef, etd, eta, ...(aereo ? { awb } : {}) }, documenti: [doc('booking_confirmation', 'BKG', { docType: 'booking_confirmation' })] });
    }
    case 'ritiro':
      return out(`Ritiro ordinato a ${p.origine?.city ?? 'origine'}`, { documenti: [doc('pickup_order', 'PU')] });
    case 'documenti_merce':
      return out('Ricevute fattura commerciale e packing list', {
        documenti: [
          doc('commercial_invoice', 'CI', { docType: 'commercial_invoice', currency: p.merce?.goodsCurrency ?? 'EUR', total: importoMerce }),
          doc('packing_list', 'PL', { docType: 'packing_list' }),
        ],
      });
    case 'titolo_trasporto': {
      const nome = aereo ? 'AWB' : mare ? 'B/L' : 'CMR';
      // Differenza voluta: serve a provare il controllo incrociato dello step 8
      return out(`Bozza ${nome} con un peso diverso dalla packing list, per provare il controllo incrociato`, {
        documenti: [doc(titolo, aereo ? 'AWB' : mare ? 'BL' : 'CMR', { docType: aereo ? 'awb_draft' : mare ? 'bl_draft' : 'altro', grossKg: p.pesoKg ? round(p.pesoKg + 12, 1) : null })],
      });
    }
    case 'dogana':
      return out('Dichiarazione doganale svincolata, canale verde', { documenti: [doc('dae', 'DAE')] });
    case 'pre_alert':
      return out(`Pre-Alert inviato all'agente di ${p.destinazione?.city ?? 'destino'}`, { documenti: [doc('pre_alert', 'PA')] });
    case 'partenza':
      return out(`Partita da ${p.origine?.city ?? 'origine'}`, { campi: { atd: etd } });
    case 'consegna':
      return out(`Consegnata a ${p.destinazione?.city ?? 'destino'}, POD firmata`, { campi: { ata: eta }, documenti: [doc('pod', 'POD', { docType: 'pod', signaturePresent: true })] });
    case 'fatture_passive': {
      const preventivate = o.voci.filter((v) => v.tipo === 'costo' && v.fase === 'preventivo' && v.importo > 0);
      const righe = preventivate.length ? preventivate : [{ descrizione: 'Trasporto', categoria: 'freight', importo: round((p.totaleOfferta ?? 1000) * 0.9), valuta: p.valuta }];
      // Una fattura per fornitore e valuta
      const chiavi = [...new Set(righe.map((v) => `${v.categoria}|${v.valuta}`))];
      const voci: VoceCw[] = righe.map((v) => ({
        tipo: 'costo', descrizione: v.descrizione, categoria: v.categoria, valuta: v.valuta, extra: false,
        // Le spese a destino arrivano più care: così il controllo dello step 13 ha qualcosa da segnalare
        importo: round(v.importo * (v.categoria === 'destination' ? 1.12 : 1)),
        fornitore: FORNITORE[v.categoria] ?? FORNITORE.other,
        numeroDocumento: `SIM-FP-${num}-${chiavi.indexOf(`${v.categoria}|${v.valuta}`) + 1}`,
      }));
      voci.push({ tipo: 'costo', descrizione: 'Sosta in magazzino, 1 giorno', categoria: 'other', importo: 45, valuta: p.valuta, fornitore: 'Magazzino simulato', numeroDocumento: `SIM-FP-${num}-${chiavi.length + 1}`, extra: true });
      const fatture = [...new Set(voci.map((v) => v.numeroDocumento))];
      return out(`${fatture.length} fatture passive ricevute`, {
        voci,
        documenti: fatture.map((f, i) => {
          const vs = voci.filter((v) => v.numeroDocumento === f);
          return doc('fattura_passiva', 'FP', { docType: 'fattura_passiva', shipper: vs[0].fornitore, consignee: null, currency: vs[0].valuta, total: round(vs.reduce((a, v) => a + v.importo, 0)), lines: vs.map((v) => ({ description: v.descrizione, quantity: null, amount: v.importo })) }, `-${i + 1}`);
        }),
      });
    }
    case 'fattura_attiva': {
      const numero = `SIM-FA-${num}`;
      const importo = p.totaleOfferta ?? 0;
      return out(`Fattura ${numero} emessa a ${cliente}`, {
        voci: importo ? [{ tipo: 'ricavo', descrizione: 'Fattura al cliente', categoria: 'other', importo, valuta: p.valuta, fornitore: cliente, numeroDocumento: numero, extra: false }] : [],
        documenti: [doc('fattura_attiva', 'FA', { shipper: null, consignee: cliente, currency: p.valuta, total: importo })],
      });
    }
  }
}

/** In attesa dell'API si compilano solo i campi vuoti: quello che ha scritto l'operatore non si tocca. */
export function campiVuoti(p: PraticaCw, campi: Partial<CampiCw>): Partial<CampiCw> {
  return Object.fromEntries(Object.entries(campi).filter(([k, v]) => v && !p[k as keyof CampiCw]));
}
