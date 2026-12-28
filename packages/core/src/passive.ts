/** Controllo aggiuntivo sulle fatture passive (step 13): confronto con il preventivo, doppioni, mancanze. */
import { CATEGORY_LABELS, round, type CostCategory } from './pricing';

export interface VoceCheck {
  id: string;
  tipo: 'costo' | 'ricavo';
  fase: 'preventivo' | 'consuntivo';
  descrizione: string;
  categoria: string;
  importo: number;
  valuta: string;
  importoPratica: number;
  fornitore: string | null;
  numeroDocumento?: string | null;
  extra: boolean;
}

export interface EsitoFatture {
  severity: 'bloccante' | 'da_verificare' | 'informativa';
  message: string;
}

const norm = (s?: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const fmt = (n: number) => n.toFixed(2);

export function checkFatturePassive(
  voci: VoceCheck[],
  documenti: { tipo: string; nomeFile: string; estratto?: Record<string, any> | null }[] = [],
  opts: { tolleranzaPct?: number; valuta?: string } = {},
): EsitoFatture[] {
  const tol = opts.tolleranzaPct ?? 5;
  const ccy = opts.valuta ?? '';
  const out: EsitoFatture[] = [];
  const prev = voci.filter((v) => v.tipo === 'costo' && v.fase === 'preventivo');
  const cons = voci.filter((v) => v.tipo === 'costo' && v.fase === 'consuntivo');
  if (!cons.length) return [{ severity: 'bloccante', message: 'Nessuna fattura passiva registrata a consuntivo' }];

  // Doppioni: stesso fornitore e stesso numero sono leciti solo se le righe sono diverse (fattura con più voci)
  const visti = new Set<string>();
  for (const v of cons) {
    const chi = v.fornitore ?? 'fornitore non indicato';
    const chiave = [norm(v.fornitore), norm(v.numeroDocumento), v.importo, v.valuta, v.numeroDocumento ? norm(v.descrizione) : ''].join('|');
    if (visti.has(chiave))
      out.push(
        v.numeroDocumento
          ? { severity: 'bloccante', message: `Fattura ${v.numeroDocumento} di ${chi} registrata due volte (${v.descrizione})` }
          : { severity: 'da_verificare', message: `Possibile doppione: ${chi}, ${fmt(v.importo)} ${v.valuta}` },
      );
    visti.add(chiave);
  }
  const senzaNumero = cons.filter((v) => !v.numeroDocumento).length;
  if (senzaNumero) out.push({ severity: 'da_verificare', message: `${senzaNumero === 1 ? '1 costo' : `${senzaNumero} costi`} senza numero di fattura` });

  // Confronto per categoria; gli extra dichiarati non contano come scostamento
  const somma = (vs: VoceCheck[]) => {
    const m = new Map<string, number>();
    for (const v of vs) m.set(v.categoria, round((m.get(v.categoria) ?? 0) + v.importoPratica));
    return m;
  };
  const p = somma(prev);
  const c = somma(cons.filter((v) => !v.extra));
  for (const [cat, atteso] of p) {
    const nome = CATEGORY_LABELS[cat as CostCategory] ?? cat;
    const reale = c.get(cat);
    if (reale === undefined) {
      if (atteso > 0) out.push({ severity: 'da_verificare', message: `${nome}: preventivati ${fmt(atteso)} ${ccy}, nessuna fattura ricevuta` });
      continue;
    }
    const delta = atteso ? ((reale - atteso) / atteso) * 100 : 100;
    if (Math.abs(delta) > tol) out.push({ severity: 'da_verificare', message: `${nome}: ${fmt(reale)} ${ccy} contro ${fmt(atteso)} preventivati (${delta > 0 ? '+' : ''}${round(delta, 1)}%)` });
  }
  for (const [cat, reale] of c) if (!p.has(cat)) out.push({ severity: 'da_verificare', message: `${CATEGORY_LABELS[cat as CostCategory] ?? cat}: ${fmt(reale)} ${ccy} non previsti nel preventivo` });

  // Fatture caricate e lette dall'AI ma non registrate
  for (const d of documenti.filter((x) => x.tipo === 'fattura_passiva' && x.estratto)) {
    const num = norm(d.estratto!.number);
    const tot = d.estratto!.total as number | null | undefined;
    if (!num && tot == null) continue;
    const trovata = cons.filter((v) => (num ? norm(v.numeroDocumento) === num : v.importo === tot));
    if (!trovata.length) out.push({ severity: 'da_verificare', message: `Fattura ${d.estratto!.number ?? d.nomeFile} caricata ma non registrata a consuntivo` });
    else if (num && tot != null && Math.abs(trovata.reduce((a, v) => a + v.importo, 0) - tot) > 0.01)
      out.push({ severity: 'da_verificare', message: `Fattura ${d.estratto!.number}: totale letto ${fmt(tot)}, registrato ${fmt(trovata.reduce((a, v) => a + v.importo, 0))}` });
  }

  const totCosti = round(cons.reduce((a, v) => a + v.importoPratica, 0));
  const ricavi = (f: string) => round(voci.filter((v) => v.tipo === 'ricavo' && v.fase === f).reduce((a, v) => a + v.importoPratica, 0));
  const vendita = ricavi('consuntivo') || ricavi('preventivo');
  if (vendita && totCosti > vendita) out.push({ severity: 'da_verificare', message: `Pratica in perdita: costi ${fmt(totCosti)} ${ccy} contro vendita ${fmt(vendita)}` });
  if (cons.some((v) => v.extra) && !voci.some((v) => v.tipo === 'ricavo' && v.fase === 'consuntivo' && v.extra))
    out.push({ severity: 'informativa', message: 'Ci sono costi extra: valuta se riaddebitarli al cliente' });
  return out;
}
