/**
 * Tests voor de berichten-adapter.
 *
 * Zelfde opzet als `mail-erpnext.test.ts`: een fetch-stub die de ERPNext-API
 * nabootst, zodat de query's (filters, volgorde, velden) en de payloads van
 * de schrijfacties vastliggen. Het zwaartepunt ligt op de twee dingen die
 * stil kapot kunnen gaan: dat de afzender uit `owner` komt en nergens anders
 * vandaan, en dat de payload geen `owner` meestuurt.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { invalidateCache } from "./erpnext.ts";
import { resetSessionUserCache } from "./session.ts";
import {
  MAX_IMAGE_BYTES,
  MESSAGE_DOCTYPE,
  MESSAGE_DOCUMENT_TYPE,
  MESSAGE_LINK,
  MESSAGE_TYPE,
  MessageImageError,
  buildMessageLink,
  checkImage,
  clipboardImageName,
  contactNameMap,
  countUnread,
  firstImageFrom,
  groupThreads,
  htmlToText,
  isMessageLink,
  isPlaceholderImageName,
  isSafeFileUrl,
  listContacts,
  listMessages,
  markMessagesRead,
  ongelezenBerichten,
  parseImageFromLink,
  previewOf,
  rowToMessage,
  GroepBezorgFout,
  sendGroupMessage,
  sendMessage,
  sendReaction,
  telbaarOngelezen,
  textToHtml,
  verwijderBerichten,
  verwijderKeuze,
  withUsableImageName,
  type ErpMessage,
} from "./messages-erpnext.ts";
import { reactieQuery, sleutelUitLink } from "./berichten-reacties.ts";
import { groepSleutel, groepUitLink, type Groep } from "./berichten-groepen.ts";

const ME = "nino@3xz.co.nl";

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

/** erpnext.ts houdt een afgeronde request nog 100 ms in de in-flight-dedupmap. */
function settleFetchDedup(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 120));
}

function queryJson(url: string, param: string): unknown {
  const m = new RegExp(`[?&]${param}=([^&]+)`).exec(url);
  return m ? JSON.parse(decodeURIComponent(m[1])) : undefined;
}

function filtersOf(url: string): unknown[][] {
  return (queryJson(url, "filters") as unknown[][] | undefined) ?? [];
}

function hasFilter(url: string, field: string, op: string, value: unknown): boolean {
  return filtersOf(url).some(
    (f) => Array.isArray(f) && f[0] === field && f[1] === op && String(f[2]) === String(value)
  );
}

function bodyOf(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
}

/** Antwoord op `frappe.auth.get_logged_user`. */
function loggedUserBody(user: string = ME) {
  return { status: 200, body: { message: user } };
}

async function resetState(): Promise<void> {
  resetSessionUserCache();
  invalidateCache();
  await settleFetchDedup();
}

/** Eén ruwe Notification Log-rij zoals ERPNext hem teruggeeft. */
function row(overrides: Record<string, unknown> = {}) {
  return {
    name: "NL-0001",
    subject: "Hallo",
    email_content: "<div>Hallo</div>",
    for_user: ME,
    document_name: "lara@3xz.co.nl",
    owner: "lara@3xz.co.nl",
    creation: "2026-09-03 10:00:00.000000",
    link: MESSAGE_LINK,
    read: 0,
    ...overrides,
  };
}

/* ─── Tekstconversie ─── */

test("textToHtml: escapet HTML zodat een bericht niets kan injecteren in de ERPNext-bel", () => {
  const html = textToHtml('<img src=x onerror="alert(1)"> & "quoted"');
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("&amp;"));
  assert.ok(html.includes("&quot;"));
});

test("textToHtml/htmlToText: regeleinden overleven de heen-en-weerweg", () => {
  const original = "regel 1\nregel 2\n\nregel 4";
  assert.equal(htmlToText(textToHtml(original)), original);
});

test("htmlToText: entiteiten worden in de juiste volgorde teruggedraaid", () => {
  // "&amp;lt;" mag géén echte "<" worden — anders is de escape zinloos.
  assert.equal(htmlToText("<div>a &amp;lt; b</div>"), "a &lt; b");
  assert.equal(htmlToText(textToHtml("a < b & c")), "a < b & c");
});

test("previewOf: kapt lange berichten af en maakt er één regel van", () => {
  assert.equal(previewOf("  twee   woorden \n hier "), "twee woorden hier");
  const long = "x".repeat(500);
  const preview = previewOf(long);
  assert.equal(preview.length, 140);
  assert.ok(preview.endsWith("…"));
});

/* ─── Afbeeldings-URL in het link-veld ─── */

test("isSafeFileUrl: alleen eigen-origin bestandspaden komen erdoor", () => {
  assert.equal(isSafeFileUrl("/private/files/foto.jpg"), true);
  assert.equal(isSafeFileUrl("/files/logo.png"), true);

  // Een externe URL zou bij het openen van het bericht het IP-adres van de
  // ontvanger naar de afzender lekken — een baken vermomd als foto.
  assert.equal(isSafeFileUrl("https://tracker.example/px.gif"), false);
  // Protocol-relatief: begint met een slash en gaat toch naar een ander domein.
  assert.equal(isSafeFileUrl("//tracker.example/px.gif"), false);
  assert.equal(isSafeFileUrl("javascript:alert(1)"), false);
  assert.equal(isSafeFileUrl("data:image/png;base64,AAAA"), false);
  assert.equal(isSafeFileUrl("/private/files/../../etc/passwd"), false);
  assert.equal(isSafeFileUrl('/private/files/a" onerror="x'), false);
  assert.equal(isSafeFileUrl("/etc/passwd"), false);
  assert.equal(isSafeFileUrl(""), false);
  assert.equal(isSafeFileUrl(`/private/files/${"a".repeat(600)}.jpg`), false);
});

test("buildMessageLink/parseImageFromLink: het pad overleeft de heen-en-weerweg", () => {
  const link = buildMessageLink("/private/files/vakantie foto&co.jpg");
  assert.ok(isMessageLink(link));
  assert.deepEqual(parseImageFromLink(link), {
    url: "/private/files/vakantie foto&co.jpg",
    name: "vakantie foto&co.jpg",
  });
});

test("buildMessageLink: zonder afbeelding blijft het kale merk staan", () => {
  assert.equal(buildMessageLink(), MESSAGE_LINK);
  assert.equal(parseImageFromLink(MESSAGE_LINK), null);
});

test("isMessageLink: alleen het merk zelf of het merk met query telt", () => {
  assert.equal(isMessageLink(MESSAGE_LINK), true);
  assert.equal(isMessageLink(`${MESSAGE_LINK}?img=%2Ffiles%2Fa.png`), true);
  // Geen prefix-match op een willekeurige langere route.
  assert.equal(isMessageLink(`${MESSAGE_LINK}-nep`), false);
  assert.equal(isMessageLink("/app/user"), false);
});

test("parseImageFromLink: een onveilige URL levert géén afbeelding op", () => {
  const evil = `${MESSAGE_LINK}?img=${encodeURIComponent("https://tracker.example/px.gif")}`;
  assert.equal(parseImageFromLink(evil), null);
});

/* ─── Klembord en slepen ─── */

test("isPlaceholderImageName: herkent de namen die browsers voor een schermafdruk verzinnen", () => {
  for (const name of ["image.png", "IMAGE.PNG", "image", "blob", "", "  "]) {
    assert.equal(isPlaceholderImageName(name), true, name);
  }
  assert.equal(isPlaceholderImageName("bouwput-noordgevel.jpg"), false);
});

test("clipboardImageName: tijdstempel plus staart, met de extensie van het mimetype", () => {
  const at = new Date(2026, 8, 3, 9, 5, 7);
  assert.equal(clipboardImageName("image/png", at, "a4f9"), "afbeelding-20260903-090507-a4f9.png");
  assert.equal(clipboardImageName("image/jpeg", at, "a4f9"), "afbeelding-20260903-090507-a4f9.jpg");
  assert.equal(clipboardImageName("image/webp", at, "a4f9"), "afbeelding-20260903-090507-a4f9.webp");
  // Onbekend type valt terug op png in plaats van een naam zonder extensie.
  assert.equal(clipboardImageName("image/onbekend", at, "a4f9"), "afbeelding-20260903-090507-a4f9.png");
});

test("clipboardImageName: twee plakacties op dezelfde seconde botsen niet", () => {
  const at = new Date(2026, 8, 3, 9, 5, 7);
  assert.notEqual(clipboardImageName("image/png", at), clipboardImageName("image/png", at));
});

test("withUsableImageName: hernoemt alleen wat geen echte naam heeft", () => {
  const pasted = new File([new Uint8Array(4)], "image.png", { type: "image/png" });
  const renamed = withUsableImageName(pasted, new Date(2026, 8, 3, 9, 5, 7));
  assert.notEqual(renamed.name, "image.png");
  assert.match(renamed.name, /^afbeelding-20260903-090507-[a-z0-9]+\.png$/);
  assert.equal(renamed.type, "image/png");
  assert.equal(renamed.size, 4);

  // Een naam die de gebruiker zelf koos blijft staan — en het File-object
  // wordt dan niet eens opnieuw opgebouwd.
  const picked = new File([new Uint8Array(4)], "bouwput.jpg", { type: "image/jpeg" });
  assert.equal(withUsableImageName(picked), picked);
});

/**
 * Minimale DataTransfer-nabootsing: `node --test` draait zonder DOM, dus de
 * echte klembord-API bestaat hier niet. Wat hier getest wordt is de keuze
 * tussen `items` en `files`, niet de browser.
 */
function fakeTransfer(opts: { items?: { kind: string; type: string; file?: File }[]; files?: File[] }): DataTransfer {
  return {
    items: (opts.items ?? []).map((i) => ({
      kind: i.kind,
      type: i.type,
      getAsFile: () => i.file ?? null,
    })),
    files: opts.files ?? [],
  } as unknown as DataTransfer;
}

test("firstImageFrom: pakt de afbeelding uit items, ook naast de tekst die erbij zit", () => {
  const png = new File([new Uint8Array(2)], "image.png", { type: "image/png" });
  const data = fakeTransfer({
    items: [
      { kind: "string", type: "text/html" },
      { kind: "string", type: "text/plain" },
      { kind: "file", type: "image/png", file: png },
    ],
  });
  assert.equal(firstImageFrom(data), png);
});

test("firstImageFrom: valt terug op files als items niets bruikbaars geeft", () => {
  const jpg = new File([new Uint8Array(2)], "foto.jpg", { type: "image/jpeg" });
  assert.equal(firstImageFrom(fakeTransfer({ files: [jpg] })), jpg);
});

test("firstImageFrom: gewone tekst of een niet-afbeelding levert niets op", () => {
  assert.equal(firstImageFrom(fakeTransfer({ items: [{ kind: "string", type: "text/plain" }] })), null);
  const pdf = new File([new Uint8Array(2)], "offerte.pdf", { type: "application/pdf" });
  assert.equal(firstImageFrom(fakeTransfer({ files: [pdf] })), null);
  assert.equal(firstImageFrom(null), null);
});

/* ─── checkImage ─── */

test("checkImage: type en grootte worden vóór het versturen geweigerd", () => {
  assert.equal(checkImage({ type: "image/jpeg", size: 1000 }), null);
  assert.equal(checkImage({ type: "image/webp", size: 1000 }), null);
  // SVG kan script bevatten en wordt door Frappe's optimize niet aangeraakt.
  assert.equal(checkImage({ type: "image/svg+xml", size: 1000 }), "type");
  assert.equal(checkImage({ type: "application/pdf", size: 1000 }), "type");
  assert.equal(checkImage({ type: "image/png", size: MAX_IMAGE_BYTES + 1 }), "size");
});

/* ─── rowToMessage ─── */

test("rowToMessage: een rij van een ander is een ONTVANGEN bericht met owner als afzender", () => {
  const message = rowToMessage(row(), ME);
  assert.ok(message);
  assert.equal(message.direction, "in");
  assert.equal(message.counterpart, "lara@3xz.co.nl");
  assert.equal(message.body, "Hallo");
  assert.equal(message.read, false);
});

test("rowToMessage: een rij die je zelf bezit is je VERZONDEN kopie; de tegenpartij komt uit document_name", () => {
  const message = rowToMessage(
    row({ owner: ME, document_name: "lara@3xz.co.nl", read: 1 }),
    ME,
  );
  assert.ok(message);
  assert.equal(message.direction, "out");
  assert.equal(message.counterpart, "lara@3xz.co.nl");
  assert.equal(message.read, true);
});

test("rowToMessage: document_name wordt NIET gebruikt om de afzender van inkomende post te bepalen", () => {
  // Zou iemand `document_name` vervalsen, dan verandert er niets aan wie er
  // als afzender getoond wordt — dat blijft `owner`, en die zet Frappe zelf.
  const message = rowToMessage(row({ document_name: "directie@3xz.co.nl" }), ME);
  assert.ok(message);
  assert.equal(message.counterpart, "lara@3xz.co.nl");
});

test("rowToMessage: rijen zonder ons link-merk of voor iemand anders vallen af", () => {
  assert.equal(rowToMessage(row({ link: null }), ME), null);
  assert.equal(rowToMessage(row({ link: "/app/user" }), ME), null);
  assert.equal(rowToMessage(row({ for_user: "iemand@anders.nl" }), ME), null);
  assert.equal(rowToMessage(row({ owner: "" }), ME), null);
  // Verzonden kopie zonder tegenpartij is onbruikbaar.
  assert.equal(rowToMessage(row({ owner: ME, document_name: "" }), ME), null);
});

test("rowToMessage: zonder email_content valt hij terug op subject", () => {
  const message = rowToMessage(row({ email_content: "" }), ME);
  assert.ok(message);
  assert.equal(message.body, "Hallo");
});

test("rowToMessage: een afbeelding komt uit het link-veld", () => {
  const message = rowToMessage(
    row({ link: buildMessageLink("/private/files/bouwput.jpg") }),
    ME,
  );
  assert.ok(message);
  assert.deepEqual(message.image, { url: "/private/files/bouwput.jpg", name: "bouwput.jpg" });
});

test("rowToMessage: een bericht met een externe afbeeldings-URL blijft een bericht, maar zónder afbeelding", () => {
  // Het bericht zelf mag niet verdwijnen — alleen het baken wordt genegeerd.
  const message = rowToMessage(
    row({ link: `${MESSAGE_LINK}?img=${encodeURIComponent("https://tracker.example/px.gif")}` }),
    ME,
  );
  assert.ok(message);
  assert.equal(message.image, undefined);
  assert.equal(message.body, "Hallo");
});

/* ─── groupThreads / countUnread ─── */

function msg(overrides: Partial<ErpMessage>): ErpMessage {
  return {
    name: "NL-x",
    counterpart: "lara@3xz.co.nl",
    direction: "in",
    body: "tekst",
    createdAt: "2026-09-03 10:00:00.000000",
    read: false,
    sleutel: "s-x",
    ...overrides,
  };
}

test("groupThreads: groepeert per collega, nieuwste gesprek bovenaan, met naam uit de contactmap", () => {
  const threads = groupThreads(
    [
      msg({ name: "a", counterpart: "lara@3xz.co.nl", createdAt: "2026-09-03 10:00:00" }),
      msg({ name: "b", counterpart: "nino2@3xz.co.nl", createdAt: "2026-09-03 12:00:00", body: "later" }),
      msg({ name: "c", counterpart: "lara@3xz.co.nl", createdAt: "2026-09-03 09:00:00" }),
    ],
    { "lara@3xz.co.nl": "Lara Nazari" },
  );

  assert.equal(threads.length, 2);
  assert.equal(threads[0].counterpart, "nino2@3xz.co.nl");
  // Zonder naam in de map blijft de user-id staan — beter dan een leeg vakje.
  assert.equal(threads[0].counterpartName, "nino2@3xz.co.nl");
  assert.equal(threads[0].lastBody, "later");
  assert.equal(threads[1].counterpartName, "Lara Nazari");
  // Binnen een gesprek: nieuwste eerst.
  assert.deepEqual(threads[1].messages.map((m) => m.name), ["a", "c"]);
});

test("groupThreads: lastHasImage volgt het nieuwste bericht, ook als dat geen tekst heeft", () => {
  const threads = groupThreads([
    msg({ name: "b", createdAt: "2026-09-03 12:00:00", body: "", image: { url: "/files/a.png", name: "a.png" } }),
    msg({ name: "a", createdAt: "2026-09-03 10:00:00", body: "tekst" }),
  ]);
  assert.equal(threads[0].lastHasImage, true);
  assert.equal(threads[0].lastBody, "");
});

test("groupThreads + countUnread: alleen ontvangen ongelezen post telt mee", () => {
  const messages = [
    msg({ name: "a", direction: "in", read: false }),
    msg({ name: "b", direction: "in", read: true }),
    // Een verzonden kopie die per ongeluk read=0 kreeg mag nooit meetellen.
    msg({ name: "c", direction: "out", read: false }),
  ];
  assert.equal(countUnread(messages), 1);
  assert.equal(groupThreads(messages)[0].unread, 1);
});

test("rowToMessage: een like is geen bericht maar een verwijzing, en altijd gelezen", () => {
  const link = `${MESSAGE_LINK}?reactie=abc12345&stand=aan`;
  const like = rowToMessage(row({ link, email_content: "", subject: "👍", read: 0 }), ME);
  assert.ok(like);
  assert.deepEqual(like.reactie, { sleutel: "abc12345", aan: true });
  assert.equal(like.read, true);
  assert.equal(like.body, "");
  assert.equal(like.image, undefined);
});

test("rowToMessage: beide kopieën van een oud bericht krijgen dezelfde sleutel", () => {
  const bijMij = rowToMessage(row({ creation: "2026-09-03 10:00:01.000000" }), ME);
  // De verzonden kopie in het postvak van Lara zelf: owner = for_user = Lara.
  const bijLara = rowToMessage(
    row({
      for_user: "lara@3xz.co.nl", owner: "lara@3xz.co.nl", document_name: ME,
      creation: "2026-09-03 10:00:02.000000", read: 1,
    }),
    "lara@3xz.co.nl",
  );
  assert.ok(bijMij && bijLara);
  assert.equal(bijMij.sleutel, bijLara.sleutel);
});

test("groupThreads + countUnread: likes tellen niet mee en verschuiven het gesprek niet", () => {
  const messages = [
    msg({ name: "a", createdAt: "2026-09-03 10:00:00", body: "echt bericht" }),
    msg({ name: "like", createdAt: "2026-09-03 11:00:00", body: "", reactie: { sleutel: "s-x", aan: true } }),
  ];
  const threads = groupThreads(messages);
  assert.equal(threads[0].messages.length, 1);
  assert.equal(threads[0].lastBody, "echt bericht");
  assert.equal(threads[0].lastAt, "2026-09-03 10:00:00");
  assert.equal(countUnread(messages), 1);
});

/* ─── listMessages ─── */

test("listMessages: filtert server-side op eigen postvak + ons type-merk en sorteert nieuwste eerst", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      return {
        status: 200,
        body: {
          data: [
            row({ name: "NL-nieuw", creation: "2026-09-03 12:00:00.000000", email_content: "<div>nieuw</div>" }),
            row({ name: "NL-oud", creation: "2026-09-01 08:00:00.000000", owner: ME, document_name: "lara@3xz.co.nl", read: 1 }),
          ],
        },
      };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const messages = await listMessages();

    const listCall = mock.calls.find((c) => c.url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`));
    assert.ok(listCall);
    // `for_user` staat expliciet in de query: Administrator wordt door
    // Frappe's permission_query_condition overgeslagen en zou anders
    // andermans berichten zien.
    assert.ok(hasFilter(listCall.url, "for_user", "=", ME));
    assert.ok(hasFilter(listCall.url, "type", "=", MESSAGE_TYPE));
    assert.ok(hasFilter(listCall.url, "document_type", "=", MESSAGE_DOCUMENT_TYPE));
    assert.match(listCall.url, /order_by=creation(\+|%20)desc/);

    assert.deepEqual(messages.map((m) => m.name), ["NL-nieuw", "NL-oud"]);
    assert.equal(messages[0].direction, "in");
    assert.equal(messages[1].direction, "out");
  } finally {
    mock.restore();
    await resetState();
  }
});

test("listMessages: zonder sessie geen request en een lege lijst", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) {
      return { status: 200, body: { message: "Guest" } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    assert.deepEqual(await listMessages(), []);
    assert.ok(!mock.calls.some((c) => c.url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)));
  } finally {
    mock.restore();
    await resetState();
  }
});

/* ─── sendMessage ─── */

test("sendMessage: schrijft twee documenten en stuurt NOOIT een owner mee", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      return { status: 200, body: { data: { name: "NL-new" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendMessage("lara@3xz.co.nl", "Hoi Lara");

    const posts = mock.calls.filter((c) => c.init?.method === "POST");
    assert.equal(posts.length, 2);

    const [recipientCopy, sentCopy] = posts.map((c) => bodyOf(c.init));

    // Ontvangerskopie: in háár postvak, ongelezen.
    assert.equal(recipientCopy.for_user, "lara@3xz.co.nl");
    assert.equal(recipientCopy.document_name, ME);
    assert.equal(recipientCopy.read, 0);

    // Eigen verzonden kopie: in mijn postvak, meteen gelezen zodat hij niet
    // als ongelezen bericht in de bel/teller belandt.
    assert.equal(sentCopy.for_user, ME);
    assert.equal(sentCopy.document_name, "lara@3xz.co.nl");
    assert.equal(sentCopy.read, 1);

    for (const payload of [recipientCopy, sentCopy]) {
      // De kern van de beveiliging: de afzender wordt niet meegestuurd.
      // Frappe zet `owner` zelf op de sessiegebruiker.
      assert.equal("owner" in payload, false);
      assert.equal(payload.type, MESSAGE_TYPE);
      assert.equal(payload.document_type, MESSAGE_DOCUMENT_TYPE);
      // Het merk, plus de gedeelde sleutel waar een like later naar wijst.
      assert.ok(String(payload.link).startsWith(`${MESSAGE_LINK}?k=`));
      assert.equal(payload.email_content, "<div>Hoi Lara</div>");
    }
    // Beide kopieën dragen dezelfde sleutel.
    assert.equal(recipientCopy.link, sentCopy.link);
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendMessage: een mislukte eigen kopie maakt de aflevering niet ongedaan", async () => {
  await resetState();
  let posts = 0;
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      posts += 1;
      if (posts === 2) return { status: 500, body: { exception: "boem" } };
      return { status: 200, body: { data: { name: "NL-new" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendMessage("lara@3xz.co.nl", "Hoi");
    assert.equal(posts, 2);
  } finally {
    mock.restore();
    await resetState();
  }
});

/* ─── sendMessage met afbeelding ─── */

function jpeg(name = "bouwput.jpg", bytes = 64): File {
  return new File([new Uint8Array(bytes)], name, { type: "image/jpeg" });
}

/** Leest een veld uit de multipart-body van de upload-call. */
function formField(init: RequestInit | undefined, key: string): unknown {
  const body = init?.body;
  return body instanceof FormData ? body.get(key) : undefined;
}

test("sendMessage met afbeelding: privé-upload aan het bericht van de ONTVANGER, daarna de link", async () => {
  await resetState();
  let created = 0;
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith("/api/method/upload_file")) {
      return { status: 200, body: { message: { name: "F1", file_url: "/private/files/bouwput.jpg" } } };
    }
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      created += 1;
      return { status: 200, body: { data: { name: created === 1 ? "NL-ontvangen" : "NL-verzonden" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendMessage("lara@3xz.co.nl", "Kijk", jpeg());

    const upload = mock.calls.find((c) => c.url.startsWith("/api/method/upload_file"));
    assert.ok(upload);
    // Privé — anders is het bestand zonder inloggen op te vragen.
    assert.equal(formField(upload.init, "is_private"), "1");
    // Aan het Notification Log van de ONTVANGER: díe koppeling is wat haar
    // leesrecht op het privébestand geeft.
    assert.equal(formField(upload.init, "doctype"), MESSAGE_DOCTYPE);
    assert.equal(formField(upload.init, "docname"), "NL-ontvangen");
    // Server-side terugschalen, zodat een telefoonfoto niet op ware grootte blijft staan.
    assert.equal(formField(upload.init, "optimize"), "1");
    assert.equal(formField(upload.init, "max_width"), "1600");

    const put = mock.calls.find((c) => c.init?.method === "PUT");
    assert.ok(put);
    const putLink = String(bodyOf(put.init).link);
    assert.equal(parseImageFromLink(putLink)?.url, "/private/files/bouwput.jpg");

    // De eigen verzonden kopie draagt dezelfde link, dus dezelfde afbeelding.
    const posts = mock.calls.filter((c) => c.init?.method === "POST" && c.url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`));
    assert.equal(posts.length, 2);
    assert.equal(bodyOf(posts[1].init).link, putLink);
    // De ontvangerskopie kreeg dezelfde sleutel al bij het aanmaken.
    assert.ok(sleutelUitLink(putLink));
    assert.equal(sleutelUitLink(putLink), sleutelUitLink(String(bodyOf(posts[0].init).link)));
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendMessage: een mislukte upload meldt zich apart — de tekst is namelijk al bezorgd", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith("/api/method/upload_file")) return { status: 403, body: { exception: "nee" } };
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      return { status: 200, body: { data: { name: "NL-ontvangen" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await assert.rejects(
      () => sendMessage("lara@3xz.co.nl", "Kijk", jpeg()),
      (err: unknown) => err instanceof MessageImageError,
    );
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendMessage: een server-URL die de veiligheidscheck niet haalt wordt niet in het bericht gezet", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith("/api/method/upload_file")) {
      return { status: 200, body: { message: { name: "F1", file_url: "https://elders.example/x.jpg" } } };
    }
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      return { status: 200, body: { data: { name: "NL-ontvangen" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await assert.rejects(() => sendMessage("lara@3xz.co.nl", "Kijk", jpeg()), MessageImageError);
    assert.ok(!mock.calls.some((c) => c.init?.method === "PUT"));
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendMessage: een te groot of verkeerd bestand wordt geweigerd vóór er iets geschreven is", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const tooBig = new File([new Uint8Array(10)], "groot.png", { type: "image/png" });
    Object.defineProperty(tooBig, "size", { value: MAX_IMAGE_BYTES + 1 });
    await assert.rejects(() => sendMessage("lara@3xz.co.nl", "", tooBig));
    assert.equal(mock.calls.filter((c) => c.init?.method === "POST").length, 0);
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendMessage: alleen een afbeelding, zonder tekst, is een geldig bericht", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith("/api/method/upload_file")) {
      return { status: 200, body: { message: { name: "F1", file_url: "/private/files/a.jpg" } } };
    }
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      return { status: 200, body: { data: { name: "NL-ontvangen" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendMessage("lara@3xz.co.nl", "", jpeg());
    assert.ok(mock.calls.some((c) => c.url.startsWith("/api/method/upload_file")));
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendMessage: lege tekst of lege ontvanger doet niets", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendMessage("lara@3xz.co.nl", "   ");
    await sendMessage("", "iets");
    assert.equal(mock.calls.filter((c) => c.init?.method === "POST").length, 0);
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendReaction: twee gelezen kopieën met de verwijzing, en nooit een owner", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      return { status: 200, body: { data: { name: "NL-like" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendReaction("lara@3xz.co.nl", "abc12345", false);
    const posts = mock.calls.filter((c) => c.init?.method === "POST").map((c) => bodyOf(c.init));
    assert.equal(posts.length, 2);
    assert.deepEqual(
      posts.map((p) => [p.for_user, p.document_name]),
      [["lara@3xz.co.nl", ME], [ME, "lara@3xz.co.nl"]],
    );
    for (const payload of posts) {
      assert.equal("owner" in payload, false);
      // Gelezen: een like levert geen melding, geluid of teller op.
      assert.equal(payload.read, 1);
      assert.equal(payload.type, MESSAGE_TYPE);
      const terug = rowToMessage(row({ link: payload.link }), ME);
      assert.deepEqual(terug?.reactie, { sleutel: "abc12345", aan: false });
    }
  } finally {
    mock.restore();
    await resetState();
  }
});

/* ─── markMessagesRead ─── */

test("markMessagesRead: gebruikt de mark_as_read-RPC (die zelf op for_user filtert), niet een PUT", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.includes("notification_log.mark_as_read")) return { status: 200, body: { message: null } };
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await markMessagesRead(["NL-1", "NL-2"]);
    const rpcCalls = mock.calls.filter((c) => c.url.includes("mark_as_read"));
    assert.equal(rpcCalls.length, 2);
    assert.deepEqual(rpcCalls.map((c) => bodyOf(c.init).docname).sort(), ["NL-1", "NL-2"]);
    assert.ok(!mock.calls.some((c) => c.init?.method === "PUT"));
  } finally {
    mock.restore();
    await resetState();
  }
});

test("markMessagesRead: valt terug op een documentupdate als de RPC weigert, en gooit niet", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.includes("notification_log.mark_as_read")) return { status: 403, body: { exception: "nee" } };
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}/`)) return { status: 200, body: { data: { name: "NL-1" } } };
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await markMessagesRead(["NL-1"]);
    assert.ok(mock.calls.some((c) => c.init?.method === "PUT" && bodyOf(c.init).read === 1));
  } finally {
    mock.restore();
    await resetState();
  }
});

test("markMessagesRead: een lege lijst doet geen enkele call", async () => {
  await resetState();
  const mock = installFetchMock((url) => { throw new Error(`unexpected url: ${url}`); });
  try {
    await markMessagesRead([]);
    assert.equal(mock.calls.length, 0);
  } finally {
    mock.restore();
    await resetState();
  }
});

/* ─── listContacts ─── */

test("listContacts: voegt Employee en User samen, zonder jezelf en zonder Administrator", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith("/api/resource/Employee")) {
      return {
        status: 200,
        body: {
          data: [
            { user_id: "lara@3xz.co.nl", employee_name: "Lara N." },
            { user_id: ME, employee_name: "Nino van Kleef" },
          ],
        },
      };
    }
    if (url.startsWith("/api/resource/User")) {
      return {
        status: 200,
        body: {
          data: [
            { name: "lara@3xz.co.nl", full_name: "Lara Nazari" },
            { name: "Administrator", full_name: "Administrator" },
            { name: "jeroen@3xz.co.nl", full_name: "Jeroen Daane" },
          ],
        },
      };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const contacts = await listContacts();
    assert.deepEqual(contacts.map((c) => c.user), ["jeroen@3xz.co.nl", "lara@3xz.co.nl"]);
    // User.full_name wint van Employee.employee_name.
    assert.equal(contacts[1].fullName, "Lara Nazari");
    assert.deepEqual(contactNameMap(contacts)["jeroen@3xz.co.nl"], "Jeroen Daane");
  } finally {
    mock.restore();
    await resetState();
  }
});

test("listContacts: een 403 op User (de normale situatie voor een medewerker) laat Employee staan", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith("/api/resource/Employee")) {
      return { status: 200, body: { data: [{ user_id: "lara@3xz.co.nl", employee_name: "Lara N." }] } };
    }
    if (url.startsWith("/api/resource/User")) {
      return { status: 403, body: { exception: "PermissionError" } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const contacts = await listContacts();
    assert.deepEqual(contacts, [{ user: "lara@3xz.co.nl", fullName: "Lara N." }]);
  } finally {
    mock.restore();
    await resetState();
  }
});

/* ─── Berichten verwijderen ─── */

function bericht(overrides: Partial<ErpMessage> = {}): ErpMessage {
  return {
    name: "NL-1", counterpart: "lance@3xz.co.nl", direction: "out", body: "hoi",
    createdAt: "2026-09-19 09:00:00", read: true, sleutel: "k1", ...overrides,
  };
}

test("verwijderKeuze: voor iedereen kan alleen als alles je eigen bericht is", () => {
  assert.deepEqual(verwijderKeuze([bericht(), bericht({ name: "NL-2" })]), { aantal: 2, voorIedereen: true });
  assert.deepEqual(verwijderKeuze([bericht(), bericht({ name: "NL-2", direction: "in" })]), { aantal: 2, voorIedereen: false });
  assert.deepEqual(verwijderKeuze([]), { aantal: 0, voorIedereen: false });
  // Een like die nog onderweg is bestaat op de server nog niet.
  assert.deepEqual(verwijderKeuze([bericht({ name: "lokaal-k1-1" })]), { aantal: 0, voorIedereen: false });
});

test("verwijderBerichten: één aanroep met alle namen, en niets als er niets gekozen is", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.includes("/api/method/berichten_verwijderen")) return { status: 200, body: { message: { verwijderd: 3, voor: "mij" } } };
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    assert.equal(await verwijderBerichten(["NL-1", "lokaal-k1-1", "NL-2"], "mij"), 3);
    const aanroepen = mock.calls.filter((c) => c.url.includes("berichten_verwijderen"));
    assert.equal(aanroepen.length, 1);
    assert.deepEqual(bodyOf(aanroepen[0].init), { namen: ["NL-1", "NL-2"], voor: "mij" });
    assert.equal(await verwijderBerichten([], "iedereen"), 0);
    assert.equal(mock.calls.filter((c) => c.url.includes("berichten_verwijderen")).length, 1);
  } finally {
    mock.restore();
    await resetState();
  }
});

/* ─────────────────────────────── Groepen ─────────────────────────────── */

const GROEP: Groep = {
  id: "3f2a9c1e-77aa-4b1c-9e0d-1234567890ab",
  naam: "Projectteam Jelier",
  leden: [ME, "lara@3xz.co.nl", "joris@3xz.co.nl"],
};

test("rowToMessage: een groepsbericht van een lid landt in het groepsgesprek", () => {
  const m = rowToMessage({
    name: "NL-g1", owner: "lara@3xz.co.nl", for_user: ME, document_name: "lara@3xz.co.nl",
    link: buildMessageLink(undefined, "abcdef12-3456", GROEP), email_content: "<div>Hoi allemaal</div>",
    creation: "2026-10-01 09:00:00", read: 0,
  }, ME);
  assert.ok(m);
  assert.equal(m.counterpart, groepSleutel(GROEP.id));
  assert.equal(m.afzender, "lara@3xz.co.nl");
  assert.deepEqual(m.groep, GROEP);
  assert.equal(m.body, "Hoi allemaal");
});

test("rowToMessage: een 'groepsbericht' van iemand buiten de groep is een gewoon bericht", () => {
  const m = rowToMessage({
    name: "NL-g2", owner: "vreemde@elders.nl", for_user: ME, document_name: "vreemde@elders.nl",
    link: buildMessageLink(undefined, "abcdef12-3456", GROEP), email_content: "<div>Hallo</div>",
    creation: "2026-10-01 09:00:00", read: 0,
  }, ME);
  assert.ok(m);
  assert.equal(m.counterpart, "vreemde@elders.nl");
  assert.equal(m.groep, undefined);
});

test("rowToMessage: een groepsgebeurtenis heeft geen tekst", () => {
  const m = rowToMessage({
    name: "NL-g3", owner: "lara@3xz.co.nl", for_user: ME, document_name: "lara@3xz.co.nl",
    link: buildMessageLink(undefined, "abcdef12-3456", GROEP, "aangemaakt"), subject: "Nieuwe groep: Projectteam Jelier",
    email_content: "", creation: "2026-10-01 09:00:00", read: 0,
  }, ME);
  assert.ok(m);
  assert.equal(m.gebeurtenis, "aangemaakt");
  assert.equal(m.body, "");
});

test("groupThreads: groepsberichten vormen één gesprek met de nieuwste groepsnaam", () => {
  const oud: ErpMessage = {
    name: "a", counterpart: groepSleutel(GROEP.id), direction: "in", body: "eerste", createdAt: "2026-10-01 09:00:00",
    read: true, sleutel: "s1", groep: GROEP, afzender: "lara@3xz.co.nl",
  };
  const nieuw: ErpMessage = {
    name: "b", counterpart: groepSleutel(GROEP.id), direction: "in", body: "tweede", createdAt: "2026-10-01 10:00:00",
    read: false, sleutel: "s2", groep: { ...GROEP, naam: "Team Jelier" }, afzender: "joris@3xz.co.nl",
  };
  const een: ErpMessage = {
    name: "c", counterpart: "lara@3xz.co.nl", direction: "in", body: "los", createdAt: "2026-10-01 08:00:00",
    read: true, sleutel: "s3",
  };
  const threads = groupThreads([oud, nieuw, een], { "lara@3xz.co.nl": "Lara Nazari" });
  assert.equal(threads.length, 2);
  const groep = threads.find((t) => t.groep);
  assert.ok(groep);
  assert.equal(groep.counterpartName, "Team Jelier");
  assert.equal(groep.lastAfzender, "joris@3xz.co.nl");
  assert.equal(groep.unread, 1);
  assert.equal(groep.messages.length, 2);
});

test("sendGroupMessage: één kopie per ander lid plus je eigen, allemaal met de groep erin", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) return { status: 200, body: { data: { name: "NL-new" } } };
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendGroupMessage(GROEP, "Overleg om 14:00");
    const posts = mock.calls.filter((c) => c.init?.method === "POST").map((c) => bodyOf(c.init));
    assert.deepEqual(posts.map((p) => p.for_user), ["lara@3xz.co.nl", "joris@3xz.co.nl", ME]);
    for (const p of posts) {
      assert.equal("owner" in p, false);
      assert.deepEqual(groepUitLink(String(p.link))?.groep, GROEP);
    }
    // Allemaal dezelfde sleutel, zodat een like overal op hetzelfde bericht landt.
    assert.equal(new Set(posts.map((p) => sleutelUitLink(String(p.link)))).size, 1);
    assert.equal(posts[2].document_name, groepSleutel(GROEP.id));
    assert.equal(posts[2].read, 1);
    assert.equal(posts[0].read, 0);
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendGroupMessage: lukt het bij één lid niet, dan krijgt de rest het toch en hoor je bij wie niet", async () => {
  await resetState();
  const mock = installFetchMock((url, init) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.for_user === "lara@3xz.co.nl") return { status: 500, body: { exception: "kapot" } };
      return { status: 200, body: { data: { name: "NL-new" } } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await assert.rejects(sendGroupMessage(GROEP, "Hallo"), (err: unknown) =>
      err instanceof GroepBezorgFout && err.mislukt.length === 1 && err.mislukt[0] === "lara@3xz.co.nl");
    const naar = mock.calls.filter((c) => c.init?.method === "POST").map((c) => bodyOf(c.init).for_user);
    assert.ok(naar.includes("joris@3xz.co.nl"));
    assert.ok(naar.includes(ME), "je eigen kopie komt er ook");
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendGroupMessage: een gebeurtenis gaat zonder tekst, met een leesbaar onderwerp voor de bel", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) return { status: 200, body: { data: { name: "NL-new" } } };
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendGroupMessage(GROEP, "", undefined, "aangemaakt");
    const eerste = bodyOf(mock.calls.find((c) => c.init?.method === "POST")?.init);
    assert.equal(eerste.subject, "Nieuwe groep: Projectteam Jelier");
    assert.equal(groepUitLink(String(eerste.link))?.gebeurtenis, "aangemaakt");
  } finally {
    mock.restore();
    await resetState();
  }
});

test("sendReaction in een groep: bij elk lid een like", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) return { status: 200, body: { data: { name: "NL-new" } } };
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    await sendReaction(groepSleutel(GROEP.id), "abcdef12-3456", true, GROEP);
    const naar = mock.calls.filter((c) => c.init?.method === "POST").map((c) => bodyOf(c.init).for_user).sort();
    assert.deepEqual(naar, ["joris@3xz.co.nl", "lara@3xz.co.nl", ME].sort());
  } finally {
    mock.restore();
    await resetState();
  }
});

test("rowToMessage: wie de groep verlaat, staat daarna niet meer in de groep", () => {
  const m = rowToMessage({
    name: "NL-g4", owner: "joris@3xz.co.nl", for_user: ME, document_name: "joris@3xz.co.nl",
    link: buildMessageLink(undefined, "abcdef12-3456", GROEP, "verlaten"), email_content: "",
    creation: "2026-10-01 11:00:00", read: 0,
  }, ME);
  assert.ok(m);
  assert.equal(m.gebeurtenis, "verlaten");
  assert.deepEqual(m.groep?.leden, [ME, "lara@3xz.co.nl"]);
  assert.equal(m.afzender, "joris@3xz.co.nl");
});

/* ─── De teller in de zijbalk ─── */

test("telbaarOngelezen: telt precies wat het berichtenscherm telt", () => {
  const rijen = [
    row({ name: "NL-bericht" }),
    // Een like die ongelezen is opgeslagen: staat in geen gesprek.
    row({ name: "NL-like", link: sendReactionLink() }),
    // Een andere melding over een gebruiker: geen bericht.
    row({ name: "NL-anders", link: "/app/user/lara@3xz.co.nl" }),
    // Je eigen kopie.
    row({ name: "NL-eigen", owner: ME }),
    // Al gelezen.
    row({ name: "NL-gelezen", read: 1 }),
    // Voor iemand anders.
    row({ name: "NL-vreemd", for_user: "lara@3xz.co.nl" }),
  ];
  const telbaar = telbaarOngelezen(rijen, ME);
  const alsBericht = rijen.map((r) => rowToMessage(r, ME)).filter((m): m is ErpMessage => m !== null);
  assert.equal(telbaar.length, countUnread(alsBericht));
  assert.deepEqual(telbaar.map((r) => r.name), ["NL-bericht"]);
  assert.ok(!telbaar.some((r) => r.name === "NL-anders" || r.name === "NL-eigen" || r.name === "NL-gelezen" || r.name === "NL-vreemd"));
});

test("ongelezenBerichten: een ongelezen like of vreemde melding houdt de teller niet op 1", async () => {
  await resetState();
  const likeLink = sendReactionLink();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      return { status: 200, body: { data: [
        row({ name: "NL-like", link: likeLink }),
        row({ name: "NL-anders", link: "/app/user/lara@3xz.co.nl" }),
      ] } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    assert.deepEqual(await ongelezenBerichten(), []);
    const call = mock.calls.find((c) => c.url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`));
    assert.ok(call);
    assert.ok(hasFilter(call.url, "read", "=", 0));
    assert.ok(hasFilter(call.url, "link", "like", `${MESSAGE_LINK}%`));
    assert.ok(hasFilter(call.url, "owner", "!=", ME));
  } finally {
    mock.restore();
    await resetState();
  }
});

test("ongelezenBerichten: een echt ongelezen bericht telt", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) return { status: 200, body: { data: [row({ name: "NL-echt" })] } };
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const rijen = await ongelezenBerichten();
    assert.equal(rijen.length, 1);
  } finally {
    mock.restore();
    await resetState();
  }
});

test("listMessages: een ongelezen bericht buiten het volle venster komt er toch bij", async () => {
  await resetState();
  const mock = installFetchMock((url) => {
    if (url.startsWith("/api/method/frappe.auth.get_logged_user")) return loggedUserBody();
    if (url.startsWith(`/api/resource/${MESSAGE_DOCTYPE}`)) {
      if (hasFilter(url, "read", "=", 0)) {
        return { status: 200, body: { data: [
          row({ name: "NL-venster-1", creation: "2026-09-03 12:00:00.000000" }),
          row({ name: "NL-oud-ongelezen", creation: "2026-01-05 09:00:00.000000" }),
        ] } };
      }
      return { status: 200, body: { data: [
        row({ name: "NL-venster-1", creation: "2026-09-03 12:00:00.000000" }),
        row({ name: "NL-venster-2", creation: "2026-09-02 12:00:00.000000", read: 1 }),
      ] } };
    }
    throw new Error(`unexpected url: ${url}`);
  });
  try {
    const messages = await listMessages(2);
    assert.deepEqual(messages.map((m) => m.name), ["NL-venster-1", "NL-venster-2", "NL-oud-ongelezen"]);
    assert.equal(countUnread(messages), 2);
  } finally {
    mock.restore();
    await resetState();
  }
});

/** De link van een like, zoals `sendReaction` hem schrijft. */
function sendReactionLink(): string {
  return `${MESSAGE_LINK}?${reactieQuery("abc123", true)}`;
}
