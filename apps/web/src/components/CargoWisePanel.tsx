import { EVENTI_CW, isSimulato, prossimoEventoCw } from '@cargonova/core';
import { ArrowUpFromLine, Check, Download, FastForward, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, type PraticaFull } from '../api';
import { SimulatoTag, ask, fmtDate, useAsync, useToast } from './ui';

/** Cosa può arrivare adesso da CargoWise per questa pratica. */
export function prossimoDa(data: PraticaFull) {
  const fatti = data.steps.filter((s) => s.stato === 'completato').map((s) => s.step);
  const accettata = fatti.includes(3) || data.offerte.some((o) => o.stato === 'accettata');
  const chiusa = ['chiusa', 'persa'].includes(data.pratica.stato);
  return { accettata, evento: accettata && !chiusa ? prossimoEventoCw(data.eventi.filter((e) => e.direzione === 'in').map((e) => e.evento), fatti) : undefined };
}

export function CargoWisePanel({ data, onChanged }: { data: PraticaFull; onChanged: (d: PraticaFull) => void }) {
  const toast = useToast();
  const settings = useAsync(() => api.settings());
  const [busy, setBusy] = useState<string>();
  const id = data.pratica.id;
  const { accettata, evento } = prossimoDa(data);
  const attivo = settings.data?.connettori.cargowise === 'simulato';
  const simulata = data.eventi.some((e) => e.simulato);
  const daInviare = data.documenti.filter((d) => !d.cargowiseRef).length;
  const invii = data.eventi.filter((e) => e.direzione === 'out');
  const stepFatti = data.steps.filter((s) => s.stato === 'completato').map((s) => s.step);

  async function run(k: string, fn: () => Promise<{ messaggio: string; pratica: PraticaFull }>) {
    setBusy(k);
    try {
      const r = await fn();
      onChanged(r.pratica);
      toast(r.messaggio);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  /** Un evento per richiesta: se uno non riesce, quelli già arrivati restano. */
  const tutti = () =>
    run('tutti', async () => {
      let r = await api.cargowiseRicevi(id);
      while (prossimoDa(r.pratica).evento) {
        onChanged(r.pratica);
        r = await api.cargowiseRicevi(id);
      }
      return { ...r, messaggio: 'Iter simulato: restano i controlli dell’operatore' };
    });

  return (
    <div className="space-y-3">
      <section className="panel p-4" aria-label="Collegamento a CargoWise">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">CargoWise</h3>
          {(simulata || attivo) && <SimulatoTag />}
        </div>
        {data.pratica.cargowiseId ? (
          <p className="mt-1 text-[14px]">
            Spedizione <span className="code font-semibold">{data.pratica.cargowiseId}</span>
          </p>
        ) : (
          <p className="mt-1 text-[13px] text-muted">{stepFatti.includes(4) ? 'Pratica aperta a mano: il numero CargoWise arriva con il prossimo evento.' : accettata ? "In attesa della conferma d'ordine, che apre la pratica." : "La conferma d'ordine arriva dopo l'accettazione dell'offerta da parte del cliente."}</p>
        )}
        {attivo && <p className="mt-2 text-[13px] text-muted">CargoWise non è ancora collegato: gli eventi sono finti e nessun dato esce dall’app.</p>}
        {settings.data && !attivo && (
          <p className="mt-2 rounded-md bg-peach px-3 py-2 text-[13px] text-amber">
            CargoWise non è collegato e la simulazione è spenta. Si riattiva in <Link to="/impostazioni" className="font-semibold underline">Impostazioni</Link>.
          </p>
        )}
        {attivo && evento && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary" disabled={!!busy} onClick={() => run('uno', () => api.cargowiseRicevi(id))}>
              <Download size={15} aria-hidden /> {busy === 'uno' ? 'Ricevo…' : `Ricevi: ${evento.label}`}
            </button>
            <button className="btn-ghost" disabled={!!busy} onClick={tutti}>
              <FastForward size={15} aria-hidden /> {busy === 'tutti' ? 'Ricevo…' : 'Ricevi tutto'}
            </button>
          </div>
        )}
      </section>

      <ol className="panel divide-y divide-rule" aria-label="Eventi CargoWise">
        {EVENTI_CW.map((e) => {
          const r = data.eventi.find((x) => x.direzione === 'in' && x.evento === e.id);
          const aMano = !r && stepFatti.includes(e.step);
          return (
            <li key={e.id} className="flex items-start gap-3 px-4 py-2.5">
              <span className={`num mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${r ? 'bg-pine text-paper' : evento?.id === e.id ? 'bg-amber text-paper' : 'bg-stone-100 text-stone-500'}`}>{r ? <Check size={13} aria-label="Ricevuto" /> : e.step}</span>
              <div className="min-w-0">
                <div className="text-[14px] font-semibold">{e.label}</div>
                <div className="text-[13px] text-muted">{r ? `${r.messaggio} · ${fmtDate(r.createdAt)}` : aMano ? 'Già registrato in Cargonova' : e.descrizione}</div>
              </div>
            </li>
          );
        })}
      </ol>

      <section className="panel p-4" aria-label="Documenti verso CargoWise">
        <h3 className="text-[14px] font-bold">Documenti da Cargonova a CargoWise</h3>
        <p className="mt-1 text-[13px] text-muted">
          {!data.pratica.cargowiseId ? 'Si allineano dopo la conferma d’ordine.' : daInviare ? `${daInviare} da inviare.` : 'Tutti allineati.'}
          {invii.length > 0 && ` Ultimo invio: ${invii[invii.length - 1].messaggio.toLowerCase()}, ${fmtDate(invii[invii.length - 1].createdAt)}.`}
        </p>
        {attivo && data.pratica.cargowiseId && daInviare > 0 && (
          <button className="btn-ghost mt-3" disabled={!!busy} onClick={() => run('invia', () => api.cargowiseInvia(id))}>
            <ArrowUpFromLine size={15} aria-hidden /> {busy === 'invia' ? 'Invio…' : 'Allinea i documenti'}
          </button>
        )}
      </section>

      {simulata && (
        <button
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-red-700 hover:underline"
          disabled={!!busy}
          onClick={() => ask('Eliminare gli eventi, i documenti, le fatture e le date simulate? Gli step coperti dalla simulazione si riaprono. I dati inseriti da te restano.') && run('azzera', () => api.cargowiseAzzera(id))}
        >
          <Trash2 size={14} aria-hidden /> Azzera la simulazione
        </button>
      )}
    </div>
  );
}
