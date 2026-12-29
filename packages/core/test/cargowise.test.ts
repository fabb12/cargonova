import { describe, expect, it } from 'vitest';
import { DEFAULT_AZIENDA, EVENTI_CW, campiVuoti, checkFatturePassive, confrontaDocumenti, costoNolo, creaOffertaDati, parseAwb, priceQuote, prossimoEventoCw, simulaCargowise, simulaNoli, stepAutomatici, type EventoCw, type PraticaCw, type QuoteInput, type TransportMode } from '../src';

const pratica = (x: Partial<PraticaCw> = {}): PraticaCw => ({
  id: 'p-1', clienteAzienda: 'Meccanica Srl', clienteNome: null, modalita: 'air', incoterm: 'EXW', origine: { city: 'Shanghai' }, destinazione: { city: 'Zurigo' }, merce: { packages: [{ count: 2 }] },
  pesoKg: 640, cbm: 2.1, valuta: 'CHF', totaleOfferta: 2000, vettore: null, bookingRef: null, awb: null, etd: null, eta: null, atd: null, ata: null, ...x,
});
const voci = [
  { tipo: 'costo', fase: 'preventivo', descrizione: 'Nolo', categoria: 'freight', importo: 1000, valuta: 'USD' },
  { tipo: 'costo', fase: 'preventivo', descrizione: 'Sbarco', categoria: 'destination', importo: 100, valuta: 'EUR' },
];
const simula = (e: EventoCw, p = pratica()) => simulaCargowise(e, p, { oggi: '2027-01-10', voci });

describe('noli simulati', () => {
  const base = { grossKg: 640, cbm: 2.1, quoteCurrency: 'CHF', fx: { USD: 0.86, EUR: 0.94 } };
  it.each(['air', 'express', 'sea_lcl', 'sea_fcl', 'road'] as TransportMode[])('%s: tre proposte ripetibili, prezzabili e dichiarate finte', (mode) => {
    const r = { mode, grossKg: 640, cbm: 2.1, origine: 'Shanghai', destinazione: 'Zurigo', oggi: '2027-01-10' };
    const o = simulaNoli(r);
    expect(o).toEqual(simulaNoli(r));
    expect(o).toHaveLength(3);
    for (const x of o) {
      expect(costoNolo(x, { mode, ...base })).toBeGreaterThan(0);
      expect(x.lines.every((l) => l.source === 'simulato')).toBe(true);
      expect(x.vettore).toContain('simulato');
    }
  });
  it("un'offerta con noli finti è marcata di prova, una con prezzi veri no", () => {
    const lines = simulaNoli({ mode: 'air', grossKg: 640, cbm: 2.1, oggi: '2027-01-10' })[0].lines;
    const dati = (ls: QuoteInput['lines']) => {
      const input: QuoteInput = { mode: 'air', ...base, marginPct: 10, lines: ls };
      return creaOffertaDati({ ...pratica(), clienteEmail: null, adr: false } as never, input, priceQuote(input), DEFAULT_AZIENDA, { numero: 'OFF-2027-0001', revisione: 1, data: '2027-01-10', validaFino: '2027-01-24', linkAccettazione: null });
    };
    expect(dati(lines).simulata).toBe(true);
    expect(dati(lines.map((l) => ({ ...l, source: 'manuale' as const }))).simulata).toBeUndefined();
  });
});

describe('CargoWise simulato', () => {
  it('ogni riferimento è riconoscibile come simulato', () => {
    for (const e of EVENTI_CW) {
      const a = simula(e.id);
      expect([a.rif, a.cargowiseId, ...a.documenti.map((d) => d.rif), ...a.voci.map((v) => v.numeroDocumento)].every((x) => x.startsWith('SIM-'))).toBe(true);
    }
  });
  it('i documenti ricevuti sbloccano tutti gli step fino alla fattura attiva, tranne quelli dell’operatore', () => {
    for (const modalita of ['air', 'sea_lcl', 'road']) {
      let p = pratica({ modalita });
      const documents = [{ tipo: 'rfq_email' as const }, { tipo: 'offerta' as const }];
      const eventi: string[] = [];
      const fatti: number[] = [];
      const fields = () => ({ cliente: 'x', modalita, incoterm: 'EXW', origine: 'a', destinazione: 'b', peso_kg: 1, numero_file: eventi.length ? 'CN-1' : null, booking_ref: p.bookingRef, etd: p.etd, atd: p.atd, ata: p.ata, fatture_verificate: fatti.includes(12) ? 'sì' : null });
      const avanza = () => fatti.push(...stepAutomatici({ completedSteps: fatti, documents, fields: fields() }, { eventi, offertaAccettata: true }));
      avanza();
      expect(fatti).toEqual([1, 2, 3]);
      for (let e = prossimoEventoCw(eventi, fatti); e; e = prossimoEventoCw(eventi, fatti)) {
        const a = simula(e.id, p);
        p = { ...p, ...campiVuoti(p, a.campi) };
        documents.push(...(a.documenti as never[]));
        eventi.push(e.id);
        avanza();
      }
      expect(fatti.at(-1)).toBe(7);
      fatti.push(8);
      avanza();
      expect(fatti.at(-1)).toBe(12);
      fatti.push(13);
      avanza();
      expect(fatti.at(-1)).toBe(14);
    }
  });
  it('senza accettazione non si chiude nessuno step', () => {
    expect(stepAutomatici({ completedSteps: [], documents: [{ tipo: 'rfq_email' }], fields: { cliente: 'x' } }, { eventi: [], offertaAccettata: false })).toEqual([]);
  });
  it('non sovrascrive i dati scritti dall’operatore', () => {
    const p = pratica({ bookingRef: 'BK-VERO', awb: null });
    const c = campiVuoti(p, simula('booking', p).campi);
    expect(c.bookingRef).toBeUndefined();
    expect(parseAwb(c.awb)).toMatchObject({ valido: true, compagnia: null });
  });
  it('le fatture passive attivano il controllo senza bloccarlo', () => {
    const a = simula('fatture_passive');
    const cons = a.voci.map((v, i) => ({ ...v, id: String(i), fase: 'consuntivo' as const, importoPratica: v.importo }));
    const prev = voci.map((v, i) => ({ ...v, id: `p${i}`, tipo: 'costo' as const, fase: 'preventivo' as const, importoPratica: v.importo, fornitore: null, extra: false }));
    const esiti = checkFatturePassive([...prev, ...cons], a.documenti as never, { valuta: 'CHF' });
    expect(esiti.map((e) => e.severity).sort()).toEqual(['da_verificare', 'informativa']);
    expect(esiti[0].message).toContain('+12%');
  });
  it('il confronto a regole trova il peso diverso e nient’altro', () => {
    const docs = [...simula('documenti_merce').documenti, ...simula('titolo_trasporto').documenti].map((d) => ({ name: d.tipo, data: d.estratto }));
    expect(confrontaDocumenti(docs).discrepancies.map((d) => d.field)).toEqual(['Peso lordo']);
    expect(confrontaDocumenti(docs.slice(0, 2)).consistent).toBe(true);
  });
});
