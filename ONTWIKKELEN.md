# Aan Y-Next bouwen

Dit stuk is voor wie op een nieuwe plek aan Y-Next begint. Het zegt waar alles staat, hoe Y samenhangt met XYZ en hoe
je bouwt, test en uitgeeft. De functies van de app staan in `README.md`, de architectuur van het scherm in `CLAUDE.md`.

## Waar staat wat

| Wat | Waar | Opmerking |
|---|---|---|
| De bron | deze repo, branch **`brainstorm`** | hier werk je; open PR's naar `brainstorm` |
| Het scherm (React) | `packages/frontend` | |
| De desktop-app (Tauri) | `packages/desktop` | |
| De Frappe-app `y_next` | `frappe-app/` | Python, API's, rechten; het gebouwde scherm komt in `frappe-app/y_next/public/app/` en staat niet in git |
| De uitgave | `OpenAEC-Foundation/y_next`, branch `version-16` | de inhoud van `frappe-app/` met het gebouwde scherm; daaruit installeert een bench |
| Het model | `OpenAECStudio/openaec-xyz`, `apps/openaec_bouw` | alle doctypes en velden van Y staan daar |

De branch `main` van deze repo is een oude gebouwde distributie. Werk daar niet op.

## Y en XYZ

Y-Next is een **scherm op het model van XYZ**. Sinds de samenvoeging heeft Y geen eigen doctypes en geen eigen velden
meer:

- De doctypes die Y gebruikte (`Y …`), staan in `openaec_bouw` onder een eigen naam. `openaec_bouw.scherm_y` weet welke.
- De velden op ERPNext-doctypes heten `xyz_…` en staan in `openaec_bouw.scherm_y.VELDEN`. `y_next` zet zelf geen velden;
  `frappe-app/y_next/setup/custom_fields.json` bestaat niet meer.
- Waar ERPNext het al kent, gebruikt Y het standaardveld: de referentie van de klant op een factuur is `po_no`, het
  bedrijf van een postvak `Email Account.company`.
- `y_next` vraagt `openaec_bouw` op de site (`required_apps` in `hooks.py`). Zonder XYZ weigert de migratie.

Voor jou betekent dat: **een nieuw gegeven voeg je toe in openaec-xyz**, niet hier. Hier lees en schrijf je het.
Verandert het model, dan gaan de PR in openaec-xyz en de PR hier samen uit.

Het script `scripts/provision-y-next.mjs` (inrichten zonder Python) leest de velden uit `data/laag.json` van XYZ; zet
`XYZ_MODEL` op de map `apps/openaec_bouw/openaec_bouw/openaec_bouw/doctype` van je kloon van openaec-xyz.

## Beginnen

Nodig: Node 20 of nieuwer, en voor de Frappe-app een bench met Frappe 16, ERPNext 16, Frappe HR 16 en `openaec_bouw`.

```bash
git clone https://github.com/OpenAEC-Foundation/Y-app-ERPNext.git
cd Y-app-ERPNext
git checkout brainstorm
npm install
npm run dev            # het scherm, tegen een ERPNext-site
```

De Frappe-app op een bench:

```bash
ln -s <pad-naar>/Y-app-ERPNext/frappe-app <bench>/apps/y_next
cd <bench>
./env/bin/pip install -e apps/y_next
echo y_next >> sites/apps.txt
bench --site <site> install-app y_next        # na openaec_bouw
```

Het scherm bouwen in de Frappe-app:

```bash
node scripts/build-frappe-app.mjs
```

De bouw vraagt de studio's CAD en Planner (`YNEXT_CAD_DIST`, `YNEXT_PLANNER_DIST` en de bijbehorende
`…_SOURCE_ARCHIVE`): die staan niet in deze repo. Neem ze over uit de laatste uitgave in `OpenAEC-Foundation/y_next`
(`y_next/public/app/studios/`).

Na het wisselen van code op een bench: `bench --site <site> clear-website-cache`, want de pagina `/y-next` wordt
gecachet.

## Testen

```bash
npm test                                   # scherm (node --test) en de scripts
npx tsc -p packages/frontend --noEmit      # typen
bench --site <site> run-tests --app y_next # de Frappe-app
```

De tests van de scripts die het model lezen, vragen `XYZ_MODEL` (zie boven).

## Uitgeven

1. Merge naar `brainstorm`; zet de versie (zie `CHANGELOG.md`).
2. Stel de distributie samen met `node scripts/release-frappe-app.mjs --doel <kloon van y_next>`; dat bouwt, test en
   kopieert `frappe-app/` met het gebouwde scherm.
3. Commit en tag (`v<versie>`) in `OpenAEC-Foundation/y_next`, branch `version-16`, en maak een release.
4. Voor de OpenAEC SuperCloud: zet de commit in `images/bench/externe-apps.txt` van openaec-supercloud. Alle
   omgevingen draaien op hetzelfde image, dus een versie die een nieuwere XYZ vraagt, gaat pas uit als XYZ op elke
   omgeving met Y staat.

## Afspraken

- **Niet pushen zonder te vragen** (zie `CLAUDE.md`).
- Geen geheimen, sitebackups of gegevens van gebruikers in git.
- Wijzig geen gebouwde bundels met de hand.
