import { describe, expect, it } from 'vitest';
import { abbinaCliente, chiaveAzienda, dominioAziendale, identitaCliente, leggiMittente, storicoCliente, valoreAccettato, type Candidato } from '../src';

const acme: Candidato = { id: 'acme', chiave: 'ACME', contatti: [{ email: 'marco@acme.it', dominio: 'acme.it' }] };
const rossi: Candidato = { id: 'rossi', chiave: 'ROSSI', contatti: [{ email: 'info.rossi@gmail.com', dominio: null }] };
const trova = (x: Parameters<typeof identitaCliente>[0]) => abbinaCliente([acme, rossi], identitaCliente(x)!)?.id;

describe('riconoscimento del cliente', () => {
  it('legge il mittente', () => {
    expect(leggiMittente('"Rossi, Marco" <Marco@Acme.it>')).toEqual({ nome: 'Rossi, Marco', email: 'marco@acme.it' });
    expect(leggiMittente('marco@acme.it')).toEqual({ nome: null, email: 'marco@acme.it' });
    expect(leggiMittente(null)).toEqual({ nome: null, email: null });
  });
  it('i domini pubblici non identificano un cliente', () => {
    expect(dominioAziendale('a@gmail.com')).toBeNull();
    expect(dominioAziendale('a@yahoo.co.uk')).toBeNull();
    expect(dominioAziendale('a@mailacme.it')).toBe('mailacme.it');
  });
  it.each([['Acmé S.r.l.', 'ACME'], ['ACME SRL', 'ACME'], ['Shenzhen Power Tech Co., Ltd.', 'SHENZHENPOWERTECH'], ['Vini del Monferrato SpA', 'VINIDELMONFERRATO'], ['AG', 'AG'], ['深圳电力', '深圳电力'], ['  ', null]])('chiave di %s', (a, b) => expect(chiaveAzienda(a)).toBe(b));
  it('abbina per indirizzo, dominio e ragione sociale', () => {
    expect(trova({ email: 'marco@acme.it', azienda: 'Altro nome' })).toBe('acme');
    expect(trova({ email: 'anna@acme.it' })).toBe('acme');
    expect(trova({ azienda: 'Acme S.p.A.' })).toBe('acme');
    expect(trova({ email: 'marco.acme@gmail.com', azienda: 'Acme' })).toBe('acme');
    expect(trova({ email: 'info@rossi.it', azienda: 'Rossi Srl' })).toBe('rossi');
  });
  it('tiene separati i clienti diversi', () => {
    expect(trova({ email: 'info@acme.de', azienda: 'Acme GmbH' })).toBeUndefined();
    expect(trova({ email: 'altro@gmail.com' })).toBeUndefined();
    // Stessa casella pubblica usata per un'altra azienda
    expect(trova({ email: 'info.rossi@gmail.com', azienda: 'Bianchi Srl' })).toBeUndefined();
    expect(trova({ email: 'info.rossi@gmail.com', azienda: 'Rossi Trasporti Srl' })).toBe('rossi');
    expect(identitaCliente({})).toBeNull();
  });
});

describe('storico', () => {
  it('ordina dal più recente e non ripete offerte e accettazioni', () => {
    const s = storicoCliente({
      mail: [{ id: 'm', oggetto: 'RFQ', mittente: 'x', ricevutaAt: '2027-01-01T08:00:00Z', createdAt: '2027-01-01T08:01:00Z', praticaId: 'p' }],
      pratiche: [{ id: 'p', createdAt: '2027-01-01T08:01:00Z', origine: { city: 'Milano' }, destinazione: null }],
      offerte: [{ praticaId: 'p', numero: 'OFF-2027-0001', revisione: 1, totale: 100, valuta: 'CHF', createdAt: '2027-01-01T09:00:00Z', creataDa: null, accettataAt: '2027-01-02T09:00:00Z', accettataDa: 'Marco' }],
      documenti: [{ praticaId: 'p', tipo: 'offerta', nomeFile: 'o.pdf', createdAt: '2027-01-01T09:00:00Z' }, { praticaId: 'p', tipo: 'pod', nomeFile: 'pod.pdf', createdAt: '2027-01-09T09:00:00Z' }],
      passi: [{ praticaId: 'p', step: 1, completatoAt: null, completatoDa: null }],
      eventi: [],
    });
    expect(s.map((x) => x.tipo)).toEqual(['documento', 'accettazione', 'offerta', 'pratica', 'mail']);
  });
  it('non somma valute diverse', () => expect(valoreAccettato([{ totale: 10, valuta: 'CHF', accettataAt: 'x' }, { totale: 5, valuta: 'EUR', accettataAt: 'x' }, { totale: 1, valuta: 'CHF', accettataAt: null }])).toEqual({ CHF: 10, EUR: 5 }));
});
