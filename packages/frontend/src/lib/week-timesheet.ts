/**
 * Eén urenstaat per medewerker per week (maandag t/m zondag).
 *
 * De eerste boeking in een week maakt de urenstaat aan; elke volgende boeking
 * in die week komt er als extra `time_logs`-regel bij. Zo kan een week worden
 * goedgekeurd zonder dat de boekingen van de week erna vastlopen: een
 * ingediende urenstaat (docstatus 1) weigert wijzigingen.
 *
 * Wordt er nog geboekt in een week die al is goedgekeurd, dan komt er voor die
 * week een tweede urenstaat bij.
 *
 * HERKENNING: op `start_date` en `end_date`. ERPNext leidt die af uit de
 * `time_logs`. Beide moeten binnen de week vallen; een oude urenstaat die
 * meerdere weken beslaat, wordt dus niet hergebruikt. De titel speelt geen rol.
 */

/** De titel waarmee een nieuwe weekstaat wordt aangemaakt. */
export function weekSheetTitle(week: string): string {
  return `Urenstaat week van ${week}`;
}

function isoDatum(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * De maandag (`YYYY-MM-DD`) van de week van een boekdatum, of `null` als de
 * datum onbruikbaar is. Dit is de sleutel van een weekstaat.
 *
 * Rekent met 12:00 uur lokale tijd, zodat een tijdzone of de zomertijd de
 * datum niet naar een andere dag schuift.
 */
export function bookingWeek(date: string): string | null {
  if (typeof date !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date.trim());
  if (!match) return null;
  const d = new Date(`${match[0]}T12:00:00`);
  if (Number.isNaN(d.getTime()) || isoDatum(d) !== match[0]) return null;
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoDatum(d);
}

/** De zondag van de week die op maandag `week` begint. */
export function weekEnd(week: string): string {
  const d = new Date(`${week}T12:00:00`);
  d.setDate(d.getDate() + 6);
  return isoDatum(d);
}

/** De filters voor een concept-urenstaat die helemaal binnen deze week valt. */
export function weekSheetFilters(employee: string, week: string): unknown[][] {
  return [
    ["employee", "=", employee],
    ["docstatus", "=", 0],
    ["start_date", ">=", week],
    ["end_date", "<=", weekEnd(week)],
  ];
}

/** Minimale vorm van `fetchList` die deze module nodig heeft (zo is hij mockbaar). */
export type FetchListFn = <T>(
  doctype: string,
  options: {
    fields?: string[];
    filters?: unknown[][];
    limit_page_length?: number;
    order_by?: string;
  }
) => Promise<T[]>;

/**
 * Zoekt de urenstaat waar een boeking op `date` bij hoort; `null` als die er
 * nog niet is. Een mislukte lookup geeft ook `null`: dat mag boeken niet
 * blokkeren.
 */
export async function resolveWeekTimesheet(
  employee: string,
  date: string,
  fetchList: FetchListFn
): Promise<string | null> {
  const week = bookingWeek(date);
  if (!employee || week === null) return null;
  try {
    const list = await fetchList<{ name: string }>("Timesheet", {
      fields: ["name"],
      filters: weekSheetFilters(employee, week),
      limit_page_length: 1,
      order_by: "start_date desc, modified desc",
    });
    return list.length > 0 ? list[0].name : null;
  } catch {
    return null;
  }
}

/**
 * Herkent ERPNext's "naam bestaat al"-weigering bij een insert.
 *
 * Frappe gooit `frappe.exceptions.DuplicateEntryError` met een melding als
 * *"Timesheet TS-2026-00012 already exists"*; afhankelijk van het pad komt dat
 * als 409 of als 417 met de tekst in de body terug, dus we duck-typen op de
 * tekst in plaats van op een status.
 */
export function isDuplicateNameError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!message) return false;
  return /DuplicateEntryError/i.test(message) || /already exists/i.test(message);
}

/**
 * Een leesbare uitleg bij een duplicaat-naam, in plaats van ERPNext's kale
 * *"Timesheet TS-2026-00012 already exists"* — die zegt een medewerker niets
 * en verbergt dat het om een beheerdersinstelling gaat.
 */
export function duplicateNameHint(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err ?? "");
  const name = /([A-Z][\w-]*-\d[\w-]*)\s+already exists/i.exec(message)?.[1];
  return (
    `De urenstaat kon niet worden aangemaakt: ERPNext wil de naam ${name || "uit de reeks"} ` +
    "gebruiken, maar die bestaat al. De nummerreeks van Timesheet loopt achter op de " +
    "bestaande documenten. Vraag een beheerder de tellerstand bij te werken via " +
    "ERPNext → Instellingen → Document Naming Settings (prefix van de Timesheet-reeks, " +
    "'Update Series Number' hoger zetten dan het hoogste bestaande nummer)."
  );
}

/** Eén regel zoals de widget hem opbouwt vóór verzending. */
export type NewTimeLog = Record<string, unknown>;

/**
 * Herbouwt de bestaande `time_logs` van een sheet tot een payload die ERPNext
 * accepteert bij een PUT.
 *
 * Frappe vervangt bij een save de héle child-tabel, dus de bestaande regels
 * moeten compleet mee — inclusief hun `name` (anders worden het duplicaten) en
 * de child-metadata (`doctype`/`parent`/`parenttype`/`parentfield`). Lege
 * regels (zonder `from_time` of zonder uren) worden weggelaten: ERPNext weigert
 * die bij validatie ("Row N: Hours value must be greater than zero"), en ze
 * kunnen in een handmatig in de desk bewerkte sheet blijven hangen.
 *
 * Alléén de velden die de UI kent worden overgenomen; afgeleide velden
 * (`hours` uitgezonderd) en de billing-kolommen op permlevel 1 laat ERPNext
 * zelf herberekenen.
 */
export function normalizeExistingTimeLogs(
  logs: Record<string, unknown>[] | undefined | null,
  parent: string
): Record<string, unknown>[] {
  return (logs || [])
    .filter((log) => log && log.from_time && log.hours)
    .map((log) => ({
      name: log.name,
      doctype: "Timesheet Detail",
      parent,
      parenttype: "Timesheet",
      parentfield: "time_logs",
      activity_type: log.activity_type,
      from_time: log.from_time,
      to_time: log.to_time,
      hours: log.hours,
      project: log.project,
      task: log.task,
      description: log.description,
      is_billable: log.is_billable,
    }));
}

/**
 * De update voor een bestaande weekstaat: alle bestaande regels plus de nieuwe.
 */
export function buildAppendPayload(
  existingLogs: Record<string, unknown>[] | undefined | null,
  parent: string,
  newLog: NewTimeLog,
  week: string
): { time_logs: Record<string, unknown>[]; title: string } {
  return {
    time_logs: [...normalizeExistingTimeLogs(existingLogs, parent), newLog],
    title: weekSheetTitle(week),
  };
}

/**
 * De POST-payload voor een nieuwe weekstaat.
 *
 * `company` wordt alleen meegestuurd als hij bekend is — op instances zonder
 * actieve company vult ERPNext hem zelf uit de Employee, en een leeg
 * Link-veld zou juist een validatiefout geven.
 */
export function buildCreatePayload(params: {
  employee: string;
  company?: string;
  week: string;
  newLog: NewTimeLog;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    employee: params.employee,
    title: weekSheetTitle(params.week),
    time_logs: [params.newLog],
  };
  if (params.company) payload.company = params.company;
  return payload;
}

/* ─────────────────────── Het boekpad zelf ─────────────────────── */

/** De ERPNext-calls die `bookTimeLog` nodig heeft — injecteerbaar zodat het pad testbaar is. */
export interface BookDeps {
  fetchList: FetchListFn;
  fetchDocument: <T>(doctype: string, name: string) => Promise<T>;
  createDocument: <T>(doctype: string, data: Record<string, unknown>) => Promise<T>;
  updateDocument: (doctype: string, name: string, data: Record<string, unknown>) => Promise<unknown>;
}

export interface BookResult {
  /** De urenstaat waar de regel in terecht is gekomen. */
  name: string;
  /** True als er een nieuwe urenstaat is aangemaakt. */
  created: boolean;
}

/**
 * Boekt één regel: appenden aan de weekstaat, of er één aanmaken.
 *
 * Volgorde:
 *  1. `knownSheet` gebruiken als die bij déze week hoort (bespaart een lookup);
 *  2. anders `resolveWeekTimesheet` (concept-staat van die week);
 *  3. anders aanmaken.
 *
 * **Duplicaat-vangnet.** Loopt het aanmaken stuk op een bestaande naam, dan
 * wordt er *eerst opnieuw geresolved* — in de tussentijd kan een parallelle
 * boeking (ander tabblad, andere gebruiker) al een sheet hebben gemaakt die we
 * gewoon kunnen gebruiken. Levert dat niets op, dan is de naming-teller van de
 * instance achterhaald en heeft blind opnieuw proberen géén zin: Frappe draait
 * de tellerverhoging bij een mislukte insert mee terug, dus de volgende poging
 * kiest exact dezelfde naam. Daarom precies één herpoging, en anders een
 * leesbare uitleg (`duplicateNameHint`) in plaats van een stille stranding of
 * een oneindige lus.
 */
export async function bookTimeLog(
  params: {
    employee: string;
    company?: string;
    date: string;
    newLog: NewTimeLog;
    knownSheet?: { week: string; name: string } | null;
  },
  deps: BookDeps
): Promise<BookResult> {
  const { employee, company, date, newLog, knownSheet } = params;
  const week = bookingWeek(date);
  if (!employee) throw new Error("Kies een medewerker voordat je boekt.");
  if (week === null) throw new Error("Kies een geldige boekdatum.");

  const appendTo = async (name: string): Promise<BookResult> => {
    const existing = await deps.fetchDocument<{ time_logs?: Record<string, unknown>[] }>("Timesheet", name);
    await deps.updateDocument("Timesheet", name, buildAppendPayload(existing.time_logs, name, newLog, week));
    return { name, created: false };
  };

  const target =
    knownSheet && knownSheet.week === week
      ? knownSheet.name
      : await resolveWeekTimesheet(employee, date, deps.fetchList);
  if (target) return appendTo(target);

  try {
    const doc = await deps.createDocument<{ name: string }>(
      "Timesheet",
      buildCreatePayload({ employee, company, week, newLog })
    );
    return { name: doc.name, created: true };
  } catch (err) {
    if (!isDuplicateNameError(err)) throw err;
    const retry = await resolveWeekTimesheet(employee, date, deps.fetchList);
    if (retry) return appendTo(retry);
    throw new Error(duplicateNameHint(err));
  }
}
