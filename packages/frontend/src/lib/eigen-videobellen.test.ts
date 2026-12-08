import { test } from "node:test";
import assert from "node:assert/strict";
import { adresUitAntwoord, openbareKamer, vergaderlinkVoor } from "./eigen-videobellen.ts";

test("het adres van de omgeving wordt overgenomen", () => {
  const adres = "https://bureau.voorbeeld.test/vergadering?k=overleg&t=1800000000&h=abc";
  assert.equal(adresUitAntwoord({ kamer: "bureau-overleg", naam: "overleg", adres }), adres);
});

test("een antwoord zonder bruikbaar adres telt niet", () => {
  assert.equal(adresUitAntwoord(null), null);
  assert.equal(adresUitAntwoord({}), null);
  assert.equal(adresUitAntwoord({ adres: 12 }), null);
  assert.equal(adresUitAntwoord({ adres: "javascript:alert(1)" }), null);
  assert.equal(adresUitAntwoord({ adres: "https://bureau.voorbeeld.test/iets-anders" }), null);
});

test("zonder eigen videobellen: een kamer op meet.jit.si", () => {
  assert.equal(openbareKamer("3xz-2892-overleg"), "https://meet.jit.si/3xz-2892-overleg");
});

test("de omgeving wordt gevraagd met de kamer en het einde van de dag van de afspraak", async () => {
  const gezien: unknown[] = [];
  const adres = "https://bureau.voorbeeld.test/vergadering?k=overleg&t=1&h=a";
  const uit = await vergaderlinkVoor(async (methode, args) => { gezien.push(methode, args); return { adres }; }, "overleg", "2027-01-15");
  assert.equal(uit, adres);
  assert.deepEqual(gezien, ["openaec_beheer.videobellen.vergaderlink", { kamer: "overleg", tot: "2027-01-15 23:59:59" }]);
});

test("geen eigen videobellen of een fout: null, zodat de agenda terugvalt", async () => {
  assert.equal(await vergaderlinkVoor(async () => { throw new Error("404"); }, "overleg"), null);
  assert.equal(await vergaderlinkVoor(async () => ({}), "overleg"), null);
  assert.equal(await vergaderlinkVoor(async () => ({ adres: "x" }), "  "), null);
});
