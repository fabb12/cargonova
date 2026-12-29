/** Confronto a regole tra fattura, packing list e titolo di trasporto: usato quando non c'è un LLM attivo. */
import type { CrossCheck, TradeDocument } from './schemas';

const CAMPI: { k: keyof TradeDocument; label: string; severity: 'bloccante' | 'da_verificare' }[] = [
  { k: 'packagesCount', label: 'Numero colli', severity: 'bloccante' },
  { k: 'grossKg', label: 'Peso lordo', severity: 'da_verificare' },
  { k: 'cbm', label: 'Volume', severity: 'da_verificare' },
  { k: 'shipper', label: 'Mittente', severity: 'da_verificare' },
  { k: 'consignee', label: 'Destinatario', severity: 'da_verificare' },
  { k: 'incoterm', label: 'Incoterm', severity: 'da_verificare' },
];
const norm = (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : String(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));

export function confrontaDocumenti(docs: { name: string; data: unknown }[]): CrossCheck {
  const discrepancies: CrossCheck['discrepancies'] = [];
  for (const c of CAMPI) {
    const values = docs
      .map((d) => ({ document: d.name, raw: (d.data as Partial<TradeDocument> | null)?.[c.k] }))
      .filter((x) => x.raw !== null && x.raw !== undefined && x.raw !== '');
    if (new Set(values.map((x) => norm(x.raw))).size < 2) continue;
    discrepancies.push({ field: c.label, values: values.map((x) => ({ document: x.document, value: String(x.raw) })), severity: c.severity, suggestion: values.map((x) => `${x.document}: ${x.raw}`).join('; ') });
  }
  return {
    consistent: !discrepancies.length,
    discrepancies,
    summary: discrepancies.length ? `Da verificare: ${discrepancies.map((d) => d.field.toLowerCase()).join(', ')}` : 'Colli, peso, volume, parti e resa coincidono',
  };
}
