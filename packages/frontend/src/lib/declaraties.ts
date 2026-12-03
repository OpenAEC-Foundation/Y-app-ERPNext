/**
 * Kilometers en onkosten — de gedeelde laag boven Y-next' eigen doctypes.
 *
 * **Waarom eigen doctypes.** Kilometerregistratie liep vroeger op HRMS'
 * `Travel Request` (een dienstreis-aanvraag: vlucht, hotel, visum) met een
 * handvol `custom_`-velden erop geplakt. Die app wordt op deze installatie
 * bewust niet geïnstalleerd, dus dat doctype bestaat niet. In plaats daarvan
 * maakt `scripts/provision-y-next.mjs` via de REST-API drie eigen doctypes
 * aan:
 *
 * - **`Kilometerregistratie`** — één document per rit.
 * - **`Onkosten`** — één document per bon. Het bonnetje zelf is een gewone
 *   ERPNext-bijlage (`File` met `attached_to_doctype`), geen eigen veld.
 * - **`Onkostensoort`** — de soortenlijst (stamtabel).
 *
 * **Eén document per rit/bon** in plaats van een maandstaat met child-rijen:
 * dat maakt goedkeuren per stuk mogelijk en laat Frappe's `if_owner`-rechten
 * het werk doen — die werken op documentniveau, niet op child-rijen. Een
 * medewerker ziet en wijzigt daardoor uitsluitend zijn eigen boekingen zonder
 * dat er ook maar één filter in de frontend voor nodig is.
 *
 * **De statusstroom** is `Concept → Ingediend → Goedgekeurd | Afgewezen`. De
 * medewerker zet Concept → Ingediend; de werkgever beslist. `goedgekeurd_door`
 * en `goedgekeurd_op` staan op **permlevel 1** en kunnen alleen door de
 * werkgever geschreven worden, dus een "Goedgekeurd" record zonder
 * goedkeurstempel is zichtbaar onecht (zie `declaratiePermissions` in het
 * provisioningscript voor de volledige afweging).
 *
 * **Sites met reisaanvragen.** Waar HRMS wél draait en kilometers via een
 * maandelijkse `Travel Request` per medewerker lopen, staat het server script
 * `km_rit_boeken`. Dan lezen en schrijven de km-functies hieronder ritten in
 * die reisaanvraag (`km-reisaanvraag.ts`) en blijft `Kilometerregistratie` leeg.
 * Onkosten lopen altijd via `Onkosten`.
 */

import { fetchList, createDocument, updateDocument, deleteDocument } from "./erpnext.ts";
import { DEFAULT_KM_TARIEF } from "./kmTarief.ts";
import {
  boekKmRit,
  fetchKmRittenReisaanvraag,
  kmViaReisaanvraag,
  verwijderKmRit,
  wijzigKmRit,
} from "./km-reisaanvraag.ts";

export const KM_DOCTYPE = "Kilometerregistratie";
export const ONKOSTEN_DOCTYPE = "Onkosten";
export const ONKOSTENSOORT_DOCTYPE = "Onkostensoort";

export type DeclaratieStatus = "Concept" | "Ingediend" | "Goedgekeurd" | "Afgewezen";

/** Vaste volgorde van de statussen — gebruikt voor filters en sortering. */
export const DECLARATIE_STATUSSEN: DeclaratieStatus[] = [
  "Concept",
  "Ingediend",
  "Goedgekeurd",
  "Afgewezen",
];

export interface KmRegistratie {
  name: string;
  employee: string;
  employee_name?: string;
  datum: string;
  van?: string;
  naar?: string;
  kilometers: number;
  retour?: 0 | 1;
  project?: string;
  omschrijving?: string;
  tarief_per_km?: number;
  bedrag?: number;
  status: DeclaratieStatus;
  goedgekeurd_door?: string;
  goedgekeurd_op?: string;
  owner?: string;
  /**
   * Gevuld als de rit in een reisaanvraag staat (zie `km-reisaanvraag.ts`);
   * `name` is dan de naam van de ritregel daarin.
   */
  reisaanvraag?: string;
}

export interface Onkostenpost {
  name: string;
  employee: string;
  employee_name?: string;
  datum: string;
  soort: string;
  bedrag: number;
  btw_bedrag?: number;
  omschrijving?: string;
  project?: string;
  leverancier?: string;
  status: DeclaratieStatus;
  goedgekeurd_door?: string;
  goedgekeurd_op?: string;
  owner?: string;
}

/** De velden die de lijstweergaven nodig hebben. */
export const KM_FIELDS = [
  "name", "employee", "datum", "van", "naar", "kilometers", "retour",
  "project", "omschrijving", "tarief_per_km", "bedrag", "status",
  "goedgekeurd_door", "goedgekeurd_op", "owner",
];

export const ONKOSTEN_FIELDS = [
  "name", "employee", "datum", "soort", "bedrag", "btw_bedrag", "omschrijving",
  "project", "leverancier", "status", "goedgekeurd_door", "goedgekeurd_op", "owner",
];

/* ─────────────────────────── Rekenen ─────────────────────────── */

/**
 * Het te vergoeden bedrag van één rit.
 *
 * Retour telt de afstand dubbel: de gebruiker vult de enkele reis in en vinkt
 * "retour" aan — dat is hoe het invoerformulier er altijd al uitzag, en het
 * voorkomt dat iemand per ongeluk de heenreis twee keer optelt.
 *
 * Afgerond op hele centen, want het is een geldbedrag dat in een Currency-veld
 * belandt; zonder afronding levert 0,1 × 3 al `0.30000000000000004` op.
 * Onbruikbare invoer (negatief, NaN) levert 0 — nooit een negatieve vergoeding.
 */
export function computeKmBedrag(kilometers: number, retour: boolean, tariefPerKm: number): number {
  const km = Number(kilometers);
  const tarief = Number(tariefPerKm);
  if (!Number.isFinite(km) || !Number.isFinite(tarief) || km <= 0 || tarief <= 0) return 0;
  return Math.round(km * (retour ? 2 : 1) * tarief * 100) / 100;
}

/**
 * Staat deze rit er al?
 *
 * Dezelfde medewerker, dezelfde dag, dezelfde route: dan is het bijna zeker
 * dezelfde rit die nog een keer geboekt wordt. Dat is geen bedacht geval — op
 * deze installatie staat 10 september twee keer in de registratie, een dag na
 * elkaar ingevoerd, omdat het scherm de eerste boeking niet terugtoonde. Twee
 * keer dezelfde rit is twee keer vergoeding.
 *
 * Alleen waarschuwen, niet blokkeren: twee losse ritten over dezelfde route op
 * één dag komen voor (heen, terug, en nog eens heen). De gebruiker beslist.
 *
 * Omgedraaid (van ⇄ naar) telt niet als dubbel; dat is de terugrit.
 */
export function vindDubbeleRit<T extends Pick<KmRegistratie, "name" | "employee" | "datum" | "van" | "naar">>(
  bestaande: T[],
  nieuwe: { employee: string; datum: string; van: string; naar: string },
): T | undefined {
  const sleutel = (waarde?: string) => String(waarde || "").trim().toLowerCase();
  const van = sleutel(nieuwe.van);
  const naar = sleutel(nieuwe.naar);
  if (!van || !naar || !nieuwe.employee || !nieuwe.datum) return undefined;
  return (bestaande || []).find((r) =>
    r.employee === nieuwe.employee
    && String(r.datum || "").slice(0, 10) === String(nieuwe.datum).slice(0, 10)
    && sleutel(r.van) === van
    && sleutel(r.naar) === naar);
}

/** De werkelijk gereden afstand van een rit (retour = dubbel). */
export function totaleKilometers(rit: Pick<KmRegistratie, "kilometers" | "retour">): number {
  const km = Number(rit.kilometers) || 0;
  return rit.retour ? km * 2 : km;
}

/* ─────────────────────────── Payloads ─────────────────────────── */

export interface KmInvoer {
  employee: string;
  datum: string;
  van: string;
  naar: string;
  kilometers: number;
  retour: boolean;
  project?: string;
  omschrijving?: string;
  tariefPerKm?: number;
}

/**
 * Bouwt de payload voor een `Kilometerregistratie`.
 *
 * Het tarief wordt hier **vastgelegd op het document** (`tarief_per_km`) en
 * `bedrag` wordt er meteen uit berekend. `bedrag` is in ERPNext `read_only`,
 * maar dat is een UI-vlag — de REST-API mag het gewoon vullen, en dat moet ook:
 * er draait geen server-side script dat het zou kunnen uitrekenen.
 *
 * Lege optionele velden worden weggelaten in plaats van als lege string
 * meegestuurd: een leeg `project` zou anders een Link-validatie op ""
 * uitlokken.
 */
export function buildKmPayload(invoer: KmInvoer): Record<string, unknown> {
  const tarief = invoer.tariefPerKm ?? DEFAULT_KM_TARIEF;
  return {
    employee: invoer.employee,
    datum: invoer.datum,
    ...(invoer.van ? { van: invoer.van } : {}),
    ...(invoer.naar ? { naar: invoer.naar } : {}),
    kilometers: invoer.kilometers,
    retour: invoer.retour ? 1 : 0,
    ...(invoer.project ? { project: invoer.project } : {}),
    ...(invoer.omschrijving ? { omschrijving: invoer.omschrijving } : {}),
    tarief_per_km: tarief,
    bedrag: computeKmBedrag(invoer.kilometers, invoer.retour, tarief),
    status: "Concept",
  };
}

export interface OnkostenInvoer {
  employee: string;
  datum: string;
  soort: string;
  bedrag: number;
  btwBedrag?: number;
  omschrijving?: string;
  project?: string;
  leverancier?: string;
}

/** Bouwt de payload voor een `Onkosten`. Zelfde weglaat-regel als hierboven. */
export function buildOnkostenPayload(invoer: OnkostenInvoer): Record<string, unknown> {
  return {
    employee: invoer.employee,
    datum: invoer.datum,
    soort: invoer.soort,
    bedrag: invoer.bedrag,
    ...(invoer.btwBedrag ? { btw_bedrag: invoer.btwBedrag } : {}),
    ...(invoer.omschrijving ? { omschrijving: invoer.omschrijving } : {}),
    ...(invoer.project ? { project: invoer.project } : {}),
    ...(invoer.leverancier ? { leverancier: invoer.leverancier } : {}),
    status: "Concept",
  };
}

/**
 * De patch die een declaratie goedkeurt of afwijst.
 *
 * `goedgekeurd_door` en `goedgekeurd_op` zitten op permlevel 1, dus deze patch
 * slaagt alleen voor de werkgever — een medewerker krijgt er een 403 op, ook
 * al mag hij `status` zelf wél schrijven. Bij afwijzen wordt de stempel juist
 * gewíst: het record gaat terug naar "niet goedgekeurd", en een oude stempel
 * zou suggereren dat er ooit een geldige goedkeuring lag.
 */
export function buildBeoordelingPatch(
  status: Extract<DeclaratieStatus, "Goedgekeurd" | "Afgewezen">,
  beoordelaar: string,
  nu: Date = new Date(),
): Record<string, unknown> {
  if (status === "Afgewezen") {
    return { status, goedgekeurd_door: null, goedgekeurd_op: null };
  }
  return { status, goedgekeurd_door: beoordelaar, goedgekeurd_op: formatErpDatetime(nu) };
}

/** `YYYY-MM-DD HH:mm:ss` in lokale tijd — het formaat dat Frappe verwacht. */
export function formatErpDatetime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** `YYYY-MM-DD` in lokale tijd (niet `toISOString`, die schuift een dag bij UTC+1). */
export function formatErpDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ─────────────────────────── Ophalen ─────────────────────────── */

export interface DeclaratieFilter {
  employee?: string;
  status?: DeclaratieStatus | "";
  vanaf?: string;
  tot?: string;
  limit?: number;
}

function buildFilters(filter: DeclaratieFilter): unknown[][] {
  const filters: unknown[][] = [];
  if (filter.employee) filters.push(["employee", "=", filter.employee]);
  if (filter.status) filters.push(["status", "=", filter.status]);
  if (filter.vanaf) filters.push(["datum", ">=", filter.vanaf]);
  if (filter.tot) filters.push(["datum", "<=", filter.tot]);
  return filters;
}

export async function fetchKmRegistraties(filter: DeclaratieFilter = {}): Promise<KmRegistratie[]> {
  if (await kmViaReisaanvraag()) return fetchKmRittenReisaanvraag(filter);
  return fetchList<KmRegistratie>(KM_DOCTYPE, {
    fields: KM_FIELDS,
    filters: buildFilters(filter),
    order_by: "datum desc, modified desc",
    limit_page_length: filter.limit ?? 200,
  });
}

export async function fetchOnkosten(filter: DeclaratieFilter = {}): Promise<Onkostenpost[]> {
  return fetchList<Onkostenpost>(ONKOSTEN_DOCTYPE, {
    fields: ONKOSTEN_FIELDS,
    filters: buildFilters(filter),
    order_by: "datum desc, modified desc",
    limit_page_length: filter.limit ?? 200,
  });
}

/** De actieve onkostensoorten, alfabetisch. */
export async function fetchOnkostensoorten(): Promise<string[]> {
  const rows = await fetchList<{ name: string }>(ONKOSTENSOORT_DOCTYPE, {
    fields: ["name"],
    filters: [["actief", "=", 1]],
    order_by: "name asc",
    limit_page_length: 100,
  });
  return rows.map((r) => r.name).filter(Boolean);
}

/* ─────────────────────────── Schrijven ─────────────────────────── */

export interface KmBoeking {
  /** Het document waar de rit in staat: de rit zelf, of de reisaanvraag. */
  name: string;
  /** Het bedrag zoals de server het rekende (reisaanvraag: tarief van de maand). */
  bedrag?: number;
  /**
   * Alleen bij een reisaanvraag: op die dag staat al een rit met dezelfde
   * afstand en er is níéts geboekt. Nog eens met `toch` boekt hem alsnog.
   */
  dubbel?: boolean;
  reisaanvraag?: string;
}

export async function createKmRegistratie(invoer: KmInvoer, opties: { toch?: boolean } = {}): Promise<KmBoeking> {
  if (await kmViaReisaanvraag()) {
    const uit = await boekKmRit(invoer, opties);
    return { name: uit.reisaanvraag, reisaanvraag: uit.reisaanvraag, bedrag: uit.bedrag, dubbel: uit.dubbel };
  }
  return createDocument<{ name: string }>(KM_DOCTYPE, buildKmPayload(invoer));
}

export interface KmWijziging {
  datum: string;
  van: string;
  naar: string;
  kilometers: number;
  retour: boolean;
}

/**
 * Past een rit aan en geeft het nieuwe bedrag terug. De rit houdt zijn eigen
 * tarief: een tariefwijziging na het boeken mag een correctie niet
 * stilzwijgend herrekenen.
 */
export async function wijzigKmRegistratie(rit: KmRegistratie, w: KmWijziging, tariefTerugval = 0): Promise<number> {
  if (rit.reisaanvraag) {
    const uit = await wijzigKmRit(rit.name, w);
    return uit.bedrag ?? 0;
  }
  const bedrag = computeKmBedrag(w.kilometers, w.retour, rit.tarief_per_km || tariefTerugval);
  await updateDocument(KM_DOCTYPE, rit.name, {
    datum: w.datum,
    van: w.van,
    naar: w.naar,
    kilometers: w.kilometers,
    retour: w.retour ? 1 : 0,
    bedrag,
  });
  return bedrag;
}

export async function verwijderKmRegistratie(rit: KmRegistratie): Promise<void> {
  if (rit.reisaanvraag) await verwijderKmRit(rit.name);
  else await deleteDocument(KM_DOCTYPE, rit.name);
}

export async function createOnkosten(invoer: OnkostenInvoer): Promise<{ name: string }> {
  return createDocument<{ name: string }>(ONKOSTEN_DOCTYPE, buildOnkostenPayload(invoer));
}

/** Zet één declaratie op "Ingediend" (medewerkersactie). */
export async function dienIn(doctype: string, name: string): Promise<void> {
  await updateDocument(doctype, name, { status: "Ingediend" });
}

/** Keurt één declaratie goed of af (werkgeversactie, vereist permlevel 1). */
export async function beoordeel(
  doctype: string,
  name: string,
  status: Extract<DeclaratieStatus, "Goedgekeurd" | "Afgewezen">,
  beoordelaar: string,
): Promise<void> {
  await updateDocument(doctype, name, buildBeoordelingPatch(status, beoordelaar));
}
