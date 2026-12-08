/**
 * Videobellen in de eigen omgeving.
 *
 * Draait Y-Next in een omgeving van de OpenAEC SuperCloud, dan heeft die een
 * eigen Jitsi Meet. Een afspraak krijgt daar een vaste link
 * (`/vergadering?k=…`): een collega die hem opent, komt binnen met zijn eigen
 * naam, een genodigde van buiten als gast.
 *
 * Staat Y-Next ergens anders (geen `openaec_beheer` op de site) of staat
 * videobellen in de omgeving uit, dan geeft `vergaderlinkVoor` null en valt
 * de agenda terug op een kamer op meet.jit.si.
 */

/** Roept een methode van de site aan; in de app is dat `callMethod` uit erpnext.ts. */
export type Aanroep = (methode: string, args: Record<string, unknown>) => Promise<unknown>;

const METHODE = "openaec_beheer.videobellen.vergaderlink";

/** De openbare kamer, voor een Y-Next zonder eigen videobellen. */
export function openbareKamer(kamer: string): string {
  return `https://meet.jit.si/${kamer}`;
}

/** Het adres uit het antwoord van de omgeving, of null als dat er niet in staat. */
export function adresUitAntwoord(antwoord: unknown): string | null {
  if (!antwoord || typeof antwoord !== "object") return null;
  const adres = (antwoord as { adres?: unknown }).adres;
  return typeof adres === "string" && /^https?:\/\/[^\s]+\/vergadering\?/.test(adres) ? adres : null;
}

/**
 * De vaste link voor een afspraak op `datum` (JJJJ-MM-DD), of null als deze
 * omgeving geen eigen videobellen heeft. Gooit nooit: een afspraak opslaan
 * mag niet mislukken omdat videobellen even niet bereikbaar is.
 *
 * De aanroep komt van buiten, zodat deze module zonder browser te testen is.
 */
export async function vergaderlinkVoor(roep: Aanroep, kamer: string, datum?: string): Promise<string | null> {
  if (!kamer.trim()) return null;
  try {
    return adresUitAntwoord(await roep(METHODE, { kamer, ...(datum ? { tot: `${datum} 23:59:59` } : {}) }));
  } catch {
    return null;
  }
}
