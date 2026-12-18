/**
 * Berichten via Raven.
 *
 * Een omgeving kan Berichten door Raven laten lopen (`Instelling`
 * `berichten-platform` = `raven`; de pagina meldt het in
 * `y_next_mogelijkheden.berichten_platform`). Het scherm blijft hetzelfde: de
 * functies in `messages-erpnext.ts` schakelen dan door naar deze module, die
 * de serverfuncties uit `frappe-app/y_next/api/raven.py` aanroept. Die geven
 * de berichten al terug in de vorm die het scherm kent (`ErpMessage`), dus hier
 * staat alleen de controle van wat terugkomt.
 *
 * Verschillen met het eigen platform:
 * - een like is de 👍 van Raven op het bericht;
 * - verwijderen kan alleen bij je eigen berichten, en dan voor iedereen;
 * - een groep is een privékanaal in Raven.
 */

import { callMethod, callMethodWithForm } from "./erpnext.ts";
import type { OngelezenRij } from "./meldingen.ts";
import type { ErpMessage } from "./messages-erpnext.ts";
import type { Gebeurtenis, Groep } from "./berichten-groepen.ts";

function isBericht(waarde: unknown): waarde is ErpMessage {
  if (typeof waarde !== "object" || waarde === null) return false;
  const b = waarde as Record<string, unknown>;
  return typeof b.name === "string" && typeof b.counterpart === "string"
    && (b.direction === "in" || b.direction === "out")
    && typeof b.body === "string" && typeof b.createdAt === "string";
}

/** De berichten uit Raven; wat niet de verwachte vorm heeft, valt weg. */
export function leesRavenBerichten(antwoord: unknown): ErpMessage[] {
  return Array.isArray(antwoord) ? antwoord.filter(isBericht) : [];
}

export async function ravenBerichten(limiet: number): Promise<ErpMessage[]> {
  return leesRavenBerichten(await callMethod("raven_berichten", { limiet }));
}

export async function ravenStuur(aan: string, tekst: string, afbeelding?: File): Promise<void> {
  if (afbeelding) {
    const formulier = new FormData();
    formulier.append("file", afbeelding);
    formulier.append("aan", aan);
    if (tekst) formulier.append("tekst", tekst);
    await callMethodWithForm("raven_stuur_afbeelding", formulier);
    return;
  }
  await callMethod("raven_stuur", { aan, tekst });
}

/** Een groepsgebeurtenis: aanmaken, wijzigen of verlaten wordt een kanaal in Raven. */
export async function ravenGroep(groep: Groep, gebeurtenis: Gebeurtenis): Promise<void> {
  await callMethod("raven_groep", { groep, gebeurtenis });
}

export async function ravenLike(bericht: string, aan: boolean): Promise<void> {
  await callMethod("raven_like", { bericht, aan: aan ? 1 : 0 });
}

export async function ravenGelezen(namen: readonly string[]): Promise<void> {
  if (namen.length > 0) await callMethod("raven_gelezen", { namen });
}

export async function ravenVerwijderen(namen: readonly string[]): Promise<number> {
  if (namen.length === 0) return 0;
  const uit = (await callMethod("raven_verwijderen", { namen, voor: "iedereen" })) as { verwijderd?: number } | null;
  return uit?.verwijderd ?? 0;
}

export async function ravenOngelezen(): Promise<OngelezenRij[]> {
  const antwoord = await callMethod("raven_ongelezen", {});
  return Array.isArray(antwoord) ? (antwoord as OngelezenRij[]) : [];
}
