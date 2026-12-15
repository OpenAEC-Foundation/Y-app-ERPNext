/**
 * Berichten-adapter op ERPNext `Notification Log`.
 *
 * Y-next draait als Frappe Web Page zonder eigen server. De oude
 * Messenger-pagina praat met `/api/messenger/*` — Express-routes die op deze
 * installatie niet bestaan — en is daarom volledig dood. Deze module vervangt
 * die databron door iets dat élke ingelogde medewerker via de standaard
 * REST-API kan gebruiken, in dezelfde vorm als `mail-erpnext.ts`: alle
 * netwerkcalls lopen via de helpers in `./erpnext.ts` (CSRF, timeouts,
 * 417-veld-zelfherstel, missing-doctype-cache), de UI-laag kent alleen de
 * types hieronder.
 *
 * ─── Waarom `Notification Log` en niet iets anders ───
 *
 * De keuze wordt volledig bepaald door twee dingen die je op een productie-
 * instance niet kunt verzinnen: wie mag schrijven, en wie mag lezen. Live
 * gecontroleerd op de doelinstance (Frappe 15.105 / ERPNext 15.104):
 *
 *  - **`Notification Log`** — Custom DocPerm geeft rol `Employee` read+write+
 *    create, rol `All` alleen read. En, doorslaggevend: Frappe registreert
 *    voor dit doctype een `permission_query_condition` die élke lijstquery
 *    hardt op `for_user = <ingelogde gebruiker>`. Isolatie per gebruiker komt
 *    dus van de server, niet van een filter dat de frontend meestuurt en dat
 *    iemand met een tabblad devtools kan weglaten. Dat is precies wat een
 *    berichtenmodule nodig heeft.
 *
 *  - **`Comment`** — afgevallen op leesrechten: alleen `System Manager` en
 *    `Website Manager` hebben read/create op dit doctype, een gewone
 *    medewerker dus niet. Schrijven zou nog kunnen via de whitelisted
 *    `frappe.desk.form.utils.add_comment`, maar teruglezen kan alleen via
 *    `get_docinfo` op een referentiedocument — en dan ziet iederéén die dat
 *    document mag lezen alle berichten die eraan hangen. Geen privacy.
 *
 *  - **`Communication`** — afgevallen op allebei. Create hebben alleen
 *    `Inbox User` en `System Manager`; een medewerker kan er dus niets in
 *    aanmaken. En de leesconditie van Frappe is voor dit doctype juist
 *    averechts: wie géén `User Email`-rij heeft krijgt
 *    `communication_type != 'Communication'` — dat maakt chat-achtige
 *    Communications leesbaar voor iedereen — terwijl wie er wél één heeft
 *    wordt beperkt tot `email_account in (…)`, waardoor berichten zonder
 *    e-mailaccount voor hém onzichtbaar worden. Twee tegengestelde fouten in
 *    één doctype.
 *
 *  - **Een eigen doctype** — technisch het mooist, maar dat is een wijziging
 *    aan de instance (DocType + DocPerms + migratie) en niet iets dat deze
 *    tijdelijke oplossing zelf mag doen. `Notification Log` bestaat al, heeft
 *    al de juiste rechten en al de juiste leesconditie.
 *
 * ─── Waarom de afzender niet te vervalsen is ───
 *
 * De afzender is **`owner`**, en uitsluitend `owner`. Frappe's
 * `Document.set_user_and_timestamp()` overschrijft bij élke insert
 * onvoorwaardelijk `self.owner = frappe.session.user` (version-15 bron:
 * `if self.is_new() and not (in_install or in_patch or in_migrate)`), dus een
 * `owner` die de client meestuurt wordt genegeerd. `from_user` is een gewoon
 * invoerveld en dus wél te vervalsen — dat veld wordt hier bewust nooit
 * gelezen, alleen geschreven zodat de ERPNext-desk-bel de juiste afzender
 * toont.
 *
 * ─── Twee kopieën per bericht ───
 *
 * Omdat de leesconditie hard op `for_user` filtert, ziet een afzender zijn
 * eigen verzonden bericht niet als er maar één document is. Elk bericht wordt
 * daarom als twee `Notification Log`-documenten opgeslagen:
 *
 *   ontvangerskopie:  for_user = ontvanger, owner = afzender,  read = 0
 *   verzonden-kopie:  for_user = afzender,  owner = afzender,  read = 1
 *
 * De richting volgt daarmee uit `owner === for_user` (verzonden) of niet
 * (ontvangen). Dat is niet te misbruiken: een aanvaller kan `owner` niet
 * zetten, dus hij kan onmogelijk een document maken dat in het postvak van
 * een slachtoffer als *diens eigen* verzonden bericht opduikt.
 *
 * De tegenpartij staat in `document_name` (met `document_type = "User"`).
 * Voor een ontvangen bericht wordt die waarde genegeerd — daar is `owner` de
 * waarheid; voor een verzonden bericht is het je eigen invoer en dus per
 * definitie betrouwbaar.
 *
 * ─── Afbeeldingen ───
 *
 * Een afbeelding is een gewone Frappe `File` met `is_private = 1`, gehangen
 * aan het **Notification Log van de ontvanger**. Die koppeling is niet
 * cosmetisch maar dragend voor de rechten: Frappe serveert `/private/files/…`
 * via `download_private_file`, dat `File.has_permission` aanroept, en die
 * geeft toegang aan (a) de eigenaar — de afzender — en (b) iedereen die het
 * document waaraan het bestand hangt mag lezen. Zonder die koppeling zou
 * alleen de afzender zijn eigen foto kunnen bekijken.
 *
 * De **vindbaarheid** loopt daarentegen niet via de bijlage-relatie maar via
 * het `link`-veld: `/y-next#/messenger?img=<pad>`. Twee redenen om de URL mee
 * te sturen in plaats van hem per bericht op te zoeken:
 *
 *  1. De lijst wordt elke 20 seconden opnieuw opgehaald. Een tweede query op
 *     `File` bij elke poll verdubbelt het verkeer voor iets dat nooit
 *     verandert.
 *  2. Het `File`-leesfilter van Frappe hangt af van de impliciete rol
 *     "Desk User" — een detail dat bij een upgrade kan schuiven. De URL in
 *     het bericht doet dat niet.
 *
 * **Waarom `link` en niet een ander veld.** `email_content` en `subject`
 * worden door de ERPNext-bel als HTML gerenderd; daar hoort geen markup in,
 * en dat is precies waarom de berichttekst geëscaped wordt weggeschreven.
 * `attached_file` lijkt de voor de hand liggende plek, maar Frappe's eigen
 * `notification_log.js` leest dat veld als een print-format-beschrijving en
 * interpoleert `attachment.name` rechtstreeks in de HTML van het
 * desk-formulier — een veld met een bestaande betekenis kapen levert daar
 * een kapotte (of erger: injecteerbare) weergave op. `link` is het enige
 * veld op dit doctype dat per definitie een URL bevat en nergens als rijke
 * inhoud wordt uitgevoerd: de bel maakt er een `href` van, meer niet. De
 * waarde blijft bovendien een werkende link naar dit scherm.
 *
 * Bij het teruglezen is de URL onvertrouwd — hij komt uit een document dat
 * de afzender heeft geschreven. `isSafeFileUrl` laat daarom uitsluitend
 * eigen-origin bestandspaden door. Een externe URL zou anders bij het openen
 * van het bericht stilletjes het IP-adres en de user-agent van de ontvanger
 * naar de afzender lekken; een baken vermomd als foto.
 */

import {
  callMethod,
  createDocument,
  fetchList,
  invalidateCache,
  updateDocument,
  uploadFile,
} from "./erpnext.ts";
import { resolveSessionUser } from "./session.ts";
import type { OngelezenRij } from "./meldingen.ts";
import {
  isArchiefNaam,
  listArchiefBerichten,
  markeerArchiefGelezen,
} from "./berichten-archief.ts";
import {
  SLEUTEL_PARAM,
  berichtSleutel,
  nieuweSleutel,
  reactieQuery,
  reactieUitLink,
} from "./berichten-reacties.ts";
import {
  geldigVoorAfzender,
  groepSleutel,
  groepUitLink,
  ontvangersVan,
  schoneLeden,
  schoneNaam,
  zetGroepInQuery,
  type Gebeurtenis,
  type Groep,
} from "./berichten-groepen.ts";

/** Het doctype waar alles op draait. Eén constante zodat tests niet gokken. */
export const MESSAGE_DOCTYPE = "Notification Log";

/**
 * `type = "Alert"` is de enige Select-optie waarvoor Frappe géén
 * notificatiemail probeert te versturen: `is_email_notifications_enabled_for_type`
 * geeft voor `Alert` (en `Notification`) onvoorwaardelijk `false` terug. Elke
 * andere waarde zou bij elk chatbericht een e-mail naar de collega sturen.
 */
export const MESSAGE_TYPE = "Alert";

/**
 * `document_type` doet hier dubbel werk: het is de plek waar de tegenpartij
 * (`document_name`) betekenis krijgt, én het is samen met `type` het filter
 * dat onze berichten scheidt van de gewone ERPNext-meldingen die in hetzelfde
 * doctype landen (mislukte mail, share-notificaties, …). Die hebben een
 * ander `document_type` — "Email Queue", "Task", en zo verder.
 */
export const MESSAGE_DOCUMENT_TYPE = "User";

/**
 * Waarde van het `link`-veld. Twee doelen tegelijk: de ERPNext-desk-bel maakt
 * er een werkende link van naar dit scherm, en het is een tweede, goedkope
 * controle in `rowToMessage` — een stock-notificatie die toevallig
 * `Alert` + `User` is, valt hierop alsnog af.
 */
export const MESSAGE_LINK = "/y-next#/messenger";

/** Queryparameter in `link` waarin het pad naar de afbeelding staat. */
const MESSAGE_IMAGE_PARAM = "img";

/** Hoeveel tekens van het bericht in `subject` (en dus in de desk-bel) komen. */
const SUBJECT_PREVIEW_LENGTH = 140;

/** Standaard paginagrootte van `listMessages`. */
const DEFAULT_MESSAGE_LIMIT = 300;

/**
 * Maximale uploadgrootte, 5 MB.
 *
 * Ruim genoeg voor een telefoonfoto en ruim ónder Frappe's eigen grens
 * (standaard 10 MB) én onder wat nginx zonder aanpassing doorlaat, zodat de
 * gebruiker een nette melding krijgt in plaats van een afgekapte request met
 * een 413 die nergens landt. Wat er daarna van overblijft bepaalt de server:
 * `optimize` schaalt terug naar `IMAGE_MAX_DIMENSION` en hercomprimeert, dus
 * wat er uiteindelijk opgeslagen wordt is doorgaans een fractie hiervan.
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Langste zijde waarnaar Frappe server-side terugschaalt. */
const IMAGE_MAX_DIMENSION = 1600;

/**
 * Toegestane afbeeldingstypen.
 *
 * SVG staat er bewust niet bij. Frappe's `optimize_image` laat SVG
 * ongemoeid passeren, en een SVG is een XML-document dat script kan
 * bevatten: onschadelijk in een `<img>`, maar niet zodra iemand hem opent of
 * downloadt vanuit de lightbox. Rasterformaten hebben dat probleem niet.
 */
export const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

/* ─── Types ─── */

/** Een afbeelding die aan een bericht hangt. */
export interface ErpMessageImage {
  /** Eigen-origin pad (`/private/files/…`), al gevalideerd. */
  url: string;
  /** Bestandsnaam voor het bijschrift en de download-knop. */
  name: string;
}

/** Eén bericht zoals de UI het consumeert. */
export interface ErpMessage {
  /** Docname van de `Notification Log`. */
  name: string;
  /** De andere partij in dit gesprek (ERPNext-user-id). */
  counterpart: string;
  /** `"out"` = door mij verstuurd, `"in"` = aan mij gericht. */
  direction: "in" | "out";
  /** Platte tekst van het bericht. */
  body: string;
  /** `creation` van ERPNext, ongeparseerd (sorteert lexicaal correct). */
  createdAt: string;
  read: boolean;
  /** Afbeelding bij dit bericht, als er één is en de URL door de check kwam. */
  image?: ErpMessageImage;
  /**
   * Waarmee een like naar dit bericht wijst; in beide kopieën van het bericht
   * dezelfde. Zie `lib/berichten-reacties.ts`.
   */
  sleutel: string;
  /** Gezet als dit geen bericht is maar een like, of het intrekken ervan. */
  reactie?: { sleutel: string; aan: boolean };
  /**
   * Gezet bij een groepsbericht: de groep zoals dit bericht hem beschrijft.
   * `counterpart` is dan de groepssleutel (`groep:<id>`) en niet een persoon;
   * wie het schreef staat in `afzender`. Zie `lib/berichten-groepen.ts`.
   */
  groep?: Groep;
  /** Een groepsbericht zonder tekst dat iets aan de groep verandert. */
  gebeurtenis?: Gebeurtenis;
  /** Bij een groepsbericht: wie het schreef (jij, of een ander lid). */
  afzender?: string;
}

/** Alle berichten met één collega, plus wat de gesprekslijst moet tonen. */
export interface ErpMessageThread {
  counterpart: string;
  /** Volledige naam als die bekend is, anders de user-id zelf. */
  counterpartName: string;
  /** Berichten, nieuwste eerst (zelfde volgorde als `listMessages`). */
  messages: ErpMessage[];
  /** Preview van het nieuwste bericht. */
  lastBody: string;
  /** `createdAt` van het nieuwste bericht. */
  lastAt: string;
  /**
   * Of het nieuwste bericht een afbeelding draagt. De gesprekslijst toont
   * daarmee "Afbeelding" in plaats van een lege regel bij een bericht zonder
   * tekst — het label zelf hoort in de UI-laag, want dit bestand kent geen
   * vertalingen.
   */
  lastHasImage: boolean;
  /** Aantal ongelezen ontvangen berichten in dit gesprek. */
  unread: number;
  /** Bij een groepsgesprek: de groep zoals het nieuwste bericht hem beschrijft. */
  groep?: Groep;
  /** Bij een groepsgesprek: wie het nieuwste bericht schreef. */
  lastAfzender?: string;
  /** Bij een groepsgesprek: of het nieuwste bericht een groepsgebeurtenis is. */
  lastGebeurtenis?: Gebeurtenis;
}

/** Een collega die als ontvanger gekozen kan worden. */
export interface ErpMessageContact {
  /** ERPNext-user-id — dit gaat in `for_user`. */
  user: string;
  fullName: string;
}

/** Ruwe rij zoals `fetchList` hem teruggeeft. */
interface NotificationLogRow {
  name?: unknown;
  subject?: unknown;
  email_content?: unknown;
  for_user?: unknown;
  document_name?: unknown;
  owner?: unknown;
  creation?: unknown;
  link?: unknown;
  read?: unknown;
}

function toStr(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/* ─── Tekst ⇄ HTML ─── */

/**
 * `email_content` is een Text Editor-veld en wordt door de ERPNext-desk als
 * HTML gerenderd. Ruwe gebruikerstekst mag daar dus nooit rechtstreeks in:
 * één `<script>` of `<img onerror=…>` in een bericht zou anders in de bel van
 * de ontvanger uitgevoerd worden. Escapen bij het schrijven is de plek waar
 * dat structureel dichtgaat — de leeskant hieronder strippt óók nog, maar
 * beveiligen op alleen de leeskant zou de desk-UI onbeschermd laten.
 */
export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  return `<div>${escaped.split(/\r?\n/).join("<br>")}</div>`;
}

/**
 * Omgekeerde weg. Bewust regex en niet de DOM: deze module wordt door
 * `node --test` geladen zonder jsdom, en een parser die alleen in de browser
 * werkt zou de teksthandling onttesbaar maken.
 */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    // `&amp;` als laatste, anders wordt "&amp;lt;" alsnog een echte "<".
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Korte, platte samenvatting voor `subject` en voor de gesprekslijst. */
export function previewOf(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > SUBJECT_PREVIEW_LENGTH
    ? `${oneLine.slice(0, SUBJECT_PREVIEW_LENGTH - 1)}…`
    : oneLine;
}

/* ─── Afbeeldings-URL in het link-veld ─── */

/**
 * Laat uitsluitend een eigen-origin bestandspad van deze ERPNext-site door.
 *
 * De waarde komt uit een document dat de áfzender heeft geschreven, dus dit
 * is een echte invoercontrole en geen opsmuk. Zonder deze filter kan een
 * afzender `img=https://…/pixel.gif` meesturen; het openen van het bericht
 * haalt dat plaatje dan op en verklapt het IP-adres, de user-agent en het
 * moment van lezen aan een derde partij. Een schema (`javascript:`, `data:`)
 * voert in een `<img>` weliswaar niets uit, maar wordt hier evengoed
 * geweigerd: één regel die alleen "/files/…" en "/private/files/…" toelaat is
 * makkelijker juist te houden dan een lijst met verboden vormen.
 *
 * `//host/pad` moet expliciet geweigerd worden — dat is een geldige
 * protocol-relatieve URL naar een ander domein, en begint toch met een slash.
 */
export function isSafeFileUrl(url: string): boolean {
  if (!url || url.length > 512) return false;
  if (url.startsWith("//") || url.includes("\\") || url.includes("..")) return false;
  if (!url.startsWith("/files/") && !url.startsWith("/private/files/")) return false;
  // Aanhalingstekens, tags en stuurtekens horen niet in een pad. Spaties wél:
  // Frappe laat die in bestandsnamen staan, dus ze weigeren zou een deel van
  // de legitieme uploads stilletjes onzichtbaar maken.
  for (const ch of url) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return false;
    if (ch === '"' || ch === "'" || ch === "<" || ch === ">") return false;
  }
  return true;
}

/** Bouwt de `link`-waarde: het merk, plus optioneel het pad naar de afbeelding. */
export function buildMessageLink(
  fileUrl?: string,
  sleutel?: string,
  groep?: Groep,
  gebeurtenis?: Gebeurtenis,
): string {
  const query = new URLSearchParams();
  if (fileUrl) query.set(MESSAGE_IMAGE_PARAM, fileUrl);
  // De gedeelde sleutel staat in beide kopieën, zodat een like van de één bij
  // de ander op hetzelfde bericht landt.
  if (sleutel) query.set(SLEUTEL_PARAM, sleutel);
  // Een groepsbericht draagt de groep zelf mee; zie `lib/berichten-groepen.ts`.
  if (groep) zetGroepInQuery(query, groep, gebeurtenis);
  const rest = query.toString();
  return rest ? `${MESSAGE_LINK}?${rest}` : MESSAGE_LINK;
}

/** Herkent een `link` als de onze — met of zonder afbeeldingsparameter. */
export function isMessageLink(link: string): boolean {
  return link === MESSAGE_LINK || link.startsWith(`${MESSAGE_LINK}?`);
}

/**
 * Haalt de afbeelding uit een `link`, of `null` als er geen is of de URL de
 * controle niet doorstaat. De weergavenaam is het laatste padsegment; Frappe
 * plakt daar bij een naamconflict een suffix aan, maar het blijft de naam die
 * de afzender koos en is dus herkenbaarder dan het File-docname.
 */
export function parseImageFromLink(link: string): ErpMessageImage | null {
  const queryAt = link.indexOf("?");
  if (queryAt < 0) return null;

  let raw: string | null;
  try {
    raw = new URLSearchParams(link.slice(queryAt + 1)).get(MESSAGE_IMAGE_PARAM);
  } catch {
    return null;
  }
  if (!raw || !isSafeFileUrl(raw)) return null;

  let name = raw.split("/").pop() || raw;
  try {
    name = decodeURIComponent(name);
  } catch {
    // Een kapotte percent-escape mag geen bericht onzichtbaar maken; dan
    // toont de UI gewoon het onbewerkte segment.
  }
  return { url: raw, name };
}

/* ─── Rij → bericht ─── */

/**
 * Vertaalt één ruwe rij naar een `ErpMessage`, of `null` als de rij niet van
 * ons is of onbruikbaar.
 *
 * Alles wat over identiteit gaat komt hier uit servervelden: `owner` bepaalt
 * de richting, en bij een ontvangen bericht óók de afzender. `document_name`
 * wordt alleen vertrouwd voor de eigen verzonden kopie — die heb je zelf
 * geschreven.
 */
export function rowToMessage(row: NotificationLogRow, me: string): ErpMessage | null {
  const name = toStr(row.name);
  const owner = toStr(row.owner);
  const forUser = toStr(row.for_user);
  const link = toStr(row.link);
  if (!name || !owner || forUser !== me) return null;
  if (!isMessageLink(link)) return null;

  const outgoing = owner === me;
  const counterpart = outgoing ? toStr(row.document_name) : owner;
  if (!counterpart) return null;

  const createdAt = toStr(row.creation);
  const reactie = reactieUitLink(link);
  if (reactie) {
    // Een like: geen tekst en geen afbeelding, alleen de verwijzing. Altijd
    // gelezen, zodat hij nooit in een teller belandt.
    return {
      name,
      counterpart,
      direction: outgoing ? "out" : "in",
      body: "",
      createdAt,
      read: true,
      sleutel: reactie.sleutel,
      reactie,
    };
  }

  const html = toStr(row.email_content);
  const image = parseImageFromLink(link);

  // Een groepsbericht telt alleen als de afzender zelf in de groep staat. De
  // afzender is `owner` en dus niet te vervalsen; klopt het niet, dan is het
  // gewoon een bericht van die persoon aan jou.
  const groepInfo = groepUitLink(link);
  const geldig = groepInfo && (outgoing || geldigVoorAfzender(groepInfo.groep, owner)) ? groepInfo : null;
  const gebeurtenis = geldig?.gebeurtenis;
  // Wie de groep verlaat, stuurt de ledenlijst mét zichzelf mee — zo kan elke
  // ontvanger nagaan dat hij lid was. Na het verlaten hoort hij er niet meer in.
  const groep = geldig && gebeurtenis === "verlaten"
    ? { ...geldig, groep: { ...geldig.groep, leden: geldig.groep.leden.filter((l) => l !== (outgoing ? me : owner)) } }
    : geldig;
  // Een gebeurtenis heeft geen eigen tekst; wat er in `subject` staat is
  // alleen voor de bel in ERPNext.
  const body = gebeurtenis ? "" : html ? htmlToText(html) : toStr(row.subject);

  const sleutel = berichtSleutel({
    link,
    afzender: outgoing ? me : counterpart,
    ontvanger: outgoing ? counterpart : me,
    body,
    createdAt,
    imageUrl: image?.url,
  });

  return {
    name,
    counterpart: groep ? groepSleutel(groep.groep.id) : counterpart,
    direction: outgoing ? "out" : "in",
    body,
    createdAt,
    read: Number(row.read) === 1,
    sleutel,
    ...(image ? { image } : {}),
    ...(groep ? { groep: groep.groep, afzender: outgoing ? me : owner } : {}),
    ...(gebeurtenis ? { gebeurtenis } : {}),
  };
}

/* ─── Lezen ─── */

/**
 * Eigen ontvangen én verzonden berichten, nieuwste eerst.
 *
 * Het filter op `for_user` is technisch overbodig — Frappe's
 * `permission_query_condition` doet hetzelfde — op één gebruiker na:
 * `Administrator` wordt door die conditie overgeslagen en zou anders
 * andermans berichten in zijn eigen lijst zien. Expliciet filteren kost niets
 * en dicht dat gat.
 */
export async function listMessages(limit: number = DEFAULT_MESSAGE_LIMIT): Promise<ErpMessage[]> {
  const me = await resolveSessionUser();
  if (!me) return [];

  // `erpnext.ts` cachet GET-antwoorden 30 seconden — langer dan het
  // poll-interval van de UI (20 s). Zonder deze regel zou elke tweede poll
  // uit de cache komen en dus per definitie niets nieuws opleveren. De
  // in-flight-dedup van `fetchList` blijft wél werken, dus twee gelijktijdige
  // aanroepen kosten nog steeds één request.
  invalidateCache(MESSAGE_DOCTYPE);

  // Het archief van vóór de Notification Log-messenger leest parallel mee;
  // op installaties zonder "Chatbericht" is dat een lege lijst (zie
  // `berichten-archief.ts`).
  const [rows, archief] = await Promise.all([
    fetchList<NotificationLogRow>(MESSAGE_DOCTYPE, {
      fields: [
        "name", "subject", "email_content", "for_user",
        "document_name", "owner", "creation", "link", "read",
      ],
      filters: [
        ["for_user", "=", me],
        ["type", "=", MESSAGE_TYPE],
        ["document_type", "=", MESSAGE_DOCUMENT_TYPE],
      ],
      order_by: "creation desc",
      limit_page_length: limit,
    }),
    listArchiefBerichten(),
  ]);

  // Is het venster vol, dan kan een ongelezen bericht erbuiten vallen. Dat
  // telt wél mee in de teller (zie `ongelezenBerichten`), dus het moet ook in
  // een gesprek staan, anders is het nooit weg te lezen.
  if (rows.length >= limit) {
    const bekend = new Set(rows.map((r) => toStr(r.name)));
    const ouder = await fetchList<NotificationLogRow>(MESSAGE_DOCTYPE, {
      fields: [
        "name", "subject", "email_content", "for_user",
        "document_name", "owner", "creation", "link", "read",
      ],
      filters: ongelezenFilters(me),
      order_by: "creation desc",
      limit_page_length: 50,
    }).catch(() => [] as NotificationLogRow[]);
    for (const rij of ouder) if (!bekend.has(toStr(rij.name))) rows.push(rij);
  }

  const out: ErpMessage[] = [];
  for (const row of rows) {
    const message = rowToMessage(row, me);
    if (message) out.push(message);
  }
  out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (archief.length > 0) {
    out.push(...archief);
    out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return out;
}

/**
 * Groepeert een berichtenlijst per collega. Puur — geen netwerk — zodat de
 * volgorde- en telregels los te testen zijn.
 *
 * `unread` telt alleen ontvangen berichten: je eigen verzonden kopie wordt
 * als gelezen aangemaakt, maar zou bij een mislukte schrijfactie anders alsnog
 * als "ongelezen bericht van jezelf" in de teller belanden.
 */
export function groupThreads(
  messages: ErpMessage[],
  displayNames: Record<string, string> = {},
): ErpMessageThread[] {
  const byCounterpart = new Map<string, ErpMessage[]>();
  for (const message of messages) {
    // Likes zijn geen berichten: ze horen niet in de lijst, niet in de
    // voorbeeldregel en niet in de teller. Zie `likesPerBericht`.
    if (message.reactie) continue;
    const bucket = byCounterpart.get(message.counterpart);
    if (bucket) bucket.push(message);
    else byCounterpart.set(message.counterpart, [message]);
  }

  const threads: ErpMessageThread[] = [];
  for (const [counterpart, bucket] of byCounterpart) {
    const sorted = [...bucket].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // De groep is wat het nieuwste bericht erover zegt: een naamswijziging of
    // een nieuw lid staat daarmee meteen goed in de lijst.
    const groep = sorted.find((m) => m.groep)?.groep;
    const nieuwste = sorted[0];
    threads.push({
      counterpart,
      counterpartName: groep?.naam || displayNames[counterpart] || counterpart,
      messages: sorted,
      lastBody: previewOf(nieuwste?.body || ""),
      lastAt: nieuwste?.createdAt || "",
      lastHasImage: Boolean(nieuwste?.image),
      unread: sorted.filter((m) => m.direction === "in" && !m.read).length,
      ...(groep ? { groep } : {}),
      ...(groep && nieuwste?.afzender ? { lastAfzender: nieuwste.afzender } : {}),
      ...(groep && nieuwste?.gebeurtenis ? { lastGebeurtenis: nieuwste.gebeurtenis } : {}),
    });
  }

  return threads.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/**
 * Badge-teller: ongelezen **ontvangen** berichten.
 *
 * Bewust afgeleid uit de al opgehaalde lijst en niet uit een tweede
 * `frappe.client.get_count`-call. Twee redenen: het scheelt een round-trip per
 * poll, en het maakt de teller per definitie gelijk aan wat er op het scherm
 * staat — een teller die "3" zegt terwijl de lijst er twee toont is erger dan
 * geen teller.
 *
 * Alleen `direction === "in"` telt mee: je eigen verzonden kopie wordt als
 * gelezen aangemaakt, maar de teller mag niet afhangen van of dat veld goed
 * is doorgekomen.
 */
export function countUnread(messages: ErpMessage[]): number {
  return messages.filter((m) => m.direction === "in" && !m.read && !m.reactie).length;
}

/* ─── Schrijven ─── */

/**
 * Het bericht is bezorgd, maar de afbeelding haalde het niet.
 *
 * Een eigen fouttype omdat de gebruiker hier iets anders moet horen dan bij
 * een gewone verzendfout: opnieuw versturen levert een dúbbel bericht op. De
 * tekst staat al bij de ontvanger en dat valt niet terug te draaien —
 * `Notification Log` geeft de rol `Employee` geen `delete`.
 */
export class MessageImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MessageImageError";
  }
}

/**
 * Een bericht verwijderen: alleen je eigen kopie (`mij`), of — bij een bericht
 * dat je zelf stuurde — ook dat van de ander (`iedereen`), met de likes erop.
 *
 * Via het Server Script `berichten_verwijderen`: de rol `Employee` mag een
 * `Notification Log` niet verwijderen. Het script controleert zelf of het
 * bericht van jou is; wat de app hier meestuurt is alleen de vraag.
 */
export async function verwijderBericht(naam: string, voor: "mij" | "iedereen"): Promise<void> {
  if (!naam) return;
  await callMethod("berichten_verwijderen", { naam, voor });
  invalidateCache(MESSAGE_DOCTYPE);
}

/**
 * Een like die nog onderweg is heeft een tijdelijke naam; op de server
 * bestaat hij nog niet. Archiefberichten bestaan wél, maar zijn alleen-lezen:
 * het server script kent het oude doctype niet.
 */
function bestaatOpServer(naam: string): boolean {
  return Boolean(naam) && !naam.startsWith("lokaal-") && !isArchiefNaam(naam);
}

/**
 * Wat er met een selectie berichten kan. "Voor iedereen" alleen als het
 * allemaal je eigen berichten zijn: het server script weigert het anders
 * toch, en dan liever een knop die niet aan staat dan een halve verwijdering.
 */
export function verwijderKeuze(berichten: ReadonlyArray<Pick<ErpMessage, "name" | "direction">>): {
  aantal: number;
  voorIedereen: boolean;
} {
  const echt = berichten.filter((b) => bestaatOpServer(b.name));
  return { aantal: echt.length, voorIedereen: echt.length > 0 && echt.every((b) => b.direction === "out") };
}

/**
 * Meerdere berichten in één keer verwijderen, bijvoorbeeld een heel gesprek.
 * Eén aanroep: het server script loopt ze zelf langs. Geeft terug hoeveel
 * kopieën er weg zijn (bij "iedereen" ook die van de ander).
 */
export async function verwijderBerichten(namen: ReadonlyArray<string>, voor: "mij" | "iedereen"): Promise<number> {
  const echt = namen.filter(bestaatOpServer);
  if (echt.length === 0) return 0;
  const uit = (await callMethod("berichten_verwijderen", { namen: echt, voor })) as { verwijderd?: number } | null;
  invalidateCache(MESSAGE_DOCTYPE);
  return uit?.verwijderd ?? 0;
}

/* ─── Afbeeldingen uit het klembord ─── */

/** Extensie die bij een toegestaan mimetype hoort. */
const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

/**
 * Namen die browsers verzinnen voor een afbeelding die niet uit een bestand
 * komt. Chrome, Firefox en Safari leveren een geplakte schermafdruk allemaal
 * af als `image.png`; dat is geen naam maar een plaatshouder. Zou je die
 * laten staan, dan heet elke geplakte afbeelding in de hele ERPNext-site
 * `image.png` en is in de bijlagenlijst niets meer terug te vinden. Een naam
 * die de gebruiker zélf aan een bestand gaf blijft wél staan — die zegt iets.
 */
const PLACEHOLDER_NAMES = new Set(["", "image", "image.png", "image.jpg", "image.jpeg", "blob"]);

export function isPlaceholderImageName(name: string): boolean {
  return PLACEHOLDER_NAMES.has(name.trim().toLowerCase());
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Verzint een bestandsnaam voor een geplakte afbeelding.
 *
 * Tijdstempel tot op de seconde plus een korte willekeurige staart: twee
 * schermafdrukken binnen dezelfde seconde zijn zeldzaam maar niet onmogelijk,
 * en Frappe hernoemt bij een botsing zelf — wat een bestand oplevert waarvan
 * de naam in het bericht niet meer klopt met die op de server.
 */
export function clipboardImageName(
  mimeType: string,
  now: Date = new Date(),
  salt: string = Math.random().toString(36).slice(2, 6),
): string {
  const extension = IMAGE_EXTENSIONS[mimeType] ?? "png";
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `afbeelding-${stamp}-${salt}.${extension}`;
}

/**
 * Geeft hetzelfde bestand terug, maar met een bruikbare naam als de browser
 * er geen meegaf. Het `File`-object wordt alleen opnieuw opgebouwd als dat
 * nodig is — een echte bestandsnaam overleeft dus ongewijzigd.
 */
export function withUsableImageName(file: File, now?: Date): File {
  if (!isPlaceholderImageName(file.name)) return file;
  return new File([file], clipboardImageName(file.type, now), { type: file.type });
}

/**
 * Vist de eerste bruikbare afbeelding uit een klembord- of sleep-payload.
 *
 * Waarom `items` en niet alleen `files`: bij het plakken van een afbeelding
 * die je in een andere webpagina hebt gekopieerd zet de browser naast het
 * bestand ook `text/html` op het klembord. `files` is dan gevuld, maar bij
 * sommige bronnen alleen `items` — beide aflopen is de enige vorm die overal
 * werkt. Niet-afbeeldingen worden overgeslagen in plaats van geweigerd: wie
 * een stuk tekst plakt hoort gewoon tekst te plakken, geen foutmelding.
 */
export function firstImageFrom(data: DataTransfer | null | undefined): File | null {
  if (!data) return null;

  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (file) return file;
  }

  for (const file of Array.from(data.files ?? [])) {
    if (file.type.startsWith("image/")) return file;
  }

  return null;
}

/** Reden waarom een gekozen bestand niet verstuurd kan worden, of `null`. */
export type ImageRejection = "type" | "size";

/** Controleert een gekozen bestand vóór er ook maar iets verstuurd wordt. */
export function checkImage(file: { type: string; size: number }): ImageRejection | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) return "type";
  if (file.size > MAX_IMAGE_BYTES) return "size";
  return null;
}

/**
 * Verstuur een bericht aan één collega, eventueel met één afbeelding.
 *
 * De afzender staat nergens in deze payload: `owner` wordt door Frappe zelf
 * gezet en negeert wat de client meestuurt. `from_user` gaat wél mee, puur
 * zodat de ERPNext-desk-bel de juiste naam toont — deze module leest dat veld
 * nooit terug.
 *
 * De volgorde is niet willekeurig. De ontvangerskopie gaat als eerste de deur
 * uit, want dát is de aflevering, en de bijlage kan pas gehangen worden aan
 * een document dat bestaat. Daarna:
 *
 *  - **Upload mislukt** ⇒ `MessageImageError`. De tekst is dan al bezorgd;
 *    dat verzwijgen zou de gebruiker laten denken dat er niets gebeurd is en
 *    hem het bericht nóg een keer laten sturen.
 *  - **Eigen verzonden-kopie mislukt** ⇒ stil. Het bericht is bezorgd, en een
 *    fout gooien zou tot een tweede, dubbele verzending leiden. De
 *    verzendlijst mist dan hooguit één regel.
 *
 * Eén afbeelding per bericht, bewust: de vindbaarheid loopt via één
 * `img`-parameter in `link`, en wie drie foto's wil sturen stuurt drie
 * berichten. Een lijst in dat veld proppen maakt de validatie aan de
 * leeskant een stuk minder overzichtelijk voor iets wat zelden gevraagd wordt.
 */
export async function sendMessage(to: string, text: string, image?: File): Promise<void> {
  const me = await resolveSessionUser();
  if (!me) throw new Error("Geen ERPNext-sessie");

  const body = text.trim();
  if ((!body && !image) || !to) return;

  // Weigeren vóór de eerste schrijfactie: een afgekeurd bestand mag geen
  // half bericht achterlaten.
  if (image && checkImage(image)) throw new Error("Afbeelding is niet toegestaan");

  const shared = {
    type: MESSAGE_TYPE,
    document_type: MESSAGE_DOCUMENT_TYPE,
    subject: previewOf(body),
    email_content: textToHtml(body),
    from_user: me,
  };

  // Eén sleutel voor beide kopieën: daar wijst een like later naar.
  const sleutel = nieuweSleutel();
  const received = await createDocument<{ name?: string }>(MESSAGE_DOCTYPE, {
    ...shared,
    for_user: to,
    document_name: me,
    read: 0,
    link: buildMessageLink(undefined, sleutel),
  });

  let link = buildMessageLink(undefined, sleutel);
  if (image) {
    const receivedName = toStr(received?.name);
    try {
      if (!receivedName) throw new Error("Geen docname teruggekregen");
      // `is_private = 1`: het bestand hoort niet publiek opvraagbaar te zijn.
      // De koppeling aan het Notification Log van de ONTVANGER is wat hem
      // voor haar leesbaar maakt (zie de kopjes-uitleg); de afzender komt er
      // hoe dan ook bij, want die is de eigenaar.
      const uploaded = await uploadFile(image, MESSAGE_DOCTYPE, receivedName, true, {
        optimize: true,
        maxWidth: IMAGE_MAX_DIMENSION,
        maxHeight: IMAGE_MAX_DIMENSION,
      });
      const fileUrl = toStr(uploaded?.file_url);
      if (!isSafeFileUrl(fileUrl)) throw new Error(`Onverwachte bestands-URL: ${fileUrl}`);
      link = buildMessageLink(fileUrl, sleutel);
      await updateDocument(MESSAGE_DOCTYPE, receivedName, { link });
    } catch (err) {
      invalidateCache(MESSAGE_DOCTYPE);
      throw new MessageImageError(err instanceof Error ? err.message : "Upload mislukt");
    }
  }

  try {
    await createDocument(MESSAGE_DOCTYPE, {
      ...shared,
      for_user: me,
      document_name: to,
      read: 1,
      link,
    });
  } catch {
    // Bewust stil: zie de toelichting hierboven.
  }

  invalidateCache(MESSAGE_DOCTYPE);
}

/** Niet bij iedereen in de groep bezorgd; `mislukt` zegt bij wie niet. */
export class GroepBezorgFout extends Error {
  mislukt: string[];
  constructor(mislukt: string[]) {
    super(`Niet bezorgd bij: ${mislukt.join(", ")}`);
    this.name = "GroepBezorgFout";
    this.mislukt = mislukt;
  }
}

/** Wat een groepsgebeurtenis in de bel van ERPNext laat zien. */
function gebeurtenisOnderwerp(groep: Groep, gebeurtenis: Gebeurtenis): string {
  const naam = schoneNaam(groep.naam);
  if (gebeurtenis === "aangemaakt") return `Nieuwe groep: ${naam}`;
  if (gebeurtenis === "verlaten") return `Iemand heeft de groep ${naam} verlaten`;
  return `Groep ${naam} is gewijzigd`;
}

/**
 * Een bericht aan een groep: één kopie per lid, plus je eigen verzonden kopie.
 *
 * Werkt als `sendMessage`, maar dan voor meerdere ontvangers. Elke kopie
 * draagt de groep mee in zijn `link`, zodat hij bij elk lid in hetzelfde
 * gesprek belandt. Een afbeelding wordt per ontvanger geüpload: een bestand in
 * Frappe hangt aan één document, en alleen wie dat document mag lezen, mag het
 * bestand zien. Frappe bewaart gelijke inhoud maar één keer op schijf.
 *
 * `gebeurtenis` maakt er een groepsgebeurtenis van (aangemaakt, gewijzigd,
 * verlaten) — zonder tekst. `ontvangers` overschrijft wie het krijgt: bij een
 * wijziging ook de mensen die eruit gaan.
 *
 * Lukt het bij één of meer leden niet, dan gaat de rest gewoon door en volgt
 * er daarna een `GroepBezorgFout` met de namen. Opnieuw versturen zou de
 * anderen een dubbel bericht bezorgen.
 */
export async function sendGroupMessage(
  groep: Groep,
  text: string,
  image?: File,
  gebeurtenis?: Gebeurtenis,
  ontvangers?: string[],
): Promise<void> {
  const me = await resolveSessionUser();
  if (!me) throw new Error("Geen ERPNext-sessie");

  const body = gebeurtenis ? "" : text.trim();
  if (!gebeurtenis && !body && !image) return;
  if (image && checkImage(image)) throw new Error("Afbeelding is niet toegestaan");

  const schoon: Groep = { id: groep.id, naam: schoneNaam(groep.naam), leden: schoneLeden(groep.leden) };
  const aan = schoneLeden(ontvangers ?? ontvangersVan(schoon, me)).filter((lid) => lid !== me);
  if (aan.length === 0) throw new Error("De groep heeft geen andere leden");

  const shared = {
    type: MESSAGE_TYPE,
    document_type: MESSAGE_DOCUMENT_TYPE,
    subject: gebeurtenis ? gebeurtenisOnderwerp(schoon, gebeurtenis) : previewOf(body),
    email_content: textToHtml(body),
    from_user: me,
  };
  const sleutel = nieuweSleutel();
  const mislukt: string[] = [];
  let beeldMislukt = false;
  let eigenBeeld: string | undefined;

  for (const lid of aan) {
    let kopie: { name?: string } | null = null;
    try {
      kopie = await createDocument<{ name?: string }>(MESSAGE_DOCTYPE, {
        ...shared,
        for_user: lid,
        document_name: me,
        read: 0,
        link: buildMessageLink(undefined, sleutel, schoon, gebeurtenis),
      });
    } catch {
      mislukt.push(lid);
      continue;
    }
    if (!image) continue;
    try {
      const kopieNaam = toStr(kopie?.name);
      if (!kopieNaam) throw new Error("Geen docname teruggekregen");
      const uploaded = await uploadFile(image, MESSAGE_DOCTYPE, kopieNaam, true, {
        optimize: true,
        maxWidth: IMAGE_MAX_DIMENSION,
        maxHeight: IMAGE_MAX_DIMENSION,
      });
      const fileUrl = toStr(uploaded?.file_url);
      if (!isSafeFileUrl(fileUrl)) throw new Error(`Onverwachte bestands-URL: ${fileUrl}`);
      await updateDocument(MESSAGE_DOCTYPE, kopieNaam, {
        link: buildMessageLink(fileUrl, sleutel, schoon, gebeurtenis),
      });
      // Jij bent de eigenaar van elk van deze bestanden; één ervan is genoeg
      // voor je eigen kopie.
      eigenBeeld ??= fileUrl;
    } catch {
      beeldMislukt = true;
    }
  }

  if (mislukt.length < aan.length) {
    try {
      await createDocument(MESSAGE_DOCTYPE, {
        ...shared,
        for_user: me,
        document_name: groepSleutel(schoon.id),
        read: 1,
        link: buildMessageLink(eigenBeeld, sleutel, schoon, gebeurtenis),
      });
    } catch {
      // Bewust stil, net als bij `sendMessage`: bezorgd is bezorgd.
    }
  }

  invalidateCache(MESSAGE_DOCTYPE);
  if (mislukt.length > 0) throw new GroepBezorgFout(mislukt);
  if (beeldMislukt) throw new MessageImageError("Afbeelding niet bij iedereen aangekomen");
}

/**
 * Een bericht liken, of de like intrekken.
 *
 * Net als een bericht twee documenten: één in het postvak van de ander en één
 * in dat van jezelf, anders ziet maar één van beiden de like. Allebei als
 * gelezen, zodat een like geen melding, geluid of teller oplevert. Intrekken is
 * een nieuwe like met stand "uit": `Notification Log` geeft de rol `Employee`
 * geen `delete`, en per persoon telt de laatste stand (zie `likesPerBericht`).
 */
export async function sendReaction(to: string, sleutel: string, aan: boolean, groep?: Groep): Promise<void> {
  const me = await resolveSessionUser();
  if (!me) throw new Error("Geen ERPNext-sessie");
  if (!to || !sleutel) return;
  if (groep) return sendGroepReactie(me, groep, sleutel, aan);

  const shared = {
    type: MESSAGE_TYPE,
    document_type: MESSAGE_DOCUMENT_TYPE,
    subject: aan ? "👍" : "👍 ingetrokken",
    email_content: "",
    from_user: me,
    link: `${MESSAGE_LINK}?${reactieQuery(sleutel, aan)}`,
    read: 1,
  };

  await createDocument(MESSAGE_DOCTYPE, { ...shared, for_user: to, document_name: me });
  await createDocument(MESSAGE_DOCTYPE, { ...shared, for_user: me, document_name: to });
  invalidateCache(MESSAGE_DOCTYPE);
}

/**
 * Een like in een groep: bij elk lid een kopie, zodat iedereen hem ziet.
 * Geen groepsgegevens in de link — een like hoort bij een bericht, niet bij
 * een gesprek, en `likesPerBericht` telt per persoon.
 */
async function sendGroepReactie(me: string, groep: Groep, sleutel: string, aan: boolean): Promise<void> {
  const shared = {
    type: MESSAGE_TYPE,
    document_type: MESSAGE_DOCUMENT_TYPE,
    subject: aan ? "👍" : "👍 ingetrokken",
    email_content: "",
    from_user: me,
    link: `${MESSAGE_LINK}?${reactieQuery(sleutel, aan)}`,
    read: 1,
  };
  await Promise.allSettled(
    ontvangersVan(groep, me).map((lid) =>
      createDocument(MESSAGE_DOCTYPE, { ...shared, for_user: lid, document_name: me })),
  );
  await createDocument(MESSAGE_DOCTYPE, { ...shared, for_user: me, document_name: groepSleutel(groep.id) });
  invalidateCache(MESSAGE_DOCTYPE);
}

/**
 * Markeer berichten als gelezen.
 *
 * Loopt via Frappe's eigen `mark_as_read`-RPC en niet via `updateDocument`,
 * om twee redenen. Die RPC schrijft met `frappe.db.set_value` en heeft dus
 * géén `write`-DocPerm op `Notification Log` nodig — dat werkt ook voor een
 * gebruiker zonder de rol `Employee`. En hij filtert server-side op
 * `for_user = frappe.session.user`, dus je kunt er onmogelijk andermans
 * bericht mee aanraken.
 *
 * De `updateDocument`-terugval is er voor het geval de RPC ontbreekt of
 * weigert; die vereist wél schrijfrecht en mag daarom stil mislukken —
 * gelezen-status is geen actie waarvoor een gebruiker een foutmelding
 * verdient.
 */
export async function markMessagesRead(names: string[]): Promise<void> {
  if (names.length === 0) return;

  // Archiefberichten hebben hun gelezen-vinkje op het oude doctype.
  const archief = names.filter(isArchiefNaam);
  if (archief.length > 0) {
    await markeerArchiefGelezen(archief);
    names = names.filter((n) => !isArchiefNaam(n));
    if (names.length === 0) return;
  }

  await Promise.allSettled(
    names.map(async (docname) => {
      try {
        await callMethod(
          "frappe.desk.doctype.notification_log.notification_log.mark_as_read",
          { docname },
        );
      } catch {
        await updateDocument(MESSAGE_DOCTYPE, docname, { read: 1 }).catch(() => {});
      }
    }),
  );

  invalidateCache(MESSAGE_DOCTYPE);
}

/* ─── Ontvangers ─── */

interface EmployeeRow {
  user_id?: unknown;
  employee_name?: unknown;
}

interface UserRow {
  name?: unknown;
  full_name?: unknown;
}

/** Users die nooit als gesprekspartner mogen opduiken. */
const SYSTEM_USERS = new Set(["Administrator", "Guest"]);

/**
 * De lijst waaruit je een ontvanger kiest.
 *
 * Twee bronnen, want geen van beide is op zichzelf genoeg. `User` is het
 * doctype dat de vraag eigenlijk beantwoordt ("actieve ERPNext-users"), maar
 * op de doelinstance heeft alléén `System Manager` daar leesrecht — een
 * gewone medewerker krijgt een 403. `Employee` mag iedereen met de rol
 * `Employee` wél lezen en draagt via `user_id` precies de koppeling die we
 * nodig hebben. Dus: `Employee` als basis, `User` erbovenop voor wie het mag
 * (dat vult ook de accounts aan die geen Employee-record hebben), en een 403
 * op die tweede bron is geen fout maar de normale gang van zaken.
 */
export async function listContacts(): Promise<ErpMessageContact[]> {
  const me = await resolveSessionUser();

  const [employees, users] = await Promise.all([
    fetchList<EmployeeRow>("Employee", {
      fields: ["user_id", "employee_name"],
      filters: [["status", "=", "Active"], ["user_id", "is", "set"]],
      limit_page_length: 500,
      order_by: "employee_name asc",
    }).catch(() => [] as EmployeeRow[]),
    // Een 403 hier is de normale uitkomst voor iedereen zonder
    // `System Manager` — geen fout om te melden, gewoon één bron minder.
    fetchList<UserRow>("User", {
      fields: ["name", "full_name"],
      filters: [["enabled", "=", 1], ["user_type", "=", "System User"]],
      limit_page_length: 500,
      order_by: "full_name asc",
    }).catch(() => [] as UserRow[]),
  ]);

  const byUser = new Map<string, string>();
  for (const row of employees) {
    const user = toStr(row.user_id);
    if (user) byUser.set(user, toStr(row.employee_name) || user);
  }
  // `User.full_name` wint van `Employee.employee_name`: dat is de naam die de
  // gebruiker in ERPNext zelf ziet staan.
  for (const row of users) {
    const user = toStr(row.name);
    if (user) byUser.set(user, toStr(row.full_name) || byUser.get(user) || user);
  }

  const contacts: ErpMessageContact[] = [];
  for (const [user, fullName] of byUser) {
    if (SYSTEM_USERS.has(user)) continue;
    // Jezelf staat er niet bij: de richting van een bericht volgt uit
    // `owner === for_user`, en bij een bericht aan jezelf klopt dat
    // onderscheid niet meer. Zie de kopjes-uitleg bovenaan.
    if (me && user === me) continue;
    contacts.push({ user, fullName });
  }

  return contacts.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/** `contacts` als `user → naam`-map, voor `groupThreads`. */
export function contactNameMap(contacts: ErpMessageContact[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const contact of contacts) map[contact.user] = contact.fullName;
  return map;
}

/**
 * De berichten die je nog niet gelezen hebt.
 *
 * Draait op de achtergrond om de teller in de zijbalk en de melding te voeden,
 * ook wanneer het berichtenscherm dicht is. Niet alleen een telling: de
 * melding wil ook zeggen van wie het nieuwste bericht is, en dat in één
 * verzoek in plaats van twee. Ongelezen berichten zijn er zelden veel; het
 * plafond is er alleen voor het geval iemand een week weg is geweest.
 */
export async function ongelezenBerichten(): Promise<OngelezenRij[]> {
  const ik = await resolveSessionUser();
  if (!ik) return [];
  // Geen cache: de teller moet zakken zodra een bericht gelezen is, niet een
  // halve minuut later.
  invalidateCache(MESSAGE_DOCTYPE);
  const rijen = await fetchList<OngelezenRij & NotificationLogRow>(MESSAGE_DOCTYPE, {
    fields: ["name", "subject", "from_user", "owner", "creation", "for_user", "document_name", "link", "read"],
    filters: ongelezenFilters(ik),
    order_by: "creation desc",
    limit_page_length: 50,
  });
  return telbaarOngelezen(rijen, ik);
}

/** Het serverfilter voor ongelezen ontvangen berichten van `ik`. */
function ongelezenFilters(ik: string): unknown[][] {
  return [
    ["for_user", "=", ik],
    ["type", "=", MESSAGE_TYPE],
    ["document_type", "=", MESSAGE_DOCUMENT_TYPE],
    // Alleen berichten: een andere melding over een gebruiker is ook een
    // "Alert" op "User", maar staat niet in het berichtenscherm.
    ["link", "like", `${MESSAGE_LINK}%`],
    ["read", "=", 0],
    // Je eigen kopie van een verstuurd bericht telt niet als ongelezen post.
    ["owner", "!=", ik],
  ];
}

/**
 * De rijen die het berichtenscherm zelf als ongelezen telt.
 *
 * De teller in de zijbalk komt, zolang het scherm dicht is, uit een eigen
 * verzoek. Dat verzoek moet precies tellen wat het scherm telt (`countUnread`),
 * anders blijft er een getal staan dat nergens weg te lezen is: een like die
 * ongelezen is opgeslagen of een melding die geen bericht is, staat in geen
 * enkel gesprek en wordt dus nooit als gelezen gemarkeerd. Daarom dezelfde
 * vertaling (`rowToMessage`) en dezelfde regel als het scherm.
 */
export function telbaarOngelezen<T extends object>(rijen: T[], ik: string): T[] {
  return (rijen || []).filter((rij) => {
    const bericht = rowToMessage(rij as NotificationLogRow, ik);
    return bericht !== null && countUnread([bericht]) === 1;
  });
}
