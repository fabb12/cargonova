import { Languages } from 'lucide-react';
import { cambiaLingua, lingua, sceltaLingua, t, type SceltaLingua } from '../i18n';

/** I nomi delle lingue restano nella loro lingua: chi non legge quella attiva deve poterli riconoscere. */
export function SceltaLinguaMenu({ scuro = false, id = 'lingua' }: { scuro?: boolean; id?: string }) {
  return (
    <div className={`flex items-center gap-2 text-[13px] ${scuro ? 'text-sky-100/80' : ''}`}>
      <Languages size={16} aria-hidden />
      <select id={id} aria-label="Lingua / Language" value={sceltaLingua()} onChange={(e) => cambiaLingua(e.target.value as SceltaLingua)} className={scuro ? 'min-w-0 flex-1 rounded-lg border border-white/15 bg-navy-2 px-2 py-1.5 text-white' : 'field'}>
        <option value="auto">
          {t('Automatica')} ({lingua === 'it' ? 'Italiano' : 'English'})
        </option>
        <option value="it">Italiano</option>
        <option value="en">English</option>
      </select>
    </div>
  );
}
