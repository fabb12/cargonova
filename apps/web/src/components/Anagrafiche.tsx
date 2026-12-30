import { NavLink } from 'react-router';
import { t } from '../i18n';

/** Passaggio tra le due anagrafiche: sul telefono gli agenti non hanno una voce nel menu. */
export function Anagrafiche() {
  return (
    <nav aria-label={t('Anagrafiche')} className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-mint p-1 md:hidden">
      {[
        ['/clienti', t('Clienti')],
        ['/agenti', t('Agenti')],
      ].map(([to, l]) => (
        <NavLink key={to} to={to} className={({ isActive }) => `rounded-lg px-4 py-2 text-center text-[14px] font-semibold ${isActive ? 'segmento' : 'text-muted hover:text-ink'}`}>
          {l}
        </NavLink>
      ))}
    </nav>
  );
}
