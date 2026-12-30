import { z } from 'zod';

/**
 * Schemi di output degli LLM. Lo stesso schema viene:
 *  1. convertito in JSON Schema e passato al provider (structured output);
 *  2. usato per validare la risposta prima di scriverla a database.
 * Campi sconosciuti → null, mai inventati.
 */

const nstr = () => z.string().nullable();
const nnum = () => z.number().nullable();

export const PlaceSchema = z.object({
  city: nstr(),
  country: nstr().describe('Codice ISO 3166-1 alpha-2, es. IT, CN, CH'),
  unlocode: nstr().describe('Codice UN/LOCODE del porto/aeroporto/città, es. CNSHA, CHZRH'),
  postalCode: nstr(),
  address: nstr(),
});

export const PackageSchema = z.object({
  count: z.number(),
  type: nstr().describe('pallet, cartoni, casse, colli, container 20/40...'),
  lengthCm: nnum(),
  widthCm: nnum(),
  heightCm: nnum(),
  weightKg: nnum().describe('Peso lordo per singolo collo'),
});

export const RfqExtractionSchema = z.object({
  customer: z.object({ name: nstr(), company: nstr(), email: nstr(), phone: nstr() }),
  mode: z.enum(['air', 'sea_lcl', 'sea_fcl', 'road', 'rail', 'express', 'unknown']),
  incoterm: nstr().describe('EXW, FCA, FOB, CIF, DAP, DDP...'),
  origin: PlaceSchema,
  destination: PlaceSchema,
  cargo: z.object({
    description: nstr(),
    packages: z.array(PackageSchema),
    totalGrossKg: nnum(),
    totalCbm: nnum(),
    hsCode: nstr(),
    goodsValue: nnum(),
    goodsCurrency: nstr(),
    adr: z.object({
      dangerous: z.boolean(),
      unNumber: nstr(),
      class: nstr(),
      packingGroup: nstr(),
    }),
    stackable: z.boolean().nullable(),
  }),
  readyDate: nstr().describe('Data merce pronta in formato ISO YYYY-MM-DD'),
  servicesRequested: z.array(z.string()).describe('es. assicurazione, sdoganamento, ritiro, consegna'),
  missingFields: z.array(z.string()).describe('Dati necessari per quotare che mancano nella richiesta'),
  language: nstr().describe('Lingua della richiesta, ISO 639-1'),
  summary: z.string().describe('Riassunto in italiano di una o due frasi'),
});
export type RfqExtraction = z.infer<typeof RfqExtractionSchema>;

/** Di cosa parla una mail che le regole non hanno riconosciuto come richiesta. */
export const ValutazioneMailSchema = z.object({
  tipo: z.enum(['richiesta_cliente', 'quotazione_vettore', 'altro']),
  motivo: z.string().describe('Perché, in italiano, in meno di 12 parole'),
});
export type ValutazioneMail = z.infer<typeof ValutazioneMailSchema>;

/** Cosa dice di sé un agente sul proprio sito. */
export const InfoSitoSchema = z.object({
  pertinente: z.boolean().describe('true solo se il sito è di questo agente e parla di trasporti o logistica'),
  ragioneSociale: nstr(),
  descrizione: nstr().describe('In italiano, al massimo due frasi, senza toni pubblicitari'),
  modalita: z.array(z.enum(['air', 'sea_lcl', 'sea_fcl', 'road', 'rail', 'express'])).describe('Solo modalità offerte in modo esplicito'),
  tratte: z.array(z.string()).describe('In italiano, es. "Cina → Europa (treno)". Solo tratte o aree scritte nel sito'),
  paesiSedi: z.array(z.string().regex(/^[A-Z]{2}$/)).describe('Codici ISO dei Paesi in cui ha sedi proprie'),
  sedi: z.array(z.string()).describe('Città e Paese delle sedi, es. "Shenzhen, CN"'),
  servizi: z.array(z.string()).describe('In italiano, voci brevi: dogana, magazzino, ritiro, merce pericolosa...'),
  reti: z.array(z.string()).describe('Reti e certificazioni: IATA, FIATA, WCA, NVOCC, AEO...'),
  telefono: nstr(),
  indirizzo: nstr(),
});
export type InfoSito = z.infer<typeof InfoSitoSchema>;

/** Email di quotazione di un agente/vettore (il caso d'uso principale della v1). */
export const CarrierQuoteSchema = z.object({
  agent: nstr(),
  mode: z.enum(['air', 'sea_lcl', 'sea_fcl', 'road', 'rail', 'express', 'unknown']),
  origin: nstr(),
  destination: nstr(),
  routing: nstr().describe('es. PVG-BKK-ZRH'),
  carrier: nstr().describe('Compagnia aerea o marittima'),
  schedule: nstr(),
  transitTime: nstr(),
  grossKg: nnum(),
  cbm: nnum(),
  chargeableKg: nnum(),
  validity: nstr(),
  charges: z.array(
    z.object({
      label: z.string(),
      category: z.enum(['freight', 'origin', 'destination', 'customs', 'insurance', 'transport', 'other']),
      basis: z.enum(['per_kg', 'per_cbm', 'per_unit', 'flat']),
      rate: z.number(),
      currency: z.string(),
      minimum: nnum(),
      note: nstr(),
    }),
  ),
  notes: nstr(),
});
export type CarrierQuote = z.infer<typeof CarrierQuoteSchema>;

/** Fattura commerciale / packing list / titolo di trasporto (step 7-8, 13). */
export const TradeDocumentSchema = z.object({
  docType: z.enum(['commercial_invoice', 'packing_list', 'bl_draft', 'awb_draft', 'fattura_passiva', 'booking_confirmation', 'pod', 'altro']),
  number: nstr(),
  date: nstr(),
  shipper: nstr(),
  consignee: nstr(),
  notify: nstr(),
  incoterm: nstr(),
  currency: nstr(),
  total: nnum(),
  packagesCount: nnum(),
  grossKg: nnum(),
  netKg: nnum(),
  cbm: nnum(),
  goodsDescription: nstr(),
  hsCodes: z.array(z.string()),
  portOfLoading: nstr(),
  portOfDischarge: nstr(),
  vesselOrFlight: nstr(),
  containerNumbers: z.array(z.string()),
  lines: z.array(z.object({ description: z.string(), quantity: nnum(), amount: nnum() })),
  signaturePresent: z.boolean().nullable().describe('Solo per POD: firma del destinatario presente'),
});
export type TradeDocument = z.infer<typeof TradeDocumentSchema>;

export const CrossCheckSchema = z.object({
  consistent: z.boolean(),
  discrepancies: z.array(
    z.object({
      field: z.string(),
      values: z.array(z.object({ document: z.string(), value: z.string() })),
      severity: z.enum(['bloccante', 'da_verificare', 'informativa']),
      suggestion: z.string(),
    }),
  ),
  summary: z.string(),
});
export type CrossCheck = z.infer<typeof CrossCheckSchema>;

export const DraftSchema = z.object({
  subject: z.string(),
  body: z.string(),
});
export type Draft = z.infer<typeof DraftSchema>;

export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { target: 'draft-7' }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}
