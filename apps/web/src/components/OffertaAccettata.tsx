import { t } from '../i18n';
import { numeroOfferta } from '@cargonova/core';
import { PartyPopper } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, type Notifica } from '../api';
import { Modal, fmtDate, money } from './ui';

const OGNI_MS = 45_000;

/** Pop-up di sistema quando un cliente accetta l'offerta dal PDF. Resta per tutti finché qualcuno apre la pratica. */
export function OffertaAccettata() {
  const nav = useNavigate();
  const [lista, setLista] = useState<Notifica[]>([]);
  const [rimandate, setRimandate] = useState<string[]>([]);

  useEffect(() => {
    let vivo = true;
    const leggi = () => {
      if (document.visibilityState !== 'visible') return;
      api
        .notifiche()
        .then((r) => vivo && setLista(r))
        .catch(() => {});
    };
    leggi();
    const t = setInterval(leggi, OGNI_MS);
    document.addEventListener('visibilitychange', leggi);
    window.addEventListener('cn:notifiche', leggi);
    return () => {
      vivo = false;
      clearInterval(t);
      document.removeEventListener('visibilitychange', leggi);
      window.removeEventListener('cn:notifiche', leggi);
    };
  }, []);

  const n = lista.find((x) => !rimandate.includes(x.id));
  if (!n) return null;
  const chiudi = () => setRimandate((r) => [...r, n.id]);
  return (
    <Modal key={n.id} title={t('Offerta accettata')} onClose={chiudi}>
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-800">
          <PartyPopper size={22} aria-hidden />
        </span>
        <div>
          <p className="text-[17px] font-bold">{n.dati.cliente.azienda ?? n.dati.cliente.nome ?? t('Il cliente')}</p>
          <p className="text-[14px] text-muted">
            {numeroOfferta(n.dati)} · {n.dati.origine} → {n.dati.destinazione} · <span className="num font-semibold text-ink">{money(n.dati.totale, n.dati.valuta)}</span>
          </p>
          <p className="text-[14px] text-muted">
            {t('Confermata da {0} il {1}', n.accettataDa, fmtDate(n.accettataAt))}
          </p>
        </div>
      </div>
      <div className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-mint/60 p-4 text-[13px]">{n.dati.note}</div>
      <p className="mt-2 text-[12px] text-muted">{t('I contatti lasciati dal cliente sono nelle note della pratica.')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className="btn-primary"
          onClick={() => {
            api.notificaVista(n.id).catch(() => {});
            chiudi();
            nav(`/pratiche/${n.praticaId}`);
            // Se la pratica è già aperta la navigazione non la ricarica
            window.dispatchEvent(new Event('cn:pratica'));
          }}
        >
          {t('Apri la pratica')}
        </button>
        <button className="btn-ghost" onClick={chiudi}>
          {t('Più tardi')}
        </button>
      </div>
    </Modal>
  );
}
