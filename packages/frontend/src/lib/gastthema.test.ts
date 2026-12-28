import test from "node:test";
import assert from "node:assert/strict";
import { donkereAchtergrond, isDonker } from "./gastthema.ts";

test("donkere en lichte achtergronden", () => {
  assert.equal(isDonker([31, 46, 54, 255]), true);
  assert.equal(isDonker([19, 37, 45, 255]), true);
  assert.equal(isDonker([255, 255, 255, 255]), false);
  assert.equal(isDonker([240, 245, 247, 255]), false);
});

test("doorzichtige lagen tellen niet mee, de eerste dekkende wel", () => {
  assert.equal(donkereAchtergrond([[0, 0, 0, 0], [31, 46, 54, 255], [255, 255, 255, 255]]), true);
  assert.equal(donkereAchtergrond([[0, 0, 0, 0], [255, 255, 255, 255], [0, 0, 0, 255]]), false);
});

test("zonder dekkende achtergrond is de pagina licht", () => {
  assert.equal(donkereAchtergrond([[0, 0, 0, 0]]), false);
});
