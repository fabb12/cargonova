/**
 * PDF dell'offerta su carta intestata. Modulo separato (@cargonova/core/pdf): lo carica solo il browser,
 * così il Worker resta leggero e non consuma CPU per impaginare.
 */
import { logoEffettivo } from './logo';
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFEmbeddedPage, type PDFPage } from 'pdf-lib';
import { DIREZIONE_LABELS } from './macro';
import { AVVISO_SIMULATA, dataIt, importo, numeroOfferta, type Azienda, type OffertaDati } from './offerta';
import { MODE_LABELS, type TransportMode } from './pricing';

const A4: [number, number] = [595.28, 841.89];
const MM = 72 / 25.4;
const X = 50;
const W = A4[0] - X * 2;
const INK = rgb(0.043, 0.145, 0.271);
const BLU = rgb(0.043, 0.416, 0.651);
const GRIGIO = rgb(0.34, 0.42, 0.5);
const RIGA = rgb(0.86, 0.9, 0.93);
const TENUE = rgb(0.95, 0.97, 0.985);

type Sfondo = { kind: 'pdf'; p: PDFEmbeddedPage } | { kind: 'img'; p: PDFImage };

function dataUrl(s: string) {
  const m = s.match(/^data:([^;,]+);base64,(.+)$/s);
  if (!m) throw new Error('Formato immagine non valido');
  return { mime: m[1], bytes: Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)) };
}

const immagine = (doc: PDFDocument, d: { mime: string; bytes: Uint8Array }) => (d.mime === 'image/png' ? doc.embedPng(d.bytes) : doc.embedJpg(d.bytes));

/** I font standard del PDF coprono l'alfabeto latino occidentale: gli altri segni vengono semplificati. */
function pulisci(font: PDFFont, s: string) {
  const ok = new Set(font.getCharacterSet());
  let out = '';
  for (const ch of s.normalize('NFC').replace(/[→⟶]/g, '-').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\t/g, ' ')) {
    if (ok.has(ch.codePointAt(0)!)) out += ch;
    else {
      const base = ch.normalize('NFD').replace(/\p{M}/gu, '');
      out += [...base].every((b) => ok.has(b.codePointAt(0)!)) ? base : '?';
    }
  }
  return out;
}

export async function offertaPdf(o: OffertaDati, carta: Pick<Azienda, 'logo' | 'sfondo' | 'margineAltoMm' | 'margineBassoMm'>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Offerta ${numeroOfferta(o)}`);
  if (o.azienda.nome) doc.setAuthor(o.azienda.nome);
  doc.setLanguage('it');
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let sfondo: Sfondo | undefined;
  if (carta.sfondo) {
    const d = dataUrl(carta.sfondo);
    if (d.mime === 'application/pdf') sfondo = { kind: 'pdf', p: (await doc.embedPdf(d.bytes, [0]))[0] };
    else sfondo = { kind: 'img', p: await immagine(doc, d) };
  }
  const urlLogo = sfondo ? null : logoEffettivo(carta.logo);
  const logo = urlLogo ? await immagine(doc, dataUrl(urlLogo)) : undefined;

  const fondo = sfondo ? carta.margineBassoMm * MM : 62;
  let page!: PDFPage;
  let y = 0;

  const testo = (s: string, x: number, yy: number, size = 9.5, f = reg, color = INK) => page.drawText(pulisci(f, s), { x, y: yy, size, font: f, color });
  const destra = (s: string, xr: number, yy: number, size = 9.5, f = reg, color = INK) => testo(s, xr - f.widthOfTextAtSize(pulisci(f, s), size), yy, size, f, color);
  const linea = (yy: number, color = RIGA, t = 0.8) => page.drawLine({ start: { x: X, y: yy }, end: { x: X + W, y: yy }, thickness: t, color });

  function avvolgi(s: string, max: number, size: number, f = reg): string[] {
    const out: string[] = [];
    for (const par of s.split(/\r?\n/)) {
      let cur = '';
      for (let w of pulisci(f, par).split(' ')) {
        // Parole più larghe della colonna (es. URL): si spezzano
        while (f.widthOfTextAtSize(w, size) > max) {
          let n = w.length;
          while (n > 1 && f.widthOfTextAtSize(w.slice(0, n), size) > max) n--;
          if (cur) out.push(cur);
          out.push(w.slice(0, n));
          w = w.slice(n);
          cur = '';
        }
        const t = cur ? `${cur} ${w}` : w;
        if (f.widthOfTextAtSize(t, size) > max) {
          out.push(cur);
          cur = w;
        } else cur = t;
      }
      out.push(cur);
    }
    return out;
  }

  function nuovaPagina() {
    page = doc.addPage(A4);
    if (sfondo) {
      const box = { x: 0, y: 0, width: A4[0], height: A4[1] };
      if (sfondo.kind === 'pdf') page.drawPage(sfondo.p, box);
      else page.drawImage(sfondo.p, box);
      y = A4[1] - carta.margineAltoMm * MM;
      return;
    }
    const top = A4[1] - 42;
    let basso = top - 46;
    if (logo) {
      // Sale nel margine alto: così è leggibile senza togliere spazio al testo
      const k = Math.min(170 / logo.width, 54 / logo.height);
      page.drawImage(logo, { x: X, y: top + 10 - logo.height * k, width: logo.width * k, height: logo.height * k });
    } else if (o.azienda.nome) avvolgi(o.azienda.nome, 250, 17, bold).slice(0, 2).forEach((r, i) => testo(r, X, top - 16 - i * 20, 17, bold, BLU));
    const a = o.azienda;
    const righe = [logo ? a.nome : '', a.indirizzo, a.localita, a.piva ? `P. IVA / UID ${a.piva}` : '', [a.telefono, a.email].filter(Boolean).join('  |  '), a.web].filter(Boolean);
    righe.forEach((r, i) => destra(r, X + W, top - 8 - i * 11, 8.5, i === 0 && logo ? bold : reg, i === 0 && logo ? INK : GRIGIO));
    basso = Math.min(basso, top - 8 - righe.length * 11);
    linea(basso - 4, BLU, 1.6);
    y = basso - 32;
  }
  const spazio = (h: number) => {
    if (y - h < fondo) nuovaPagina();
  };

  nuovaPagina();

  // Titolo e cliente
  testo('OFFERTA', X, y, 20, bold);
  testo(`N. ${numeroOfferta(o)}`, X, y - 16, 10.5, bold, BLU);
  testo(`Data: ${dataIt(o.data)}`, X, y - 30, 9.5, reg, GRIGIO);
  testo(`Valida fino al: ${dataIt(o.validaFino)}`, X, y - 43, 9.5, reg, GRIGIO);
  const xc = X + 270;
  testo('Spettabile', xc, y + 4, 8.5, reg, GRIGIO);
  let yc = y - 10;
  for (const r of avvolgi(o.cliente.azienda ?? o.cliente.nome ?? 'Cliente', W - 270, 11, bold)) {
    testo(r, xc, yc, 11, bold);
    yc -= 13;
  }
  if (o.cliente.azienda && o.cliente.nome) {
    testo(`Alla c.a. di ${o.cliente.nome}`, xc, yc, 9.5);
    yc -= 12;
  }
  if (o.cliente.email) {
    testo(o.cliente.email, xc, yc, 9.5, reg, GRIGIO);
    yc -= 12;
  }
  y = Math.min(y - 43, yc) - 24;

  const titolo = (s: string) => {
    spazio(44);
    testo(s, X, y, 11, bold, BLU);
    y -= 7;
    linea(y);
    y -= 15;
  };

  // Spedizione
  titolo('Spedizione');
  const n = (v: number, d = 2) => new Intl.NumberFormat('it-CH', { maximumFractionDigits: d }).format(v);
  const dati: [string, string][] = [
    ['Modalità', [MODE_LABELS[o.modalita as TransportMode] ?? o.modalita, o.direzione ? DIREZIONE_LABELS[o.direzione] : ''].filter(Boolean).join(' - ')],
    ['Tratta', `${o.origine} - ${o.destinazione}`],
    ...(o.incoterm ? [['Resa (Incoterm)', o.incoterm] as [string, string]] : []),
    ...(o.transitTime ? [['Transit time', o.transitTime] as [string, string]] : []),
    ...(o.merce ? [['Merce', o.merce] as [string, string]] : []),
    ...(o.colli ? [['Colli', o.colli] as [string, string]] : []),
    ['Peso e volume', [o.pesoKg ? `${n(o.pesoKg)} kg lordi` : '', o.cbm ? `${n(o.cbm, 3)} m³` : '', o.tassabileKg ? `${n(o.tassabileKg)} kg tassabili` : ''].filter(Boolean).join('  |  ') || 'da definire'],
    ...(o.adr ? [['Merce pericolosa', 'Sì'] as [string, string]] : []),
  ];
  for (const [k, v] of dati) {
    const rr = avvolgi(v, W - 120, 9.5);
    spazio(rr.length * 12 + 4);
    testo(k, X, y, 9.5, reg, GRIGIO);
    for (const r of rr) {
      testo(r, X + 120, y, 9.5, k === 'Transit time' || k === 'Tratta' ? bold : reg);
      y -= 12;
    }
    y -= 3;
  }
  y -= 12;

  // Voci
  titolo('Offerta economica');
  for (const v of o.voci) {
    const d = v.descrizione ? avvolgi(v.descrizione, W - 170, 8.5) : [];
    spazio(20 + d.length * 11);
    testo(v.codice, X + 4, y, 10, bold, BLU);
    testo(v.label, X + 26, y, 10, bold);
    destra(importo(v.importo, o.valuta), X + W - 6, y, 10);
    y -= 12;
    for (const r of d) {
      testo(r, X + 26, y, 8.5, reg, GRIGIO);
      y -= 11;
    }
    linea(y + 2);
    y -= 13;
  }
  spazio(40);
  page.drawRectangle({ x: X, y: y - 13, width: W, height: 27, color: TENUE });
  testo('Totale offerta', X + 8, y - 4, 11, bold);
  destra(importo(o.totale, o.valuta), X + W - 6, y - 5, 13, bold, BLU);
  y -= 40;

  // Comando «Accetta offerta»
  if (o.linkAccettazione) {
    spazio(66);
    const w = 190;
    const h = 32;
    const bx = X;
    const by = y - h + 8;
    page.drawRectangle({ x: bx, y: by, width: w, height: h, color: BLU });
    const t = 'ACCETTA OFFERTA';
    testo(t, bx + (w - bold.widthOfTextAtSize(t, 12)) / 2, by + 11, 12, bold, rgb(1, 1, 1));
    const link = doc.context.register(
      doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [bx, by, bx + w, by + h], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(o.linkAccettazione) } }),
    );
    page.node.set(PDFName.of('Annots'), doc.context.obj([link]));
    testo('Un clic apre la pagina di conferma,', bx + w + 14, by + 19, 8.5, reg, GRIGIO);
    testo('dove indicare i contatti per ritiro e consegna.', bx + w + 14, by + 8, 8.5, reg, GRIGIO);
    y = by - 26;
  }

  const paragrafo = (s: string, size = 9) => {
    for (const r of avvolgi(s, W, size)) {
      spazio(size + 3);
      const intestazione = /^(Documenti|Contatti) necessari:?$/.test(r);
      if (r) testo(r, X, y, size, intestazione ? bold : reg);
      y -= r ? size + 3.5 : 6;
    }
  };
  if (o.note.trim()) {
    titolo('Note: documenti e contatti necessari');
    paragrafo(o.note.trim());
    y -= 12;
  }
  if (o.condizioni.trim()) {
    titolo('Condizioni');
    paragrafo(o.condizioni.trim(), 8.5);
  }

  // Piede e numeri di pagina
  const pagine = doc.getPages();
  pagine.forEach((p, i) => {
    page = p;
    if (o.simulata) {
      page.drawRectangle({ x: 0, y: A4[1] - 20, width: A4[0], height: 20, color: rgb(0.73, 0.11, 0.11) });
      testo(AVVISO_SIMULATA, (A4[0] - bold.widthOfTextAtSize(AVVISO_SIMULATA, 9)) / 2, A4[1] - 13.5, 9, bold, rgb(1, 1, 1));
    }
    if (!sfondo) {
      linea(46);
      if (o.azienda.piede) avvolgi(o.azienda.piede, W - 90, 7.5).slice(0, 2).forEach((r, j) => testo(r, X, 35 - j * 9, 7.5, reg, GRIGIO));
      destra(`Pagina ${i + 1} di ${pagine.length}`, X + W, 35, 7.5, reg, GRIGIO);
    } else if (pagine.length > 1) destra(`Pagina ${i + 1} di ${pagine.length}`, X + W, fondo - 10, 7.5, reg, GRIGIO);
  });
  return doc.save();
}
