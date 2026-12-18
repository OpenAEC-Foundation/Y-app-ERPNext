import { test } from "node:test";
import assert from "node:assert/strict";
import { leesRavenBerichten } from "./berichten-raven.ts";
import { berichtenViaRaven } from "./mogelijkheden.ts";

test("alleen berichten in de vorm van het scherm komen door", () => {
  const goed = { name: "m1", counterpart: "anna@x.test", direction: "in", body: "Hoi", createdAt: "2026-12-18 10:00:00", read: false, sleutel: "m1" };
  assert.deepEqual(leesRavenBerichten([goed, { name: "m2" }, null, "tekst"]), [goed]);
  assert.deepEqual(leesRavenBerichten({ fout: true }), []);
});

test("het platform volgt wat de pagina meegeeft", () => {
  assert.equal(berichtenViaRaven({ berichten_platform: "raven" }), true);
  assert.equal(berichtenViaRaven({ berichten_platform: "y" }), false);
  assert.equal(berichtenViaRaven(null), false);
});
