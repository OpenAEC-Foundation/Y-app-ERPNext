/**
 * Rekenwerk voor een contextmenu: waar het komt te staan en welke keuze de
 * pijltjestoetsen aanwijzen. Los van React, zodat het te testen is.
 */

/**
 * De linkerbovenhoek van een menu bij de muisaanwijzer, zó dat het hele menu
 * binnen het venster blijft. Past het niet rechts of onder de aanwijzer, dan
 * schuift het terug tot het past; een menu dat groter is dan het venster
 * begint bij de marge.
 */
export function plaatsMenu(
  x: number, y: number,
  breedte: number, hoogte: number,
  vensterBreedte: number, vensterHoogte: number,
  marge: number = 8,
): { left: number; top: number } {
  const maxLeft = Math.max(marge, vensterBreedte - breedte - marge);
  const maxTop = Math.max(marge, vensterHoogte - hoogte - marge);
  return {
    left: Math.min(Math.max(marge, x), maxLeft),
    top: Math.min(Math.max(marge, y), maxTop),
  };
}

/**
 * De volgende kiesbare keuze vanaf `huidig`, in de gegeven richting, met
 * omloop. Uitgeschakelde keuzes worden overgeslagen. Geeft -1 als er niets te
 * kiezen valt.
 */
export function volgendeKeuze(uitgeschakeld: readonly boolean[], huidig: number, richting: 1 | -1): number {
  const n = uitgeschakeld.length;
  for (let stap = 1; stap <= n; stap++) {
    const i = (((huidig + richting * stap) % n) + n) % n;
    if (!uitgeschakeld[i]) return i;
  }
  return -1;
}

/** De eerste (of laatste) kiesbare keuze, of -1. */
export function randKeuze(uitgeschakeld: readonly boolean[], kant: "eerste" | "laatste"): number {
  return kant === "eerste"
    ? volgendeKeuze(uitgeschakeld, -1, 1)
    : volgendeKeuze(uitgeschakeld, uitgeschakeld.length, -1);
}
