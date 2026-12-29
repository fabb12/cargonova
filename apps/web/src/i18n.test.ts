import { CATEGORY_LABELS, DOC_LABELS, EVENTI_CW, LEVELS, MODE_LABELS, STEPS } from '@cargonova/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';

let i18n: typeof import('./i18n');
beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'en' });
  vi.stubGlobal('document', { documentElement: {} });
  i18n = await import('./i18n');
});

describe('lingua', () => {
  it('sceglie la prima lingua preferita tra italiano e inglese, altrimenti l’inglese', () => {
    expect(i18n.linguaDispositivo(['it-CH', 'en-US'])).toBe('it');
    expect(i18n.linguaDispositivo(['de-CH', 'it', 'en'])).toBe('it');
    expect(i18n.linguaDispositivo(['en-GB', 'it'])).toBe('en');
    expect(i18n.linguaDispositivo(['de-CH', 'fr'])).toBe('en');
  });

  it('traduce gli esiti composti che arrivano dal server', () => {
    expect(i18n.ts('Per il preventivo mancano: origine, peso lordo, dimensioni o volume. Letto anche: rfq.pdf')).toBe('Missing for the quote: origin, gross weight, dimensions or volume. Also read: rfq.pdf');
    expect(i18n.ts('Offerta OFF-2026-0042 pronta da controllare (di prova: noli simulati). Letta senza AI: manca la chiave API')).toBe('Offer OFF-2026-0042 ready to check (test: simulated rates). Read without AI: the API key is missing');
    expect(i18n.ts('Pratica aperta in bozza. Preventivo non riuscito: Tasso di cambio mancante USD→CHF')).toBe('Draft file opened. Quote failed: Exchange rate missing USD→CHF');
    expect(i18n.ts('Nolo: 1200.00 CHF contro 1000.00 preventivati (+20%)')).toBe('Freight: 1200.00 CHF against 1000.00 quoted (+20%)');
    expect(i18n.ts('Completa prima lo step 8 (Cross-check titoli)')).toBe('Complete step 8 first (Transport document cross-check)');
    expect(i18n.ts('Allega Bozza B/L o Bozza AWB o CMR')).toBe('Attach Draft B/L or Draft AWB or CMR');
  });

  it('lascia com’è ciò che non conosce', () => expect(i18n.ts('Rossi, Bianchi & C.')).toBe('Rossi, Bianchi & C.'));

  it('ha una traduzione per ogni testo fisso del flusso di lavoro', () => {
    const uguali = ['Booking', 'Express', 'Win rate', 'Profit & Loss', 'CMR', 'Packing list', 'On-time delivery', 'Incoterm'];
    const testi = [...STEPS.flatMap((s) => [s.title, s.description]), ...LEVELS.flatMap((l) => [l.area, l.name, l.output]), ...Object.values(DOC_LABELS), ...Object.values(CATEGORY_LABELS), ...Object.values(MODE_LABELS), ...EVENTI_CW.flatMap((e) => [e.label, e.descrizione])];
    expect(testi.filter((x) => i18n.ts(x) === x && !uguali.includes(x))).toEqual([]);
  });
});
