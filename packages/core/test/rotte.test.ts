import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTING, rottaConChiave, type ProviderId } from '../src';

const con = (...chiavi: ProviderId[]) => (p: ProviderId) => chiavi.includes(p);

describe('Scelta del modello secondo le chiavi configurate', () => {
  it('usa il provider scelto quando ha la chiave', () => {
    expect(rottaConChiave(DEFAULT_ROUTING.rfq_extraction, con('openai', 'anthropic'))).toEqual(DEFAULT_ROUTING.rfq_extraction);
  });
  it('passa a un altro provider con la chiave, a parità di livello', () => {
    expect(rottaConChiave(DEFAULT_ROUTING.rfq_extraction, con('openai'))).toEqual({ provider: 'openai', model: 'gpt-6-luna' });
    expect(rottaConChiave(DEFAULT_ROUTING.carrier_quote, con('gemini'))).toEqual({ provider: 'gemini', model: 'gemini-3.8-flash' });
  });
  it('un modello fuori catalogo passa a quello bilanciato', () => {
    expect(rottaConChiave({ provider: 'openai', model: 'altro' }, con('anthropic'))?.model).toBe('claude-sonnet-5-5');
  });
  it('senza chiavi non sceglie nulla', () => {
    expect(rottaConChiave(DEFAULT_ROUTING.rfq_extraction, con())).toBeUndefined();
  });
});
