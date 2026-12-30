/** Divisione macro delle pratiche (mare / aereo / terra / treno) e direzione (import / export). */
import type { TransportMode } from './pricing';

export type Macro = 'mare' | 'aereo' | 'terra' | 'treno';
export type Direzione = 'import' | 'export';

export const MACROS: { id: Macro; label: string; modes: TransportMode[] }[] = [
  { id: 'mare', label: 'Mare', modes: ['sea_lcl', 'sea_fcl'] },
  { id: 'aereo', label: 'Aereo', modes: ['air', 'express'] },
  { id: 'terra', label: 'Terra', modes: ['road'] },
  { id: 'treno', label: 'Treno', modes: ['rail'] },
];

export const DIREZIONE_LABELS: Record<Direzione, string> = { import: 'Import', export: 'Export' };

export function macroOf(mode?: string | null): Macro | null {
  return MACROS.find((m) => (m.modes as string[]).includes(mode ?? ''))?.id ?? null;
}

export function modesOf(macro?: string | null): TransportMode[] {
  return MACROS.find((m) => m.id === macro)?.modes ?? [];
}

/** Paesi "di casa" usati quando né origine né destinazione sono nel paese dell'azienda. */
const AREA_CASA = ['IT', 'CH'];

/**
 * Import o export rispetto al paese dell'azienda (default CH). Se il paese dell'azienda non è
 * coinvolto si guarda l'area IT/CH; se resta ambiguo (es. traffico estero su estero) → null.
 */
export function direzioneDi(origine?: string | null, destinazione?: string | null, paese = 'CH'): Direzione | null {
  const o = origine?.toUpperCase();
  const d = destinazione?.toUpperCase();
  if (o && o === d) return null;
  if (d === paese) return 'import';
  if (o === paese) return 'export';
  const casaO = AREA_CASA.includes(o ?? '');
  const casaD = AREA_CASA.includes(d ?? '');
  if (casaD && !casaO) return 'import';
  if (casaO && !casaD) return 'export';
  return null;
}
