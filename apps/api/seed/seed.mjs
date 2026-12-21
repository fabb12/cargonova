// Popola il database locale con pratiche dimostrative passando dalle API (fa anche da test end-to-end).
// Uso: npm run dev (in un altro terminale) e poi: node apps/api/seed/seed.mjs [http://127.0.0.1:8787]
const BASE = (process.argv[2] ?? 'http://127.0.0.1:8787') + '/api';
const H = { 'content-type': 'application/json', ...(process.env.APP_TOKEN ? { authorization: `Bearer ${process.env.APP_TOKEN}` } : {}) };

async function api(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}
async function upload(id, tipo, name, text) {
  const fd = new FormData();
  fd.set('tipo', tipo);
  fd.set('file', new File([text], name, { type: 'text/plain' }));
  const res = await fetch(`${BASE}/pratiche/${id}/documenti`, { method: 'POST', body: fd, headers: process.env.APP_TOKEN ? { authorization: `Bearer ${process.env.APP_TOKEN}` } : {} });
  if (!res.ok) throw new Error(`upload ${tipo} ${res.status}`);
}

const RFQS = [
  {
    text: `Buongiorno,
richiediamo quotazione per spedizione aerea da Milano a Shanghai, resa EXW.
Merce: componenti meccanici, 2 pallet 120x80x110 cm, peso lordo totale 640 kg.
Merce pronta il 12/01/2027. Serve anche assicurazione.
Cordiali saluti
Marco Rossi
Meccanica Lombarda Srl
marco.rossi@meccanicalombarda.it`,
    upTo: 0,
  },
  {
    text: `Salve, ci servirebbe un prezzo per spedizione via mare LCL da Genova a Dubai, FCA.
6 casse 110x90x95 cm, peso lordo totale 2.150 kg, valore merce 38000 EUR.
Merce pronta il 20/01/2027.
Distinti saluti
Giulia Ferri
Vini del Monferrato SpA
logistica@vinimonferrato.it`,
    upTo: 3,
  },
  {
    text: `Hello, please quote air freight from Shenzhen to Zurich, EXW.
1 pallet 120x100x150 cm, total gross weight 310 kg. Lithium batteries UN3481 class 9.
Ready date 08/01/2027.
Best regards
Chen Wei
Shenzhen Power Tech Ltd
chen.wei@szpowertech.cn`,
    upTo: 6,
  },
  {
    text: `Buongiorno, chiediamo offerta camion groupage da Torino a Lione, DAP.
4 bancali 120x80x140 cm, peso lordo totale 1.800 kg, merce sovrapponibile.
Merce pronta il 05/01/2027.
Saluti
Paolo Conti
Tessitura Conti Srl
paolo@tessituraconti.it`,
    upTo: 9,
  },
  {
    text: `Buongiorno, quotazione per spedizione aerea da Bologna a New York, resa DDP.
3 colli 60x40x50 cm, peso lordo totale 85 kg, valore 12500 EUR.
Merce pronta il 22/12/2026.
Cordiali saluti
Sara Gallo
Ceramiche Emiliane Srl
s.gallo@ceramicheemiliane.it`,
    upTo: 12,
  },
];

const LEGACY_QUOTE = `EXW Dongguan TO ZRH\n\n1PLT/124KG/0.11CBM, CW: 156KG\n\nAF (FC & SC included) USD/KG\n\nTG\n\nPVG – BKK – ZRH\n\nDAILY\n\n3-6DAYS\n\n3.69\n\nEXW LOCAL CHARGES\n\nTERMINAL\n\nUSD 0.09/KG\n\nDOC & CUS & HANDING\n\nUSD 109.00/AWB\n\nTRUCKING TO AIRPORT\n\nUSD 82.00 & TAKE 2-3 DAYS`;

const GENERIC = {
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

const settings = await api('GET', '/settings');
for (const r of RFQS) {
  const parsed = await api('POST', '/rfq/parse', { text: r.text });
  const { id } = await api('POST', '/pratiche', { rfq: parsed.data, rfqText: r.text, origine: 'email' });
  const done = async (n) => api('POST', `/pratiche/${id}/steps/${n}/complete`);
  console.log(`• ${parsed.data.customer.company} (${parsed.provider}) → ${id}`);
  if (r.upTo >= 1) await done(1);
  if (r.upTo >= 2) {
    const toZrh = parsed.data.mode === 'air' && parsed.data.destination.unlocode === 'CHZRH';
    const lines = toZrh
      ? (await api('POST', '/quote/carrier-parse', { text: LEGACY_QUOTE, grossKg: parsed.data.cargo.totalGrossKg, cbm: parsed.data.cargo.totalCbm })).lines
      : GENERIC[parsed.data.mode];
    const q = { lines };
    await done(2);
    await api('POST', `/pratiche/${id}/preventivo`, {
      mode: parsed.data.mode === 'unknown' ? 'air' : parsed.data.mode,
      grossKg: parsed.data.cargo.totalGrossKg ?? 0,
      cbm: parsed.data.cargo.totalCbm ?? 0,
      quoteCurrency: settings.pricing.quoteCurrency,
      fx: settings.pricing.fx,
      marginPct: settings.pricing.marginPct,
      lines: q.lines,
    });
    if (!parsed.data.incoterm) await api('PATCH', `/pratiche/${id}`, { incoterm: 'EXW' });
    await upload(id, 'offerta', 'offerta.txt', 'Offerta inviata');
    await done(3);
  }
  if (r.upTo >= 4) {
    await upload(id, 'conferma_ordine', 'conferma-ordine.txt', 'Confermiamo');
    await api('POST', `/pratiche/${id}/numero-file`);
    await done(4);
    await api('PATCH', `/pratiche/${id}`, { vettore: 'Thai Airways Cargo', bookingRef: 'BK' + Math.floor(Math.random() * 9e5 + 1e5), etd: '2027-01-14', eta: '2027-01-18' });
    await upload(id, 'booking_confirmation', 'booking.txt', 'Booking confermato');
    await done(5);
    await upload(id, 'pickup_order', 'pickup.txt', 'Ritiro');
    await done(6);
  }
  if (r.upTo >= 7) {
    await upload(id, 'commercial_invoice', 'fattura.txt', 'Fattura');
    await upload(id, 'packing_list', 'packing.txt', 'PL');
    await done(7);
    await upload(id, 'awb_draft', 'awb.txt', 'AWB');
    await done(8);
    await upload(id, 'dae', 'dae.txt', 'DAE');
    await done(9);
  }
  if (r.upTo >= 10) {
    await upload(id, 'pre_alert', 'prealert.txt', 'Pre-Alert');
    await done(10);
    await api('PATCH', `/pratiche/${id}`, { atd: '2026-12-18', ata: '2026-12-20' });
    await done(11);
    await upload(id, 'pod', 'pod.txt', 'POD');
    await done(12);
  }
}

// Una quotazione agente arrivata in inbox, come nella v1
await api('POST', '/inbox', { mittente: 'rates@dongguan-forwarding.cn', oggetto: 'RE: rate request Dongguan - ZRH', corpo: LEGACY_QUOTE });
await api('POST', '/inbox', { mittente: 'acquisti@ottica-veneta.it', oggetto: 'Richiesta quotazione Verona → Hamburg', corpo: 'Buongiorno, ci servirebbe una quotazione camion da Verona a Amburgo, 3 bancali 120x80x120 cm, peso lordo totale 950 kg, resa DAP. Merce pronta il 15/01/2027.\nCordiali saluti\nLuca Bianchi\nOttica Veneta Srl\nacquisti@ottica-veneta.it' });

const dash = await api('GET', '/dashboard');
console.log('\nPiramide:', dash.livelli.map((l) => `L${l.n}=${l.pratiche}`).join(' '), '| KPI', dash.kpi);
