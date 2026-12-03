import { test } from "node:test";
import assert from "node:assert/strict";
import { nogNodig, teLaat } from "./borging-model.ts";

test("nogNodig telt het bewijs dat er nog moet komen", () => {
  assert.equal(nogNodig({ aantal_bewijs: 2, aantal: 0 }), 2);
  assert.equal(nogNodig({ aantal_bewijs: 2, aantal: 3 }), 0);
  assert.equal(nogNodig({ aantal_bewijs: 2, aantal: 2 }, 1), 1); // een opmerking is geen bewijs
  assert.equal(nogNodig({ aantal: 0 }), 1);
});

test("teLaat: alleen een gepland moment van vóór vandaag", () => {
  assert.equal(teLaat({ gepland: "2026-12-01", status: "Gepland" }, "2026-12-04"), true);
  assert.equal(teLaat({ gepland: "2026-12-04", status: "Gepland" }, "2026-12-04"), false);
  assert.equal(teLaat({ gepland: "2026-12-01", status: "Afgekeurd" }, "2026-12-04"), false);
});
