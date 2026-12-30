/** Informazioni pubbliche su un agente, lette dal suo sito: quali pagine aprire e che testo passare all'AI. */
import { dominioAziendale } from './clienti';
import type { InfoSito } from './schemas';
import { MODE_LABELS, type TransportMode } from './pricing';

/** `ignorati`: modalità e Paesi che l'operatore non vuole più vedersi proporre. */
export type DatiSito = InfoSito & { ignorati?: string[] };

export interface InfoAgente {
  sito: string | null;
  dati: DatiSito | null;
  /** Pagine lette */
  fonti: string[];
  errore: string | null;
  aggiornatoAt: string;
}

/** Sito indicato dall'operatore, oppure quello del dominio della mail. Null per caselle pubbliche e indirizzi non validi. */
export function sitoAgente(email: string, scritto?: string | null): string | null {
  const d = scritto?.trim() || dominioAziendale(email);
  if (!d) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(d) ? d : `https://${d}`);
    // Solo nomi pubblici: niente indirizzi IP, porte o credenziali nell'indirizzo
    if (u.port || u.username || !/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*[a-z0-9]$/i.test(u.hostname) || /\.(local|internal|localhost|home|lan)$/i.test(u.hostname)) return null;
    return `https://${u.hostname}${u.pathname.replace(/\/$/, '')}`;
  } catch {
    return null;
  }
}

const ENTITA: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodifica = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] !== '#') return ENTITA[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
});

export const testoPagina = (html: string) =>
  decodifica(html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<\/?(p|div|li|tr|h\d|br|section|td)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

const UTILI: [RegExp, number][] = [
  [/route|lane|network|coverage|destination|tratt|航线/i, 5],
  [/rail|train|ferrovi|ocean|sea-?freight|air-?freight|road|truck|铁路|海运|空运/i, 4],
  [/service|serviz|solution|服务/i, 4],
  [/contact|contatt|office|branch|location|sedi|联系/i, 4],
  [/about|chi-?siamo|company|profile|azienda|关于/i, 3],
  [/news|blog|career|job|privacy|cookie|login|cart|\.(pdf|jpe?g|png|zip|docx?)\b/i, -20],
];

/** Pagine dello stesso sito che più probabilmente parlano di servizi, tratte e sedi. */
export function pagineUtili(html: string, base: string, max: number): string[] {
  const casa = new URL(base);
  const nudo = (h: string) => h.replace(/^www\./, '');
  const punti = new Map<string, number>();
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)[^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    try {
      const u = new URL(decodifica(m[1]), base);
      if (!/^https?:$/.test(u.protocol) || nudo(u.hostname) !== nudo(casa.hostname) || u.port) continue;
      u.hash = '';
      if (u.pathname === casa.pathname && !u.search) continue;
      const v = `${u.pathname}${u.search} ${testoPagina(m[2])}`;
      const p = UTILI.reduce((a, [r, n]) => a + (r.test(v) ? n : 0), 0);
      if (p > 0) punti.set(u.href, Math.max(p, punti.get(u.href) ?? 0));
    } catch {
      /* collegamento non valido */
    }
  }
  return [...punti].sort((a, b) => b[1] - a[1]).slice(0, max).map(([u]) => u);
}

/** Nome di chi è stato inserito con la sola email, finché il sito non dice quello vero. */
export const nomeProvvisorio = (email: string) => dominioAziendale(email) ?? email;

type Scheda = { nome: string; email: string; lingua: 'it' | 'en'; modalita: TransportMode[]; paesi: string[] };
/**
 * Agente inserito con la sola email: il sito compila ciò che è rimasto vuoto. Chi ha scritto il nome ha compilato la
 * scheda di persona, quindi lì non si tocca nulla.
 */
export function daCompletare(a: Scheda, i: InfoSito): Partial<Scheda> {
  if (a.nome !== nomeProvvisorio(a.email)) return {};
  const nome = i.ragioneSociale?.trim().slice(0, 120);
  const sedi = [...new Set(i.paesiSedi)];
  return {
    ...(nome && nome.length > 1 ? { nome } : {}),
    ...(a.modalita.length ? {} : { modalita: daApplicare(a, i).modalita }),
    ...(a.paesi.length ? {} : { paesi: sedi }),
    ...(sedi.length === 1 && sedi[0] === 'IT' ? { lingua: 'it' as const } : {}),
  };
}

/**
 * Cosa si può aggiungere alla scheda. Un elenco vuoto vale già «tutte»: per le modalità si propone di limitarlo a
 * quelle del sito, per i Paesi no, perché le sedi non dicono dove l'agente non lavora.
 */
export function daApplicare(a: { modalita: TransportMode[]; paesi: string[] }, i: DatiSito): { modalita: TransportMode[]; paesi: string[] } {
  const nuovo = (x: string) => !i.ignorati?.includes(x);
  const modi = (Object.keys(MODE_LABELS) as TransportMode[]).filter((m) => i.modalita.includes(m));
  return { modalita: modi.filter((m) => !a.modalita.includes(m) && nuovo(m)), paesi: a.paesi.length ? [...new Set(i.paesiSedi)].filter((p) => !a.paesi.includes(p) && nuovo(p)) : [] };
}
