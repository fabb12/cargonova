/**
 * Tema chiaro o scuro. Senza una scelta esplicita segue il dispositivo, anche se cambia mentre l'app è aperta.
 * I colori stanno in index.css; index.html applica il tema prima del primo disegno, per evitare il lampo bianco.
 */
export type Tema = 'chiaro' | 'scuro';
export type SceltaTema = Tema | 'auto';

const MEMORIA = 'cn.tema';
/** Barra del browser e barra di stato del telefono */
const BARRA: Record<Tema, string> = { chiaro: '#0B2545', scuro: '#050F1D' };

const dispositivoScuro = () => window.matchMedia('(prefers-color-scheme: dark)');
const ascoltatori = new Set<() => void>();

export function sceltaTema(): SceltaTema {
  const s = localStorage.getItem(MEMORIA);
  return s === 'chiaro' || s === 'scuro' ? s : 'auto';
}

export function temaAttivo(): Tema {
  const s = sceltaTema();
  return s === 'auto' ? (dispositivoScuro().matches ? 'scuro' : 'chiaro') : s;
}

function applica() {
  const tema = temaAttivo();
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BARRA[tema]);
  ascoltatori.forEach((f) => f());
}

export function cambiaTema(s: SceltaTema) {
  if (s === 'auto') localStorage.removeItem(MEMORIA);
  else localStorage.setItem(MEMORIA, s);
  // Dissolvenza tra i due temi, dove il browser la sa fare
  if (document.startViewTransition) document.startViewTransition(applica);
  else applica();
}

export function ascoltaTema(f: () => void) {
  ascoltatori.add(f);
  return () => void ascoltatori.delete(f);
}

export function avviaTema() {
  applica();
  dispositivoScuro().addEventListener('change', applica);
  // La scelta fatta in un'altra scheda vale anche qui
  window.addEventListener('storage', (e) => e.key === MEMORIA && applica());
}
