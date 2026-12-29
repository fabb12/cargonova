import { PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AZIENDA, STEPS, checkFatturePassive, creaMime, creaOffertaDati, direzioneDi, emailOfferta, fxRate, indirizzoEmail, macroOf, noteConferma, parseAwb, parseVolo, priceQuote,
  quoteInputDaVoci, rebaseFx, stepBlockers, trackingAereo, vociOfferta, type CostLine, type QuoteInput, type VoceCheck,
} from '../src';
import { offertaPdf } from '../src/pdf';

const LINES: CostLine[] = [
  { code: 'AF', label: 'Nolo aereo', category: 'freight', basis: 'per_kg', rate: 3, currency: 'USD', source: 'llm' },
  { code: 'TRK', label: 'Trasporto ad aeroporto', category: 'origin', basis: 'flat', rate: 100, currency: 'USD', source: 'llm' },
  { code: 'IMP', label: 'Spese import', category: 'destination', basis: 'flat', rate: 70, currency: 'CHF', source: 'listino' },
  { code: 'DOG', label: 'Dogana', category: 'customs', basis: 'flat', rate: 50, currency: 'CHF', source: 'listino' },
  { code: 'LM', label: 'Camion', category: 'transport', basis: 'flat', rate: 90, currency: 'CHF', source: 'griglia' },
];
const INPUT: QuoteInput = { mode: 'air', grossKg: 200, cbm: 1, quoteCurrency: 'CHF', fx: { USD: 0.8, EUR: 0.94 }, marginPct: 10, marginFixed: 50, fxMarkupPct: 2, lines: LINES };
const PRATICA = {
  clienteAzienda: 'Müller & Söhne AG', clienteNome: 'Łukasz Żak', clienteEmail: 'Lukasz <l.zak@mueller.ch>', modalita: 'air', direzione: 'import', incoterm: 'EXW',
  origine: { city: 'Shenzhen', country: 'CN' }, destinazione: { city: 'Zurigo', country: 'CH' }, merce: { description: '电池 batterie', packages: [{ count: 1, type: 'pallet', lengthCm: 120, widthCm: 100, heightCm: 150 }] }, adr: true,
};
const dati = (link: string | null = 'https://esempio.ch/api/public/offerta/abc') =>
  creaOffertaDati(PRATICA, INPUT, priceQuote(INPUT), { ...DEFAULT_AZIENDA, nome: 'Spedizioni Prova SA' }, { numero: 'OFF-2026-0001', revisione: 2, data: '2026-12-28', validaFino: '2027-01-11', transitTime: DEFAULT_AZIENDA.transitAereo, linkAccettazione: link });

describe('cambio e margine', () => {
  it('maggiora del 2% solo i costi in valuta estera', () => {
    const r = priceQuote(INPUT);
    expect(r.byCategory.freight).toBe(489.6); // 600 USD × 0,80 × 1,02
    expect(r.byCategory.destination).toBe(70);
  });
  it('somma margine percentuale e importo addizionale', () => {
    const r = priceQuote(INPUT);
    expect(r.costTotal).toBe(781.2);
    expect(r.margin).toBe(128.12);
    expect(r.sellTotal).toBe(909.32);
    expect(r.marginOnCostPct).toBe(16.4);
    expect(r.marginOnSellPct).toBe(14.1);
  });
  it('tassi incrociati e cambio di valuta base', () => {
    expect(fxRate('EUR', 'USD', { USD: 0.8, EUR: 0.94 })).toBeCloseTo(1.175, 6);
    expect(rebaseFx({ USD: 0.8, EUR: 0.94 }, 'CHF', 'EUR')).toEqual({ CHF: 1.06383, USD: 0.851064 });
    expect(rebaseFx({ USD: 0.8 }, 'CHF', 'GBP')).toEqual({});
    const r = priceQuote({ ...INPUT, fx: { USD: 0 } });
    expect(r.lines).toHaveLength(3);
    expect(r.warnings).toHaveLength(2);
  });
});

describe('voci dell’offerta', () => {
  it('aereo: nolo, sbarco, consegna, con somma uguale al totale', () => {
    const r = priceQuote(INPUT);
    const v = vociOfferta(r, 'air');
    expect(v.map((x) => [x.codice, x.label])).toEqual([['A', 'Nolo'], ['B', 'Sbarco'], ['C', 'Consegna']]);
    expect(Math.round(v.reduce((a, x) => a + x.importo, 0) * 100) / 100).toBe(r.sellTotal);
  });
  it('il gruppo scelto a mano prevale e le voci passanti non prendono margine', () => {
    const r = priceQuote({ ...INPUT, marginFixed: 0, lines: [...LINES.slice(0, 1), { ...LINES[3], marginable: false, gruppo: 'consegna' }] });
    expect(vociOfferta(r, 'air')).toMatchObject([{ codice: 'A' }, { codice: 'C', importo: 50 }]);
  });
  it('solo voci passanti con importo addizionale: il totale torna', () => {
    const r = priceQuote({ ...INPUT, lines: [{ ...LINES[3], marginable: false }] });
    expect(vociOfferta(r, 'sea_lcl')).toMatchObject([{ codice: '1', importo: 100 }]);
  });
  it('riquotazione da voci salvate senza input: stesso prezzo', () => {
    const r = priceQuote(INPUT);
    const voci = [
      ...r.lines.map((l) => ({ tipo: 'costo', fase: 'preventivo', codice: l.code, descrizione: l.label, categoria: l.category, importo: l.amount, valuta: l.currency, importoPratica: l.amountQuote })),
      { tipo: 'ricavo', fase: 'preventivo', codice: 'OFFERTA', descrizione: 'Totale', categoria: 'other', importo: r.sellTotal, valuta: 'CHF', importoPratica: r.sellTotal },
    ];
    const i = quoteInputDaVoci(voci, { modalita: 'air', pesoKg: 200, cbm: 1, valuta: 'CHF' })!;
    expect(priceQuote(i).sellTotal).toBeCloseTo(r.sellTotal, 2);
  });
});

describe('offerta PDF e mail', () => {
  it('non espone costi, margini o cambio al cliente', () => {
    const s = JSON.stringify(dati());
    expect(s).not.toMatch(/margin|costTotal|"fx"|Camion/i);
  });
  it('PDF valido con link di accettazione, anche con caratteri fuori dal set latino', async () => {
    const doc = await PDFDocument.load(await offertaPdf(dati(), DEFAULT_AZIENDA));
    expect(doc.getPageCount()).toBe(1);
    expect(String(doc.context.lookup(doc.getPage(0).node.get(PDFName.of('Annots'))))).toBeTruthy();
    const uri = doc.context.enumerateIndirectObjects().map(([, o]) => String(o)).join('');
    expect(uri).toContain('https://esempio.ch/api/public/offerta/abc');
  });
  it('testi lunghi: va a pagina nuova, con la carta intestata su ogni pagina', async () => {
    const base = await PDFDocument.create();
    base.addPage([595, 842]).drawText('CARTA');
    const sfondo = `data:application/pdf;base64,${await base.saveAsBase64()}`;
    const d = { ...dati(), note: Array.from({ length: 90 }, (_, i) => `- documento ${i}`).join('\n') };
    const doc = await PDFDocument.load(await offertaPdf(d, { ...DEFAULT_AZIENDA, sfondo }));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
  it('logo: predefinito, sostituito o tolto', async () => {
    const immagini = async (logo: string | null) => {
      const doc = await PDFDocument.load(await offertaPdf(dati(), { ...DEFAULT_AZIENDA, logo }));
      return doc.context.enumerateIndirectObjects().filter(([, o]) => String((o as { dict?: unknown }).dict ?? '').includes('/Subtype /Image')).map(([, o]) => String((o as { dict?: unknown }).dict).match(/\/Width (\d+)/)![1]);
    };
    const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(await immagini(null)).toContain('669');
    expect(await immagini(px)).not.toContain('669');
    expect(await immagini(px)).toContain('1');
    expect(await immagini('')).toEqual([]);
  });
  it('mail e messaggio con allegato', () => {
    const m = emailOfferta(dati());
    expect(m.to).toBe('l.zak@mueller.ch');
    expect(m.body).toContain('7/10 giorni door to door');
    const mime = creaMime({ ...m, subject: 'Offerta più bella\r\nBcc: x@y.it', allegato: { nome: 'Offerta 1.pdf', base64: 'QUJD' }, bozza: true });
    expect(mime).toContain('X-Unsent: 1');
    expect(mime).toContain('filename="Offerta_1.pdf"');
    expect(mime).not.toMatch(/^Bcc:/m);
  });
  it('indirizzo estratto dal mittente', () => {
    expect(indirizzoEmail('Mario Rossi <m.rossi@acme.it>')).toBe('m.rossi@acme.it');
    expect(indirizzoEmail(null)).toBe('');
  });
  it('documenti necessari in base a direzione e merce', () => {
    expect(noteConferma({ modalita: 'air', direzione: 'import', adr: true })).toMatch(/import[\s\S]*SDS[\s\S]*Contatti/);
    expect(noteConferma({ modalita: 'sea_lcl' })).toContain('polizza di carico');
  });
});

describe('macro, direzione, tracking', () => {
  it('mare / aereo / terra', () => {
    expect(['sea_lcl', 'sea_fcl', 'air', 'express', 'road', null].map(macroOf)).toEqual(['mare', 'mare', 'aereo', 'aereo', 'terra', null]);
  });
  it('import / export', () => {
    expect(direzioneDi('CN', 'CH')).toBe('import');
    expect(direzioneDi('IT', 'CN')).toBe('export');
    expect(direzioneDi('IT', 'CH')).toBe('import');
    expect(direzioneDi('CN', 'US')).toBeNull();
    expect(direzioneDi('IT', 'IT')).toBeNull();
  });
  it('AWB con cifra di controllo e numero di volo', () => {
    expect(parseAwb('217 1234 5675')).toEqual({ numero: '217-12345675', compagnia: 'Thai Airways', valido: true });
    expect(parseAwb('217-12345678')?.valido).toBe(false);
    expect(parseAwb('123')).toBeNull();
    expect(parseVolo('tg 970')).toBe('TG970');
    expect(parseVolo('12345')).toBeNull();
    expect(trackingAereo('TG970', '217-12345675').map((x) => x.label)).toEqual(['Flightradar24', 'FlightAware', 'Track-Trace (AWB)']);
  });
});

describe('controllo fatture passive', () => {
  const v = (o: Partial<VoceCheck>): VoceCheck => ({ id: '1', tipo: 'costo', fase: 'consuntivo', descrizione: 'x', categoria: 'freight', importo: 100, valuta: 'CHF', importoPratica: 100, fornitore: 'ACME', numeroDocumento: 'F1', extra: false, ...o });
  const prev = v({ fase: 'preventivo', numeroDocumento: null });
  const msg = (voci: VoceCheck[], docs: any[] = []) => checkFatturePassive(voci, docs).map((e) => `${e.severity}: ${e.message}`).join('\n');

  it('tutto in ordine: nessuna segnalazione', () => expect(msg([prev, v({ importoPratica: 104, importo: 104 })])).toBe(''));
  it('nessuna fattura e doppioni bloccano', () => {
    expect(msg([prev])).toMatch(/^bloccante/);
    expect(msg([prev, v({}), v({ id: '2' })])).toMatch(/bloccante: .*due volte/);
  });
  it('una fattura con più righe diverse non è un doppione', () => {
    expect(msg([v({ fase: 'preventivo', importoPratica: 200 }), v({ descrizione: 'nolo' }), v({ descrizione: 'fuel' })])).toBe('');
  });
  it('scostamento, fattura mancante, costo non previsto, fattura letta ma non registrata', () => {
    const m = msg([prev, v({ fase: 'preventivo', categoria: 'customs' }), v({ importoPratica: 120 }), v({ categoria: 'transport', numeroDocumento: 'F2' })], [{ tipo: 'fattura_passiva', nomeFile: 'a.pdf', estratto: { number: 'F9', total: 10 } }]);
    expect(m).toContain('+20%');
    expect(m).toContain('Dogana: preventivati');
    expect(m).toContain('non previsti');
    expect(m).toContain('F9 caricata');
  });
  it('lo step 13 richiede il controllo', () => {
    const ctx = { completedSteps: [12], documents: [{ tipo: 'fattura_passiva' as const }], fields: {} };
    expect(stepBlockers(13, ctx).map((b) => b.ref)).toEqual(['fatture_verificate']);
    expect(stepBlockers(13, { ...ctx, fields: { fatture_verificate: '2026-12-28' } })).toEqual([]);
    expect(STEPS).toHaveLength(15);
  });
});
