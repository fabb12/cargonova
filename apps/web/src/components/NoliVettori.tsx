import { t, ts } from '../i18n';
import { costoNolo, type OffertaNolo, type QuoteInput } from '@cargonova/core';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { SimulatoTag, fmtDate, money, useToast } from './ui';

/** Confronto dei noli dei vettori per la tratta: la scelta compila le voci del preventivo. */
export function NoliVettori({ input, tratta, scelto, onScegli }: { input: Omit<QuoteInput, 'lines' | 'marginPct'>; tratta?: { origine?: string | null; destinazione?: string | null }; scelto?: string; onScegli: (o: OffertaNolo) => void }) {
  const toast = useToast();
  const [esito, setEsito] = useState<{ offerte: OffertaNolo[]; simulati: boolean; errori: string[] }>();
  const [busy, setBusy] = useState(false);
  // Cambiando modalità, peso o volume le proposte non valgono più
  useEffect(() => setEsito(undefined), [input.mode, input.grossKg, input.cbm]);

  async function cerca() {
    setBusy(true);
    try {
      setEsito(await api.noli({ mode: input.mode, grossKg: input.grossKg, cbm: input.cbm, ...tratta }));
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const righe = (esito?.offerte ?? []).map((o) => ({ o, costo: costoNolo(o, input) })).sort((a, b) => (a.costo ?? Infinity) - (b.costo ?? Infinity));
  return (
    <section className="panel p-4" aria-labelledby="noli">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="noli" className="flex items-center gap-2 text-[15px] font-bold">
            {t('Noli dei vettori')} {esito?.simulati && <SimulatoTag />}
          </h2>
          <p className="text-[12px] text-muted">{esito?.simulati ? t('Le API dei vettori non sono ancora collegate: tariffe finte, solo per prova.') : t('Confronta le tariffe per tratta, peso e volume.')}</p>
        </div>
        <button className="btn-ghost" onClick={cerca} disabled={busy || !(input.grossKg || input.cbm)}>
          <Search size={15} aria-hidden /> {busy ? t('Cerco…') : t('Cerca noli')}
        </button>
      </div>
      {esito && (
        <>
          {esito.errori.map((e) => (
            <p key={e} className="mt-2 text-[13px] text-red-700">{e}</p>
          ))}
          {righe.length === 0 ? (
            <p className="mt-3 text-[13px] text-muted">{t('Nessun nolo disponibile. Incolla la quotazione di un agente o aggiungi le voci a mano.')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-rule border-t border-rule">
              {righe.map(({ o, costo }) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-44">
                    <div className="font-semibold">{ts(o.vettore)}</div>
                    <div className="text-[13px] text-muted">
                      {t('{0} · {1} giorni · valido fino al {2}', o.servizio, o.transitGiorni[0] === o.transitGiorni[1] ? o.transitGiorni[0] : o.transitGiorni.join('/'), fmtDate(o.validaFino))}
                    </div>
                  </div>
                  <div className="num text-[16px] font-semibold">{costo === null ? t('manca il cambio') : money(costo, input.quoteCurrency)}</div>
                  <button className={scelto === o.vettore ? 'btn-primary' : 'btn-ghost'} aria-pressed={scelto === o.vettore} onClick={() => onScegli(o)}>
                    {scelto === o.vettore ? t('Scelto') : t('Usa')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
