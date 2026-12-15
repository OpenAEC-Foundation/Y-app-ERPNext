import test from "node:test";
import assert from "node:assert/strict";
import { plaatsMenu, randKeuze, volgendeKeuze } from "./contextmenu.ts";

test("het menu staat bij de aanwijzer als het past", () => {
  assert.deepEqual(plaatsMenu(100, 120, 200, 150, 1280, 800), { left: 100, top: 120 });
});

test("het menu schuift terug als het rechts of onder buiten het venster zou vallen", () => {
  assert.deepEqual(plaatsMenu(1250, 790, 200, 150, 1280, 800), { left: 1072, top: 642 });
});

test("het menu blijft binnen de marge, ook als het groter is dan het venster", () => {
  assert.deepEqual(plaatsMenu(0, 0, 200, 150, 1280, 800), { left: 8, top: 8 });
  assert.deepEqual(plaatsMenu(50, 50, 400, 900, 300, 600), { left: 8, top: 8 });
});

test("de pijltjes slaan uitgeschakelde keuzes over en lopen rond", () => {
  const uit = [false, true, false];
  assert.equal(volgendeKeuze(uit, 0, 1), 2);
  assert.equal(volgendeKeuze(uit, 2, 1), 0);
  assert.equal(volgendeKeuze(uit, 0, -1), 2);
  assert.equal(volgendeKeuze([true, true], 0, 1), -1);
  assert.equal(volgendeKeuze([false], 0, 1), 0);
});

test("de eerste en laatste kiesbare keuze", () => {
  assert.equal(randKeuze([true, false, false, true], "eerste"), 1);
  assert.equal(randKeuze([true, false, false, true], "laatste"), 2);
  assert.equal(randKeuze([true], "eerste"), -1);
});
