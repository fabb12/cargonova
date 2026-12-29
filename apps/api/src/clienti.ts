/** Anagrafica clienti: assegna pratiche e mail al cliente giusto e ne raccoglie lo storico. */
import { abbinaCliente, chiaveAzienda, dominioAziendale, identitaCliente, leggiMittente, storicoCliente, valoreAccettato, type Candidato, type Identita } from '@cargonova/core';
import { and, desc, eq, getTableColumns, inArray, isNotNull, isNull, like, or, sql } from 'drizzle-orm';
import type { DB } from './db/client';
import { cargowiseEventi, checklistStep, clienti, clientiContatti, documenti, emailInbox, impostazioni, offerte, pratiche } from './db/schema';

type ClienteNoto = Candidato & { nome: string };

/* -------------------------------- riconoscimento ------------------------------- */

/** I nostri indirizzi: una richiesta inoltrata da un collega non deve diventare un cliente «noi stessi». */
async function indirizziPropri(d: DB) {
  // Solo l'indirizzo: la riga dell'azienda contiene anche logo e carta intestata
  const r = await d.select({ email: sql<string | null>`json_extract(${impostazioni.valore}, '$.email')` }).from(impostazioni).where(inArray(impostazioni.chiave, ['azienda', 'gmail_account'])).all();
  const email = r.map((x) => leggiMittente(x.email).email).filter((x) => x !== null);
  const domini = email.map(dominioAziendale).filter((x) => x !== null);
  return (x?: string | null) => {
    const { email: e } = leggiMittente(x);
    return !!e && (email.includes(e) || domini.includes(dominioAziendale(e) ?? ''));
  };
}

type Chi = { azienda?: string | null; nome?: string | null; email?: string | null };
const identita = (chi: Chi, proprio: (e?: string | null) => boolean) => identitaCliente(proprio(chi.email) && (chi.azienda || chi.nome) ? { ...chi, email: null } : chi);

const raggruppa = (righe: { c: { id: string; nome: string; chiave: string | null }; k: { email: string; dominio: string | null } | null }[]) => {
  const m = new Map<string, ClienteNoto>();
  for (const { c, k } of righe) {
    const x = m.get(c.id) ?? { ...c, contatti: [] };
    if (k) x.contatti.push(k);
    m.set(c.id, x);
  }
  return [...m.values()];
};
const conContatti = (d: DB) =>
  d.select({ c: { id: clienti.id, nome: clienti.nome, chiave: clienti.chiave }, k: { email: clientiContatti.email, dominio: clientiContatti.dominio } }).from(clienti).leftJoin(clientiContatti, eq(clientiContatti.clienteId, clienti.id));

async function trova(d: DB, id: Identita): Promise<ClienteNoto | undefined> {
  const contatto = [id.email && eq(clientiContatti.email, id.email), id.dominio && eq(clientiContatti.dominio, id.dominio)].filter((x) => !!x) as ReturnType<typeof eq>[];
  const cond = [contatto.length && inArray(clienti.id, d.select({ id: clientiContatti.clienteId }).from(clientiContatti).where(or(...contatto))), id.chiave && eq(clienti.chiave, id.chiave)].filter((x) => !!x) as ReturnType<typeof eq>[];
  if (!cond.length) return undefined;
  return abbinaCliente(raggruppa(await conContatti(d).where(or(...cond)).orderBy(clienti.createdAt).all()), id);
}

/** Cliente già noto per il mittente di una mail; non ne crea di nuovi. */
export async function clienteDaMittente(d: DB, mittente?: string | null) {
  const id = identitaCliente({ email: mittente });
  if (!id || (await indirizziPropri(d))(id.email)) return undefined;
  return trova(d, id);
}

/** Istruzioni per creare il cliente o aggiungere il contatto e la ragione sociale che ancora mancano. */
function scrivi(d: DB, id: Identita, noto: ClienteNoto | undefined, nuovoId: string, telefono?: string | null) {
  const clienteId = noto?.id ?? nuovoId;
  return [
    ...(noto ? [] : [d.insert(clienti).values({ id: clienteId, nome: id.nome, chiave: id.chiave, telefono })]),
    ...(noto && !noto.chiave && id.chiave ? [d.update(clienti).set({ nome: id.nome, chiave: id.chiave }).where(eq(clienti.id, clienteId))] : []),
    ...(id.email && !noto?.contatti.some((k) => k.email === id.email) ? [d.insert(clientiContatti).values({ clienteId, email: id.email, dominio: id.dominio, nome: id.referente }).onConflictDoNothing()] : []),
  ];
}

/** Trova o crea il cliente di una pratica. Null se non si sa chi è. */
export async function assegnaCliente(d: DB, chi: Chi & { telefono?: string | null }): Promise<string | null> {
  const id = identita(chi, await indirizziPropri(d));
  if (!id) return null;
  const noto = await trova(d, id);
  const nuovo = crypto.randomUUID();
  const [primo, ...altri] = scrivi(d, id, noto, nuovo, chi.telefono);
  if (primo) await d.batch([primo, ...altri]);
  return noto?.id ?? nuovo;
}

/** Il collegamento non è una modifica della pratica: la data di aggiornamento resta quella che era. */
const collega = (d: DB, clienteId: string) => d.update(pratiche).set({ clienteId, updatedAt: sql`${pratiche.updatedAt}` });
/** Le mail seguono la pratica a cui sono collegate. */
export const clienteDellaPratica = (praticaId: string) => sql`coalesce((select p.cliente_id from pratiche p where p.id = ${praticaId}), ${emailInbox.clienteId})`;

export async function spostaPratica(d: DB, praticaId: string, clienteId: string) {
  await d.batch([collega(d, clienteId).where(eq(pratiche.id, praticaId)), d.update(emailInbox).set({ clienteId }).where(eq(emailInbox.praticaId, praticaId))]);
}

/* ------------------------------ pratiche già esistenti ------------------------------ */

const daCollegare = and(isNull(pratiche.clienteId), sql`coalesce(nullif(trim(${pratiche.clienteAzienda}), ''), nullif(trim(${pratiche.clienteNome}), ''), nullif(trim(${pratiche.clienteEmail}), '')) is not null`);
const PER_VOLTA = 15;

/** Crea i profili per le pratiche nate prima dell'anagrafica, poche per volta: la pagina Clienti la richiama finché ne restano. */
export async function allineaClienti(d: DB) {
  const righe = await d.select({ id: pratiche.id, azienda: pratiche.clienteAzienda, nome: pratiche.clienteNome, email: pratiche.clienteEmail }).from(pratiche).where(daCollegare).orderBy(pratiche.createdAt).limit(PER_VOLTA + 1).all();
  if (!righe.length) return { restano: false };
  const proprio = await indirizziPropri(d);
  const noti = raggruppa(await conContatti(d).orderBy(clienti.createdAt).all());
  const istruzioni = [];
  for (const r of righe.slice(0, PER_VOLTA)) {
    const id = identita(r, proprio)!;
    let c = abbinaCliente(noti, id);
    const nuovo = crypto.randomUUID();
    istruzioni.push(...scrivi(d, id, c, nuovo));
    if (!c) noti.push((c = { id: nuovo, nome: id.nome, chiave: id.chiave, contatti: [] }));
    c.chiave ??= id.chiave;
    if (id.email && !noti.some((x) => x.contatti.some((k) => k.email === id.email))) c.contatti.push({ email: id.email, dominio: id.dominio });
    istruzioni.push(collega(d, c.id).where(eq(pratiche.id, r.id)), d.update(emailInbox).set({ clienteId: c.id }).where(eq(emailInbox.praticaId, r.id)));
  }
  const [primo, ...altri] = istruzioni;
  await d.batch([primo, ...altri]);
  const restano = righe.length > PER_VOLTA;
  if (!restano) await mailSenzaPratica(d, noti, proprio);
  return { restano };
}

/** Mail già ricevute da un cliente noto ma rimaste senza pratica. */
async function mailSenzaPratica(d: DB, noti: ClienteNoto[], proprio: (e?: string | null) => boolean) {
  const mail = await d.select({ id: emailInbox.id, mittente: emailInbox.mittente }).from(emailInbox).where(and(isNull(emailInbox.clienteId), isNull(emailInbox.praticaId), isNotNull(emailInbox.mittente))).orderBy(desc(emailInbox.createdAt)).limit(200).all();
  const per = new Map<string, string[]>();
  for (const m of mail) {
    const id = identitaCliente({ email: m.mittente });
    const c = id && !proprio(id.email) ? abbinaCliente(noti, id) : undefined;
    if (c) per.set(c.id, [...(per.get(c.id) ?? []), m.id]);
  }
  const [primo, ...altri] = [...per].flatMap(([clienteId, ids]) => Array.from({ length: Math.ceil(ids.length / 90) }, (_, i) => d.update(emailInbox).set({ clienteId }).where(inArray(emailInbox.id, ids.slice(i * 90, i * 90 + 90)))));
  if (primo) await d.batch([primo, ...altri]);
}

/* ----------------------------------- lettura ----------------------------------- */

export async function elencoClienti(d: DB, q?: string) {
  const cerca = q ? or(like(clienti.nome, `%${q}%`), sql`exists (select 1 from clienti_contatti k where k.cliente_id = "clienti"."id" and (k.email like ${`%${q}%`} or k.nome like ${`%${q}%`}))`) : undefined;
  const [righe, valori, restano] = await Promise.all([
    d
      .select({
        ...getTableColumns(clienti),
        email: sql<string | null>`(select k.email from clienti_contatti k where k.cliente_id = "clienti"."id" order by k.created_at limit 1)`,
        pratiche: sql<number>`(select count(*) from pratiche p where p.cliente_id = "clienti"."id")`,
        aperte: sql<number>`(select count(*) from pratiche p where p.cliente_id = "clienti"."id" and p.stato in ('bozza','attiva'))`,
        mail: sql<number>`(select count(*) from email_inbox m where m.cliente_id = "clienti"."id")`,
        ultima: sql<string>`max("clienti"."created_at", coalesce((select max(p.updated_at) from pratiche p where p.cliente_id = "clienti"."id"), ''), coalesce((select max(m.ricevuta_at) from email_inbox m where m.cliente_id = "clienti"."id"), ''))`.as('ultima'),
      })
      .from(clienti)
      .where(cerca)
      .orderBy(sql`ultima desc`)
      .limit(300)
      .all(),
    d.select({ clienteId: pratiche.clienteId, totale: offerte.totale, valuta: offerte.valuta, accettataAt: offerte.accettataAt }).from(offerte).innerJoin(pratiche, eq(pratiche.id, offerte.praticaId)).where(eq(offerte.stato, 'accettata')).all(),
    d.select({ id: pratiche.id }).from(pratiche).where(daCollegare).limit(1).get(),
  ]);
  return { clienti: righe.map((c) => ({ ...c, valore: valoreAccettato(valori.filter((v) => v.clienteId === c.id)) })), daCollegare: !!restano };
}

export async function schedaCliente(d: DB, id: string) {
  const cliente = await d.select().from(clienti).where(eq(clienti.id, id)).get();
  if (!cliente) return null;
  const sue = eq(pratiche.clienteId, id);
  const [contatti, mail, prat, off, docs, passi, eventi] = await Promise.all([
    d.select().from(clientiContatti).where(eq(clientiContatti.clienteId, id)).orderBy(clientiContatti.createdAt).all(),
    d.select().from(emailInbox).where(eq(emailInbox.clienteId, id)).orderBy(desc(sql`coalesce(${emailInbox.ricevutaAt}, ${emailInbox.createdAt})`)).limit(200).all(),
    d.select({ id: pratiche.id, stato: pratiche.stato, numeroFile: pratiche.numeroFile, createdAt: pratiche.createdAt, origine: pratiche.origine, destinazione: pratiche.destinazione }).from(pratiche).where(sue).orderBy(desc(pratiche.createdAt)).limit(200).all(),
    d.select({ praticaId: offerte.praticaId, numero: offerte.numero, revisione: offerte.revisione, totale: offerte.totale, valuta: offerte.valuta, createdAt: offerte.createdAt, creataDa: offerte.creataDa, accettataAt: offerte.accettataAt, accettataDa: offerte.accettataDa }).from(offerte).innerJoin(pratiche, eq(pratiche.id, offerte.praticaId)).where(sue).orderBy(desc(offerte.createdAt)).limit(300).all(),
    // I documenti nati da una mail hanno un mittente: nello storico c'è già la mail
    d.select({ praticaId: documenti.praticaId, tipo: documenti.tipo, nomeFile: documenti.nomeFile, createdAt: documenti.createdAt }).from(documenti).innerJoin(pratiche, eq(pratiche.id, documenti.praticaId)).where(and(sue, sql`json_extract(${documenti.estratto}, '$.mittente') is null`)).orderBy(desc(documenti.createdAt)).limit(300).all(),
    d.select({ praticaId: checklistStep.praticaId, step: checklistStep.step, completatoAt: checklistStep.completatoAt, completatoDa: checklistStep.completatoDa }).from(checklistStep).innerJoin(pratiche, eq(pratiche.id, checklistStep.praticaId)).where(and(sue, eq(checklistStep.stato, 'completato'))).orderBy(desc(checklistStep.completatoAt)).limit(300).all(),
    d.select({ praticaId: cargowiseEventi.praticaId, messaggio: cargowiseEventi.messaggio, createdAt: cargowiseEventi.createdAt }).from(cargowiseEventi).innerJoin(pratiche, eq(pratiche.id, cargowiseEventi.praticaId)).where(sue).orderBy(desc(cargowiseEventi.createdAt)).limit(300).all(),
  ]);
  return { cliente, contatti, mail, valore: valoreAccettato(off), offerte: { emesse: new Set(off.map((o) => o.numero)).size, accettate: off.filter((o) => o.accettataAt).length }, storico: storicoCliente({ mail, pratiche: prat, offerte: off, documenti: docs, passi, eventi }) };
}

/* ----------------------------------- modifiche ----------------------------------- */

export async function modificaCliente(d: DB, id: string, b: { nome?: string; telefono?: string | null; indirizzo?: string | null; piva?: string | null; note?: string | null }) {
  await d.update(clienti).set({ ...b, ...(b.nome ? { chiave: chiaveAzienda(b.nome) } : {}) }).where(eq(clienti.id, id));
}

export async function aggiungiContatto(d: DB, clienteId: string, b: { email: string; nome?: string | null }): Promise<string | null> {
  const altro = await d.select({ nome: clienti.nome }).from(clientiContatti).innerJoin(clienti, eq(clienti.id, clientiContatti.clienteId)).where(eq(clientiContatti.email, b.email)).get();
  if (altro) return `${b.email} è già tra i contatti di ${altro.nome}`;
  await d.insert(clientiContatti).values({ clienteId, email: b.email, nome: b.nome, dominio: dominioAziendale(b.email) });
  return null;
}

/** Due profili della stessa azienda: tutto passa a `verso`, che conserva i propri dati e riceve quelli che gli mancano. */
export async function unisciClienti(d: DB, da: string, verso: string): Promise<boolean> {
  const righe = await d.select().from(clienti).where(inArray(clienti.id, [da, verso])).all();
  const a = righe.find((x) => x.id === da);
  const b = righe.find((x) => x.id === verso);
  if (!a || !b || da === verso) return false;
  await d.batch([
    collega(d, verso).where(eq(pratiche.clienteId, da)),
    d.update(emailInbox).set({ clienteId: verso }).where(eq(emailInbox.clienteId, da)),
    d.update(clientiContatti).set({ clienteId: verso }).where(eq(clientiContatti.clienteId, da)),
    d.update(clienti).set({ chiave: b.chiave ?? a.chiave, telefono: b.telefono ?? a.telefono, indirizzo: b.indirizzo ?? a.indirizzo, piva: b.piva ?? a.piva, note: [b.note, a.note].filter(Boolean).join('\n\n') || null }).where(eq(clienti.id, verso)),
    d.delete(clienti).where(eq(clienti.id, da)),
  ]);
  return true;
}
