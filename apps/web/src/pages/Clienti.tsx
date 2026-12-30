import { t } from '../i18n';
import { VaiAlManuale } from '../components/Aiuto';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { Anagrafiche } from '../components/Anagrafiche';
import { ErrorNote, PageHeader, Spinner, fmtDate, money, useAsync, useToast } from '../components/ui';

export const valori = (v: Record<string, number>) => Object.entries(v).map(([ccy, n]) => money(n, ccy)).join(' + ') || '—';

export function ClientiPage() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const list = useAsync(() => api.clienti(q), [q]);
  const { reload } = list;
  const inCorso = useRef(false);
  const [allineo, setAllineo] = useState(false);

  // Prima apertura: crea i profili delle pratiche nate prima dell'anagrafica
  const daCollegare = list.data?.daCollegare;
  useEffect(() => {
    if (!daCollegare || inCorso.current) return;
    inCorso.current = true;
    setAllineo(true);
    (async () => {
      try {
        while ((await api.allineaClienti()).restano);
        await reload();
      } catch (e) {
        toast((e as Error).message, 'error');
      } finally {
        setAllineo(false);
      }
    })();
  }, [daCollegare, reload, toast]);

  const righe = list.data?.clienti ?? [];
  return (
    <>
      <PageHeader title={t('Clienti')} subtitle={t('Un profilo per ogni cliente, con mail, pratiche e offerte. I profili nascono da soli dalle richieste ricevute.')} actions={<VaiAlManuale sezione="clienti" />} />
      <Anagrafiche />
      <label className="relative mb-4 block max-w-xl">
        <span className="sr-only">{t('Cerca')}</span>
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden />
        <input className="field pl-9" placeholder={t('Azienda, referente o email')} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ErrorNote error={list.error} onRetry={reload} />
      {allineo && (
        <p className="mb-4">
          <Spinner label={t('Creo i profili dalle pratiche esistenti')} />
        </p>
      )}
      {list.loading && !list.data ? (
        <Spinner label={t('Carico')} />
      ) : righe.length === 0 ? (
        !allineo && <div className="panel px-6 py-10 text-center text-muted">{q ? t('Nessun cliente corrisponde alla ricerca.') : t('Nessun cliente. Il primo profilo nasce con la prima richiesta.')}</div>
      ) : (
        <ul className="panel divide-y divide-rule overflow-hidden">
          {righe.map((c) => (
            <li key={c.id} className="group relative grid gap-x-6 gap-y-1 px-4 py-3 hover:bg-mint/40 md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center">
              <div className="min-w-0">
                <Link to={`/clienti/${c.id}`} className="font-semibold after:absolute after:inset-0 group-hover:text-pine">
                  {c.nome}
                </Link>
                {c.email && c.email !== c.nome && <div className="truncate text-[13px] text-muted">{c.email}</div>}
              </div>
              <div className="text-[14px]">
                <span className="num">{c.pratiche}</span> {c.pratiche === 1 ? t('pratica') : t('pratiche')}
                {c.aperte > 0 && <span className="num"> {t('({0} in corso)', c.aperte)}</span>}
                <span className="text-muted"> {t('· {0} mail', c.mail)}</span>
              </div>
              <div className="num text-[14px]">
                <span className="mr-1 text-[12px] text-muted md:hidden">{t('Accettato')}</span>
                <span className="font-semibold">{valori(c.valore)}</span>
              </div>
              <div className="text-[13px] text-muted md:text-right">{t('Ultima attività {0}', fmtDate(c.ultima))}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
