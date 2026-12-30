import { describe, expect, it } from 'vitest';
import { classificaMail, demoExtractRfq, eRichiesta, inputAutomatico, mancaPerQuotare, noloMigliore, riferimentiMail, simulaNoli, costoNolo, type PraticaDaQuotare } from '../src';

const RFQ = 'Buongiorno, richiediamo quotazione per spedizione aerea da Shanghai a Zurigo, resa EXW.\n2 pallet 120x80x110 cm, peso lordo totale 640 kg.';

describe('classificazione della posta', () => {
  it.each([
    [{ oggetto: 'Richiesta quotazione', corpo: RFQ }, 'rfq_cliente'],
    [{ oggetto: 'Rate request', corpo: 'Please quote LCL shipment Genoa to Dubai, 3 pallets, 900 kgs, FCA.' }, 'rfq_cliente'],
    [{ oggetto: 'RE: rates', corpo: 'EXW Dongguan TO ZRH\nAF USD 3.69/KG\nTERMINAL USD 0.09/KG' }, 'quotazione_agente'],
    [{ oggetto: 'OFFERTA SPECIALE solo oggi', corpo: 'Sconti fino al 50%, spedizione gratuita sopra 49 EUR' }, 'altro'],
    [{ oggetto: 'Cena sabato', corpo: 'Ci vediamo alle 20? Porto io il vino.' }, 'altro'],
    [{ oggetto: 'Il tuo ordine è in viaggio', corpo: 'Il corriere consegnerà il pacco domani.' }, 'altro'],
    [{ oggetto: 'Fattura luce', corpo: 'Importo da pagare 84,20 EUR entro il 15/01.' }, 'altro'],
    [{ oggetto: 'richiesta quotazione import Cina - Svizzera', corpo: '(mail senza testo)' }, 'rfq_cliente'],
    [{ oggetto: 'Richiesta di quotazione', corpo: 'Vedi allegato', allegati: ['dati.pdf'] }, 'rfq_cliente'],
    [{ oggetto: 'richiesta quotazione import Cina - Svizzera', corpo: 'Ti prego di quotarmi come da allegato, destinazione finale Lugano Svizzera' }, 'rfq_cliente'],
    [{ oggetto: 'Cina - Svizzera', corpo: 'Ti prego di quotarmi come da allegato', allegati: ['dati.pdf'] }, 'rfq_cliente'],
    [{ oggetto: 'Nuovo ordine', corpo: 'In allegato i dettagli', allegati: ['Packing_List_123.PDF'] }, 'rfq_cliente'],
    [{ oggetto: 'Preventivo dentista', corpo: 'In allegato il preventivo', allegati: ['preventivo.pdf'] }, 'altro'],
    [{ oggetto: 'Fattura', corpo: 'In allegato la fattura', allegati: ['fattura.pdf'] }, 'altro'],
  ])('%o', (m, atteso) => expect(classificaMail(m)).toBe(atteso));
  it('le newsletter non aprono pratiche nemmeno se parlano di trasporti', () => expect(classificaMail({ corpo: RFQ, massiva: true })).toBe('altro'));
  it('trova i numeri di offerta e pratica nelle risposte', () =>
    expect(riferimentiMail('Re: Offerta off-2026-0012 rev. 2, pratica CN-2026-0003 e OFF-2026-0012')).toEqual({ offerte: ['OFF-2026-0012'], pratiche: ['CN-2026-0003'], richieste: [] }));
});

describe('avvio automatico', () => {
  const p = (x: Partial<PraticaDaQuotare> = {}): PraticaDaQuotare => ({ modalita: 'air', origine: { city: 'Shanghai' }, destinazione: { city: 'Zurigo' }, pesoKg: 640, cbm: null, adr: false, merce: { packages: [{ count: 2, lengthCm: 120, widthCm: 80, heightCm: 110 }] }, ...x });
  it('serve un minimo di dati per aprire una pratica', () => {
    expect(eRichiesta(demoExtractRfq(RFQ))).toBe(true);
    expect(eRichiesta(demoExtractRfq('Ciao, fate anche trasporti? Grazie, a presto'))).toBe(false);
  });
  it('dice cosa manca per quotare', () => {
    expect(mancaPerQuotare(p())).toEqual([]);
    expect(mancaPerQuotare(p({ modalita: null, pesoKg: null, merce: null }))).toEqual(['modalità di trasporto', 'peso lordo', 'dimensioni o volume']);
    expect(mancaPerQuotare(p({ modalita: 'sea_fcl', merce: null }))).toEqual([]);
  });
  it('sceglie il nolo più basso e scarta quelli senza cambio', () => {
    const prezzi = { quoteCurrency: 'CHF', marginPct: 10 };
    const input = inputAutomatico(p(), prezzi, { USD: 0.86, EUR: 0.94 }, []);
    expect(input.cbm).toBe(2.112);
    const noli = simulaNoli({ mode: 'air', grossKg: 640, cbm: 2.112, origine: 'Shanghai', destinazione: 'Zurigo', oggi: '2027-01-10' });
    const costi = noli.map((o) => costoNolo(o, input)!);
    expect(costoNolo(noloMigliore(noli, input)!, input)).toBe(Math.min(...costi));
    expect(noloMigliore(noli, inputAutomatico(p(), prezzi, {}, []))).toBeUndefined();
  });
});
