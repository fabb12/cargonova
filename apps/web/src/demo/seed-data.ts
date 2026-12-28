import type { CostLine } from '@cargonova/core';

/** Richieste di esempio (aziende inventate) in fasi diverse del workflow. */
export const DEMO_RFQS: { text: string; upTo: number; carrier?: string; mode?: 'sea'; ageH?: number; volo?: string; awb?: string }[] = [
  {
    upTo: 0,
    ageH: 1,
    text: `Buongiorno,
richiediamo quotazione per spedizione aerea da Milano a Shanghai, resa EXW.
Merce: componenti meccanici, 2 pallet 120x80x110 cm, peso lordo totale 640 kg.
Merce pronta il 12/01/2027. Serve anche assicurazione.
Cordiali saluti
Marco Rossi
Meccanica Lombarda Srl
marco.rossi@meccanicalombarda.it`,
  },
  {
    upTo: 1,
    ageH: 3,
    text: `Buongiorno, chiediamo un prezzo per spedizione aerea da Bologna a Dubai, resa CPT.
4 casse 100x80x90 cm, peso lordo totale 520 kg.
Cordiali saluti
Anna Ricci
Macchine Packaging Emilia Srl
a.ricci@mpemilia.it`,
  },
  {
    upTo: 3,
    ageH: 26,
    mode: 'sea',
    text: `Salve, ci servirebbe un prezzo per spedizione via mare LCL da Genova a Dubai, FCA.
Merce: vino in bottiglia, 6 casse 110x90x95 cm, peso lordo totale 2.150 kg, valore merce 38000 EUR.
Merce pronta il 20/01/2027.
Distinti saluti
Giulia Ferri
Vini del Monferrato SpA
logistica@vinimonferrato.it`,
  },
  {
    upTo: 6,
    ageH: 50,
    carrier: 'Thai Airways Cargo',
    volo: 'TG970',
    awb: '217-12345675',
    text: `Hello, please quote air freight from Shenzhen to Zurich, EXW.
Goods: lithium battery packs, 1 pallet 120x100x150 cm, total gross weight 310 kg. UN3481 class 9.
Ready date 08/01/2027.
Best regards
Chen Wei
Shenzhen Power Tech Ltd
chen.wei@szpowertech.cn`,
  },
  {
    upTo: 9,
    ageH: 70,
    carrier: 'Transalpina Logistica',
    text: `Buongiorno, chiediamo offerta camion groupage da Torino a Lione, DAP.
Merce: tessuti, 4 bancali 120x80x140 cm, peso lordo totale 1.800 kg, merce sovrapponibile.
Merce pronta il 05/01/2027.
Saluti
Paolo Conti
Tessitura Conti Srl
paolo@tessituraconti.it`,
  },
  {
    upTo: 12,
    ageH: 120,
    carrier: 'Lufthansa Cargo',
    volo: 'LH400',
    awb: '020-76543213',
    text: `Buongiorno, quotazione per spedizione aerea da Bologna a New York, resa DDP.
Merce: piastrelle decorative, 3 colli 60x40x50 cm, peso lordo totale 85 kg, valore 12500 EUR.
Merce pronta il 22/12/2026.
Cordiali saluti
Sara Gallo
Ceramiche Emiliane Srl
s.gallo@ceramicheemiliane.it`,
  },
];

export const LEGACY_QUOTE = `EXW Dongguan TO ZRH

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

export const GENERIC_LINES: Record<string, CostLine[]> = {
  air: [
    { code: 'AF', label: 'Nolo aereo', category: 'freight', basis: 'per_kg', rate: 3.2, currency: 'EUR', minimum: 120, source: 'api' },
    { code: 'FSC', label: 'Fuel surcharge', category: 'freight', basis: 'per_kg', rate: 0.85, currency: 'EUR', source: 'api' },
    { code: 'ORI', label: 'Spese aeroporto origine', category: 'origin', basis: 'flat', rate: 65, currency: 'EUR', source: 'listino' },
    { code: 'DES', label: 'Spese agente a destino', category: 'destination', basis: 'flat', rate: 140, currency: 'USD', source: 'listino' },
    { code: 'INS', label: 'Assicurazione all-risk', category: 'insurance', basis: 'percent_of_value', rate: 0.35, currency: 'EUR', minimum: 40, source: 'api' },
  ],
  sea_lcl: [
    { code: 'OF', label: 'Nolo mare LCL', category: 'freight', basis: 'per_cbm', rate: 68, currency: 'USD', minimum: 150, source: 'api' },
    { code: 'BAF', label: 'BAF', category: 'freight', basis: 'percent_of_freight', rate: 12, currency: 'USD', source: 'listino' },
    { code: 'THC', label: 'THC porto origine', category: 'origin', basis: 'per_cbm', rate: 14, currency: 'EUR', source: 'listino' },
    { code: 'BL', label: 'Emissione B/L', category: 'origin', basis: 'flat', rate: 55, currency: 'EUR', source: 'listino' },
    { code: 'INS', label: 'Assicurazione all-risk', category: 'insurance', basis: 'percent_of_value', rate: 0.3, currency: 'EUR', minimum: 60, source: 'api' },
  ],
  road: [
    { code: 'RD', label: 'Groupage stradale', category: 'freight', basis: 'per_kg', rate: 0.19, currency: 'EUR', minimum: 180, source: 'listino' },
    { code: 'TOLL', label: 'Pedaggi e fuel', category: 'freight', basis: 'percent_of_freight', rate: 9, currency: 'EUR', source: 'listino' },
  ],
};
