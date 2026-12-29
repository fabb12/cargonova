import { Plug } from 'lucide-react';
import { useState } from 'react';
import { api, type Settings } from '../api';
import { useToast } from './ui';

type Modo = 'simulato' | 'off';

/** Servizi esterni: finché le API non ci sono si sceglie se lavorare con dati finti. */
export function Connettori({ iniziali, isAdmin }: { iniziali: Settings['connettori']; isAdmin: boolean }) {
  const toast = useToast();
  const [v, setV] = useState({ noli: iniziali.noli, cargowise: iniziali.cargowise });
  const collegati = iniziali.vettori;

  async function cambia(k: 'noli' | 'cargowise', modo: Modo) {
    const prima = v;
    const dopo = { ...v, [k]: modo };
    setV(dopo);
    try {
      await api.saveSetting('connettori', dopo);
      toast(modo === 'simulato' ? 'Dati simulati attivi' : 'Simulazione spenta');
    } catch (e) {
      setV(prima);
      toast((e as Error).message, 'error');
    }
  }

  const schede = [
    { k: 'noli' as const, titolo: 'Noli dei vettori', testo: 'Tariffe per il preventivo (step 2). I prezzi finti marcano l’offerta in PDF come «di prova».', stato: collegati.length ? `Collegati: ${collegati.map((x) => x.nome).join(', ')}` : 'API da collegare', bloccato: collegati.length > 0 },
    { k: 'cargowise' as const, titolo: 'CargoWise', testo: "Conferma d'ordine, booking, documenti e fatture dopo l'accettazione dell'offerta (step 4-14).", stato: 'API da collegare', bloccato: false },
  ];
  return (
    <section className="mb-10">
      <h2 className="text-[19px] font-bold">Collegamenti esterni</h2>
      <p className="mb-3 text-[14px] text-muted">Finché le API non sono collegate puoi provare tutto l’iter con dati finti, sempre riconoscibili ed eliminabili.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {schede.map((s) => (
          <div key={s.k} className="panel flex flex-col p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{s.titolo}</h3>
              <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${s.bloccato ? 'text-pine' : 'text-amber'}`}>
                <Plug size={13} aria-hidden /> {s.stato}
              </span>
            </div>
            <p className="mb-3 mt-1 text-[13px] text-muted">{s.testo}</p>
            <label className="mt-auto flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="h-4 w-4 accent-pine" checked={v[s.k] === 'simulato' && !s.bloccato} disabled={!isAdmin || s.bloccato} onChange={(e) => cambia(s.k, e.target.checked ? 'simulato' : 'off')} />
              Usa dati simulati
            </label>
          </div>
        ))}
      </div>
    </section>
  );
}
