/**
 * Datum en begintijd van een vergaderverslag.
 *
 * Het scherm werkt met één waarde uit een `datetime-local`-invoer
 * ("2026-12-15T09:30"). Het model (XYZ, doctype Vergaderverslag) bewaart die
 * in twee velden: `meeting_date` (Date) en `begin` (Time). Frappe geeft een
 * Time terug als "9:30:00", zonder voorloopnul en soms met microseconden.
 *
 * 00:00 betekent hier "geen tijd ingevuld": een verslag zonder begintijd komt
 * zo uit het model, en het model zet een verslag mét begintijd in de agenda.
 * Daarom gaat 00:00 als leeg terug en komt er geen afspraak om middernacht.
 */

const GEEN_TIJD = "00:00";

/** "9:30:00" of "09:30:00.000000" naar "09:30"; iets anders naar "". */
export function tijdUitModel(begin: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec((begin || "").trim());
  if (!m) return "";
  const uur = Number(m[1]);
  const minuut = Number(m[2]);
  if (uur > 23 || minuut > 59) return "";
  return `${String(uur).padStart(2, "0")}:${m[2]}`;
}

/** De waarde voor de `datetime-local`-invoer uit de twee velden van het model. */
export function datumTijdUitModel(datum: string | null | undefined, begin: string | null | undefined): string {
  const dag = (datum || "").slice(0, 10);
  if (!dag) return "";
  return `${dag}T${tijdUitModel(begin) || GEEN_TIJD}`;
}

/** De twee velden van het model uit de waarde van de invoer. */
export function datumTijdNaarModel(waarde: string | null | undefined): { meeting_date: string; begin: string | null } {
  const tekst = waarde || "";
  const tijd = tijdUitModel(tekst.slice(11));
  return {
    meeting_date: tekst.slice(0, 10),
    begin: tijd && tijd !== GEEN_TIJD ? `${tijd}:00` : null,
  };
}

/** Of de waarde een ingevulde tijd draagt (alles behalve 00:00). */
export function heeftTijd(waarde: string | null | undefined): boolean {
  return datumTijdNaarModel(waarde).begin !== null;
}

/** Nu, in de tijd van de gebruiker, als waarde voor de invoer ("2026-12-15T14:42"). */
export function nuAlsInvoer(nu: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${nu.getFullYear()}-${p(nu.getMonth() + 1)}-${p(nu.getDate())}T${p(nu.getHours())}:${p(nu.getMinutes())}`;
}
