import { describe, expect, it } from 'vitest';
import { DEFAULT_ZRH, chargeableWeight, classificaMail, conCodice, confrontaQuotazioni, creaMime, demoExtractCarrierQuote, demoExtractRfq, emailAgente, macroOf, proponiAgenti, quotazioneDa, riferimentiMail, simulaNoli, type Agente, type CostLine, vociDaQuotazione, type QuotazioneAgente } from '../src';

const agente = (id: string, x: Partial<Agente> = {}): Agente => ({ id, nome: id, email: `${id}@example.com`, lingua: 'en', modalita: [], paesi: [], attivo: true, note: null, ...x });
const pratica = {
  id: 'p1', incoterm: null, origine: { city: 'Xiamen', country: 'CN' }, destinazione: { city: 'Lugano', country: 'CH', postalCode: '6900' }, pesoKg: 1450, cbm: 3.1, adr: false,
  merce: { description: 'Spare parts', packages: [{ count: 40, type: 'cartons', lengthCm: null, widthCm: null, heightCm: null, weightKg: null }] },
  clienteAzienda: 'Rossi Impianti SA', clienteNome: 'Carla', clienteEmail: 'c@rossi.example',
};

describe('treno', () => {
  it('è una modalità di terra con peso volumetrico 1 m³ = 500 kg', () => {
    expect(macroOf('rail')).toBe('terra');
    expect(chargeableWeight('rail', 400, 2)).toBe(1000);
    expect(simulaNoli({ mode: 'rail', grossKg: 400, cbm: 2, oggi: '2027-01-10' })).toHaveLength(3);
    expect(demoExtractRfq('Richiesta quotazione via treno da Shanghai a Zurigo, 400 kg').mode).toBe('rail');
  });
});

describe('scelta degli agenti', () => {
  const t = { mode: 'rail' as const, paesi: ['CN', 'CH'] };
  it('propone solo chi copre modalità e Paesi', () => {
    const r = proponiAgenti([agente('a', { modalita: ['rail'], paesi: ['CN'] }), agente('b', { modalita: ['air'] }), agente('c', { paesi: ['US'] }), agente('d', { attivo: false }), agente('e')], [], t);
    expect(r.map((x) => x.agente.id)).toEqual(['a', 'e']);
    expect(r.every((x) => x.selezionato)).toBe(true);
  });
  it('mette prima chi in media è costato meno a parità di pratica', () => {
    const p = (praticaId: string, agenteId: string, costo: number) => ({ praticaId, agenteId, costo, valuta: 'CHF' });
    const r = proponiAgenti([agente('a'), agente('b'), agente('c')], [p('1', 'a', 1200), p('1', 'b', 1000), p('2', 'a', 5000), p('2', 'b', 5500), p('3', 'c', 10)], t, 2);
    expect(r.map((x) => [x.agente.id, x.gare, x.selezionato])).toEqual([['b', 2, true], ['a', 2, true], ['c', 0, false]]);
  });
});

describe('mail agli agenti', () => {
  const m = emailAgente(pratica, agente('a'), 'rail', '2027-01-12', 'Ufficio');
  it('contiene i dati della spedizione e il codice, ma non il cliente', () => {
    for (const x of ['Rail freight', 'Xiamen, CN', '6900 Lugano, CH', '1450 kg', '3.1 m³', '40 cartons', '12/01/2027', m.codice]) expect(m.body).toContain(x);
    expect(`${m.subject}${m.body}`).not.toMatch(/rossi|carla/i);
  });
  it('il codice riporta la risposta alla richiesta, anche se l’oggetto viene riscritto', () => {
    expect(riferimentiMail(`Re: ${m.subject}`).richieste).toEqual([m.codice]);
    expect(riferimentiMail(conCodice('Nolo Cina', m.codice)).richieste).toEqual([m.codice]);
    expect(conCodice(m.subject, m.codice)).toBe(m.subject);
    expect(emailAgente(pratica, agente('a'), 'sea_lcl', '2027-01-12', '').codice).not.toBe(m.codice);
  });
  it('si spedisce senza allegato e non accetta intestazioni aggiunte', () => {
    const mime = creaMime({ to: 'a@example.com', subject: 'x\r\nBcc: altri@example.com', body: 'ciao' });
    expect(mime).not.toContain('multipart');
    expect(mime).not.toMatch(/^Bcc:/m);
    expect(mime).toContain(btoa('ciao'));
  });
});

describe('confronto', () => {
  const riga = (category: CostLine['category'], rate: number): CostLine => ({ code: category, label: category, category, basis: 'flat', rate, currency: 'CHF', source: 'llm' });
  const q = (lines: CostLine[], x: Partial<QuotazioneAgente> = {}): QuotazioneAgente => ({ lines, mode: 'rail', vettore: null, transito: null, validita: null, ...x });
  const input = { mode: 'rail' as const, grossKg: 1450, cbm: 3.1, quoteCurrency: 'CHF', fx: {} };
  const completa = (n: number) => [riga('freight', n), riga('origin', 50), riga('destination', 50), riga('transport', 50)];
  const migliore = (r: ReturnType<typeof confrontaQuotazioni>) => r.filter((x) => x.migliore).map((x) => x.id);
  const chiedi = (l: [string, QuotazioneAgente][]) => confrontaQuotazioni(l.map(([id, quotazione]) => ({ id, nome: id, mode: 'rail' as const, quotazione })), [], input, '2027-01-10');

  it('vince il più basso tra le quotazioni più complete', () => {
    const r = chiedi([['solo-nolo', q([riga('freight', 100)])], ['cara', q(completa(900))], ['giusta', q(completa(700))]]);
    expect(r.map((x) => x.id)).toEqual(['solo-nolo', 'giusta', 'cara']);
    expect(r[0].mancano).toHaveLength(3);
    expect(migliore(r)).toEqual(['giusta']);
  });
  it('esclude scadute, altra modalità, senza nolo o senza cambio', () => {
    const r = chiedi([['scaduta', q(completa(1), { validita: '2027-01-09' })], ['mare', q(completa(1), { mode: 'sea_lcl' })], ['vuota', q([riga('origin', 1)])], ['cambio', q([{ ...riga('freight', 1), currency: 'USD' }])], ['ok', q(completa(700))]]);
    expect(migliore(r)).toEqual(['ok']);
    expect(r.filter((x) => x.avviso)).toHaveLength(4);
  });
  it('una tariffa simulata non è mai la migliore', () => {
    const r = confrontaQuotazioni([], simulaNoli({ mode: 'rail', grossKg: 1450, cbm: 3.1, oggi: '2027-01-10' }), { ...input, fx: { USD: 0.86, EUR: 0.94 } }, '2027-01-10');
    expect(r).toHaveLength(3);
    expect(migliore(r)).toEqual([]);
  });
});

describe('risposta di un agente con la tabella su più righe', () => {
  // Formato reale di una quotazione aerea dalla Cina, senza i dati di chi scrive
  const testo = `Please note the current market is unstable.
FOB Qingdao TO ZRH

1PLT/150KG/1.20CBM, CW: 200KG

AF (FC & SC included) USD/KG

AIRLINE

ROUTE

SCHEDULE

TRANSIT TIME

+100KG

QR

PEK – DOH – ZRH

DAILY

3-6DAYS

3.75

TRUCKING TO AIRPORT

USD 45.00 & TAKE 1-2 DAYS

Other charge such magnet inspection/commodity inspection/buy export doc: case by case`;
  it('ne ricava nolo, trasporto, peso tassabile e transito anche senza AI', () => {
    expect(classificaMail({ corpo: testo })).toBe('quotazione_agente');
    const q = demoExtractCarrierQuote(testo);
    expect(q).toMatchObject({ mode: 'air', destination: 'ZRH', chargeableKg: 200, carrier: 'QR', routing: 'PEK-DOH-ZRH' });
    expect(q.charges.map((c) => [c.category, c.basis, c.rate, c.currency])).toEqual([['freight', 'per_kg', 3.75, 'USD'], ['origin', 'flat', 45, 'USD']]);
    const voci = vociDaQuotazione(q, DEFAULT_ZRH, 150, 1.2);
    const [r] = confrontaQuotazioni([{ id: 'x', nome: 'x', mode: 'air', quotazione: quotazioneDa(q, voci) }], [], { mode: 'air', grossKg: 150, cbm: 1.2, quoteCurrency: 'CHF', fx: { USD: 0.86, EUR: 0.94 } }, '2027-01-10');
    expect(r.avviso).toBeNull();
    expect(r.migliore).toBe(true);
  });
});
