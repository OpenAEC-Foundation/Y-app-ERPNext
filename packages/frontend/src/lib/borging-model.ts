/** De rekenregels van de borging in het veld, zonder afhankelijkheden (te testen met node --test). */

export interface Borgingsmoment {
  name: string;
  omschrijving: string;
  plan: string;
  project?: string;
  project_naam?: string;
  bouwdeel?: string;
  bouwnummer?: string;
  fase?: string;
  gepland?: string;
  status: string;
  bewijs?: string;
  aantal_bewijs?: number;
  eis?: string;
  stoppunt?: number;
  aantal: number;
}

/** Hoeveel bewijs er nog ontbreekt voor een moment (opmerkingen tellen niet). */
export function nogNodig(m: Pick<Borgingsmoment, "aantal_bewijs" | "aantal">, opmerkingen = 0): number {
  return Math.max(0, (m.aantal_bewijs || 1) - Math.max(0, m.aantal - opmerkingen));
}

/** Te laat: gepland vóór vandaag en nog niet uitgevoerd. `vandaag` als JJJJ-MM-DD. */
export function teLaat(m: Pick<Borgingsmoment, "gepland" | "status">, vandaag: string): boolean {
  return m.status === "Gepland" && !!m.gepland && m.gepland < vandaag;
}
