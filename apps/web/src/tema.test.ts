import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ascoltaTema, avviaTema, cambiaTema, sceltaTema, temaAttivo } from './tema';

const memoria = new Map<string, string>();
const media = { matches: false, addEventListener: (_: string, f: () => void) => (cambiaDispositivo = f) };
let cambiaDispositivo = () => {};
const radice = { dataset: {} as Record<string, string> };

beforeEach(() => {
  memoria.clear();
  media.matches = false;
  vi.stubGlobal('localStorage', { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => memoria.set(k, v), removeItem: (k: string) => memoria.delete(k) });
  vi.stubGlobal('window', { matchMedia: () => media, addEventListener: () => {} });
  vi.stubGlobal('document', { documentElement: radice, querySelector: () => null });
  avviaTema();
});

describe('tema', () => {
  it('segue il dispositivo finché non si sceglie', () => {
    expect(radice.dataset.tema).toBe('chiaro');
    media.matches = true;
    cambiaDispositivo();
    expect(sceltaTema()).toBe('auto');
    expect(radice.dataset.tema).toBe('scuro');
  });

  it('la scelta esplicita vince sul dispositivo e avvisa chi ascolta', () => {
    const f = vi.fn();
    const smetti = ascoltaTema(f);
    cambiaTema('scuro');
    expect([temaAttivo(), radice.dataset.tema, f.mock.calls.length]).toEqual(['scuro', 'scuro', 1]);
    smetti();
    cambiaTema('auto');
    expect([temaAttivo(), memoria.size, f.mock.calls.length]).toEqual(['chiaro', 0, 1]);
  });

  it('ignora un valore salvato non valido', () => {
    memoria.set('cn.tema', 'viola');
    expect(sceltaTema()).toBe('auto');
  });
});
