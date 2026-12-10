import test from "node:test";
import assert from "node:assert/strict";
import { isStandaardFacturabel } from "./facturabel.ts";

test("project met een klant is facturabel", () => {
  assert.equal(isStandaardFacturabel("PROJ-0001", { customer: "Klant BV" }), true);
});

test("project zonder klant, intern of opensource is niet facturabel", () => {
  assert.equal(isStandaardFacturabel("PROJ-0090", { customer: "" }), false);
  assert.equal(isStandaardFacturabel("PROJ-0090", { customer: null }), false);
  assert.equal(isStandaardFacturabel("PROJ-0093", { customer: "OpenAEC Foundation" }), false);
  assert.equal(isStandaardFacturabel("0000-intern", { customer: "Klant BV" }), false);
});

test("klantveld niet geladen: blijft facturabel", () => {
  assert.equal(isStandaardFacturabel("PROJ-0001", {}), true);
  assert.equal(isStandaardFacturabel("PROJ-0001", undefined), true);
});
