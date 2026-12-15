import test from "node:test";
import assert from "node:assert/strict";
import { datumTijdNaarModel, datumTijdUitModel, heeftTijd, nuAlsInvoer, tijdUitModel } from "./vergadertijd.ts";

test("de tijd van het model krijgt een voorloopnul en verliest de seconden", () => {
  assert.equal(tijdUitModel("9:30:00"), "09:30");
  assert.equal(tijdUitModel("14:05:00.000000"), "14:05");
  assert.equal(tijdUitModel(""), "");
  assert.equal(tijdUitModel(null), "");
  assert.equal(tijdUitModel("25:00:00"), "");
});

test("datum en begintijd worden samen de waarde van de invoer", () => {
  assert.equal(datumTijdUitModel("2026-12-15", "9:30:00"), "2026-12-15T09:30");
  assert.equal(datumTijdUitModel("2026-12-15", null), "2026-12-15T00:00");
  assert.equal(datumTijdUitModel("", "9:30:00"), "");
});

test("de ingevulde tijd gaat mee naar het model", () => {
  assert.deepEqual(datumTijdNaarModel("2026-12-15T09:30"), { meeting_date: "2026-12-15", begin: "09:30:00" });
  assert.deepEqual(datumTijdNaarModel("2026-12-15T14:05:30"), { meeting_date: "2026-12-15", begin: "14:05:00" });
});

test("00:00 of geen tijd blijft een verslag zonder begintijd", () => {
  assert.deepEqual(datumTijdNaarModel("2026-12-15T00:00"), { meeting_date: "2026-12-15", begin: null });
  assert.deepEqual(datumTijdNaarModel("2026-12-15"), { meeting_date: "2026-12-15", begin: null });
  assert.deepEqual(datumTijdNaarModel(""), { meeting_date: "", begin: null });
  assert.equal(heeftTijd("2026-12-15T00:00"), false);
  assert.equal(heeftTijd("2026-12-15T13:00"), true);
});

test("heen en terug blijft de tijd gelijk", () => {
  const model = datumTijdNaarModel("2026-12-15T16:45");
  assert.equal(datumTijdUitModel(model.meeting_date, model.begin), "2026-12-15T16:45");
});

test("een nieuw verslag begint op de plaatselijke tijd", () => {
  assert.equal(nuAlsInvoer(new Date(2026, 11, 15, 14, 42)), "2026-12-15T14:42");
  assert.equal(nuAlsInvoer(new Date(2026, 0, 5, 9, 3)), "2026-01-05T09:03");
});
