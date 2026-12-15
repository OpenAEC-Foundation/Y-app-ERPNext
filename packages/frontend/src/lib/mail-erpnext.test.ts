import { test } from "node:test";
import assert from "node:assert/strict";
import { invalidateCache } from "./erpnext.ts";
import { resetSessionUserCache } from "./session.ts";
import {
  listVirtualFolders,
  listMailboxMessages,
  listMailboxMessagesPaged,
  searchByAttachment,
  searchMessages,
  searchByConnections,
  voegZoekresultatenSamen,
  getMessageBody,
  markRead,
  markUnread,
  moveToTrash,
  restoreFromTrash,
  deleteForever,
  bulkMoveToTrash,
  bulkRestoreFromTrash,
  bulkDeleteForever,
  bulkMarkRead,
  bulkMarkUnread,
  getConversation,
  getSignature,
  resetSignatureCache,
  getQueueStatusFor,
  listCustomFolders,
  createCustomFolder,
  deleteCustomFolder,
  tagMessage,
  untagMessage,
  sendMail,
  linkToDocument,
  unseenCount,
  hasEnabledEmailAccount,
  MAIL_FOLDER_TRASH,
  MAIL_FOLDER_HANDLED,
  markHandled,
  markUnhandled,
  bulkMarkHandled,
  bulkMarkUnhandled,
  namenInPrullenbak,
  ongelezenInPrullenbak,
  prullenbakStand,
  isHandledStatus,
  filterUnhandled,
  fetchThreadCompanions,
} from "./mail-erpnext.ts";

interface RecordedCall {
  url: string;
  init?: RequestInit;
}

function installFetchMock(
  handler: (url: string, init?: RequestInit) => { status: number; body: unknown }
): { calls: RecordedCall[]; restore: () => void } {
  const calls: RecordedCall[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init });
    const { status, body } = handler(url, init);
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = original; } };
}

/** Parse a JSON-encoded query parameter (fields / filters / or_filters). */
function queryJson(url: string, param: string): unknown {
  const m = new RegExp(`[?&]${param}=([^&]+)`).exec(url);
  return m ? JSON.parse(decodeURIComponent(m[1])) : undefined;
}

/**
 * erpnext.ts houdt een afgeronde request nog 100 ms in zijn in-flight-
 * dedupmap. Tests die dezelfde URL met een ánder antwoord opnieuw moeten
 * bevragen, moeten dat venster dus uitzitten — `invalidateCache` raakt
 * alleen de responscache, niet de dedupmap.
 */
function settleFetchDedup(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 120));
}

function filtersOf(url: string): unknown[][] {
  return (queryJson(url, "filters") as unknown[][] | undefined) ?? [];
}

function hasFilter(url: string, field: string, op: string, value: unknown): boolean {
  return filtersOf(url).some(
    (f) => Array.isArray(f) && f[0] === field && f[1] === op && String(f[2]) === String(value)
  );
}

/** Waarde van de eerste filter op `field` (bv. de lijst achter een `in`). */
function filterValue(url: string, field: string): unknown {
  const f = filtersOf(url).find((x) => Array.isArray(x) && x[0] === field);
  return Array.isArray(f) ? f[2] : undefined;
}

function orFiltersOf(url: string): unknown[][] {
  return (queryJson(url, "or_filters") as unknown[][] | undefined) ?? [];
}

function hasOrFilter(url: string, field: string, value: unknown): boolean {
  return orFiltersOf(url).some(
    (f) => Array.isArray(f) && f[0] === field && f[1] === "like" && f[2] === value
  );
}

/**
 * Deterministic backend stub shared by the folder/count tests: identical
 * request URLs must always produce identical answers, because erpnext.ts
 * caches GET responses for 30s across calls (and therefore across tests).
 */
function countFor(url: string): number {
  const doctypeMatch = /doctype=([^&]+)/.exec(url);
  const doctype = doctypeMatch ? decodeURIComponent(doctypeMatch[1]) : "";
  if (doctype !== "Communication") return 0;
  const filters = filtersOf(url);
  const isTrash = filters.some((f) => Array.isArray(f) && f[0] === "email_status" && f[1] === "=");
  if (isTrash) return 3;
  const isHandled = filters.some((f) => Array.isArray(f) && f[0] === "status" && f[1] === "=");
  if (isHandled) return 5;
  const isProject = filters.some((f) => Array.isArray(f) && f[0] === "reference_name");
  return isProject ? 2 : 7;
}

test("listVirtualFolders: alleen de vaste mappen (projecten zijn connecties, geen mappen), tellingen via get_count (nooit een SQL-aggregate)", async () => {
  invalidateCache("Tag");
  await settleFetchDedup();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.client.get_count")) {
      return { status: 200, body: { message: countFor(url) } };
    }
    if (url.startsWith("/api/resource/Tag")) return rowsBody([]);
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const folders = await listVirtualFolders();

    const inbox = folders.find((f) => f.kind === "inbox");
    const sent = folders.find((f) => f.kind === "sent");
    const unread = folders.find((f) => f.kind === "unread");
    const trash = folders.find((f) => f.kind === "trash");
    assert.ok(inbox && sent && unread && trash);
    assert.equal(inbox.id, "INBOX");
    assert.equal(sent.id, "Sent");
    assert.equal(unread.id, "unread");
    assert.equal(trash.id, MAIL_FOLDER_TRASH);
    assert.equal(inbox.unseen, 7);
    assert.equal(unread.unseen, 7);
    assert.equal(sent.unseen, 0);
    // De Prullenbak telt zijn eigen ongelezen berichten, niet die van INBOX.
    assert.equal(trash.unseen, 3);

    // "Afgehandeld" telt een TOTAAL, geen ongelezen: de map bestaat per
    // definitie uit mail die je al gezien en afgevinkt hebt.
    const handled = folders.find((f) => f.kind === "handled");
    assert.ok(handled);
    assert.equal(handled.id, MAIL_FOLDER_HANDLED);
    assert.equal(handled.unseen, 0);
    assert.equal(handled.total, 5);

    // Projecten horen sinds de connectiekolom niet meer in de mappenlijst: ze
    // zijn een gekoppeld document, net als een klant of een inkoopfactuur.
    assert.equal(folders.filter((f) => f.kind === "project").length, 0);
    // ... en er wordt dus ook geen projectdiscovery meer gedaan.
    assert.ok(!mock.calls.some((c) => c.url.startsWith("/api/resource/Project")));

    // Geen enkele call mag een SQL-aggregate in `fields` smokkelen (417 op v16).
    for (const call of mock.calls) {
      assert.doesNotMatch(call.url, /count%28|count\(/i);
    }
  } finally {
    mock.restore();
    invalidateCache("Tag");
  }
});

test("listMailboxMessages: INBOX filtert op Received en mapt Communication-velden naar ErpMailMessage", async () => {
  const mock = installFetchMock(() => ({
    status: 200,
    body: {
      data: [
        {
          name: "COMM-0001",
          subject: "Offerte",
          sender: "jan@example.com",
          sender_full_name: "Jan Jansen",
          recipients: "info@open-aec.com",
          cc: "piet@example.com",
          communication_date: "2026-07-30 09:12:00",
          seen: 0,
          has_attachment: 1,
          in_reply_to: "COMM-0000",
          reference_doctype: "Project",
          reference_name: "PROJ-0001",
        },
      ],
    },
  }));
  try {
    const msgs = await listMailboxMessages("INBOX", { limit: 25, start: 50 });
    assert.equal(msgs.length, 1);
    assert.deepEqual(msgs[0], {
      name: "COMM-0001",
      subject: "Offerte",
      sender: "jan@example.com",
      senderName: "Jan Jansen",
      recipients: "info@open-aec.com",
      cc: "piet@example.com",
      date: "2026-07-30 09:12:00",
      seen: false,
      handled: false,
      folder: "INBOX",
      hasAttachments: true,
      inReplyTo: "COMM-0000",
      reference: { doctype: "Project", name: "PROJ-0001" },
    });

    const url = mock.calls[0].url;
    assert.match(url, /^\/api\/resource\/Communication\?/);
    assert.ok(hasFilter(url, "communication_type", "=", "Communication"));
    assert.ok(hasFilter(url, "sent_or_received", "=", "Received"));
    // Weggegooide mail hoort in geen enkele gewone map thuis.
    assert.ok(hasFilter(url, "email_status", "!=", "Trash"));
    assert.match(url, /limit_page_length=25/);
    assert.match(url, /limit_start=50/);
    assert.match(url, /order_by=communication_date\+desc|order_by=communication_date%20desc/);
    assert.equal(mock.calls[0].init?.credentials, "same-origin");
  } finally {
    mock.restore();
  }
});

test("listMailboxMessages: Sent, unread en projectmap gebruiken hun eigen filters", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: [] } }));
  try {
    await listMailboxMessages("Sent");
    assert.ok(hasFilter(mock.calls[0].url, "sent_or_received", "=", "Sent"));

    await listMailboxMessages("unread");
    assert.ok(hasFilter(mock.calls[1].url, "sent_or_received", "=", "Received"));
    assert.ok(hasFilter(mock.calls[1].url, "seen", "=", 0));

    await listMailboxMessages("project:PROJ-0007");
    assert.ok(hasFilter(mock.calls[2].url, "reference_doctype", "=", "Project"));
    assert.ok(hasFilter(mock.calls[2].url, "reference_name", "=", "PROJ-0007"));

    await listMailboxMessages("tag:Klanten");
    assert.ok(hasFilter(mock.calls[3].url, "_user_tags", "like", "%mail/Klanten%"));

    // Élke van die mappen sluit de prullenbak uit — anders zou een
    // weggegooide mail per map iets anders betekenen.
    for (const call of mock.calls) {
      assert.ok(hasFilter(call.url, "email_status", "!=", "Trash"), call.url);
    }
  } finally {
    mock.restore();
  }
});

test("listMailboxMessages: de Prullenbak filtert op email_status=Trash en beperkt de richting NIET", async () => {
  const mock = installFetchMock(() => ({
    status: 200,
    body: {
      data: [
        { name: "COMM-TR-1", subject: "Weg", communication_date: "2026-07-01 10:00:00", seen: 1 },
      ],
    },
  }));
  try {
    const msgs = await listMailboxMessages(MAIL_FOLDER_TRASH);
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].folder, MAIL_FOLDER_TRASH);

    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "communication_type", "=", "Communication"));
    assert.ok(hasFilter(url, "email_status", "=", "Trash"));
    // Zowel weggegooide ontvangen als verzonden mail hoort hier te staan.
    assert.equal(
      filtersOf(url).some((f) => Array.isArray(f) && f[0] === "sent_or_received"),
      false
    );
    // En de uitsluitingsfilter mag hier natuurlijk juist NIET staan.
    assert.equal(hasFilter(url, "email_status", "!=", "Trash"), false);
  } finally {
    mock.restore();
  }
});

test("searchMessages: zoekt niet in de prullenbak en tagt een getrashte rij als zodanig", async () => {
  const mock = installFetchMock(() => ({
    status: 200,
    body: {
      data: [
        { name: "COMM-S1", subject: "Offerte", sent_or_received: "Sent", communication_date: "2026-07-02 08:00:00" },
        { name: "COMM-S2", subject: "Offerte", sent_or_received: "Received", email_status: "Trash", communication_date: "2026-07-01 08:00:00" },
      ],
    },
  }));
  try {
    const rows = await searchMessages("offerte");
    assert.ok(hasFilter(mock.calls[0].url, "email_status", "!=", "Trash"));
    assert.equal(rows[0].folder, "Sent");
    // Zou de server toch een getrashte rij teruggeven (andere backend, oude
    // cache), dan wijst de map naar de Prullenbak in plaats van naar INBOX.
    assert.equal(rows[1].folder, MAIL_FOLDER_TRASH);
  } finally {
    mock.restore();
  }
});

test("listMailboxMessages: search voegt or_filters op subject/sender toe, zonder de mapfilters te verliezen", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: [] } }));
  try {
    await listMailboxMessages("INBOX", { search: "offerte" });
    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "sent_or_received", "=", "Received"));
    const orFilters = queryJson(url, "or_filters") as unknown[][];
    assert.ok(Array.isArray(orFilters));
    assert.ok(orFilters.some((f) => f[0] === "subject" && f[1] === "like" && f[2] === "%offerte%"));
    assert.ok(orFilters.some((f) => f[0] === "sender" && f[1] === "like" && f[2] === "%offerte%"));
  } finally {
    mock.restore();
  }
});

test("getMessageBody: levert content-HTML plus de File-bijlagen van de Communication", async () => {
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/resource/Communication/")) {
      return { status: 200, body: { data: { name: "COMM-0042", content: "<p>Hallo</p>" } } };
    }
    if (url.startsWith("/api/resource/File")) {
      return {
        status: 200,
        body: {
          data: [
            { name: "FILE-1", file_name: "offerte.pdf", file_url: "/private/files/offerte.pdf", file_size: 10, is_private: 1 },
          ],
        },
      };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const body = await getMessageBody("COMM-0042");
    assert.equal(body.html, "<p>Hallo</p>");
    // De docnaam hoort erbij: doorsturen hangt de bijlage aan de nieuwe mail
    // door precies deze naam mee te geven aan communication.email.make.
    assert.deepEqual(body.attachments, [{
      name: "FILE-1", file_url: "/private/files/offerte.pdf", file_name: "offerte.pdf",
    }]);
    const fileCall = mock.calls.find((c) => c.url.startsWith("/api/resource/File"));
    assert.ok(fileCall);
    assert.ok(hasFilter(fileCall.url, "attached_to_doctype", "=", "Communication"));
    assert.ok(hasFilter(fileCall.url, "attached_to_name", "=", "COMM-0042"));
  } finally {
    mock.restore();
  }
});

test("markRead / markUnread: PUT op de Communication met seen 1 respectievelijk 0", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: { name: "COMM-0001" } } }));
  try {
    await markRead("COMM-0001");
    assert.equal(mock.calls[0].url, "/api/resource/Communication/COMM-0001");
    assert.equal(mock.calls[0].init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), { seen: 1 });

    await markUnread("COMM-0001");
    assert.equal(mock.calls[1].init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(mock.calls[1].init?.body)), { seen: 0 });
  } finally {
    mock.restore();
  }
});

test("linkToDocument: zet reference_doctype/reference_name op de Communication", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: { name: "COMM-0009" } } }));
  try {
    await linkToDocument("COMM-0009", "Project", "PROJ-0003");
    assert.equal(mock.calls[0].url, "/api/resource/Communication/COMM-0009");
    assert.equal(mock.calls[0].init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), {
      reference_doctype: "Project",
      reference_name: "PROJ-0003",
    });
  } finally {
    mock.restore();
  }
});

test("sendMail: uploadt bijlagen privé en geeft de File-docnames door aan communication.email.make", async () => {
  const mock = installFetchMock((url) => {
    if (url === "/api/method/upload_file") {
      return { status: 200, body: { message: { name: "FILE-77", file_name: "bijlage.pdf", file_url: "/private/files/bijlage.pdf" } } };
    }
    if (url === "/api/method/frappe.core.doctype.communication.email.make") {
      return { status: 200, body: { message: { name: "COMM-1234", emails_not_sent_to: [] } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const res = await sendMail({
      to: "klant@example.com",
      cc: "collega@example.com",
      subject: "Offerte 2026",
      html: "<p>Bijgaand</p>",
      attachments: [new File(["pdf-bytes"], "bijlage.pdf", { type: "application/pdf" })],
      reference: { doctype: "Project", name: "PROJ-0001" },
    });
    assert.deepEqual(res, { name: "COMM-1234" });

    assert.equal(mock.calls[0].url, "/api/method/upload_file", "bijlagen gaan eerst omhoog");
    const upload = mock.calls[0].init?.body as FormData;
    assert.equal(upload.get("is_private"), "1");
    // Niet aan het project hangen: `make` koppelt het bestand aan de mail.
    // Aan het project liep het vast op de bijlagelimiet (standaard vier).
    assert.equal(upload.get("doctype"), "");
    assert.equal(upload.get("docname"), "");

    const makeCall = mock.calls[1];
    assert.equal(makeCall.url, "/api/method/frappe.core.doctype.communication.email.make");
    assert.equal(makeCall.init?.method, "POST");
    const args = JSON.parse(String(makeCall.init?.body));
    assert.deepEqual(args.attachments, ["FILE-77"]);
    assert.equal(args.doctype, "Project");
    assert.equal(args.name, "PROJ-0001");
    assert.equal(args.recipients, "klant@example.com");
    assert.equal(args.cc, "collega@example.com");
    assert.equal(args.subject, "Offerte 2026");
    assert.equal(args.content, "<p>Bijgaand</p>");
    assert.equal(args.send_email, 1);
    assert.equal(args.communication_medium, "Email");
    assert.equal(args.sent_or_received, "Sent");
  } finally {
    mock.restore();
  }
});

test("sendMail: een doorgestuurde bijlage gaat mee zonder opnieuw te uploaden", async () => {
  // Dit is de kern van doorsturen: het bestand staat al op de server, dus de
  // docnaam gaat mee en er wordt niets geupload. Ging dit niet mee, dan kwam
  // de doorgestuurde mail zonder bijlage aan - zonder dat iemand het merkte.
  const mock = installFetchMock((url) => {
    if (url === "/api/method/upload_file") {
      return { status: 200, body: { message: { name: "FILE-99", file_name: "extra.pdf", file_url: "/private/files/extra.pdf" } } };
    }
    if (url === "/api/method/frappe.core.doctype.communication.email.make") {
      return { status: 200, body: { message: { name: "COMM-5", emails_not_sent_to: [] } } };
    }
    if (url.startsWith("/api/resource/File")) {
      return { status: 200, body: { data: [{ name: "FILE-1" }, { name: "FILE-2" }] } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendMail({
      to: "klant@example.com",
      subject: "Fwd: Factuur",
      html: "<p>Zie onder</p>",
      bestaandeBijlagen: ["FILE-1", "FILE-2", "FILE-1"],
    });
    const make = mock.calls.find((c) => c.url.endsWith("email.make"));
    assert.ok(make);
    const args = JSON.parse(String(make.init?.body));
    // Dubbelen eruit: dezelfde docnaam twee keer hangt het bestand twee keer aan.
    assert.deepEqual(args.attachments, ["FILE-1", "FILE-2"]);
    assert.equal(mock.calls.some((c) => c.url === "/api/method/upload_file"), false,
      "een bestand dat er al staat hoeft niet opnieuw omhoog");
  } finally {
    mock.restore();
  }
});

test("sendMail: doorgestuurde bijlagen en zelf gekozen bestanden gaan samen mee", async () => {
  const mock = installFetchMock((url) => {
    if (url === "/api/method/upload_file") {
      return { status: 200, body: { message: { name: "FILE-99", file_name: "extra.pdf", file_url: "/private/files/extra.pdf" } } };
    }
    if (url === "/api/method/frappe.core.doctype.communication.email.make") {
      return { status: 200, body: { message: { name: "COMM-6", emails_not_sent_to: [] } } };
    }
    if (url.startsWith("/api/resource/File")) {
      return { status: 200, body: { data: [{ name: "FILE-1" }] } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendMail({
      to: "klant@example.com",
      subject: "Fwd: Factuur",
      html: "<p>Zie onder</p>",
      bestaandeBijlagen: ["FILE-1"],
      attachments: [new File(["pdf"], "extra.pdf", { type: "application/pdf" })],
    });
    const make = mock.calls.find((c) => c.url.endsWith("email.make"));
    const args = JSON.parse(String(make.init?.body));
    assert.deepEqual(args.attachments, ["FILE-1", "FILE-99"]);
  } finally {
    mock.restore();
  }
});

test("sendMail: een bijlage die niet meer bestaat geeft een leesbare fout en verstuurt niets", async () => {
  // Zo ging het mis: een concept was al verstuurd en daarmee opgeruimd, maar
  // een achtergebleven kopie verwees nog naar zijn bijlage.
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/resource/File")) {
      return { status: 200, body: { data: [{ name: "FILE-1" }] } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await assert.rejects(
      sendMail({ to: "klant@example.com", subject: "Re: Factuur", html: "<p>x</p>", bestaandeBijlagen: ["FILE-1", "FILE-WEG"] }),
      /bestaat niet meer.*FILE-WEG/,
    );
    assert.equal(mock.calls.some((c) => c.url.endsWith("email.make")), false, "er gaat niets de deur uit");
  } finally {
    mock.restore();
  }
});

test("sendMail: zonder referentie geen doctype/name-koppeling, en een reply zet in_reply_to op de nieuwe Communication", async () => {
  const mock = installFetchMock((url) => {
    if (url === "/api/method/frappe.core.doctype.communication.email.make") {
      return { status: 200, body: { message: { name: "COMM-2000" } } };
    }
    if (url.startsWith("/api/resource/Communication/")) {
      return { status: 200, body: { data: { name: "COMM-2000" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const res = await sendMail({
      to: "klant@example.com",
      subject: "Re: Offerte",
      html: "<p>Antwoord</p>",
      inReplyTo: "COMM-0001",
    });
    assert.deepEqual(res, { name: "COMM-2000" });

    const args = JSON.parse(String(mock.calls[0].init?.body));
    assert.equal(args.doctype, "");
    assert.equal(args.name, "");
    assert.deepEqual(args.attachments, []);

    // `communication.email.make` kent geen in_reply_to-argument; de
    // threading-link wordt daarom na afloop op het document gezet.
    assert.equal(mock.calls[1].url, "/api/resource/Communication/COMM-2000");
    assert.equal(mock.calls[1].init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(mock.calls[1].init?.body)), { in_reply_to: "COMM-0001" });
  } finally {
    mock.restore();
  }
});

test("sendMail: invalideert de Communication-responscache, ook zonder referentie of reply", async () => {
  // Eigen map-id zodat deze test zijn eigen cache-entry heeft en niet meelift
  // op (of vervuild wordt door) de lijst-calls van de andere tests.
  const folder = "project:PROJ-CACHE-0001";
  let listCalls = 0;
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/resource/Communication?")) {
      listCalls++;
      return { status: 200, body: { data: [] } };
    }
    if (url === "/api/method/frappe.core.doctype.communication.email.make") {
      return { status: 200, body: { message: { name: "COMM-3000" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await listMailboxMessages(folder);
    assert.equal(listCalls, 1);
    await settleFetchDedup();

    // Zonder cache-invalidatie zou deze tweede lijst-call binnen 30 s uit de
    // responscache komen en het zojuist verzonden bericht dus missen.
    await listMailboxMessages(folder);
    assert.equal(listCalls, 1, "controle: de responscache serveert de tweede call normaal gesproken");
    await settleFetchDedup();

    await sendMail({ to: "klant@example.com", subject: "Nieuw", html: "<p>Hoi</p>" });

    await listMailboxMessages(folder);
    assert.equal(listCalls, 2, "na sendMail moet de lijst opnieuw van de server komen");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("unseenCount: telt ongelezen ontvangen Communications via get_count", async () => {
  const mock = installFetchMock((url) => {
    assert.match(url, /^\/api\/method\/frappe\.client\.get_count\?/);
    return { status: 200, body: { message: countFor(url) } };
  });
  try {
    const count = await unseenCount();
    assert.equal(count, 7);
    const url = mock.calls[0]?.url ?? "";
    if (url) {
      // Kan uit de gedeelde 30s-responscache komen; alleen valideren als er
      // daadwerkelijk een request over de lijn ging.
      assert.ok(hasFilter(url, "seen", "=", 0));
      assert.ok(hasFilter(url, "sent_or_received", "=", "Received"));
    }
  } finally {
    mock.restore();
  }
});

test("hasEnabledEmailAccount: false zolang geen Email Account enable_incoming=1 heeft", async () => {
  invalidateCache("Email Account");
  await settleFetchDedup();
  const mock = installFetchMock((url) => {
    assert.match(url, /^\/api\/resource\/Email Account\?/);
    assert.ok(hasFilter(url, "enable_incoming", "=", 1));
    return { status: 200, body: { data: [] } };
  });
  try {
    assert.equal(await hasEnabledEmailAccount(), false);
  } finally {
    mock.restore();
  }
});

test("hasEnabledEmailAccount: true zodra er een account met enable_incoming=1 bestaat", async () => {
  invalidateCache("Email Account");
  await settleFetchDedup();
  const mock = installFetchMock(() => ({ status: 200, body: { data: [{ name: "OpenAEC Mail" }] } }));
  try {
    assert.equal(await hasEnabledEmailAccount(), true);
  } finally {
    mock.restore();
    invalidateCache("Email Account");
  }
});

test("hasEnabledEmailAccount: true bij 403 (geen leesrecht) — 'kan niet vaststellen' != 'niet geconfigureerd'", async () => {
  invalidateCache("Email Account");
  await settleFetchDedup();
  const mock = installFetchMock(() => ({ status: 403, body: { exception: "No permission" } }));
  try {
    assert.equal(await hasEnabledEmailAccount(), true);
  } finally {
    mock.restore();
    invalidateCache("Email Account");
  }
});

/*
 * De getSignature-tests staan bewust vóór de 404-test hieronder: die
 * markeert `Email Account` als ontbrekend DocType, en erpnext.ts houdt dat
 * voor de rest van het proces vast (geen netwerkcall meer, altijd een lege
 * lijst). Verplaatst naar achteren zouden ze stil op die cache lopen.
 */
/**
 * `getSignature` onthoudt zijn antwoord voor de duur van de sessie en
 * `session.ts` onthoudt de ingelogde user. Elke test hieronder moet dus met
 * een schone lei beginnen, anders leest de tweede het antwoord van de eerste.
 */
async function resetSignatureState(): Promise<void> {
  resetSignatureCache();
  resetSessionUserCache();
  invalidateCache("Email Account");
  invalidateCache("User");
  await settleFetchDedup();
}

test("getSignature: de eigen User.email_signature gaat vóór het Email Account", async () => {
  await resetSignatureState();
  const mock = installFetchMock((url) => {
    if (url.includes("frappe.auth.get_logged_user")) {
      return { status: 200, body: { message: "bjorn@example.com" } };
    }
    if (url.startsWith("/api/resource/User/")) {
      return { status: 200, body: { data: { email_signature: "<p>Bjorn Fidder</p>" } } };
    }
    throw new Error(`Email Account had niet bevraagd mogen worden: ${url}`);
  });
  try {
    assert.equal(await getSignature(), "<p>Bjorn Fidder</p>");
    // Tweede aanroep komt uit de sessiecache — geen extra request.
    const before = mock.calls.length;
    assert.equal(await getSignature(), "<p>Bjorn Fidder</p>");
    assert.equal(mock.calls.length, before);
  } finally {
    mock.restore();
    await resetSignatureState();
  }
});

test("getSignature: valt terug op het standaard uitgaande Email Account zonder eigen handtekening", async () => {
  await resetSignatureState();
  const mock = installFetchMock((url) => {
    if (url.includes("frappe.auth.get_logged_user")) {
      return { status: 200, body: { message: "bjorn@example.com" } };
    }
    // Lege `email_signature` op de eigen User → doorlopen naar Email Account.
    if (url.startsWith("/api/resource/User/")) {
      return { status: 200, body: { data: { email_signature: "" } } };
    }
    assert.ok(hasFilter(url, "default_outgoing", "=", 1));
    return rowsBody([{ name: "OpenAEC Mail", signature: "<p>Met vriendelijke groet</p>" }]);
  });
  try {
    assert.equal(await getSignature(), "<p>Met vriendelijke groet</p>");
  } finally {
    mock.restore();
    await resetSignatureState();
  }
});

test("getSignature: 403 op de eigen User is geen fout — de terugval blijft werken", async () => {
  await resetSignatureState();
  const mock = installFetchMock((url) => {
    if (url.includes("frappe.auth.get_logged_user")) {
      return { status: 200, body: { message: "bjorn@example.com" } };
    }
    if (url.startsWith("/api/resource/User/")) {
      return { status: 403, body: { exception: "No permission" } };
    }
    return rowsBody([{ name: "OpenAEC Mail", signature: "<p>Groet</p>" }]);
  });
  try {
    assert.equal(await getSignature(), "<p>Groet</p>");
  } finally {
    mock.restore();
    await resetSignatureState();
  }
});

test("getSignature: lege string bij 403 en bij een account zonder handtekening", async () => {
  await resetSignatureState();
  const denied = installFetchMock(() => ({ status: 403, body: { exception: "No permission" } }));
  try {
    assert.equal(await getSignature(), "");
  } finally {
    denied.restore();
    await resetSignatureState();
  }

  const empty = installFetchMock((url) => {
    if (url.includes("frappe.auth.get_logged_user")) {
      return { status: 200, body: { message: "bjorn@example.com" } };
    }
    if (url.startsWith("/api/resource/User/")) {
      return { status: 200, body: { data: {} } };
    }
    return rowsBody([{ name: "OpenAEC Mail" }]);
  });
  try {
    assert.equal(await getSignature(), "");
  } finally {
    empty.restore();
    await resetSignatureState();
  }
});

/*
 * LET OP — élke test die `Email Account` leest hoort bewust vóór
 * "hasEnabledEmailAccount: false wanneer het DocType zelf ontbreekt". Die test
 * markeert `Email Account` via de 404-DoesNotExistError als ontbrekend
 * DocType, en `erpnext.ts` houdt dat voor de rest van het proces vast (geen
 * netwerkcall meer, altijd een lege lijst).
 */

test("hasEnabledEmailAccount: false wanneer het DocType zelf ontbreekt (404 DoesNotExistError)", async () => {
  invalidateCache("Email Account");
  await settleFetchDedup();
  const mock = installFetchMock(() => ({
    status: 404,
    body: {
      exc_type: "DoesNotExistError",
      _server_messages: JSON.stringify([
        JSON.stringify({ message: "DocType Email Account not found", title: "Message" }),
      ]),
    },
  }));
  try {
    assert.equal(await hasEnabledEmailAccount(), false);
  } finally {
    mock.restore();
    invalidateCache("Email Account");
  }
});

test("hasEnabledEmailAccount: false bij een andere serverfout (5xx)", async () => {
  invalidateCache("Email Account");
  await settleFetchDedup();
  const mock = installFetchMock(() => ({ status: 500, body: { exception: "Internal Server Error" } }));
  try {
    assert.equal(await hasEnabledEmailAccount(), false);
  } finally {
    mock.restore();
    invalidateCache("Email Account");
  }
});

/* ───────────────────────── uitbouwslag A ───────────────────────── */

function rowsBody(rows: unknown[]): { status: number; body: unknown } {
  return { status: 200, body: { data: rows } };
}

test("listMailboxMessages: alleenOpen filtert in de query op alles behalve afgehandeld", async () => {
  // Het filter "Niet afgehandeld" werkte alleen op de geladen pagina. Een open
  // mail die ouder was dan de eerste vijftig verscheen pas na "Meer laden".
  const mock = installFetchMock(() => rowsBody([]));
  try {
    await listMailboxMessages("inbox", { limit: 500, alleenOpen: true, mailbox: "maarten" });
    assert.ok(hasFilter(mock.calls[0].url, "status", "!=", "Closed"), "open mail in de query zelf");
    assert.ok(hasFilter(mock.calls[0].url, "email_account", "=", "maarten"), "de postbus blijft staan");
    invalidateCache("Communication");
    await listMailboxMessages("inbox", { limit: 50 });
    assert.equal(filterValue(mock.calls[1].url, "status"), undefined, "zonder de optie geen filter");
    invalidateCache("Communication");
    await listMailboxMessages(MAIL_FOLDER_HANDLED, { limit: 50, alleenOpen: true });
    assert.equal(hasFilter(mock.calls[2].url, "status", "!=", "Closed"), false, "in Afgehandeld betekent het niets");
    invalidateCache("Communication");
    await listMailboxMessages(MAIL_FOLDER_TRASH, { limit: 50, alleenOpen: true });
    assert.equal(filterValue(mock.calls[3].url, "status"), undefined, "en in de Prullenbak ook niet");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("namenInPrullenbak: alle namen uit de Prullenbak van deze postbus", async () => {
  const mock = installFetchMock(() => rowsBody([{ name: "c1" }, { name: "c2" }]));
  try {
    assert.deepEqual(await namenInPrullenbak("maarten"), ["c1", "c2"]);
    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "email_status", "=", "Trash"));
    assert.ok(hasFilter(url, "email_account", "=", "maarten"), "niet de prullenbak van een collega");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("listMailboxMessagesPaged: hasMore is waar zolang de server een volle pagina teruggeeft", async () => {
  const page = Array.from({ length: 3 }, (_, i) => ({
    name: `COMM-P${i}`,
    subject: "s",
    sender: "a@b.nl",
    communication_date: "2026-07-01 09:00:00",
    seen: 1,
  }));
  let call = 0;
  const mock = installFetchMock(() => rowsBody(call++ === 0 ? page : page.slice(0, 2)));
  try {
    const first = await listMailboxMessagesPaged("project:PROJ-PAGE-0001", { start: 0, limit: 3 });
    assert.equal(first.messages.length, 3);
    assert.equal(first.hasMore, true, "volle pagina ⇒ er kan nog meer zijn");
    assert.match(mock.calls[0].url, /limit_page_length=3/);
    assert.match(mock.calls[0].url, /limit_start=0/);

    const second = await listMailboxMessagesPaged("project:PROJ-PAGE-0001", { start: 3, limit: 3 });
    assert.equal(second.messages.length, 2);
    assert.equal(second.hasMore, false, "halve pagina ⇒ einde van de lijst");
    assert.match(mock.calls[1].url, /limit_start=3/);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("listMailboxMessagesPaged: zoekterm gaat mee als or_filters, mapfilter blijft staan", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    const res = await listMailboxMessagesPaged("Sent", { start: 0, limit: 10, search: "kade" });
    assert.deepEqual(res, { messages: [], hasMore: false });
    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "sent_or_received", "=", "Sent"));
    assert.ok(hasOrFilter(url, "subject", "%kade%"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("searchMessages: or_filters op subject/sender/recipients, map afgeleid uit sent_or_received", async () => {
  const mock = installFetchMock(() =>
    rowsBody([
      {
        name: "COMM-S1",
        subject: "Offerte kade",
        sender: "jan@example.com",
        sender_full_name: "Jan",
        recipients: "info@open-aec.com",
        communication_date: "2026-07-02 10:00:00",
        seen: 1,
        sent_or_received: "Received",
      },
      {
        name: "COMM-S2",
        subject: "Re: Offerte kade",
        sender: "info@open-aec.com",
        recipients: "jan@example.com",
        communication_date: "2026-07-03 10:00:00",
        seen: 1,
        sent_or_received: "Sent",
      },
    ])
  );
  try {
    const hits = await searchMessages("kade", { limit: 10 });
    assert.equal(hits.length, 2);
    assert.equal(hits[0].folder, "INBOX", "ontvangen treffer hoort bij Postvak IN");
    assert.equal(hits[1].folder, "Sent", "verzonden treffer hoort bij Verzonden");

    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "communication_type", "=", "Communication"));
    assert.ok(hasOrFilter(url, "subject", "%kade%"));
    assert.ok(hasOrFilter(url, "sender", "%kade%"));
    assert.ok(hasOrFilter(url, "recipients", "%kade%"));
    assert.ok(!hasOrFilter(url, "content", "%kade%"), "content blijft standaard buiten de zoekactie");
    assert.match(url, /limit_page_length=10/);
    // Zoeken is map-overstijgend: geen sent_or_received- of referentiefilter.
    // Wat er wél staat: het type-filter en de prullenbak-uitsluiting.
    assert.deepEqual(filtersOf(url), [
      ["communication_type", "=", "Communication"],
      ["email_status", "!=", "Trash"],
    ]);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("searchMessages: lege zoekterm doet geen enkele call, includeContent voegt content toe", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    assert.deepEqual(await searchMessages("   "), []);
    assert.equal(mock.calls.length, 0, "een lege zoekterm mag geen query kosten");

    await searchMessages("dijk", { includeContent: true });
    assert.ok(hasOrFilter(mock.calls[0].url, "content", "%dijk%"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("moveToTrash / restoreFromTrash: PUT op email_status, nooit een DELETE", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: { name: "COMM-T1" } } }));
  try {
    await moveToTrash("COMM-T1");
    // Eerst de mailserver: daar gaat het bericht óók naar de prullenbak,
    // zoals elk mailprogramma doet. Pas daarna de status in ERPNext.
    assert.match(mock.calls[0].url, /mail_verwijderen/);
    assert.equal(JSON.parse(String(mock.calls[0].init?.body)).actie, "prullenbak",
      "naar de prullenbak, niet definitief weg");
    assert.equal(mock.calls[1].url, "/api/resource/Communication/COMM-T1");
    assert.equal(mock.calls[1].init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(mock.calls[1].init?.body)), { email_status: "Trash" });

    await restoreFromTrash("COMM-T1");
    const terug = mock.calls[mock.calls.length - 1];
    assert.equal(terug.init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(terug.init?.body)), { email_status: "Open" });

    // Weggooien mag nooit stilletjes een echte verwijdering worden.
    for (const c of mock.calls) assert.notEqual(c.init?.method, "DELETE");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("deleteForever: eerst de mailserver, dan een echte DELETE op de Communication", async () => {
  const mock = installFetchMock(() => ({ status: 202, body: { message: "ok" } }));
  try {
    await deleteForever("COMM-DEL-1");
    // Eerst het Server Script: dat zoekt het bericht via message_id, en dat
    // veld verdwijnt zodra de Communication weg is.
    assert.match(mock.calls[0].url, /mail_verwijderen/);
    assert.equal(mock.calls[1].url, "/api/resource/Communication/COMM-DEL-1");
    assert.equal(mock.calls[1].init?.method, "DELETE");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("bulkMarkRead / bulkMarkUnread: parallelle PUTs en daarna een verse lijst (cache geïnvalideerd)", async () => {
  const folder = "project:PROJ-BULK-0001";
  let listCalls = 0;
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/resource/Communication?")) {
      listCalls++;
      return rowsBody([]);
    }
    if (url.startsWith("/api/resource/Communication/")) {
      return { status: 200, body: { data: { name: "ok" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await listMailboxMessages(folder);
    assert.equal(listCalls, 1);
    await settleFetchDedup();
    await listMailboxMessages(folder);
    assert.equal(listCalls, 1, "controle: de responscache serveert de tweede call normaal gesproken");
    await settleFetchDedup();

    await bulkMarkRead(["COMM-B1", "COMM-B2", "COMM-B1"]);
    const puts = mock.calls.filter((c) => c.init?.method === "PUT");
    assert.equal(puts.length, 2, "dubbele namen worden ontdubbeld");
    assert.deepEqual(
      puts.map((p) => p.url).sort(),
      ["/api/resource/Communication/COMM-B1", "/api/resource/Communication/COMM-B2"]
    );
    for (const p of puts) assert.deepEqual(JSON.parse(String(p.init?.body)), { seen: 1 });

    await listMailboxMessages(folder);
    assert.equal(listCalls, 2, "na een bulkactie moet de lijst opnieuw van de server komen");

    await bulkMarkUnread(["COMM-B3"]);
    const last = mock.calls[mock.calls.length - 1];
    assert.deepEqual(JSON.parse(String(last.init?.body)), { seen: 0 });

    // Lege lijst: geen enkele call.
    const before = mock.calls.length;
    await bulkMarkRead([]);
    assert.equal(mock.calls.length, before);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("bulkMoveToTrash / bulkRestoreFromTrash: één PUT per bericht met de juiste email_status", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: { name: "ok" } } }));
  try {
    await bulkMoveToTrash(["COMM-T1", "COMM-T2", "COMM-T1"]);
    const puts = mock.calls.filter((c) => c.init?.method === "PUT");
    assert.equal(puts.length, 2, "dubbele namen worden ontdubbeld");
    assert.deepEqual(
      puts.map((p) => p.url).sort(),
      ["/api/resource/Communication/COMM-T1", "/api/resource/Communication/COMM-T2"]
    );
    for (const p of puts) assert.deepEqual(JSON.parse(String(p.init?.body)), { email_status: "Trash" });

    const before = mock.calls.length;
    await bulkRestoreFromTrash(["COMM-T3"]);
    assert.deepEqual(
      JSON.parse(String(mock.calls[before].init?.body)),
      { email_status: "Open" }
    );

    // Lege lijst: geen enkele call.
    const after = mock.calls.length;
    await bulkMoveToTrash([]);
    await bulkRestoreFromTrash([]);
    assert.equal(mock.calls.length, after);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("bulkDeleteForever: één aanroep naar de mailserver, daarna DELETE per bericht", async () => {
  const mock = installFetchMock(() => ({ status: 202, body: { message: "ok" } }));
  try {
    await bulkDeleteForever(["COMM-D1", "COMM-D2"]);
    // Eén keer inloggen op de mailserver voor de hele selectie, niet per bericht.
    assert.equal(mock.calls.length, 3);
    assert.match(mock.calls[0].url, /mail_verwijderen/);
    const deletes = mock.calls.slice(1);
    for (const c of deletes) assert.equal(c.init?.method, "DELETE");
    assert.deepEqual(
      deletes.map((c) => c.url).sort(),
      ["/api/resource/Communication/COMM-D1", "/api/resource/Communication/COMM-D2"]
    );
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("bulk: één mislukt item stopt de rest niet, alles mislukt gooit wel", async () => {
  const mock = installFetchMock((url) =>
    url.includes("COMM-BAD")
      ? { status: 403, body: { exception: "No permission" } }
      : { status: 200, body: { data: { name: "ok" } } }
  );
  try {
    await bulkMarkRead(["COMM-OK1", "COMM-BAD"]);
    assert.equal(mock.calls.length, 2, "de goede update is gewoon uitgevoerd");
  } finally {
    mock.restore();
  }

  const allFail = installFetchMock(() => ({ status: 403, body: { exception: "No permission" } }));
  try {
    await assert.rejects(() => bulkMarkRead(["COMM-BAD1", "COMM-BAD2"]));
  } finally {
    allFail.restore();
    invalidateCache("Communication");
  }
});

test("getConversation: in_reply_to-ketting omhoog én omlaag, chronologisch gesorteerd", async () => {
  const docs: Record<string, Record<string, unknown>> = {
    "COMM-CA": { name: "COMM-CA", subject: "Offerte", sender: "jan@x.nl", communication_date: "2026-07-01 09:00:00", seen: 1, sent_or_received: "Received" },
    "COMM-CB": { name: "COMM-CB", subject: "Re: Offerte", sender: "info@y.nl", communication_date: "2026-07-01 10:00:00", seen: 1, in_reply_to: "COMM-CA", sent_or_received: "Sent" },
    "COMM-CC": { name: "COMM-CC", subject: "Re: Offerte", sender: "jan@x.nl", communication_date: "2026-07-01 11:00:00", seen: 0, in_reply_to: "COMM-CB", sent_or_received: "Received" },
    "COMM-CD": { name: "COMM-CD", subject: "Re: Offerte", sender: "info@y.nl", communication_date: "2026-07-01 12:00:00", seen: 1, in_reply_to: "COMM-CC", sent_or_received: "Sent" },
  };
  const mock = installFetchMock((url) => {
    const byName = filterValue(url, "name") as string[] | undefined;
    if (byName) return rowsBody(byName.map((n) => docs[n]).filter(Boolean));
    const byParent = filterValue(url, "in_reply_to") as string[] | undefined;
    if (byParent) {
      return rowsBody(Object.values(docs).filter((d) => byParent.includes(String(d.in_reply_to))));
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    // Start halverwege de thread: zowel de ouder als de kinderen moeten mee.
    const thread = await getConversation("COMM-CB");
    assert.deepEqual(thread.map((m) => m.name), ["COMM-CA", "COMM-CB", "COMM-CC", "COMM-CD"]);
    assert.equal(thread[0].folder, "INBOX");
    assert.equal(thread[1].folder, "Sent");
    assert.equal(thread[2].seen, false);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("getConversation: het bronbericht mag getrasht zijn, de rest van de boom niet", async () => {
  const trashed = {
    name: "COMM-CT",
    subject: "Weggegooid",
    sender: "jan@x.nl",
    communication_date: "2026-07-01 09:00:00",
    seen: 1,
    sent_or_received: "Received",
    email_status: "Trash",
  };
  const child = {
    name: "COMM-CU",
    subject: "Re: Weggegooid",
    sender: "info@y.nl",
    communication_date: "2026-07-01 10:00:00",
    seen: 1,
    in_reply_to: "COMM-CT",
    sent_or_received: "Sent",
  };
  const mock = installFetchMock((url) => {
    const byName = filterValue(url, "name") as string[] | undefined;
    if (byName) return rowsBody(byName.includes("COMM-CT") ? [trashed] : []);
    const byParent = filterValue(url, "in_reply_to") as string[] | undefined;
    if (byParent) return rowsBody(byParent.includes("COMM-CT") ? [child] : []);
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const thread = await getConversation("COMM-CT");
    assert.deepEqual(thread.map((m) => m.name), ["COMM-CT", "COMM-CU"]);
    // Het bronbericht staat in de Prullenbak; de UI mag dat zo tonen.
    assert.equal(thread[0].folder, "trash");

    // De bron-lookup mag de prullenbak NIET uitsluiten (anders zie je geen
    // conversatie bij een mail die je net hebt weggegooid) …
    const rootCall = mock.calls[0];
    assert.equal(hasFilter(rootCall.url, "email_status", "!=", "Trash"), false);
    // … maar de afdaling naar antwoorden juist wél.
    const descend = mock.calls.find((c) => filterValue(c.url, "in_reply_to"));
    assert.ok(descend);
    assert.ok(hasFilter(descend.url, "email_status", "!=", "Trash"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("getConversation: onbekend bericht levert een lege lijst, lege naam kost geen call", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    assert.deepEqual(await getConversation(""), []);
    assert.equal(mock.calls.length, 0);
    assert.deepEqual(await getConversation("COMM-NOPE"), []);
    assert.equal(mock.calls.length, 1, "één lookup, daarna stopt de closure");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("getQueueStatusFor: status per Communication, nieuwste rij wint", async () => {
  const mock = installFetchMock((url) => {
    assert.match(url, /^\/api\/resource\/Email Queue\?/);
    assert.deepEqual(filterValue(url, "communication"), ["COMM-Q1", "COMM-Q2", "COMM-Q3"]);
    return rowsBody([
      { name: "EQ-3", communication: "COMM-Q1", status: "Sent" },
      { name: "EQ-2", communication: "COMM-Q1", status: "Not Sent" },
      { name: "EQ-1", reference_name: "COMM-Q2", status: "Error" },
      { name: "EQ-0", communication: "COMM-ANDERS", status: "Sent" },
    ]);
  });
  try {
    const map = await getQueueStatusFor(["COMM-Q1", "COMM-Q2", "COMM-Q3", "COMM-Q1"]);
    assert.deepEqual(map, { "COMM-Q1": "Sent", "COMM-Q2": "Error" });
  } finally {
    mock.restore();
    invalidateCache("Email Queue");
  }
});

test("getQueueStatusFor: leeg object bij 403 en zonder namen geen call", async () => {
  invalidateCache("Email Queue");
  await settleFetchDedup();
  const mock = installFetchMock(() => ({ status: 403, body: { exception: "No permission" } }));
  try {
    assert.deepEqual(await getQueueStatusFor([]), {});
    assert.equal(mock.calls.length, 0);
    assert.deepEqual(await getQueueStatusFor(["COMM-Q9"]), {});
  } finally {
    mock.restore();
    invalidateCache("Email Queue");
  }
});

/* ─── Custom mappen op ERPNext-tags ─── */

test("listCustomFolders: Tag-documenten met mail/-prefix worden mappen, teller via _user_tags", async () => {
  invalidateCache("Tag");
  await settleFetchDedup();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/resource/Tag?")) {
      assert.ok(hasFilter(url, "name", "like", "mail/%"));
      return rowsBody([
        { name: "mail/Klanten" },
        { name: "mail/Leveranciers" },
        { name: "project-tag" }, // buiten de mail/-namespace ⇒ geen mailmap
      ]);
    }
    if (url.startsWith("/api/method/frappe.client.get_count")) {
      const tagFilter = filtersOf(url).find((f) => Array.isArray(f) && f[0] === "_user_tags");
      assert.ok(tagFilter, "de teller filtert op _user_tags");
      return { status: 200, body: { message: String(tagFilter[2]).includes("Klanten") ? 4 : 0 } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const folders = await listCustomFolders();
    assert.equal(folders.length, 2);
    assert.deepEqual(folders[0], {
      id: "tag:Klanten",
      label: "Klanten",
      unseen: 4,
      kind: "custom",
      tag: "Klanten",
    });
    assert.equal(folders[1].id, "tag:Leveranciers");
    assert.equal(folders[1].unseen, 0);
  } finally {
    mock.restore();
    invalidateCache("Tag");
  }
});

test("listVirtualFolders: eigen (tag-)mappen komen ná de vaste mappen", async () => {
  invalidateCache("Tag");
  invalidateCache("Communication");
  await settleFetchDedup();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/resource/Tag?")) return rowsBody([{ name: "mail/Archief" }]);
    if (url.startsWith("/api/method/frappe.client.get_count")) {
      return { status: 200, body: { message: countFor(url) } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const folders = await listVirtualFolders();
    assert.deepEqual(
      folders.map((f) => f.kind),
      ["inbox", "sent", "unread", "handled", "trash", "custom"]
    );
    assert.equal(folders[5].id, "tag:Archief");
  } finally {
    mock.restore();
    invalidateCache("Tag");
    invalidateCache("Communication");
  }
});

test("listMailboxMessages: een tag-map filtert op _user_tags met de mail/-prefix", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    await listMailboxMessages("tag:Klanten");
    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "communication_type", "=", "Communication"));
    assert.ok(hasFilter(url, "_user_tags", "like", "%mail/Klanten%"));
    // Een custom map bevat zowel ontvangen als verzonden mail.
    assert.ok(!filtersOf(url).some((f) => Array.isArray(f) && f[0] === "sent_or_received"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("createCustomFolder / deleteCustomFolder: Tag-document met mail/-prefix, label gevalideerd", async () => {
  const mock = installFetchMock((url) => {
    if (url === "/api/resource/Tag") return { status: 200, body: { data: { name: "mail/Klanten" } } };
    return { status: 202, body: { message: "ok" } };
  });
  try {
    await createCustomFolder("  Klanten  ");
    assert.equal(mock.calls[0].url, "/api/resource/Tag");
    assert.equal(mock.calls[0].init?.method, "POST");
    assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), { name: "mail/Klanten" });

    await deleteCustomFolder("Klanten");
    assert.equal(mock.calls[1].url, "/api/resource/Tag/mail%2FKlanten");
    assert.equal(mock.calls[1].init?.method, "DELETE");

    const before = mock.calls.length;
    await assert.rejects(() => createCustomFolder("   "), /leeg/i);
    await assert.rejects(() => createCustomFolder("A,B"), /komma/i);
    assert.equal(mock.calls.length, before, "een ongeldig label mag de server niet bereiken");
  } finally {
    mock.restore();
    invalidateCache("Tag");
  }
});

test("tagMessage / untagMessage: primair via de whitelisted tag-RPC", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { message: "mail/Klanten" } }));
  try {
    await tagMessage("COMM-T1", "Klanten");
    assert.equal(mock.calls[0].url, "/api/method/frappe.desk.doctype.tag.tag.add_tag");
    assert.equal(mock.calls[0].init?.method, "POST");
    assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), {
      tag: "mail/Klanten",
      dt: "Communication",
      dn: "COMM-T1",
    });

    await untagMessage("COMM-T1", "Klanten");
    assert.equal(mock.calls[1].url, "/api/method/frappe.desk.doctype.tag.tag.remove_tag");
    assert.deepEqual(JSON.parse(String(mock.calls[1].init?.body)), {
      tag: "mail/Klanten",
      dt: "Communication",
      dn: "COMM-T1",
    });
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("tagMessage: valt terug op _user_tags wanneer de tag-RPC niet beschikbaar is", async () => {
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.desk.doctype.tag.tag.")) {
      return { status: 403, body: { exception: "Method not whitelisted" } };
    }
    if (url === "/api/resource/Communication/COMM-T2") {
      return { status: 200, body: { data: { name: "COMM-T2", _user_tags: ",mail/Oud,mail/Klanten," } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await tagMessage("COMM-T2", "Klanten");
    const put = mock.calls.find((c) => c.init?.method === "PUT");
    assert.ok(put, "de fallback schrijft _user_tags rechtstreeks");
    // Al aanwezig ⇒ niet dubbel toevoegen; lege segmenten verdwijnen.
    assert.deepEqual(JSON.parse(String(put.init?.body)), { _user_tags: ",mail/Oud,mail/Klanten" });
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("untagMessage: fallback verwijdert alleen de eigen tag uit _user_tags", async () => {
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.desk.doctype.tag.tag.")) {
      return { status: 404, body: { exception: "Not found" } };
    }
    if (url === "/api/resource/Communication/COMM-T3") {
      return { status: 200, body: { data: { name: "COMM-T3", _user_tags: ",mail/Oud,mail/Klanten" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await untagMessage("COMM-T3", "Klanten");
    const put = mock.calls.find((c) => c.init?.method === "PUT");
    assert.ok(put);
    assert.deepEqual(JSON.parse(String(put.init?.body)), { _user_tags: ",mail/Oud" });
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

/* ─── Afgehandeld: `Communication.status` ─── */

test("isHandledStatus: alleen 'Closed' telt als afgehandeld", () => {
  assert.equal(isHandledStatus("Closed"), true);
  // ERPNext gebruikt `status` zélf ook — die waarden mogen niet als
  // "afgehandeld" gelezen worden, anders vecht het afvinken met ERPNext.
  assert.equal(isHandledStatus("Open"), false);
  assert.equal(isHandledStatus("Linked"), false);
  assert.equal(isHandledStatus("Replied"), false);
  assert.equal(isHandledStatus(null), false);
  assert.equal(isHandledStatus(undefined), false);
  assert.equal(isHandledStatus(""), false);
});

test("filterUnhandled: houdt alles behalve afgehandeld over", () => {
  const rows = [
    { name: "A", handled: false },
    { name: "B", handled: true },
    { name: "C", handled: false },
  ];
  assert.deepEqual(filterUnhandled(rows).map((r) => r.name), ["A", "C"]);
  // Geen mutatie van de invoer: de lijst-state hangt hieraan.
  assert.equal(rows.length, 3);
  assert.deepEqual(filterUnhandled([]), []);
});

test("listMailboxMessages: de map 'Afgehandeld' filtert op status=Closed, niet op richting", async () => {
  const mock = installFetchMock(() => rowsBody([
    {
      name: "COMM-H1", subject: "Klaar", sender: "jan@example.com",
      communication_date: "2026-08-01 09:00:00", seen: 1,
      status: "Closed", sent_or_received: "Sent",
    },
  ]));
  try {
    const msgs = await listMailboxMessages(MAIL_FOLDER_HANDLED, { limit: 25 });
    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "status", "=", "Closed"));
    // Getrashte mail hoort ook hier niet thuis.
    assert.ok(hasFilter(url, "email_status", "!=", "Trash"));
    // Bewust géén richtingfilter: je vinkt ook verzonden mail af.
    assert.equal(filterValue(url, "sent_or_received"), undefined);

    assert.equal(msgs[0].handled, true);
    // De rij houdt zijn eigen richting, zodat de lijst afzender/geadresseerde
    // net zo toont als in Verzonden.
    assert.equal(msgs[0].folder, "Sent");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("listMailboxMessages: Postvak IN vraagt `status` mee zodat de lijst afgehandelde mail kan herkennen", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    await listMailboxMessages("INBOX");
    const fields = queryJson(mock.calls[0].url, "fields") as string[];
    assert.ok(fields.includes("status"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("markHandled / markUnhandled: PUT op `status`, nooit op `email_status`", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: { name: "COMM-H1" } } }));
  try {
    await markHandled("COMM-H1");
    assert.equal(mock.calls[0].url, "/api/resource/Communication/COMM-H1");
    assert.equal(mock.calls[0].init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), { status: "Closed" });

    await markUnhandled("COMM-H1");
    assert.deepEqual(JSON.parse(String(mock.calls[1].init?.body)), { status: "Open" });

    // Afvinken mag nooit stilletjes weggooien worden.
    for (const c of mock.calls) {
      assert.ok(!String(c.init?.body).includes("email_status"));
      assert.notEqual(c.init?.method, "DELETE");
    }
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("bulkMarkHandled / bulkMarkUnhandled: één PUT per bericht, ontdubbeld", async () => {
  const mock = installFetchMock(() => ({ status: 200, body: { data: { name: "ok" } } }));
  try {
    const out = await bulkMarkHandled(["COMM-H1", "COMM-H2", "COMM-H1"]);
    assert.deepEqual(out, { failed: [] });
    const puts = mock.calls.filter((c) => c.init?.method === "PUT");
    assert.equal(puts.length, 2);
    for (const p of puts) assert.deepEqual(JSON.parse(String(p.init?.body)), { status: "Closed" });

    const before = mock.calls.length;
    await bulkMarkUnhandled(["COMM-H3"]);
    assert.deepEqual(JSON.parse(String(mock.calls[before].init?.body)), { status: "Open" });

    const after = mock.calls.length;
    assert.deepEqual(await bulkMarkHandled([]), { failed: [] });
    assert.equal(mock.calls.length, after);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("bulk: een deels mislukte actie meldt PRECIES welke berichten bleven staan", async () => {
  // Dit is de kern van de "de knop doet niets"-klasse: vroeger slikte de
  // bulk-adapter deelfouten in en meldde de UI onverkort succes.
  const mock = installFetchMock((url) =>
    url.includes("COMM-BAD")
      ? { status: 403, body: { exception: "frappe.exceptions.PermissionError: No permission" } }
      : { status: 200, body: { data: { name: "ok" } } }
  );
  try {
    const out = await bulkMoveToTrash(["COMM-OK1", "COMM-BAD", "COMM-OK2"]);
    assert.deepEqual(out.failed, ["COMM-BAD"]);
    assert.ok(out.error, "de eerste fout hoort mee terug te komen voor de melding");
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("invalidateCache: laat ook de get_count-tellingen van dat doctype vallen", async () => {
  invalidateCache("Communication");
  await settleFetchDedup();
  let counts = 0;
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.client.get_count")) {
      counts++;
      return { status: 200, body: { message: counts } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    assert.equal(await unseenCount(), 1);
    await settleFetchDedup();
    // Controle: zonder invalidatie serveert de responscache dezelfde telling.
    assert.equal(await unseenCount(), 1);
    await settleFetchDedup();
    assert.equal(counts, 1);

    // Na een schrijfactie op Communication moet de telling opnieuw van de
    // server komen — anders blijft een badge tot 30 s de oude stand tonen.
    invalidateCache("Communication");
    assert.equal(await unseenCount(), 2);
    assert.equal(counts, 2);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

/* ────────────── Verzonden post als lid van een gesprek ───────────────── */

test("fetchThreadCompanions haalt ook recent verzonden post op", async () => {
  // Een eigen antwoord zonder `in_reply_to` valt buiten de twee queries op de
  // ketting; zonder deze derde blijft het gesprek in de lijst incompleet.
  const mock = installFetchMock((url) => {
    const filters = JSON.stringify(queryJson(url, "filters") ?? "");
    if (filters.includes("sent_or_received")) {
      return { status: 200, body: { data: [{
        name: "COMM-SENT-1", subject: "Re: Sollicitatie", sender: "maarten@3xz.co.nl",
        recipients: "jv.beek@telfort.nl", communication_date: "2026-09-07 10:00:00", seen: 1,
      }] } };
    }
    return { status: 200, body: { data: [] } };
  });
  try {
    const uit = await fetchThreadCompanions([{ name: "COMM-IN-1" }]);
    const soorten = mock.calls.map((c) => JSON.stringify(queryJson(c.url, "filters") ?? ""));
    assert.equal(soorten.some((f) => f.includes("sent_or_received")), true,
      "er hoort een query op verzonden post te zijn");
    assert.deepEqual(uit.map((m) => m.name), ["COMM-SENT-1"]);
  } finally {
    mock.restore();
  }
});

test("fetchThreadCompanions levert niets zonder zichtbare berichten", async () => {
  // Geen namen betekent geen gesprek om aan te vullen: dan hoort er ook geen
  // enkele query uit te gaan.
  const mock = installFetchMock(() => ({ status: 200, body: { data: [] } }));
  try {
    assert.deepEqual(await fetchThreadCompanions([]), []);
    assert.equal(mock.calls.length, 0);
  } finally {
    mock.restore();
  }
});

test("searchMessages: zoekt binnen de gekozen postbus, niet in die van collega's", async () => {
  /*
   * Een beheerder mag élke Communication lezen. Zonder postbusfilter kwam een
   * zoekopdracht dus terug met de post van iedere collega, terwijl de lijst
   * eronder netjes alleen de gekozen postbus toonde. Zoeken hoort dezelfde
   * grens te houden als bladeren.
   */
  const mock = installFetchMock(() => rowsBody([]));
  try {
    await searchMessages("offerte", { limit: 10, mailbox: "maarten" });
    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "email_account", "=", "maarten"),
      "de zoekopdracht moet op de actieve postbus gefilterd zijn");
    // De bestaande grenzen blijven gewoon staan.
    assert.ok(hasFilter(url, "communication_type", "=", "Communication"));
    assert.ok(hasFilter(url, "email_status", "!=", "Trash"));
    assert.ok(hasOrFilter(url, "subject", "%offerte%"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("searchMessages: zonder postbus geen postbusfilter", async () => {
  // Wie geen postbus kiest (het oude gedrag) krijgt geen verzonnen filter.
  const mock = installFetchMock(() => rowsBody([]));
  try {
    await searchMessages("offerte", { limit: 10, mailbox: "  " });
    assert.equal(filterValue(mock.calls[0].url, "email_account"), undefined);
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("searchMessages: richting beperkt tot inkomend of verzonden, 'alles' laat het filter weg", async () => {
  /*
   * De zoekbalk zoekt standaard alleen in inkomende post. Dat filter hoort op
   * het veld te staan waaruit de lijst ook Postvak IN en Verzonden afleidt,
   * en wie geen richting meegeeft houdt het oude gedrag: geen filter.
   */
  const mock = installFetchMock(() => rowsBody([]));
  try {
    await searchMessages("offerte-in", { limit: 10, richting: "inkomend" });
    assert.equal(filterValue(mock.calls[0].url, "sent_or_received"), "Received");
    await searchMessages("offerte-uit", { limit: 10, richting: "verzonden" });
    assert.equal(filterValue(mock.calls[1].url, "sent_or_received"), "Sent");
    await searchMessages("offerte-alles", { limit: 10, richting: "alles" });
    assert.equal(filterValue(mock.calls[2].url, "sent_or_received"), undefined);
    await searchMessages("offerte-kaal", { limit: 10 });
    assert.equal(filterValue(mock.calls[3].url, "sent_or_received"), undefined);
    // De vaste grenzen blijven staan.
    assert.ok(hasFilter(mock.calls[0].url, "email_status", "!=", "Trash"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("searchByAttachment: berichten met een bijlage van die soort, binnen de postbus", async () => {
  /*
   * Twee stappen: eerst de bijlagen met die extensie, dan de berichten
   * waar ze aan hangen. De tweede vraag houdt de grenzen van de mail zelf —
   * postbus en prullenbak — want het bestandsoverzicht kent die niet: een
   * gewone medewerker ziet in de lijst van bijlagen ook die van collega's.
   */
  const mock = installFetchMock((url) => {
    if (url.includes("/api/resource/File")) {
      return rowsBody([
        { attached_to_name: "COMM-A" },
        { attached_to_name: "COMM-B" },
        { attached_to_name: "COMM-A" },
      ]);
    }
    return rowsBody([
      { name: "COMM-A", subject: "Model", sender: "a@x.nl", communication_date: "2026-09-14 10:00:00",
        seen: 1, sent_or_received: "Received" },
    ]);
  });
  try {
    const hits = await searchByAttachment("ifc", { limit: 10, mailbox: "maarten" });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].name, "COMM-A");

    const bestanden = mock.calls[0].url;
    assert.ok(bestanden.includes("/api/resource/File"));
    assert.ok(hasFilter(bestanden, "attached_to_doctype", "=", "Communication"));
    assert.ok(hasFilter(bestanden, "file_name", "like", "%.ifc"));

    const berichten = mock.calls[1].url;
    assert.ok(berichten.includes("/api/resource/Communication"));
    // Elk bericht één keer gevraagd, ook als er twee IFC's aan hangen.
    assert.deepEqual(filterValue(berichten, "name"), ["COMM-A", "COMM-B"]);
    assert.ok(hasFilter(berichten, "email_account", "=", "maarten"));
    assert.ok(hasFilter(berichten, "email_status", "!=", "Trash"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
    invalidateCache("File");
  }
});

test("searchByAttachment: geen bijlagen van die soort, dan ook geen tweede vraag", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    const hits = await searchByAttachment("ifc", { limit: 10 });
    assert.deepEqual(hits, []);
    assert.equal(mock.calls.length, 1);
  } finally {
    mock.restore();
    invalidateCache("File");
  }
});

test("searchMessages: met includeContent zoekt hij ook in de berichttekst", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    await searchMessages("dakrand", { limit: 10, includeContent: true });
    assert.ok(hasOrFilter(mock.calls[0].url, "content", "%dakrand%"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("searchByConnections: vindt mail via project, klant en contactpersoon, binnen de postbus", async () => {
  /*
   * Zoeken op "Pauluskerk" hoort ook de mail te vinden die aan project 3201
   * hangt, en mail die via de contactpersoon aan de klant hangt. Met dezelfde
   * grenzen als gewoon zoeken: postbus, richting, geen prullenbak.
   */
  const mock = installFetchMock((url) => {
    if (url.includes("/api/resource/Project")) return rowsBody([{ name: "3201" }]);
    if (url.includes("/api/resource/Customer")) return rowsBody([{ name: "Bouwgroep Schrijver B.V." }]);
    if (url.includes("/api/resource/Supplier") || url.includes("/api/resource/Lead")) return rowsBody([]);
    if (url.includes("frappe.client.get_list")) return { status: 200, body: { message: [{ parent: "Kees-Schrijver" }] } };
    if (url.includes("/api/resource/Communication") && url.includes("group_by")) {
      return rowsBody([{ name: "C1", subject: "Tekeningen", communication_date: "2026-09-02 10:00:00", sent_or_received: "Received" }]);
    }
    if (url.includes("/api/resource/Communication")) {
      return rowsBody([
        { name: "C2", subject: "Akkoord", communication_date: "2026-09-05 10:00:00", sent_or_received: "Received" },
        { name: "C1", subject: "Tekeningen", communication_date: "2026-09-02 10:00:00", sent_or_received: "Received" },
      ]);
    }
    return rowsBody([]);
  });
  try {
    const hits = await searchByConnections("Pauluskerk", { limit: 10, mailbox: "maarten", richting: "inkomend" });
    assert.deepEqual(hits.map((h) => h.name), ["C2", "C1"], "elke mail één keer, nieuwste eerst");
    const viaLink = mock.calls.find((c) => c.url.includes("/api/resource/Communication") && c.url.includes("group_by"));
    assert.ok(viaLink, "er is een zoekactie via Communication Link");
    // In de URL staan spaties als "+"; terugzetten voor de vergelijking.
    const filters = JSON.parse(JSON.stringify(filtersOf(viaLink!.url)).replace(/\+/g, " ")) as unknown[][];
    const linkFilter = filters.find((f) => f[0] === "Communication Link");
    assert.deepEqual(linkFilter?.[3], ["3201", "Bouwgroep Schrijver B.V.", "Kees-Schrijver"]);
    assert.ok(hasFilter(viaLink!.url, "email_account", "=", "maarten"));
    assert.ok(hasFilter(viaLink!.url, "email_status", "!=", "Trash"));
    assert.ok(hasFilter(viaLink!.url, "sent_or_received", "=", "Received"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
    invalidateCache("Project");
    invalidateCache("Customer");
  }
});

test("searchByConnections: te korte zoekterm of niets gevonden kost geen mailquery", async () => {
  const mock = installFetchMock(() => rowsBody([]));
  try {
    assert.deepEqual(await searchByConnections("ab"), []);
    assert.equal(mock.calls.length, 0);
    assert.deepEqual(await searchByConnections("onbekend-xyz"), []);
    assert.ok(!mock.calls.some((c) => c.url.includes("/api/resource/Communication")));
  } finally {
    mock.restore();
  }
});

test("voegZoekresultatenSamen: ontdubbelt, sorteert op datum en kapt af", () => {
  const m = (name: string, date: string) => ({ name, date } as unknown as Parameters<typeof voegZoekresultatenSamen>[0][number]);
  const uit = voegZoekresultatenSamen([m("A", "2026-09-01"), m("B", "2026-09-03")], [m("B", "2026-09-03"), m("C", "2026-09-02")], 2);
  assert.deepEqual(uit.map((x) => x.name), ["B", "C"]);
});

/* ─── Het contextmenu van de Prullenbak ─── */

test("prullenbakStand: totaal en ongelezen van de Prullenbak van deze postbus", async () => {
  const mock = installFetchMock((url) => {
    assert.match(url, /^\/api\/method\/frappe\.client\.get_count\?/);
    return { status: 200, body: { message: hasFilter(url, "seen", "=", 0) ? 4 : 11 } };
  });
  try {
    assert.deepEqual(await prullenbakStand("maarten"), { totaal: 11, ongelezen: 4 });
    assert.equal(mock.calls.length, 2);
    for (const call of mock.calls) {
      assert.ok(hasFilter(call.url, "email_status", "=", "Trash"));
      assert.ok(hasFilter(call.url, "email_account", "=", "maarten"), "niet de prullenbak van een collega");
    }
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});

test("ongelezenInPrullenbak: alleen de ongelezen berichten uit de Prullenbak van deze postbus", async () => {
  const mock = installFetchMock(() => rowsBody([{ name: "c7" }, { name: "c9" }]));
  try {
    assert.deepEqual(await ongelezenInPrullenbak("maarten"), ["c7", "c9"]);
    const url = mock.calls[0].url;
    assert.ok(hasFilter(url, "email_status", "=", "Trash"));
    assert.ok(hasFilter(url, "seen", "=", 0));
    assert.ok(hasFilter(url, "email_account", "=", "maarten"));
  } finally {
    mock.restore();
    invalidateCache("Communication");
  }
});
