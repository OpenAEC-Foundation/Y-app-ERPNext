/** Klanten waarvoor het werk eigen ontwikkeling is, en dus niet facturabel. */
const EIGEN_KLANTEN = ["OpenAEC Foundation"];

/**
 * Of uren op dit project standaard facturabel zijn.
 *
 * Niet bij interne projecten (nummer begint met 0000), projecten zonder klant
 * en eigen opensource-projecten. Is het klantveld niet geladen, dan is dat
 * geen bewijs dat er geen klant is en blijft het facturabel.
 */
export function isStandaardFacturabel(
  project: string,
  gegevens: { customer?: string | null } | undefined
): boolean {
  if (project.startsWith("0000")) return false;
  if (!gegevens || !("customer" in gegevens)) return true;
  return !!gegevens.customer && !EIGEN_KLANTEN.includes(gegevens.customer);
}
