/**
 * Anagrafica clienti: a chi appartiene una mail o una pratica, e lo storico di ogni cliente.
 * Stesse regole nell'API e nella demo.
 */
import { DOC_LABELS, STEPS, type DocType } from './workflow';

/** «Marco Rossi <marco@acme.it>» → nome e indirizzo. */
export function leggiMittente(s?: string | null): { nome: string | null; email: string | null } {
  const email = s?.match(/[^\s<>"',;:()]+@[^\s<>"',;:()]+\.[a-z]{2,}/i)?.[0].toLowerCase() ?? null;
  const nome = s?.match(/^\s*"?([^"<]+?)"?\s*</)?.[1].trim() || null;
  return { nome: nome?.includes('@') ? null : nome, email };
}

/** Servizi di posta usati da persone e aziende diverse: il dominio non identifica un cliente. */
const PUBBLICI = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|web|mail|proton|protonmail|libero|virgilio|inwind|iol|tiscali|alice|tin|tim|fastwebnet|email|pec|legalmail|arubapec|postecert|bluewin|hispeed|sunrise|ticino|orange|wanadoo|free|laposte|sfr|t-online|qq|163|126|sina|foxmail|yeah)\.[a-z.]+$/;
export function dominioAziendale(email?: string | null): string | null {
  const d = email?.split('@')[1]?.toLowerCase();
  return d && !PUBBLICI.test(d) ? d : null;
}

const FORME = /\b(S ?R ?L ?S?|S ?P ?A|S ?N ?C|S ?A ?S|S ?A ?G ?L|S ?A|A ?G|GMBH|(CO )?LTD|LIMITED|LLC|INC|CORP|B ?V|N ?V|KG|OY|AB|PLC|SOCIETA A RESPONSABILITA LIMITATA|SOCIETA PER AZIONI)$/;
/** Ragione sociale senza forma giuridica, accenti e punteggiatura: «Acmé S.r.l.» e «ACME SRL» coincidono. */
export function chiaveAzienda(nome?: string | null): string | null {
  const t = (nome ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/&/g, ' E ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return t.replace(FORME, '').replace(/ /g, '') || t.replace(/ /g, '') || null;
}

export interface Identita {
  nome: string;
  chiave: string | null;
  referente: string | null;
  email: string | null;
  dominio: string | null;
}

/** Null se non si sa nulla di chi scrive. */
export function identitaCliente(x: { azienda?: string | null; nome?: string | null; email?: string | null }): Identita | null {
  const email = leggiMittente(x.email).email;
  const azienda = x.azienda?.trim() || null;
  const referente = x.nome?.trim() || null;
  const nome = azienda ?? referente ?? email;
  return nome ? { nome, chiave: chiaveAzienda(azienda), referente, email, dominio: dominioAziendale(email) } : null;
}

export interface Candidato {
  id: string;
  chiave: string | null;
  contatti: { email: string; dominio: string | null }[];
}

/**
 * Il cliente giusto tra quelli noti. Con un indirizzo aziendale contano indirizzo e dominio, poi il nome.
 * Da una casella pubblica possono scrivere aziende diverse: lì decide prima la ragione sociale.
 */
export function abbinaCliente<T extends Candidato>(clienti: T[], id: Pick<Identita, 'chiave' | 'email' | 'dominio'>): T | undefined {
  const perEmail = id.email ? clienti.find((c) => c.contatti.some((k) => k.email === id.email)) : undefined;
  const perNome = id.chiave ? clienti.filter((c) => c.chiave === id.chiave) : [];
  if (id.dominio) {
    return (
      perEmail ??
      clienti.find((c) => c.contatti.some((k) => k.dominio === id.dominio)) ??
      // Stesso nome ma altro dominio aziendale: potrebbero essere due aziende. In caso contrario si uniscono a mano
      perNome.find((c) => !c.contatti.some((k) => k.dominio))
    );
  }
  if (perNome.length) return perEmail && perNome.includes(perEmail) ? perEmail : perNome[0];
  const simili = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
  return perEmail && (!id.chiave || !perEmail.chiave || simili(id.chiave, perEmail.chiave)) ? perEmail : undefined;
}

/* ---------------------------------- storico ---------------------------------- */

export interface VoceStorico {
  quando: string;
  tipo: 'mail' | 'pratica' | 'offerta' | 'accettazione' | 'documento' | 'step' | 'cargowise';
  titolo: string;
  dettaglio: string | null;
  praticaId: string | null;
  /** Presente solo per le mail */
  mailId?: string;
}

export interface DatiStorico {
  mail: { id: string; oggetto: string | null; mittente: string | null; ricevutaAt: string | null; createdAt: string; praticaId: string | null }[];
  pratiche: { id: string; createdAt: string; origine: { city: string | null } | null; destinazione: { city: string | null } | null }[];
  offerte: { praticaId: string; numero: string; revisione: number; totale: number; valuta: string; createdAt: string; creataDa: string | null; accettataAt: string | null; accettataDa: string | null }[];
  documenti: { praticaId: string; tipo: string; nomeFile: string; createdAt: string }[];
  passi: { praticaId: string; step: number; completatoAt: string | null; completatoDa: string | null }[];
  eventi: { praticaId: string; messaggio: string; createdAt: string }[];
}

/** Tutto quello che è successo con un cliente, dal più recente. */
export function storicoCliente(d: DatiStorico): VoceStorico[] {
  const v: VoceStorico[] = [
    ...d.mail.map((m) => ({ quando: m.ricevutaAt ?? m.createdAt, tipo: 'mail' as const, titolo: m.oggetto || '(senza oggetto)', dettaglio: m.mittente, praticaId: m.praticaId, mailId: m.id })),
    ...d.pratiche.map((p) => ({ quando: p.createdAt, tipo: 'pratica' as const, titolo: 'Richiesta registrata', dettaglio: `${p.origine?.city ?? '?'} → ${p.destinazione?.city ?? '?'}`, praticaId: p.id })),
    ...d.offerte.map((o) => ({ quando: o.createdAt, tipo: 'offerta' as const, titolo: `Offerta ${o.numero}${o.revisione > 1 ? ` rev. ${o.revisione}` : ''} preparata`, dettaglio: `${o.totale.toFixed(2)} ${o.valuta}${o.creataDa ? ` · ${o.creataDa}` : ''}`, praticaId: o.praticaId })),
    ...d.offerte.filter((o) => o.accettataAt).map((o) => ({ quando: o.accettataAt!, tipo: 'accettazione' as const, titolo: `Offerta ${o.numero} accettata`, dettaglio: o.accettataDa, praticaId: o.praticaId })),
    // Offerte e accettazioni hanno già la loro riga
    ...d.documenti.filter((x) => !['offerta', 'accettazione'].includes(x.tipo)).map((x) => ({ quando: x.createdAt, tipo: 'documento' as const, titolo: DOC_LABELS[x.tipo as DocType] ?? x.tipo, dettaglio: x.nomeFile, praticaId: x.praticaId })),
    ...d.passi.filter((s) => s.completatoAt).map((s) => ({ quando: s.completatoAt!, tipo: 'step' as const, titolo: `${STEPS.find((x) => x.n === s.step)?.title ?? `Step ${s.step}`}: completato`, dettaglio: s.completatoDa, praticaId: s.praticaId })),
    ...d.eventi.map((e) => ({ quando: e.createdAt, tipo: 'cargowise' as const, titolo: e.messaggio, dettaglio: 'CargoWise', praticaId: e.praticaId })),
  ];
  return v.sort((a, b) => b.quando.localeCompare(a.quando));
}

/** Totale delle offerte accettate, separato per valuta: importi in valute diverse non si sommano. */
export function valoreAccettato(offerte: { totale: number; valuta: string; accettataAt: string | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const o of offerte) if (o.accettataAt) out[o.valuta] = Math.round(((out[o.valuta] ?? 0) + o.totale) * 100) / 100;
  return out;
}
