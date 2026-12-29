import { Monitor, Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { t } from '../i18n';
import { ascoltaTema, cambiaTema, sceltaTema, temaAttivo, type SceltaTema } from '../tema';

const VOCI: { id: SceltaTema; label: string; icon: typeof Sun }[] = [
  { id: 'chiaro', label: t('Chiaro'), icon: Sun },
  { id: 'scuro', label: t('Scuro'), icon: Moon },
  { id: 'auto', label: t('Automatico'), icon: Monitor },
];

/** Le tre scelte affiancate. `scuro`: sta sulla barra laterale o nella pagina di accesso, sempre blu, e mostra solo le icone. */
export function SceltaTemaMenu({ scuro = false }: { scuro?: boolean }) {
  const scelta = useSyncExternalStore(ascoltaTema, sceltaTema);
  return (
    <div role="group" aria-label={t('Tema')} className={`grid grid-cols-3 gap-1 rounded-xl p-1 ${scuro ? 'bg-white/10' : 'bg-mint'}`}>
      {VOCI.map(({ id, label, icon: Icon }) => {
        const attiva = scelta === id;
        const stile = scuro ? (attiva ? 'bg-white/20 text-white' : 'text-sky-100/70 hover:text-white') : attiva ? 'segmento' : 'text-muted hover:text-ink';
        return (
          <button key={id} type="button" aria-pressed={attiva} aria-label={label} title={label} onClick={() => cambiaTema(id)} className={`flex items-center justify-center gap-2 rounded-lg px-1 py-1.5 text-[14px] font-semibold transition-colors ${stile}`}>
            <Icon size={16} className={scuro ? '' : 'hidden shrink-0 sm:block'} aria-hidden />
            {!scuro && label}
          </button>
        );
      })}
    </div>
  );
}

/** Un solo tasto, dove c'è poco spazio: passa dal chiaro allo scuro e viceversa. */
export function CambiaTema({ className = '' }: { className?: string }) {
  const tema = useSyncExternalStore(ascoltaTema, temaAttivo);
  const label = tema === 'scuro' ? t('Passa al tema chiaro') : t('Passa al tema scuro');
  return (
    <button type="button" onClick={() => cambiaTema(tema === 'scuro' ? 'chiaro' : 'scuro')} aria-label={label} title={label} className={className}>
      {tema === 'scuro' ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
    </button>
  );
}
