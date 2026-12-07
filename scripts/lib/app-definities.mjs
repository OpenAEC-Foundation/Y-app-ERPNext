/**
 * De definities van de Frappe-app, voor de scripts van de publicatieroute.
 *
 * Wat een site nodig heeft staat op twee plekken, elk één keer: de doctypes en
 * de velden op standaarddoctypes in het model van XYZ (openaec-xyz,
 * `apps/openaec_bouw/.../doctype/` en `data/laag.json`), de rechten en de
 * stamgegevens in `frappe-app/y_next/`.
 * De apps passen die definities toe bij de installatie; het
 * provisioneringsscript leest ze hier en zet ze via de REST-API op een site
 * zonder de apps.
 *
 * Waar het model staat: `XYZ_MODEL` (de map `doctype` van openaec_bouw), of
 * anders een checkout van openaec-xyz naast deze repo.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_PACKAGE = fileURLToPath(new URL("../../frappe-app/y_next/", import.meta.url));
const NAAST_DEZE_REPO = fileURLToPath(new URL("../../../openaec-xyz/apps/openaec_bouw/openaec_bouw/openaec_bouw/doctype/", import.meta.url));

/** De map met de doctypes van het model, of null als die er niet is. */
export function modelDir(env = process.env) {
  const dir = env.XYZ_MODEL || NAAST_DEZE_REPO;
  return existsSync(dir) ? dir : null;
}

/**
 * Leest een definitiebestand uit `frappe-app/y_next/setup/`.
 * @param {string} name — bijvoorbeeld "permissions.json"
 */
export function readSetup(name) {
  return JSON.parse(readFileSync(join(APP_PACKAGE, "setup", name), "utf8"));
}

/**
 * De velden die een onderdeel van XYZ op standaarddoctypes zet, uit
 * `data/laag.json` van het model; voor het scherm van Y: "scherm_y".
 * @param {string} onderdeel
 * @returns {Record<string, object[]>}
 */
export function readLaag(onderdeel, env = process.env) {
  const dir = modelDir(env);
  if (!dir) throw new Error("Het model van XYZ is niet gevonden: zet XYZ_MODEL op de map doctype van openaec_bouw");
  const laag = JSON.parse(readFileSync(join(dir, "..", "..", "data", "laag.json"), "utf8"));
  if (!laag[onderdeel]) throw new Error(`Onderdeel "${onderdeel}" staat niet in laag.json van XYZ`);
  return laag[onderdeel];
}

/**
 * Leest de definitie van een doctype uit het model van XYZ.
 * @param {string} folder — de mapnaam, bijvoorbeeld "vergaderverslag"
 */
export function readAppDoctype(folder) {
  const dir = modelDir();
  if (!dir) throw new Error("Het model van XYZ is niet gevonden: zet XYZ_MODEL op de map doctype van openaec_bouw");
  return JSON.parse(readFileSync(join(dir, folder, `${folder}.json`), "utf8"));
}

/** De eigenschappen van een doctype die de REST-route overneemt. */
const DOCTYPE_KEYS = ["autoname", "naming_rule", "issingle", "istable", "title_field", "track_changes", "sort_field", "sort_order"];

/**
 * Vlaggen die in elke rechtenrij expliciet moeten staan. In de app-definitie
 * ontbreekt een vlag die 0 is; de REST-route vult een ontbrekende vlag met de
 * standaardwaarde van DocPerm, en die is 1 voor write, create en delete.
 */
const PERMISSION_FLAGS = ["permlevel", "if_owner", "write", "create", "delete", "submit", "cancel", "amend"];

/**
 * Zet een doctype van de app om naar het maatwerk-doctype dat de REST-route
 * aanmaakt: zelfde naam, velden en rechten, maar in de module "Custom".
 * @param {object} appDoctype — de inhoud van `<doctype>.json` uit de app
 * @returns {object}
 */
export function toCustomDoctype(appDoctype) {
  const definition = { doctype: "DocType", name: appDoctype.name, module: "Custom", custom: 1 };
  for (const key of DOCTYPE_KEYS) {
    if (appDoctype[key] !== undefined) definition[key] = appDoctype[key];
  }
  definition.fields = (appDoctype.fields || []).map((field) => ({ ...field }));
  definition.permissions = (appDoctype.permissions || []).map((row) => {
    const filled = { ...row };
    for (const flag of PERMISSION_FLAGS) {
      if (filled[flag] === undefined) filled[flag] = 0;
    }
    return filled;
  });
  return definition;
}
