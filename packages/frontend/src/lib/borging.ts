/**
 * Kwaliteitsborging in het veld: de borgingsmomenten van het model van XYZ
 * (`openaec_bouw.borging`) en het bewijs dat de uitvoerder op de bouw vastlegt.
 * Het scherm is dun: wat er gecontroleerd moet worden en wat telt als bewijs,
 * beslist het model.
 */
import { callMethod } from "./erpnext";
import type { Borgingsmoment } from "./borging-model";

export { nogNodig, teLaat } from "./borging-model";
export type { Borgingsmoment } from "./borging-model";


export interface Waarneming {
  soort: "Foto" | "Meting" | "Document" | "Opmerking";
  omschrijving?: string;
  meetwaarde?: number | null;
  eenheid?: string;
  voldoet?: "Ja" | "Nee" | "n.v.t.";
  breedte?: number | null;
  lengte?: number | null;
  bestandsnaam?: string;
  inhoud?: string;
}

export async function veldMomenten(alles: boolean): Promise<Borgingsmoment[]> {
  return ((await callMethod("openaec_bouw.borging.veld_momenten", { alles: alles ? 1 : 0 })) as Borgingsmoment[]) || [];
}

export async function legVast(moment: string, w: Waarneming, klaar = false): Promise<{ status: string; aantal: number }> {
  return (await callMethod("openaec_bouw.borging.leg_vast", { moment, ...w, klaar: klaar ? 1 : 0 })) as { status: string; aantal: number };
}

/** Een bestand als data-URL, voor het versturen naar het model. */
export function alsDataUrl(bestand: Blob): Promise<string> {
  return new Promise((ok, fout) => {
    const lezer = new FileReader();
    lezer.onload = () => ok(String(lezer.result));
    lezer.onerror = () => fout(lezer.error);
    lezer.readAsDataURL(bestand);
  });
}

/** De plek van de telefoon, of niets als die er niet is (binnen een paar seconden). */
export function plek(): Promise<{ breedte: number; lengte: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((ok) =>
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ breedte: p.coords.latitude, lengte: p.coords.longitude }),
      () => ok(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    ),
  );
}
