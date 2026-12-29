import { describe, expect, it } from 'vitest';
import { arco, coordinate, distanzaKm, leggiAdsb, leggiNavi, mezzoDaDocumenti, mezzoDi, nominativoVolo, parseMmsi, srotola, statoTracking, type PraticaTracking } from '../src';

const base: PraticaTracking = { modalita: 'air', volo: 'TG970', nave: null, mmsi: null, origine: { unlocode: 'CNSHA' }, etd: '2027-01-10', eta: '2027-01-11', atd: null, ata: null };
const alle = (iso: string) => Date.parse(iso);

describe('Mezzo da seguire', () => {
  it('traduce il numero di volo nel nominativo trasmesso', () => {
    expect(nominativoVolo('tg 970')).toBe('THA970');
    expect(nominativoVolo('LX0188')).toBe('SWR188');
    expect(nominativoVolo('5X 214')).toBe('UPS214');
    expect(nominativoVolo('XX123')).toBeNull();
    expect(nominativoVolo('')).toBeNull();
  });
  it('per mare vuole un MMSI di nave, per terra non c’è tracking', () => {
    expect(parseMmsi('353 136 000')).toBe('353136000');
    expect(parseMmsi('053136000')).toBeNull();
    expect(mezzoDi({ modalita: 'sea_fcl', volo: null, nave: 'Ever Given', mmsi: '353136000' })).toEqual({ tipo: 'nave', id: '353136000', nome: 'Ever Given' });
    expect(mezzoDi({ modalita: 'sea_fcl', volo: 'TG970', nave: 'Ever Given', mmsi: null })).toBeNull();
    expect(mezzoDi({ modalita: 'road', volo: 'TG970', nave: null, mmsi: '353136000' })).toBeNull();
  });
  it('propone volo, AWB e nave letti dai documenti', () => {
    expect(mezzoDaDocumenti([{ tipo: 'booking_confirmation', estratto: { vesselOrFlight: 'TG 970 / 14JAN' } }, { tipo: 'awb_draft', estratto: { number: '217-12345675' } }])).toMatchObject({ volo: 'TG970', awb: '217-12345675' });
    expect(mezzoDaDocumenti([{ tipo: 'bl_draft', estratto: { vesselOrFlight: 'MSC OSCAR', number: '217-12345675' } }])).toEqual({ nave: 'MSC OSCAR' });
    expect(mezzoDaDocumenti([{ tipo: 'altro', estratto: null }])).toEqual({});
  });
});

describe('Quando cercare la posizione', () => {
  it('solo tra partenza e arrivo, con la data locale dell’origine', () => {
    expect(statoTracking(base, alle('2027-01-09T12:00:00Z'))).toBe('non_partita');
    // A Shanghai è già il 10 gennaio
    expect(statoTracking(base, alle('2027-01-09T17:00:00Z'))).toBe('in_viaggio');
    expect(statoTracking(base, alle('2027-01-12T12:00:00Z'))).toBe('in_viaggio');
    expect(statoTracking(base, alle('2027-01-20T12:00:00Z'))).toBe('scaduta');
    expect(statoTracking({ ...base, ata: '2027-01-11' }, alle('2027-01-10T12:00:00Z'))).toBe('arrivata');
  });
  it('la partenza reale vale più di quella prevista', () => {
    expect(statoTracking({ ...base, atd: '2027-01-15' }, alle('2027-01-13T12:00:00Z'))).toBe('non_partita');
  });
  it('senza volo non cerca, senza date sì', () => {
    expect(statoTracking({ ...base, volo: null })).toBe('senza_mezzo');
    expect(statoTracking({ ...base, etd: null, eta: null })).toBe('in_viaggio');
  });
});

describe('Lettura delle posizioni', () => {
  const now = alle('2027-01-10T12:00:00Z');
  it('ADS-B: sceglie il volo giusto e calcola l’ora del segnale', () => {
    const r = { now, ac: [{ flight: 'THA971  ', lat: 1, lon: 1 }, { flight: 'THA970  ', lat: 45.1, lon: 20.2, alt_baro: 36000, gs: 480.5, track: 300, seen_pos: 30 }] };
    expect(leggiAdsb(r, 'THA970', 'x')).toEqual({ lat: 45.1, lon: 20.2, rotta: 300, velocitaKn: 480.5, quotaFt: 36000, rilevataAt: '2027-01-10T11:59:30.000Z', fonte: 'x' });
  });
  it('ADS-B: a terra, ultima posizione nota, risposta vuota', () => {
    expect(leggiAdsb({ now: now / 1000, ac: [{ flight: 'THA970', alt_baro: 'ground', lastPosition: { lat: 13.7, lon: 100.7, seen_pos: 600 } }] }, 'THA970', 'x')).toMatchObject({ lat: 13.7, quotaFt: 0, rilevataAt: '2027-01-10T11:50:00.000Z' });
    expect(leggiAdsb({ now, ac: [] }, 'THA970', 'x')).toBeNull();
    expect(leggiAdsb({ now, ac: [{ flight: 'THA970' }] }, 'THA970', 'x')).toBeNull();
    expect(leggiAdsb(null, 'THA970', 'x')).toBeNull();
  });
  it('AIS: legge le navi e la citazione della fonte', () => {
    const r = {
      attribution: { station: 'Open Waters AIS. Ricevitori volontari' },
      features: [
        { geometry: { type: 'Point', coordinates: [10.57, 59.81] }, properties: { mmsi: 219592000, cog: 191.3, heading: 190, sog: 17.3, position_at: '2027-01-10T11:58:02Z', source: 'station:ed25519:x' } },
        { geometry: { type: 'Point', coordinates: [181, 91] }, properties: { mmsi: 219592001, position_at: '2027-01-10T11:58:02Z' } },
        { geometry: { type: 'Point', coordinates: [10, 59] }, properties: { mmsi: 219592002 } },
      ],
    };
    expect(leggiNavi(r)).toEqual([{ mmsi: '219592000', posizione: { lat: 59.81, lon: 10.57, rotta: 190, velocitaKn: 17.3, quotaFt: null, rilevataAt: '2027-01-10T11:58:02.000Z', fonte: 'Open Waters AIS. Ricevitori volontari' } }]);
    expect(leggiNavi(null)).toEqual([]);
  });
});

describe('Geometria della rotta', () => {
  it('coordinate e distanze', () => {
    expect(coordinate('ch zrh')).toEqual([47.5, 8.5]);
    expect(coordinate('XXXXX')).toBeNull();
    const km = distanzaKm(coordinate('ITMXP')!, coordinate('USJFK')!);
    expect(km).toBeGreaterThan(6300);
    expect(km).toBeLessThan(6500);
  });
  it('sul Pacifico la linea resta continua', () => {
    const r = srotola(arco(coordinate('CNSHA')!, coordinate('USLAX')!));
    for (let i = 1; i < r.length; i++) expect(Math.abs(r[i][1] - r[i - 1][1])).toBeLessThan(20);
    expect(r.at(-1)![1]).toBeGreaterThan(180);
    expect(srotola([[0, -170]], 175)).toEqual([[0, 190]]);
  });
});
