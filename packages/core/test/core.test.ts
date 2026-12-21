import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ZRH,
  buildAirExwZrhLines,
  chargeableWeight,
  complete,
  currentLevel,
  demoExtractCarrierQuote,
  demoExtractRfq,
  extractRfq,
  gridCost,
  GRID_ZRH_TICINO,
  priceQuote,
  stepBlockers,
} from '../src';

const LEGACY_EMAIL = `EXW Dongguan TO ZRH

1PLT/124KG/0.11CBM, CW: 156KG

AF (FC & SC included) USD/KG

AIRLINE

ROUTE

SCHEDULE

TRANSIT TIME

+100KG

TG

PVG – BKK – ZRH

DAILY

3-6DAYS

3.69

EXW LOCAL CHARGES

TERMINAL

USD 0.09/KG

DOC & CUS & HANDING

USD 109.00/AWB

TRUCKING TO AIRPORT

USD 82.00 & TAKE 2-3 DAYS`;

describe('motore preventivi (parità con v1)', () => {
  it('griglia camion ZRH-Ticino come calcola_costo_trasporto', () => {
    expect(gridCost(GRID_ZRH_TICINO, 250)).toBe(98);
    expect(gridCost(GRID_ZRH_TICINO, 10)).toBe(32); // minimo
    expect(gridCost(GRID_ZRH_TICINO, 5000)).toBe(672); // oltre l'ultimo scaglione
  });

  it('totale aereo EXW → ZRH identico alla v1 (TEST_MODE: 250 kg, 3.69 USD/kg)', () => {
    const kg = chargeableWeight('air', 250, 0.11);
    const lines = buildAirExwZrhLines({ ratePerKg: 3.69, currency: 'USD', terminalPerKg: 0.09, docHandlingFlat: 109, truckingFlat: 82 }, kg, DEFAULT_ZRH);
    const r = priceQuote({ mode: 'air', grossKg: 250, cbm: 0.11, quoteCurrency: 'CHF', fx: { USD: 0.86 }, marginPct: 10, lines });
    expect(r.byCategory.freight).toBeCloseTo(793.35, 2);
    expect(r.sellTotal).toBeCloseTo(1267.6, 1);
  });

  it('peso tassabile per modalità', () => {
    expect(chargeableWeight('air', 100, 1)).toBe(167);
    expect(chargeableWeight('sea_lcl', 500, 2)).toBe(2000);
    expect(chargeableWeight('road', 800, 2)).toBe(800);
  });

  it('percentuali, minimi e voci passanti', () => {
    const r = priceQuote({
      mode: 'sea_lcl', grossKg: 1000, cbm: 3, goodsValue: 20000, goodsCurrency: 'EUR', quoteCurrency: 'EUR', fx: {}, marginPct: 10,
      lines: [
        { code: 'OF', label: 'Nolo', category: 'freight', basis: 'per_cbm', rate: 50, currency: 'EUR', source: 'api' },
        { code: 'BAF', label: 'BAF', category: 'freight', basis: 'percent_of_freight', rate: 10, currency: 'EUR', source: 'listino' },
        { code: 'INS', label: 'Assicurazione', category: 'insurance', basis: 'percent_of_value', rate: 0.3, currency: 'EUR', minimum: 75, source: 'api' },
        { code: 'DUT', label: 'Dazi', category: 'customs', basis: 'flat', rate: 400, currency: 'EUR', source: 'api', marginable: false },
      ],
    });
    expect(r.byCategory.freight).toBe(165);
    expect(r.byCategory.insurance).toBe(75);
    expect(r.margin).toBe(24);
    expect(r.sellTotal).toBe(664);
  });
});

describe('workflow 15 step', () => {
  it('blocca se manca step precedente, documento o campo', () => {
    const b = stepBlockers(4, { completedSteps: [1, 2], documents: [], fields: {} });
    expect(b.map((x) => x.kind)).toEqual(['previous_step', 'document', 'field']);
  });
  it('step 8 accetta B/L oppure AWB', () => {
    expect(stepBlockers(8, { completedSteps: [7], documents: [{ tipo: 'awb_draft' }], fields: {} })).toEqual([]);
  });
  it('livello corrente', () => {
    expect(currentLevel([])).toBe(1);
    expect(currentLevel([1, 2, 3, 4])).toBe(2);
    expect(currentLevel(Array.from({ length: 15 }, (_, i) => i + 1))).toBe(6);
  });
});

describe('parser demo (regole v1)', () => {
  it('quotazione agente della v1', () => {
    const q = demoExtractCarrierQuote(LEGACY_EMAIL);
    expect(q.routing).toBe('PVG-BKK-ZRH');
    expect(q.chargeableKg).toBe(156);
    expect(q.charges.map((c) => [c.basis, c.rate])).toEqual([['per_kg', 3.69], ['per_kg', 0.09], ['flat', 109], ['flat', 82]]);
  });

  it('quotazione generica a righe (mare LCL)', () => {
    const q = demoExtractCarrierQuote('Ocean LCL La Spezia - Mumbai\nO/F USD 45/CBM\nTHC EUR 12/CBM\nB/L fee EUR 50/BL');
    expect(q.charges.map((c) => [c.category, c.basis, c.rate, c.currency])).toEqual([
      ['freight', 'per_cbm', 45, 'USD'],
      ['origin', 'per_cbm', 12, 'EUR'],
      ['origin', 'per_unit', 50, 'EUR'],
    ]);
  });

  it('RFQ cliente in italiano', () => {
    const r = demoExtractRfq(`Buongiorno,
richiediamo quotazione per spedizione aerea da Milano a Shanghai, resa EXW.
Merce: componenti meccanici, 2 pallet 120x80x110 cm, peso lordo totale 640 kg.
Merce pronta il 12/01/2027. Serve anche assicurazione.
Cordiali saluti
Marco Rossi
Meccanica Lombarda Srl
marco.rossi@meccanicalombarda.it`);
    expect(r.mode).toBe('air');
    expect(r.origin.unlocode).toBe('ITMIL');
    expect(r.destination.unlocode).toBe('CNSHA');
    expect(r.cargo.totalGrossKg).toBe(640);
    expect(r.cargo.totalCbm).toBeCloseTo(2.112, 3);
    expect(r.readyDate).toBe('2027-01-12');
    expect(r.customer.email).toBe('marco.rossi@meccanicalombarda.it');
    expect(r.missingFields).toEqual([]);
  });
});

describe('adattatori provider (fetch simulato)', () => {
  const capture = (response: unknown) => {
    const calls: { url: string; body: any; headers: any }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string), headers: init.headers });
      return new Response(JSON.stringify(response), { status: 200 });
    }) as unknown as typeof fetch;
    return { calls, f };
  };
  const rfq = demoExtractRfq('spedizione aerea da Milano a Zurigo 100 kg 1 cbm EXW il 01/02/2027');

  it('Anthropic: tool forzato e PDF come document', async () => {
    const { calls, f } = capture({ content: [{ type: 'tool_use', input: rfq }], usage: { input_tokens: 10, output_tokens: 5 } });
    const r = await extractRfq({ provider: 'anthropic', model: 'claude-haiku-5-5', apiKey: 'k', fetch: f }, 'x', [{ type: 'file', mediaType: 'application/pdf', data: 'AAA' }]);
    expect(r.data.origin.city).toBe('Milano');
    expect(calls[0].body.tool_choice).toEqual({ type: 'tool', name: 'rfq' });
    expect(calls[0].body.messages[0].content[1].type).toBe('document');
  });

  it('Anthropic: se il modello rifiuta lo strumento forzato, riprova in automatico', async () => {
    const calls: any[] = [];
    const f = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      calls.push(body);
      if (body.tool_choice.type === 'tool')
        return new Response(JSON.stringify({ type: 'error', error: { message: 'tool_choice: type "tool" and "any" are not supported for this model.' } }), { status: 400 });
      return new Response(JSON.stringify({ content: [{ type: 'tool_use', input: rfq }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await extractRfq({ provider: 'anthropic', model: 'modello-con-ragionamento', apiKey: 'k', fetch: f }, 'x');
    expect(r.data.cargo.totalGrossKg).toBe(100);
    expect(calls.map((c) => c.tool_choice.type)).toEqual(['tool', 'auto']);
  });

  it('OpenAI: json_schema e messaggio developer', async () => {
    const { calls, f } = capture({ choices: [{ message: { content: JSON.stringify(rfq) } }] });
    await extractRfq({ provider: 'openai', model: 'gpt-6.2-sol', apiKey: 'k', fetch: f }, 'x');
    expect(calls[0].url).toBe('https://api.openai.com/v1/chat/completions');
    expect(calls[0].body.response_format.type).toBe('json_schema');
    expect(calls[0].body.messages[0].role).toBe('developer');
  });

  it('Gemini: responseJsonSchema', async () => {
    const { calls, f } = capture({ candidates: [{ content: { parts: [{ text: JSON.stringify(rfq) }] } }] });
    await extractRfq({ provider: 'gemini', model: 'gemini-3.8-flash', apiKey: 'k', fetch: f }, 'x');
    expect(calls[0].url).toContain('gemini-3.8-flash:generateContent');
    expect(calls[0].body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('Locale: endpoint OpenAI-compatibile senza chiave, JSON anche dentro ```', async () => {
    const { calls, f } = capture({ choices: [{ message: { content: '```json\n' + JSON.stringify(rfq) + '\n```' } }] });
    const r = await extractRfq({ provider: 'local', model: 'qwen3:14b', baseUrl: 'http://localhost:11434/v1', fetch: f }, 'x');
    expect(calls[0].url).toBe('http://localhost:11434/v1/chat/completions');
    expect(r.data.cargo.totalGrossKg).toBe(100);
  });

  it('chiave mancante → errore chiaro', async () => {
    await expect(complete({ provider: 'openai', model: 'x' }, { system: '', user: [] })).rejects.toThrow('Chiave API mancante');
  });
});
