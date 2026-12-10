import test from "node:test";
import assert from "node:assert/strict";
import {
  bookTimeLog,
  bookingWeek,
  buildAppendPayload,
  buildCreatePayload,
  duplicateNameHint,
  isDuplicateNameError,
  normalizeExistingTimeLogs,
  resolveWeekTimesheet,
  weekEnd,
  weekSheetFilters,
  type BookDeps,
  type FetchListFn,
} from "./week-timesheet.ts";

/* ─── week-bepaling ─── */

test("bookingWeek: geeft de maandag, ook op zondag en met tijd erachter", () => {
  assert.equal(bookingWeek("2026-12-07"), "2026-12-07");
  assert.equal(bookingWeek("2026-12-10 09:00:00"), "2026-12-07");
  assert.equal(bookingWeek("2026-12-13"), "2026-12-07");
  assert.equal(bookingWeek("2026-12-14"), "2026-12-14");
});

test("bookingWeek: een week over de jaarwisseling is één week", () => {
  assert.equal(bookingWeek("2026-12-31"), "2026-12-28");
  assert.equal(bookingWeek("2027-01-02"), "2026-12-28");
  assert.equal(weekEnd("2026-12-28"), "2027-01-03");
});

test("bookingWeek: weigert onbruikbare invoer", () => {
  for (const bad of ["", "vandaag", "26-08-2026", "2026-13-01", "2026-08-00", "2026-02-30", null, undefined, 20260826]) {
    assert.equal(bookingWeek(bad as unknown as string), null, `verwacht null voor ${String(bad)}`);
  }
});

test("weekSheetFilters: alleen concepten die helemaal binnen de week vallen", () => {
  assert.deepEqual(weekSheetFilters("HR-EMP-00002", "2026-12-07"), [
    ["employee", "=", "HR-EMP-00002"],
    ["docstatus", "=", 0],
    ["start_date", ">=", "2026-12-07"],
    ["end_date", "<=", "2026-12-13"],
  ]);
});

/* ─── resolve (gemockte fetch) ─── */

function mockFetchList(rows: Record<string, unknown>[], calls: unknown[][] = []): FetchListFn {
  return (async (doctype: string, options: Record<string, unknown>) => {
    calls.push([doctype, options]);
    return rows;
  }) as unknown as FetchListFn;
}

test("resolveWeekTimesheet: zoekt het concept van de week van de boekdatum", async () => {
  const calls: unknown[][] = [];
  const name = await resolveWeekTimesheet("HR-EMP-00002", "2026-08-26", mockFetchList([{ name: "TS-2026-00007" }], calls));
  assert.equal(name, "TS-2026-00007");
  assert.equal(calls.length, 1);
  const options = (calls[0] as [string, Record<string, unknown>])[1];
  assert.deepEqual(options.filters, weekSheetFilters("HR-EMP-00002", "2026-08-24"));
});

test("resolveWeekTimesheet: niets gevonden → null (aanroeper maakt er een aan)", async () => {
  assert.equal(await resolveWeekTimesheet("HR-EMP-00002", "2026-08-26", mockFetchList([])), null);
});

test("resolveWeekTimesheet: lege medewerker of onbruikbare datum doet géén request", async () => {
  const calls: unknown[][] = [];
  const fetchList = mockFetchList([{ name: "TS-X" }], calls);
  assert.equal(await resolveWeekTimesheet("", "2026-08-26", fetchList), null);
  assert.equal(await resolveWeekTimesheet("HR-EMP-00002", "onzin", fetchList), null);
  assert.equal(calls.length, 0);
});

test("resolveWeekTimesheet: een falende lookup blokkeert de boeking niet", async () => {
  const failing = (async () => {
    throw new Error("ERPNext API error: 500");
  }) as unknown as FetchListFn;
  assert.equal(await resolveWeekTimesheet("HR-EMP-00002", "2026-08-26", failing), null);
});

/* ─── payloads ─── */

const LOG_A = {
  name: "row-a",
  activity_type: "Execution",
  from_time: "2026-03-02 09:00:00",
  to_time: "2026-03-02 10:00:00",
  hours: 1,
  project: "PROJ-0029",
  task: "TASK-0001",
  description: "eerste",
  is_billable: 1,
  // afgeleide/permlevel-1-velden die NIET mee mogen
  billing_hours: 1,
  costing_amount: 42,
};

test("normalizeExistingTimeLogs: houdt name + child-metadata en laat afgeleide velden weg", () => {
  const out = normalizeExistingTimeLogs([LOG_A], "TS-2026-00007");
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], {
    name: "row-a",
    doctype: "Timesheet Detail",
    parent: "TS-2026-00007",
    parenttype: "Timesheet",
    parentfield: "time_logs",
    activity_type: "Execution",
    from_time: "2026-03-02 09:00:00",
    to_time: "2026-03-02 10:00:00",
    hours: 1,
    project: "PROJ-0029",
    task: "TASK-0001",
    description: "eerste",
    is_billable: 1,
  });
});

test("normalizeExistingTimeLogs: gooit lege regels weg (ERPNext weigert 0-uren-rijen)", () => {
  const out = normalizeExistingTimeLogs(
    [LOG_A, { name: "leeg", from_time: "", hours: 0 }, { name: "geen-uren", from_time: "2026-03-03 09:00:00", hours: 0 }],
    "TS-2026-00007"
  );
  assert.deepEqual(out.map((l) => l.name), ["row-a"]);
});

test("normalizeExistingTimeLogs: verdraagt een ontbrekende of lege tabel", () => {
  assert.deepEqual(normalizeExistingTimeLogs(undefined, "TS-1"), []);
  assert.deepEqual(normalizeExistingTimeLogs(null, "TS-1"), []);
  assert.deepEqual(normalizeExistingTimeLogs([], "TS-1"), []);
});

test("buildAppendPayload: nieuwe regel komt achter de bestaande, mét de weektitel", () => {
  const newLog = { activity_type: "Execution", from_time: "2026-06-01 09:00:00", to_time: "2026-06-01 11:00:00", hours: 2 };
  const payload = buildAppendPayload([LOG_A], "TS-2026-00007", newLog, "2026-06-01");
  assert.equal(payload.time_logs.length, 2);
  assert.equal(payload.time_logs[0].name, "row-a");
  assert.equal(payload.time_logs[1], newLog);
  assert.equal(payload.title, "Urenstaat week van 2026-06-01");
  // start_date/end_date zijn read-only en worden door ERPNext zelf afgeleid.
  assert.deepEqual(Object.keys(payload).sort(), ["time_logs", "title"]);
});

test("buildCreatePayload: zet de weektitel en stuurt company alleen als die bekend is", () => {
  const newLog = { hours: 1 };
  assert.deepEqual(buildCreatePayload({ employee: "HR-EMP-00002", company: "OpenAEC Studio BV", week: "2026-08-24", newLog }), {
    employee: "HR-EMP-00002",
    title: "Urenstaat week van 2026-08-24",
    time_logs: [newLog],
    company: "OpenAEC Studio BV",
  });
  assert.deepEqual(buildCreatePayload({ employee: "HR-EMP-00002", week: "2026-08-24", newLog }), {
    employee: "HR-EMP-00002",
    title: "Urenstaat week van 2026-08-24",
    time_logs: [newLog],
  });
});

test("buildCreatePayload: stuurt nooit start_date/end_date mee (read-only in ERPNext)", () => {
  const payload = buildCreatePayload({ employee: "HR-EMP-00002", week: "2026-08-24", newLog: { hours: 1 } });
  assert.equal("start_date" in payload, false);
  assert.equal("end_date" in payload, false);
});

/* ─── duplicaat-herkenning ─── */

test("isDuplicateNameError: herkent Frappe's duplicaat-melding in beide vormen", () => {
  assert.equal(isDuplicateNameError(new Error("Timesheet TS-2026-00012 already exists")), true);
  assert.equal(
    isDuplicateNameError(new Error("frappe.exceptions.DuplicateEntryError: ('Timesheet', 'TS-2026-00012')")),
    true
  );
  assert.equal(isDuplicateNameError("Timesheet TS-2026-00012 already exists"), true);
});

test("isDuplicateNameError: andere fouten zijn géén duplicaat", () => {
  assert.equal(isDuplicateNameError(new Error("Row 1: From Time and To Time is overlapping with TS-2026-00007")), false);
  assert.equal(isDuplicateNameError(new Error("ERPNext API error: 403")), false);
  assert.equal(isDuplicateNameError(null), false);
  assert.equal(isDuplicateNameError(undefined), false);
});

test("duplicateNameHint: noemt de naam én wijst naar de tellerinstelling", () => {
  const hint = duplicateNameHint(new Error("Timesheet TS-2026-00012 already exists"));
  assert.match(hint, /TS-2026-00012/);
  assert.match(hint, /Document Naming Settings/);
  // Ook zonder herkenbare naam blijft de melding bruikbaar.
  assert.match(duplicateNameHint(new Error("DuplicateEntryError")), /Document Naming Settings/);
});

/* ─── bookTimeLog: het hele boekpad ─── */

interface BookCalls {
  list: unknown[][];
  fetched: string[];
  updated: [string, Record<string, unknown>][];
  created: Record<string, unknown>[];
}

function mockBookDeps(opts: {
  lookups?: Record<string, unknown>[][];
  existingLogs?: Record<string, unknown>[];
  createError?: Error;
  createdName?: string;
}): { deps: BookDeps; calls: BookCalls } {
  const calls: BookCalls = { list: [], fetched: [], updated: [], created: [] };
  let i = 0;
  const deps: BookDeps = {
    fetchList: (async (doctype: string, options: unknown) => {
      calls.list.push([doctype, options]);
      return (opts.lookups ?? [])[i++] ?? [];
    }) as unknown as FetchListFn,
    fetchDocument: (async (_dt: string, name: string) => {
      calls.fetched.push(name);
      return { time_logs: opts.existingLogs ?? [] };
    }) as BookDeps["fetchDocument"],
    createDocument: (async (_dt: string, data: Record<string, unknown>) => {
      calls.created.push(data);
      if (opts.createError) throw opts.createError;
      return { name: opts.createdName ?? "TS-2026-00301" };
    }) as BookDeps["createDocument"],
    updateDocument: async (_dt: string, name: string, data: Record<string, unknown>) => {
      calls.updated.push([name, data]);
      return null;
    },
  };
  return { deps, calls };
}

const NEW_LOG = { from_time: "2026-08-26 09:00:00", to_time: "2026-08-26 10:00:00", hours: 1 };

test("bookTimeLog: bestaande weekstaat → append, geen create", async () => {
  const { deps, calls } = mockBookDeps({ lookups: [[{ name: "TS-2026-00301" }]], existingLogs: [LOG_A] });
  const res = await bookTimeLog({ employee: "HR-EMP-00002", date: "2026-08-26", newLog: NEW_LOG }, deps);
  assert.deepEqual(res, { name: "TS-2026-00301", created: false });
  assert.deepEqual(calls.created, []);
  assert.deepEqual(calls.fetched, ["TS-2026-00301"]);
  const [name, payload] = calls.updated[0];
  assert.equal(name, "TS-2026-00301");
  assert.equal((payload.time_logs as unknown[]).length, 2);
  assert.equal(payload.title, "Urenstaat week van 2026-08-24");
});

test("bookTimeLog: knownSheet van dezelfde week bespaart de lookup", async () => {
  const { deps, calls } = mockBookDeps({ lookups: [[{ name: "TS-ANDERS" }]] });
  const res = await bookTimeLog(
    { employee: "HR-EMP-00002", date: "2026-08-26", newLog: NEW_LOG, knownSheet: { week: "2026-08-24", name: "TS-2026-00301" } },
    deps
  );
  assert.equal(res.name, "TS-2026-00301");
  assert.equal(calls.list.length, 0);
});

test("bookTimeLog: knownSheet van een ándere week wordt genegeerd", async () => {
  const { deps, calls } = mockBookDeps({ lookups: [[{ name: "TS-2025-00099" }]] });
  const res = await bookTimeLog(
    { employee: "HR-EMP-00002", date: "2026-08-31", newLog: NEW_LOG, knownSheet: { week: "2026-08-24", name: "TS-2026-00301" } },
    deps
  );
  assert.equal(res.name, "TS-2025-00099");
  assert.equal(calls.list.length, 1);
});

test("bookTimeLog: nog geen weekstaat → create met de weektitel", async () => {
  const { deps, calls } = mockBookDeps({ lookups: [[], []], createdName: "TS-2026-00301" });
  const res = await bookTimeLog(
    { employee: "HR-EMP-00002", company: "OpenAEC Studio BV", date: "2026-08-26", newLog: NEW_LOG },
    deps
  );
  assert.deepEqual(res, { name: "TS-2026-00301", created: true });
  assert.deepEqual(calls.created[0], {
    employee: "HR-EMP-00002",
    company: "OpenAEC Studio BV",
    title: "Urenstaat week van 2026-08-24",
    time_logs: [NEW_LOG],
  });
});

test("bookTimeLog: duplicaat bij create → één herpoging via een nieuwe lookup, dan append", async () => {
  // Scenario: parallelle boeking maakte net een sheet aan; de tweede lookup
  // vindt hem alsnog.
  const { deps, calls } = mockBookDeps({
    lookups: [[], [{ name: "TS-2026-00301" }]],
    createError: new Error("Timesheet TS-2026-00012 already exists"),
  });
  const res = await bookTimeLog({ employee: "HR-EMP-00002", date: "2026-08-26", newLog: NEW_LOG }, deps);
  assert.deepEqual(res, { name: "TS-2026-00301", created: false });
  assert.equal(calls.created.length, 1, "precies één create-poging, geen lus");
  assert.equal(calls.updated.length, 1);
});

test("bookTimeLog: duplicaat zonder bruikbare sheet → leesbare tellerfout, geen lus", async () => {
  // Dit is de teller-desync: blind opnieuw proberen heeft geen zin omdat
  // Frappe de tellerverhoging bij een mislukte insert terugdraait.
  const { deps, calls } = mockBookDeps({
    lookups: [[], []],
    createError: new Error("Timesheet TS-2026-00012 already exists"),
  });
  await assert.rejects(
    () => bookTimeLog({ employee: "HR-EMP-00002", date: "2026-08-26", newLog: NEW_LOG }, deps),
    (err: Error) => /TS-2026-00012/.test(err.message) && /Document Naming Settings/.test(err.message)
  );
  assert.equal(calls.created.length, 1);
});

test("bookTimeLog: een niet-duplicaat-fout gaat ongemoeid door naar de aanroeper", async () => {
  const { deps, calls } = mockBookDeps({
    lookups: [[], []],
    createError: new Error("Row 1: From Time and To Time is overlapping with TS-2026-00007"),
  });
  await assert.rejects(
    () => bookTimeLog({ employee: "HR-EMP-00002", date: "2026-08-26", newLog: NEW_LOG }, deps),
    /overlapping/
  );
  assert.equal(calls.list.length, 1, "geen extra resolve-poging bij een gewone validatiefout");
});

test("bookTimeLog: lege medewerker of onbruikbare datum gooit vóór elke call", async () => {
  const { deps, calls } = mockBookDeps({ lookups: [[{ name: "TS-X" }]] });
  await assert.rejects(() => bookTimeLog({ employee: "", date: "2026-08-26", newLog: NEW_LOG }, deps), /medewerker/);
  await assert.rejects(() => bookTimeLog({ employee: "E1", date: "onzin", newLog: NEW_LOG }, deps), /boekdatum/);
  assert.equal(calls.list.length, 0);
});
