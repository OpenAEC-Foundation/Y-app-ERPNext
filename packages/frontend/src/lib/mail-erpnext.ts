/**
 * Mail-adapter op ERPNext `Communication`.
 *
 * Y-next draait zonder eigen server: er is geen IMAP-brug, geen
 * `/api/mail/*`-endpoints en geen server-side sessiecache meer. Deze module
 * vertaalt de Communication-semantiek van ERPNext naar de berichtvormen die
 * de bestaande Webmail-UI kent, zodat de UI-laag herkenbaar blijft terwijl de
 * databron volledig ERPNext is.
 *
 * Twee dingen die niet vanzelfsprekend zijn:
 *
 * 1. **Mappen zijn virtueel.** Er bestaan geen IMAP-mappen; een "map" is
 *    hier een vaste filter op Communication (Postvak IN / Verzonden /
 *    Ongelezen / Prullenbak) of een projectkoppeling
 *    (`reference_doctype=Project`). Map-CRUD, verplaatsen en gedeelde
 *    postvakken bestaan dus niet in dit model — die UI hoort achter de
 *    IMAP-featuregate te blijven.
 *
 *    De enige uitzondering is de **Prullenbak**: die is géén verzinsel van
 *    Y-next maar Frappe's eigen `Communication.email_status`, een Select met
 *    exact drie opties (`Open` / `Spam` / `Trash`) — live geverifieerd op de
 *    doelinstance (Frappe 16.19.0 / ERPNext 16.16.0). Verwijderen zet dat
 *    veld op `Trash`; definitief verwijderen is pas daarná een echte DELETE.
 *
 * 2. **Nooit SQL-aggregates in `fields`.** Frappe v16 weigert die met
 *    HTTP 417 ("SQL functions are not allowed as strings in SELECT") en er
 *    valt geen veld te droppen om zich daaruit te herstellen. Alle tellingen
 *    lopen daarom via `fetchCount` (`frappe.client.get_count`).
 *
 * Alle netwerkcalls gaan via de gedeelde helpers uit `./erpnext.ts`; die
 * bevatten het 417-veld-zelfherstel, de missing-doctype-cache, de CSRF-header
 * en de per-call timeouts.
 */

import {
  createDocument,
  deleteDocument,
  fetchAttachments,
  fetchCount,
  fetchDocument,
  fetchList,
  fetchChildTable,
  invalidateCache,
  updateDocument,
  uploadFile,
  callMethod,
  ApiError,
  type FileInfo,
} from "./erpnext.ts";
import { ontbrekendeBijlagen } from "./mail-doorsturen.ts";
import { onderwerpVoorVerzenden } from "./mail-erpnext-compose.ts";
import { bewaarRegelovergangen } from "./mail-html.ts";
import { resolvePostbustoegang, resolveSessionUser } from "./session.ts";
import { isBelangrijk } from "./mail-belangrijk.ts";
import {
  GEDEELDE_POSTBUSSEN_INSTELLING, kiesPostbussen, leesAdreslijst, type Postbus,
} from "./mail-postbussen.ts";
import { leesInstelling } from "./instelling.ts";
import { schrijfCommunicatieVelden } from "./communication-write.ts";
import {
  CONNECTION_GROUP_BY,
  buildConnectionQueries,
  toegestaneKoppelingen,
  zichtbareCategorieen,
  CONNECTION_CATEGORIES,
  isConnectionFolder,
  loadConnectionIndex,
  messageMatchesSelection,
  parseConnectionFolder,
} from "./mail-connections.ts";

/** Een Communication zoals de Webmail-UI hem consumeert. */
export interface ErpMailMessage {
  /** Communication docname — vervangt de IMAP-uid als stabiele sleutel. */
  name: string;
  subject: string;
  /** E-mailadres van de afzender. */
  sender: string;
  /** `sender_full_name` — leeg als ERPNext geen naam kent. */
  senderName: string;
  recipients: string;
  cc?: string;
  /** `communication_date` (ERPNext-datetimestring). */
  date: string;
  seen: boolean;
  /**
   * `status === "Closed"` — door de gebruiker afgevinkt als afgehandeld.
   * Zie de toelichting bij `COMM_STATUS_CLOSED`.
   */
  handled: boolean;
  /** Virtuele map-id waarin dit bericht is opgehaald. */
  folder: string;
  hasAttachments: boolean;
  /** Door jou gemarkeerd als belangrijk (Frappe's `_liked_by`). */
  belangrijk?: boolean;
  /** Communication-name van het bericht waarop dit een antwoord is. */
  inReplyTo?: string;
  /** Gekoppeld ERPNext-document (bv. het project van de mail). */
  reference?: { doctype: string; name: string };
}

export interface ErpMailFolder {
  id: string;
  /**
   * Weergavenaam. Voor de vaste mappen is dit een NL-standaardlabel; de
   * UI-laag mag op `kind` vertalen. Project- en custom mappen dragen hun
   * eigen naam, die per definitie niet vertaalbaar is.
   */
  label: string;
  unseen: number;
  /**
   * Totaalaantal berichten in deze map. Alleen gevuld waar "ongelezen" niets
   * zegt — de map "Afgehandeld" bestaat juist uit gelezen mail, dus daar is
   * het totaal de enige zinvolle telling.
   */
  total?: number;
  kind: "inbox" | "sent" | "unread" | "handled" | "trash" | "project" | "custom";
  /** Alleen bij `kind === "project"`: de Project-docname. */
  project?: string;
  /** Alleen bij `kind === "custom"`: het tag-label zonder `mail/`-prefix. */
  tag?: string;
}

/** Eén pagina berichten plus de wetenschap of er nog meer is. */
export interface ErpMailPage {
  messages: ErpMailMessage[];
  /**
   * `true` zodra de server een volle pagina teruggaf. Bewust géén
   * extra `get_count`: dat is een tweede round-trip per pagina en de
   * enige vraag die de UI ("Meer laden"-knop) stelt is of er nóg een
   * pagina te halen valt. Prijs: op een exacte veelvoud van `limit`
   * levert de laatste klik één lege pagina op.
   */
  hasMore: boolean;
}

/* ─── Virtuele map-ids ─── */

export const MAIL_FOLDER_INBOX = "INBOX";
export const MAIL_FOLDER_SENT = "Sent";
export const MAIL_FOLDER_UNREAD = "unread";
/** Virtuele map "Afgehandeld": alles met `status = "Closed"`. */
export const MAIL_FOLDER_HANDLED = "handled";
/** Virtuele Prullenbak-map: alles met `email_status = "Trash"`. */
export const MAIL_FOLDER_TRASH = "trash";
export const MAIL_PROJECT_FOLDER_PREFIX = "project:";
/** Map-id-prefix van een custom (tag-)map: `tag:Klanten`. */
export const MAIL_TAG_FOLDER_PREFIX = "tag:";
/**
 * Naam-prefix van de Tag-documenten die als mailmap tellen. Zonder deze
 * namespace zou elke ERPNext-tag (project-, taak-, klanttags) als mailmap
 * in de mappenlijst opduiken.
 */
export const MAIL_TAG_NAME_PREFIX = "mail/";

/** Hoeveel custom (tag-)mappen maximaal in de mappenlijst verschijnen. */
const MAX_CUSTOM_FOLDERS = 50;
/** Standaard paginagrootte van de berichtenlijst. */
const DEFAULT_PAGE_SIZE = 50;
/** Harde bovengrens van een conversatie-closure (zie `getConversation`). */
const MAX_CONVERSATION_MESSAGES = 25;
/** Standaard aantal treffers van een zoekactie. */
const DEFAULT_SEARCH_LIMIT = 50;
/** Hoeveel Email Accounts de IMAP-mappensectie maximaal uitleest. */
const MAX_IMAP_ACCOUNTS = 5;
/**
 * Hoeveel Email Accounts de postbuslijst uitleest. Ruimer dan de IMAP-sectie:
 * daar gaat het om de eerste paar synchroniserende accounts, hier moet de
 * eigen bus van de gebruiker érbij zitten — en die kan alfabetisch achteraan
 * staan. Met een krappe grens verdwijnt precies die bus uit de lijst.
 */
const MAX_MAILBOXES = 50;

/* ─── Prullenbak: Frappe's eigen `Communication.email_status` ─── */

/**
 * `email_status` is een Select met exact drie opties: `Open` / `Spam` /
 * `Trash` (live opgehaald uit het DocField op de doelinstance — het is NIET
 * hetzelfde veld als `status`, dat Open/Replied/Closed/Linked kent). Y-next
 * gebruikt daarvan alleen `Open` en `Trash`; `Spam` blijft ongemoeid en telt
 * dus gewoon mee in Postvak IN, precies zoals ERPNext het zelf toont.
 */
const EMAIL_STATUS_TRASH = "Trash";
const EMAIL_STATUS_OPEN = "Open";

/**
 * Sluit prullenbak-items uit elke niet-prullenbak-query.
 *
 * **NULL-veilig, en dat is niet vanzelfsprekend.** In kaal SQL laat
 * `email_status != 'Trash'` rijen met `NULL` vallen — dat zou hier élke mail
 * onzichtbaar maken die ooit zonder `email_status` is weggeschreven. Frappe's
 * `DatabaseQuery` wikkelt negatieve operatoren echter in `ifnull(...)`; dat is
 * op de doelinstance geverifieerd met een veld dat op álle rijen NULL is
 * (`imap_folder != "x"` gaf alle rijen terug in plaats van nul). Wie deze
 * filter ooit vervangt door een handgeschreven `or_filters`-constructie of
 * een ander backend-pad, moet die eigenschap opnieuw aantonen.
 */
const NOT_TRASHED: unknown[] = ["email_status", "!=", EMAIL_STATUS_TRASH];

/* ─── Afgehandeld: Frappe's eigen `Communication.status` ─── */

/**
 * `status` is een **ander** veld dan `email_status`: een Select met
 * `Open` / `Replied` / `Closed` / `Linked`. ERPNext vult en verandert dat veld
 * zelf — binnenkomende mail komt binnen als `Open`, een mail die aan een
 * document gekoppeld wordt schuift naar `Linked`, en een beantwoorde thread
 * kan `Replied` worden (live nagemeten op de doelinstance: alle 38
 * Communications droegen een gevulde `status`, verdeeld over `Open` en
 * `Linked`).
 *
 * Daarom is "afgehandeld" hier **precies één waarde** (`Closed`) en is
 * "niet afgehandeld" *alles behalve* `Closed` — niet "gelijk aan Open". Anders
 * zou het afvinken vechten met ERPNext' eigen gebruik van het veld en zou een
 * gekoppelde (`Linked`) mail uit de niet-afgehandeld-lijst vallen zonder dat
 * iemand hem afvinkte.
 *
 * Heropenen zet bewust `Open` terug en niet de vorige waarde: die is na de
 * schrijfactie niet meer bekend, en ERPNext herstelt `Linked` zelf zodra er
 * weer een koppeling wordt gelegd.
 */
const COMM_STATUS_CLOSED = "Closed";
const COMM_STATUS_OPEN = "Open";
/** "Niet afgehandeld" als queryfilter: alles behalve Closed. */
const NOT_HANDLED: unknown[] = ["status", "!=", COMM_STATUS_CLOSED];

/** Is deze `Communication.status`-waarde "afgehandeld"? */
export function isHandledStatus(value: unknown): boolean {
  return toStr(value) === COMM_STATUS_CLOSED;
}

/**
 * Client-side tegenhanger van `NOT_HANDLED`, voor het lijstfilter in de UI.
 * Bewust dezelfde regel ("alles behalve afgehandeld") zodat het filter in de
 * lijstkop en de serverquery van de map "Afgehandeld" niet uiteen kunnen
 * lopen.
 */
export function filterUnhandled<T extends { handled: boolean }>(rows: T[]): T[] {
  return rows.filter((row) => !row.handled);
}

const LIST_FIELDS = [
  "name",
  "subject",
  "status",
  "sender",
  "sender_full_name",
  "recipients",
  "cc",
  "communication_date",
  "seen",
  "has_attachment",
  "in_reply_to",
  "reference_doctype",
  "reference_name",
  // Persoonlijke "belangrijk"-markering; zie `lib/mail-belangrijk.ts`.
  "_liked_by",
];

/**
 * Zoek- en conversatieresultaten komen niet uit één map, dus die queries
 * vragen `sent_or_received` mee om de bijbehorende virtuele map af te leiden.
 */
const SEARCH_FIELDS = [...LIST_FIELDS, "sent_or_received", "email_status"];

/** Frappe geeft Check-velden als 0/1 terug, maar niet elke route consequent. */
function toBool(value: unknown): boolean {
  return value === 1 || value === true || value === "1";
}

function toStr(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

/**
 * Project van een map-id, of `null`. Kent twee vormen: de connectie-selectie
 * (`conn:project:Project:PROJ-0001`) die de connectiekolom gebruikt, en de
 * oudere `project:`-map-id — die staat nog in localStorage van iedereen die
 * de vorige versie open had en mag daar niet stilletjes op Postvak IN
 * uitkomen.
 */
export function projectOfFolder(folderId: string): string | null {
  if (folderId.startsWith(MAIL_PROJECT_FOLDER_PREFIX)) {
    return folderId.slice(MAIL_PROJECT_FOLDER_PREFIX.length) || null;
  }
  const sel = parseConnectionFolder(folderId);
  if (sel && sel.category === "project" && sel.docname) return sel.docname;
  return null;
}

/** Tag-label van de custom map-id (`tag:Klanten` → `Klanten`). */
export function tagOfFolder(folderId: string): string | null {
  if (!folderId.startsWith(MAIL_TAG_FOLDER_PREFIX)) return null;
  const label = folderId.slice(MAIL_TAG_FOLDER_PREFIX.length);
  return label ? label : null;
}

/** Volledige Tag-docname van een custom map (`Klanten` → `mail/Klanten`). */
export function tagNameForLabel(label: string): string {
  return `${MAIL_TAG_NAME_PREFIX}${label.trim()}`;
}

/**
 * Een tag-label moet een geldige Tag-docname opleveren én bruikbaar blijven
 * in de `_user_tags`-string, die komma-gescheiden is. Een label met een
 * komma zou daar in twee tags uiteenvallen en de map onvindbaar maken.
 */
function assertValidTagLabel(label: string): string {
  const trimmed = (label ?? "").trim();
  if (!trimmed) throw new Error("Mapnaam mag niet leeg zijn");
  if (trimmed.includes(",")) throw new Error("Mapnaam mag geen komma bevatten");
  return trimmed;
}

/**
 * Filters van een virtuele map. Onbekende map-ids vallen bewust terug op
 * Postvak IN, zodat een stale map-id uit localStorage geen lege of foutieve
 * lijst oplevert.
 *
 * Élke map behalve de Prullenbak sluit getrashte mail uit — óók Verzonden,
 * de projectmappen en de eigen (tag-)mappen. Zou dat ergens ontbreken, dan
 * zou een weggegooide mail daar blijven staan en zou "verwijderen" per map
 * iets anders betekenen.
 */
/**
 * Beperkt een filterlijst tot één postbus. Zonder keuze blijft de lijst zoals
 * hij was, zodat alles blijft werken voor wie geen Email Account mag lezen.
 */
function withMailbox(filters: unknown[][], mailbox?: string): unknown[][] {
  const mb = toStr(mailbox).trim();
  return mb ? [...filters, ["email_account", "=", mb]] : filters;
}

function filtersForFolder(folderId: string): unknown[][] {
  if (folderId === MAIL_FOLDER_TRASH) {
    // Bewust géén `sent_or_received`-beperking: de prullenbak toont zowel
    // weggegooide ontvangen als verzonden mail, net als in elke mailclient.
    return [
      ["communication_type", "=", "Communication"],
      ["email_status", "=", EMAIL_STATUS_TRASH],
    ];
  }
  const base: unknown[][] = [["communication_type", "=", "Communication"], NOT_TRASHED];
  if (folderId === MAIL_FOLDER_HANDLED) {
    // Net als de Prullenbak bewust géén `sent_or_received`-beperking: je vinkt
    // ook je eigen verzonden mail af als een zaak klaar is.
    return [...base, ["status", "=", COMM_STATUS_CLOSED]];
  }
  if (folderId === MAIL_FOLDER_SENT) {
    return [...base, ["sent_or_received", "=", "Sent"]];
  }
  if (folderId === MAIL_FOLDER_UNREAD) {
    return [...base, ["sent_or_received", "=", "Received"], ["seen", "=", 0]];
  }
  const project = projectOfFolder(folderId);
  if (project) {
    return [...base, ["reference_doctype", "=", "Project"], ["reference_name", "=", project]];
  }
  const tag = tagOfFolder(folderId);
  if (tag) {
    // `_user_tags` is één komma-gescheiden string per document; een `like`
    // is de enige manier om er in een lijstquery op te filteren. Bewust
    // géén `sent_or_received`-beperking: een custom map mag zowel
    // ontvangen als verzonden mail bevatten.
    return [...base, ["_user_tags", "like", `%${tagNameForLabel(tag)}%`]];
  }
  return [...base, ["sent_or_received", "=", "Received"]];
}

/**
 * Virtuele map van een rij die niet uit een mapquery komt (zoek- en
 * conversatieresultaten). Zonder `sent_or_received` in de rij is Postvak IN
 * de veilige aanname: dat is de map waar de UI standaard op terugvalt.
 *
 * Een getrashte rij hoort bij de Prullenbak, niet bij zijn oorspronkelijke
 * richting — anders zou de conversatieweergave beweren dat een weggegooid
 * bericht nog in Postvak IN staat.
 */
function folderForRow(row: Record<string, unknown>): string {
  if (toStr(row.email_status) === EMAIL_STATUS_TRASH) return MAIL_FOLDER_TRASH;
  return toStr(row.sent_or_received) === "Sent" ? MAIL_FOLDER_SENT : MAIL_FOLDER_INBOX;
}

/**
 * Het eigen adres, onthouden zodra de sessie bekend is: `mapMessage` is
 * synchroon en kan er niet op wachten. Tot die tijd staat er niets, en is een
 * mail hooguit één ronde lang niet als belangrijk gemerkt.
 */
let eigenAdresCache = "";
void resolveSessionUser()
  .then((u) => { eigenAdresCache = String(u || "").trim().toLowerCase(); })
  .catch(() => undefined);

function eigenAdres(): string {
  return eigenAdresCache;
}

function mapMessage(row: Record<string, unknown>, folderId: string): ErpMailMessage {
  const msg: ErpMailMessage = {
    name: toStr(row.name),
    subject: toStr(row.subject),
    sender: toStr(row.sender),
    senderName: toStr(row.sender_full_name),
    recipients: toStr(row.recipients),
    date: toStr(row.communication_date),
    seen: toBool(row.seen),
    handled: isHandledStatus(row.status),
    folder: folderId,
    hasAttachments: toBool(row.has_attachment),
  };
  if (isBelangrijk(row._liked_by, eigenAdres())) msg.belangrijk = true;
  if (row.cc) msg.cc = toStr(row.cc);
  if (row.in_reply_to) msg.inReplyTo = toStr(row.in_reply_to);
  if (row.reference_doctype && row.reference_name) {
    msg.reference = { doctype: toStr(row.reference_doctype), name: toStr(row.reference_name) };
  }
  return msg;
}

/**
 * Berichtenlijst van een virtuele map, nieuwste eerst.
 *
 * `search` filtert op onderwerp óf afzender (Frappe combineert `filters` met
 * AND en `or_filters` met OR, dus de mapfilters blijven gelden). Bewust niet
 * op `content`: dat is een LONGTEXT-kolom en een `like` daarop maakt elke
 * zoekactie traag.
 */
export async function listMailboxMessages(
  folderId: string,
  opts?: { limit?: number; start?: number; search?: string; mailbox?: string; alleenOpen?: boolean }
): Promise<ErpMailMessage[]> {
  if (isConnectionFolder(folderId)) {
    const page = await connectionSlice(
      folderId, opts?.search?.trim() ?? "", opts?.start ?? 0, opts?.limit ?? DEFAULT_PAGE_SIZE,
    );
    return page.messages;
  }
  const search = opts?.search?.trim();
  const mailbox = opts?.mailbox?.trim();
  // "Afgehandeld" is een dwarsdoorsnede, geen richting: de map bevat zowel
  // ontvangen als verzonden mail. Elke rij krijgt daarom de map die bij zijn
  // eigen richting hoort, zodat de lijst afzender/geadresseerde net zo toont
  // als in Postvak IN en Verzonden.
  const crossCut = folderId === MAIL_FOLDER_HANDLED;
  const params: {
    fields: string[];
    filters: unknown[][];
    or_filters?: unknown[][];
    order_by: string;
    limit_page_length: number;
    limit_start: number;
  } = {
    fields: crossCut ? SEARCH_FIELDS : LIST_FIELDS,
    filters: [
      ...filtersForFolder(folderId),
      ...(mailbox ? [["email_account", "=", mailbox]] : []),
      // "Niet afgehandeld" in de query zelf, niet pas op de geladen pagina: anders
      // verschijnt een open mail die ouder is dan de eerste pagina pas na "meer
      // laden". In de mappen Afgehandeld en Prullenbak betekent dit filter niets.
      ...(opts?.alleenOpen && folderId !== MAIL_FOLDER_HANDLED && folderId !== MAIL_FOLDER_TRASH
        ? [NOT_HANDLED]
        : []),
    ],
    order_by: "communication_date desc",
    limit_page_length: opts?.limit ?? DEFAULT_PAGE_SIZE,
    limit_start: opts?.start ?? 0,
  };
  if (search) {
    params.or_filters = [
      ["subject", "like", `%${search}%`],
      ["sender", "like", `%${search}%`],
    ];
  }
  const rows = await fetchList<Record<string, unknown>>("Communication", params);
  return rows.map((row) => mapMessage(row, crossCut ? folderForRow(row) : folderId));
}

/**
 * Zelfde lijst als `listMailboxMessages`, maar met de paginatie-vraag die de
 * UI stelt: valt er nóg een pagina te halen? Zie `ErpMailPage.hasMore` voor
 * waarom dat op de paginagrootte wordt afgeleid en niet op een teller.
 */
export async function listMailboxMessagesPaged(
  folderId: string,
  opts: { start: number; limit: number; search?: string; mailbox?: string; alleenOpen?: boolean }
): Promise<ErpMailPage> {
  if (isConnectionFolder(folderId)) {
    return connectionSlice(folderId, opts.search?.trim() ?? "", opts.start, opts.limit);
  }
  const limit = opts.limit;
  const messages = await listMailboxMessages(folderId, {
    limit,
    start: opts.start,
    search: opts.search,
    mailbox: opts.mailbox,
    alleenOpen: opts.alleenOpen,
  });
  return { messages, hasMore: messages.length === limit };
}

/** Bovengrens voor "Prullenbak leegmaken": een vangnet, geen verwachting. */
const PRULLENBAK_MAX = 2000;

/**
 * Alle berichten in de Prullenbak van een postbus, als namen. Voor "Prullenbak
 * leegmaken": de lijst laadt per pagina, en leegmaken hoort ook de berichten te
 * raken die nog niet in beeld zijn geweest.
 */
export async function namenInPrullenbak(mailbox?: string): Promise<string[]> {
  invalidateCache("Communication");
  const postbus = mailbox?.trim();
  const rows = await fetchList<{ name?: unknown }>("Communication", {
    fields: ["name"],
    filters: [
      ...filtersForFolder(MAIL_FOLDER_TRASH),
      ...(postbus ? [["email_account", "=", postbus]] : []),
    ],
    order_by: "communication_date desc",
    limit_page_length: PRULLENBAK_MAX,
  });
  return rows.map((r) => toStr(r.name)).filter(Boolean);
}

/** Hoeveel er in de Prullenbak van een postbus staat. */
export interface PrullenbakStand {
  totaal: number;
  ongelezen: number;
}

/**
 * De stand van de Prullenbak van een postbus: hoeveel berichten, en hoeveel
 * daarvan ongelezen. Twee tellingen, geen lijst — voor het contextmenu, dat
 * moet weten welke acties zin hebben, ook als een andere map openstaat.
 */
export async function prullenbakStand(mailbox?: string): Promise<PrullenbakStand> {
  invalidateCache("Communication");
  const basis = withMailbox(filtersForFolder(MAIL_FOLDER_TRASH), mailbox);
  const [totaal, ongelezen] = await Promise.all([
    fetchCount("Communication", basis),
    fetchCount("Communication", [...basis, ["seen", "=", 0]]),
  ]);
  return { totaal: Number(totaal) || 0, ongelezen: Number(ongelezen) || 0 };
}

/**
 * De ongelezen berichten in de Prullenbak van een postbus, als namen. Voor
 * "Alles markeren als gelezen": ook wat nog niet in beeld geladen is.
 */
export async function ongelezenInPrullenbak(mailbox?: string): Promise<string[]> {
  invalidateCache("Communication");
  const rows = await fetchList<{ name?: unknown }>("Communication", {
    fields: ["name"],
    filters: [...withMailbox(filtersForFolder(MAIL_FOLDER_TRASH), mailbox), ["seen", "=", 0]],
    order_by: "communication_date desc",
    limit_page_length: PRULLENBAK_MAX,
  });
  return rows.map((r) => toStr(r.name)).filter(Boolean);
}

/* ─── Connecties: filteren op waar de mail aan hangt ─── */

/**
 * Hoeveel rijen per tak worden opgehaald ten opzichte van het gevraagde
 * venster. De serverqueries leveren bewust een superset (zie
 * `mail-connections.ts`); het nafilter snijdt daar weer uit, dus zonder marge
 * zou een volle pagina half gevuld terugkomen.
 */
const CONNECTION_OVERFETCH = 2;
/** Harde bovengrens op die marge — één klik mag nooit de halve mailbox halen. */
const CONNECTION_MAX_FETCH = 200;

/**
 * Berichten van een connectie-selectie: de vereniging van de takken uit
 * `buildConnectionQueries`, ontdubbeld, nagefilterd op de momentopname en
 * chronologisch gesneden.
 *
 * **Waarom de vereniging client-side wordt gemaakt en niet met `or_filters`.**
 * `or_filters` is al bezet door de zoekterm — zoeken binnen een connectie zou
 * de connectiefilter anders overschrijven. Twee AND-only queries parallel is
 * bovendien voorspelbaarder dan één query waarin de OR-tak over een
 * child-join loopt.
 */
async function connectionSlice(
  folderId: string,
  term: string,
  start: number,
  limit: number,
): Promise<ErpMailPage> {
  const sel = parseConnectionFolder(folderId);
  // Bewust géén terugval op Postvak IN: een onbekende connectie-map is een
  // lege selectie, en "hier staat niets" is eerlijker dan stilletjes iets
  // anders tonen.
  if (!sel) return { messages: [], hasMore: false };

  // Zonder leesrecht op dit soort in ERPNext geen lijst, ook niet via een
  // onthouden of zelf ingetypte map. De kolom toont de categorie dan al niet;
  // dit is de tweede grendel.
  const mag = await toegestaneKoppelingen();
  if (!zichtbareCategorieen(CONNECTION_CATEGORIES, mag).some((c) => c.id === sel.category)) {
    return { messages: [], hasMore: false };
  }

  const index = await loadConnectionIndex().catch(() => null);
  const specs = buildConnectionQueries(sel, index);
  if (specs.length === 0) return { messages: [], hasMore: false };

  const window = start + limit;
  const fetchLimit = Math.min(window * CONNECTION_OVERFETCH, CONNECTION_MAX_FETCH);
  const orFilters = term
    ? [["subject", "like", `%${term}%`], ["sender", "like", `%${term}%`]]
    : undefined;

  const pages = await Promise.all(specs.map(async (spec) => {
    const params: {
      fields: string[];
      filters: unknown[][];
      or_filters?: unknown[][];
      order_by: string;
      limit_page_length: number;
      group_by?: string;
    } = {
      fields: SEARCH_FIELDS,
      filters: [
        ["communication_type", "=", "Communication"],
        NOT_TRASHED,
        ...spec.filters,
      ],
      order_by: "communication_date desc",
      limit_page_length: fetchLimit,
    };
    if (orFilters) params.or_filters = orFilters;
    if (spec.groupBy) params.group_by = spec.groupBy;
    // Eén tak mag de andere niet meeslepen: een doctype dat op deze instance
    // niet bestaat (geen CRM-app, dus geen Lead) hoort een lege tak te geven.
    return fetchList<Record<string, unknown>>("Communication", params).catch(() => []);
  }));

  const seenNames = new Set<string>();
  const merged: ErpMailMessage[] = [];
  let anyFull = false;
  for (const rows of pages) {
    if (rows.length >= fetchLimit) anyFull = true;
    for (const row of rows) {
      const name = toStr(row.name);
      if (!name || seenNames.has(name)) continue;
      seenNames.add(name);
      if (!messageMatchesSelection(index, name, sel)) continue;
      // De richting van de rij, niet de connectie-map: een connectie bevat
      // zowel ontvangen als verzonden mail, en de UI leidt uit `folder` af of
      // een rij een afzender- of een geadresseerde-regel krijgt.
      merged.push(mapMessage(row, folderForRow(row)));
    }
  }
  merged.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return {
    messages: merged.slice(start, window),
    hasMore: merged.length > window || anyFull,
  };
}

/**
 * Vrije zoekactie over álle mappen heen (dus zonder `sent_or_received`- of
 * referentiefilter). Treffers krijgen de map die bij hun richting hoort,
 * zodat de UI ze kan openen alsof ze uit Postvak IN of Verzonden komen.
 *
 * `content` (de mailbody) doet standaard **niet** mee: dat is een LONGTEXT-
 * kolom zonder index, en een `like %…%` daarop scant elke Communication —
 * op een volle mailbox is dat seconden per toetsaanslag. Frappe staat de
 * filter wél toe (het is geen SQL-functie in `fields`, dus geen 417), dus wie
 * die prijs bewust wil betalen zet `includeContent: true`.
 *
 * `mailbox` houdt de zoekactie binnen één postbus, net als de lijst eronder.
 * Dat is geen detail: een beheerder mag élke Communication lezen, en zonder
 * dit filter kwam een zoekopdracht terug met de post van iedere collega.
 */
export async function searchMessages(
  query: string,
  opts?: { limit?: number; includeContent?: boolean; mailbox?: string; richting?: ZoekRichting }
): Promise<ErpMailMessage[]> {
  const term = (query ?? "").trim();
  if (!term) return [];
  const like = `%${term}%`;
  const orFilters: unknown[][] = [
    ["subject", "like", like],
    ["sender", "like", like],
    ["recipients", "like", like],
  ];
  if (opts?.includeContent) orFilters.push(["content", "like", like]);

  const rows = await fetchList<Record<string, unknown>>("Communication", {
    fields: SEARCH_FIELDS,
    // Zoeken gaat over álle mappen heen, maar niet over de prullenbak: wie
    // een weggegooide mail zoekt, hoort daarvoor de Prullenbak te openen.
    filters: withMailbox([
      ["communication_type", "=", "Communication"],
      NOT_TRASHED,
      ...richtingFilters(opts?.richting),
    ], opts?.mailbox),
    or_filters: orFilters,
    order_by: "communication_date desc",
    limit_page_length: opts?.limit ?? DEFAULT_SEARCH_LIMIT,
  });
  return rows.map((row) => mapMessage(row, folderForRow(row)));
}

/**
 * Zoeken via connecties: mails die gekoppeld zijn aan een project, klant,
 * leverancier of lead waarvan het nummer of de naam bij de zoekterm past.
 *
 * Wie op "Pauluskerk" of "3201" zoekt, wil ook de mail zien die aan project
 * 3201 hangt als het woord niet in het onderwerp staat. Gewoon zoeken kijkt
 * alleen naar onderwerp, afzender en ontvangers; deze functie vult dat aan en
 * de mailpagina voegt de twee lijsten samen (`voegZoekresultatenSamen`).
 *
 * Twee routes naar de mail, net als bij de connectiekolom: `reference_*` op de
 * mail zelf en de child-tabel `Communication Link`. Een klant of leverancier
 * telt ook mee via zijn contactpersonen, want de meeste mail hangt automatisch
 * aan een Contact. Dezelfde grenzen als gewoon zoeken: de gekozen postbus,
 * de richting en nooit de prullenbak.
 */
export async function searchByConnections(
  query: string,
  opts?: { limit?: number; mailbox?: string; richting?: ZoekRichting }
): Promise<ErpMailMessage[]> {
  const term = (query ?? "").trim();
  if (term.length < 3) return [];
  const like = `%${term}%`;
  const per = 25;
  const namen = (rows: { name?: unknown }[]) => rows.map((r) => toStr(r.name)).filter(Boolean);
  const zoek = (doctype: string, velden: string[]) => fetchList<{ name?: unknown }>(doctype, {
    fields: ["name"],
    or_filters: velden.map((v) => [v, "like", like]),
    limit_page_length: per,
  }).then(namen).catch(() => [] as string[]);

  const [projecten, klanten, leveranciers, leads] = await Promise.all([
    zoek("Project", ["name", "project_name"]),
    zoek("Customer", ["name", "customer_name"]),
    zoek("Supplier", ["name", "supplier_name"]),
    zoek("Lead", ["name", "lead_name", "company_name"]),
  ]);
  const documenten = [...new Set([...projecten, ...klanten, ...leveranciers, ...leads])].slice(0, ZOEK_IN_MAX);
  if (documenten.length === 0) return [];

  const partijen = [...klanten, ...leveranciers];
  const contacten = partijen.length === 0 ? [] : await fetchChildTable<{ parent?: unknown }>(
    "Dynamic Link", "Contact", ["parent"],
    [["parenttype", "=", "Contact"], ["link_doctype", "in", ["Customer", "Supplier"]], ["link_name", "in", partijen.slice(0, ZOEK_IN_MAX)]],
    200,
  ).then((rows) => rows.map((r) => toStr(r.parent)).filter(Boolean)).catch(() => [] as string[]);
  const linkNamen = [...new Set([...documenten, ...contacten])].slice(0, ZOEK_IN_MAX);

  const basis = withMailbox([
    ["communication_type", "=", "Communication"],
    NOT_TRASHED,
    ...richtingFilters(opts?.richting),
  ], opts?.mailbox);
  const limiet = opts?.limit ?? DEFAULT_SEARCH_LIMIT;
  const [viaLink, viaReferentie] = await Promise.all([
    fetchList<Record<string, unknown>>("Communication", {
      fields: SEARCH_FIELDS,
      filters: [...basis, ["Communication Link", "link_name", "in", linkNamen]],
      order_by: "communication_date desc",
      limit_page_length: limiet,
      group_by: CONNECTION_GROUP_BY,
    }).catch(() => [] as Record<string, unknown>[]),
    fetchList<Record<string, unknown>>("Communication", {
      fields: SEARCH_FIELDS,
      filters: [...basis, ["reference_name", "in", documenten]],
      order_by: "communication_date desc",
      limit_page_length: limiet,
    }).catch(() => [] as Record<string, unknown>[]),
  ]);
  return voegZoekresultatenSamen(
    viaLink.map((row) => mapMessage(row, folderForRow(row))),
    viaReferentie.map((row) => mapMessage(row, folderForRow(row))),
    limiet,
  );
}

/** Hoeveel namen hooguit in één `in`-filter van de connectiezoekactie gaan. */
const ZOEK_IN_MAX = 100;

/**
 * Twee zoeklijsten samen: elke mail één keer, nieuwste eerst, hooguit `limiet`.
 * De eerste lijst wint bij een dubbele mail (die heeft dezelfde inhoud).
 */
export function voegZoekresultatenSamen(a: ErpMailMessage[], b: ErpMailMessage[], limiet: number): ErpMailMessage[] {
  const gezien = new Set<string>();
  const uit: ErpMailMessage[] = [];
  for (const m of [...a, ...b]) {
    if (!m?.name || gezien.has(m.name)) continue;
    gezien.add(m.name);
    uit.push(m);
  }
  uit.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
  return uit.slice(0, Math.max(0, limiet));
}

/**
 * Nu meteen nieuwe post ophalen bij de mailserver.
 *
 * "Vernieuwen" haalde alleen op wat ERPNext al wist; binnenkomende post komt
 * normaal langs de planner van Frappe, elke paar minuten. Wie een mail staat
 * te wachten, keek dus naar dezelfde lijst. Het Server Script `mail_ophalen`
 * laat ERPNext de postbussen van de ingelogde gebruiker meteen langsgaan.
 *
 * Lukt dat niet — geen script op deze instance, of de mailserver reageert
 * niet — dan is dat geen fout die het vernieuwen hoort tegen te houden: de
 * lijst wordt daarna toch opnieuw opgehaald.
 */
export async function haalNieuwePostOp(postbus?: string): Promise<number> {
  try {
    const res = (await callMethod("mail_ophalen", postbus ? { postbus } : {})) as
      | { nieuw?: number }
      | null;
    return Number(res?.nieuw) || 0;
  } catch {
    return 0;
  }
}

/** Welke kant van de post een zoekopdracht bekijkt. */
export type ZoekRichting = "inkomend" | "verzonden" | "alles";

/**
 * Het filter bij een zoekrichting: leeg bij "alles" of zonder keuze, zodat
 * wie niets meegeeft het oude gedrag houdt. Op `sent_or_received`, hetzelfde
 * veld waaruit de lijst Postvak IN en Verzonden afleidt.
 */
export function richtingFilters(richting?: ZoekRichting): unknown[][] {
  if (richting === "inkomend") return [["sent_or_received", "=", "Received"]];
  if (richting === "verzonden") return [["sent_or_received", "=", "Sent"]];
  return [];
}

/** Hoeveel bijlagen we hooguit bekijken bij een zoekopdracht op extensie. */
const BIJLAGE_ZOEK_LIMIET = 500;

/**
 * Berichten met een bijlage van een bepaalde soort — wat `*.ifc` in het
 * zoekveld betekent.
 *
 * Twee vragen, omdat een bijlage een los `File`-document is en er geen
 * zoekfilter bestaat dat door die koppeling heen kijkt. Eerst de bijlagen met
 * die extensie, nieuwste eerst; dan de berichten waar ze aan hangen.
 *
 * De grenzen liggen op die tweede vraag, en dat is met opzet. De lijst van
 * bijlagen is voor iedere medewerker volledig leesbaar — nagemeten: een
 * gewone medewerker ziet alle IFC-bijlagen van alle postbussen. Wat je van de
 * berichten zelf ziet, bepalen ERPNext' leesrechten, de gekozen postbus en de
 * prullenbak, precies zoals bij gewoon zoeken.
 *
 * Bij `pdf` kunnen er duizenden bijlagen zijn; dan bekijken we de nieuwste
 * `BIJLAGE_ZOEK_LIMIET`. Een heel oud bericht met een pdf valt daar buiten.
 */
export async function searchByAttachment(
  extensie: string,
  opts?: { limit?: number; mailbox?: string; richting?: ZoekRichting }
): Promise<ErpMailMessage[]> {
  const ext = (extensie ?? "").trim().toLowerCase();
  if (!/^[a-z0-9]{1,10}$/.test(ext)) return [];

  const bestanden = await fetchList<{ attached_to_name?: unknown }>("File", {
    fields: ["attached_to_name"],
    filters: [
      ["attached_to_doctype", "=", "Communication"],
      ["file_name", "like", `%.${ext}`],
    ],
    order_by: "creation desc",
    limit_page_length: BIJLAGE_ZOEK_LIMIET,
  });
  const namen: string[] = [];
  for (const b of bestanden) {
    const naam = toStr(b.attached_to_name);
    if (naam && !namen.includes(naam)) namen.push(naam);
  }
  if (namen.length === 0) return [];

  const rows = await fetchList<Record<string, unknown>>("Communication", {
    fields: SEARCH_FIELDS,
    filters: withMailbox([
      ["name", "in", namen],
      ["communication_type", "=", "Communication"],
      NOT_TRASHED,
      ...richtingFilters(opts?.richting),
    ], opts?.mailbox),
    order_by: "communication_date desc",
    limit_page_length: opts?.limit ?? DEFAULT_SEARCH_LIMIT,
  });
  return rows.map((row) => mapMessage(row, folderForRow(row)));
}

/**
 * Custom mappen: door de gebruiker aangemaakte `Tag`-documenten met de
 * `mail/`-namespace. Anders dan projectmappen zijn dit echte documenten, dus
 * een lege map blijft bestaan tot hij expliciet verwijderd wordt.
 */
export async function listCustomFolders(mailbox?: string): Promise<ErpMailFolder[]> {
  const rows = await fetchList<{ name?: string }>("Tag", {
    fields: ["name"],
    filters: [["name", "like", `${MAIL_TAG_NAME_PREFIX}%`]],
    order_by: "name asc",
    limit_page_length: MAX_CUSTOM_FOLDERS,
  });

  const labels: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const name = row?.name;
    if (!name || !name.startsWith(MAIL_TAG_NAME_PREFIX)) continue;
    const label = name.slice(MAIL_TAG_NAME_PREFIX.length).trim();
    if (!label || seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
  }
  if (labels.length === 0) return [];

  const counts = await Promise.all(
    labels.map((label) =>
      fetchCount("Communication", withMailbox([
        ["communication_type", "=", "Communication"],
        NOT_TRASHED,
        ["_user_tags", "like", `%${tagNameForLabel(label)}%`],
        ["seen", "=", 0],
      ], mailbox)).catch(() => 0)
    )
  );

  return labels.map((label, i) => ({
    id: `${MAIL_TAG_FOLDER_PREFIX}${label}`,
    label,
    unseen: counts[i],
    kind: "custom" as const,
    tag: label,
  }));
}

/**
 * Maak een custom map aan. Dat is puur een `Tag`-document; pas wanneer er
 * een mail aan wordt getagd verschijnt er inhoud in.
 */
export async function createCustomFolder(label: string): Promise<void> {
  const clean = assertValidTagLabel(label);
  await createDocument("Tag", { name: tagNameForLabel(clean) });
}

/**
 * Verwijder een custom map.
 *
 * Let op: dit verwijdert alleen het `Tag`-document. De reeds getagde
 * Communications houden de tagstring in hun `_user_tags`-veld. Dat is
 * onschadelijk residu — de map verdwijnt uit `listCustomFolders()` en er is
 * geen map-id meer die erop filtert — maar het betekent dat een map met
 * dezelfde naam die later opnieuw wordt aangemaakt direct weer de oude mail
 * toont. Bewust niet elke mail nalopen: dat zou N updates kosten voor een
 * cosmetisch veld.
 */
export async function deleteCustomFolder(label: string): Promise<void> {
  const clean = assertValidTagLabel(label);
  await deleteDocument("Tag", tagNameForLabel(clean));
}

/* ─── Taggen van losse berichten ─── */

/** `_user_tags` als lijst; Frappe schrijft er een leidende komma in. */
function parseUserTags(raw: unknown): string[] {
  return toStr(raw)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Frappe's eigen serialisatie: leidende komma, verder komma-gescheiden. */
function serializeUserTags(tags: string[]): string {
  return tags.length > 0 ? `,${tags.join(",")}` : "";
}

/**
 * Fallback-pad voor (un)taggen: schrijf `_user_tags` rechtstreeks.
 *
 * De primaire route is Frappe's eigen `add_tag`/`remove_tag` RPC — die houdt
 * naast `_user_tags` ook de `Tag Link`-administratie bij. Blijkt die op deze
 * instance niet aanroepbaar (niet-whitelisted / geen rechten / methode
 * ontbreekt), dan valt de adapter automatisch terug op deze documentupdate.
 * Functioneel voor de mailmappen is dat gelijkwaardig: de mapfilter kijkt
 * uitsluitend naar `_user_tags`.
 */
async function writeUserTags(name: string, mutate: (tags: string[]) => string[]): Promise<void> {
  const doc = await fetchDocument<{ _user_tags?: string }>("Communication", name);
  const current = parseUserTags(doc?._user_tags);
  const next: string[] = [];
  for (const tag of mutate(current)) {
    if (tag && !next.includes(tag)) next.push(tag);
  }
  await updateDocument("Communication", name, { _user_tags: serializeUserTags(next) });
}

/** Hang een custom map(tag) aan een bericht. */
export async function tagMessage(name: string, label: string): Promise<void> {
  const tag = tagNameForLabel(assertValidTagLabel(label));
  try {
    await callMethod("frappe.desk.doctype.tag.tag.add_tag", {
      tag,
      dt: "Communication",
      dn: name,
    });
  } catch {
    await writeUserTags(name, (tags) => [...tags, tag]);
  }
  invalidateCache("Communication");
}

/** Haal een custom map(tag) van een bericht af. */
export async function untagMessage(name: string, label: string): Promise<void> {
  const tag = tagNameForLabel(assertValidTagLabel(label));
  try {
    await callMethod("frappe.desk.doctype.tag.tag.remove_tag", {
      tag,
      dt: "Communication",
      dn: name,
    });
  } catch {
    await writeUserTags(name, (tags) => tags.filter((t) => t !== tag));
  }
  invalidateCache("Communication");
}

/**
 * De vaste mappen plus de eigen (tag-)mappen.
 *
 * Projectmappen staan hier bewust **niet** meer bij: een project is geen map
 * maar een *connectie*, en de connectiekolom leidt die — samen met klanten,
 * inkoopfacturen, offertes en leads — af uit ERPNext' eigen koppelingen (zie
 * `mail-connections.ts`). Eén project als map en een klant niet, terwijl beide
 * gewoon een gekoppeld document zijn, was de inconsistentie die dat model
 * verving.
 *
 * "Ongelezen" is een view op Postvak IN en deelt daarom zijn teller; de
 * Prullenbak telt zijn eigen ongelezen berichten.
 */
export async function listVirtualFolders(mailbox?: string): Promise<ErpMailFolder[]> {
  const [unseen, handledTotal, trashUnseen, customFolders] = await Promise.all([
    unseenCount(mailbox).catch(() => 0),
    // "Afgehandeld" bestaat per definitie uit gelezen mail: een ongelezen-
    // teller zou daar altijd 0 zijn en dus niets zeggen. Het totaal is wat de
    // gebruiker wil zien ("wat heb ik afgevinkt").
    handledCount(mailbox).catch(() => 0),
    fetchCount("Communication", withMailbox([
      ...filtersForFolder(MAIL_FOLDER_TRASH),
      ["seen", "=", 0],
    ], mailbox)).catch(() => 0),
    listCustomFolders(mailbox).catch(() => [] as ErpMailFolder[]),
  ]);
  return [
    { id: MAIL_FOLDER_INBOX, label: "Postvak IN", unseen, kind: "inbox" },
    { id: MAIL_FOLDER_SENT, label: "Verzonden", unseen: 0, kind: "sent" },
    { id: MAIL_FOLDER_UNREAD, label: "Ongelezen", unseen, kind: "unread" },
    {
      id: MAIL_FOLDER_HANDLED, label: "Afgehandeld", unseen: 0,
      total: handledTotal, kind: "handled",
    },
    { id: MAIL_FOLDER_TRASH, label: "Prullenbak", unseen: trashUnseen, kind: "trash" },
    ...customFolders,
  ];
}

/* ─── Postbussen (Email Accounts) ─── */

/**
 * Gedeelde postbussen: de bussen die een eigen tab waard zijn naast je eigen.
 *
 * Puur een weergavekeuze, en alleen van belang voor wie toch alles mag lezen
 * (System Manager) — anders zou die alle accounts van het bedrijf als tab
 * krijgen. Wie geen System Manager is krijgt een postbus pas te zien als hij
 * hem ook mag lezen; zie `kiesPostbussen`.
 *
 * ERPNext kent namelijk wél rechten per mailbox, anders dan hier eerder stond:
 * het lezen van `Communication` is beperkt tot de Email Accounts in de User
 * Email-tabel van de gebruiker. Een bus tonen zonder die rij levert een tab
 * op die altijd leeg blijft.
 *
 * Welke bussen dat zijn staat in de instelling `gedeelde-postbussen`: een
 * lijst adressen. Zonder die instelling zijn het er geen.
 */
async function gedeeldePostbussen(): Promise<string[]> {
  try {
    return leesAdreslijst(await leesInstelling(GEDEELDE_POSTBUSSEN_INSTELLING));
  } catch {
    return [];
  }
}

/**
 * Eén kiesbare postbus in de mailmodule.
 *
 * Een postbus toewijzen doe je in ERPNext bij de gebruiker (User → Email), en
 * nergens anders. Die tabel is namelijk óók waar ERPNext het lezen van de post
 * op beperkt; een tweede lijst ernaast zou weer uit elkaar lopen.
 */
export type ErpMailbox = Postbus;

/**
 * De postbussen die de ingelogde gebruiker mag kiezen: zijn eigen account
 * plus de gedeelde uit de instelling (zie `gedeeldePostbussen`).
 *
 * Waarom dit kán: ERPNext vult `Communication.email_account` wél betrouwbaar
 * (in tegenstelling tot `imap_folder`, dat altijd leeg blijft — zie
 * `listImapFolders`). Daarmee is per postbus filteren wél mogelijk.
 *
 * `Email Account` vereist de rol Inbox User of System Manager. Een gewone
 * medewerker krijgt daar dus een 403 — en dat mag hem zijn postbussen niet
 * kosten. De lijst komt daarom uit zijn eigen User Email-tabel; de accounts
 * zijn alleen nog nodig om een System Manager de gedeelde bussen te kunnen
 * tonen. Lukt dat ophalen niet, dan gaat het gewoon door met wat er wél is.
 */
export async function listMailboxes(): Promise<ErpMailbox[]> {
  try {
    const [user, toegang, accounts] = await Promise.all([
      resolveSessionUser(),
      resolvePostbustoegang(),
      // Bewust met een eigen vangnet: zonder de rol Inbox User geeft dit een
      // 403, en dan hoort de rest van de kiezer gewoon te blijven werken.
      (async () => {
        // Geen serverfilter op enable_incoming: het eigen adres van iemand
        // kan wél verzenden en (nog) niet ontvangen. Zo'n bus hoort zichtbaar
        // te zijn — de map Verzonden staat er vol mee, en zodra de beheerder
        // de inkomende sync aanzet vult Postvak IN zich vanzelf. Frappe
        // combineert filters met AND, dus de of-vraag doen we hier.
        try {
          return await fetchList<{
            name: string;
            email_id?: string;
            enable_incoming?: number;
            enable_outgoing?: number;
          }>("Email Account", {
            fields: ["name", "email_id", "enable_incoming", "enable_outgoing"],
            order_by: "name asc",
            limit_page_length: MAX_MAILBOXES,
          });
        } catch {
          return [];
        }
      })(),
    ]);
    return kiesPostbussen(
      accounts.map((acc) => ({
        name: acc.name,
        emailId: toStr(acc.email_id),
        enableIncoming: !!acc.enable_incoming,
        enableOutgoing: !!acc.enable_outgoing,
      })),
      toStr(user),
      toegang,
      // De gedeelde lijst telt alleen voor wie alles mag lezen, en als
      // terugval wanneer de eigen toegang onbekend is.
      !toegang || toegang.alles ? await gedeeldePostbussen() : [],
    );
  } catch {
    return [];
  }
}

/* ─── IMAP-mappen van het gekoppelde Email Account (alleen-lezen) ─── */

/** Eén rij uit de `imap_folder`-child-table van een Email Account. */
export interface ErpImapFolder {
  /** Docname van het Email Account waar deze rij bij hoort. */
  account: string;
  /** IMAP-mapnaam zoals ERPNext hem synchroniseert (bv. `INBOX`). */
  folderName: string;
  /** Doctype waar mail uit deze map aan gehangen wordt; meestal leeg. */
  appendTo?: string;
}

/**
 * De IMAP-mappen die ERPNext daadwerkelijk synchroniseert.
 *
 * **Waarom dit alleen-lezen informatie is en geen mapfilter.** De
 * `imap_folder`-child-table bepaalt wélke IMAP-mappen ERPNext ophaalt, maar
 * de binnengehaalde `Communication` legt de bronmap **niet** vast: het veld
 * `Communication.imap_folder` bestaat wel (Data, hidden, read-only) maar staat
 * op de doelinstance op `NULL` voor élk bericht — ook voor de mails die net
 * via de INBOX-rij zijn gesynct. Er is dus geen kolom om per map op te
 * filteren, en `uid` alléén helpt niet: dat is een per-map-teller, die na een
 * tweede maprij niet meer uniek is.
 *
 * Gevolg: extra rijen toevoegen laat méér mail binnenkomen, maar alles komt
 * in één ongedifferentieerde stroom terecht. Deze functie voedt daarom een
 * informatieve sectie in de mappenkolom — géén klikbare filters die niets
 * zouden filteren.
 *
 * `Email Account` is geen breed leesbaar DocType; bij een 403 (of welke fout
 * dan ook) komt er een lege lijst terug en verdwijnt de sectie stilletjes.
 */
export async function listImapFolders(): Promise<ErpImapFolder[]> {
  try {
    const accounts = await fetchList<{ name: string }>("Email Account", {
      fields: ["name"],
      filters: [["enable_incoming", "=", 1], ["use_imap", "=", 1]],
      order_by: "name asc",
      limit_page_length: MAX_IMAP_ACCOUNTS,
    });
    if (accounts.length === 0) return [];

    // De child-table komt niet mee in een lijstquery — die zit alleen in het
    // volledige document. Eén doc-fetch per account, parallel.
    const docs = await Promise.all(
      accounts.map((acc) =>
        fetchDocument<{ imap_folder?: { folder_name?: string; append_to?: string }[] }>(
          "Email Account",
          acc.name
        )
          .then((doc) => ({ account: acc.name, rows: doc?.imap_folder ?? [] }))
          .catch(() => ({ account: acc.name, rows: [] as { folder_name?: string; append_to?: string }[] }))
      )
    );

    const out: ErpImapFolder[] = [];
    const seen = new Set<string>();
    for (const { account, rows } of docs) {
      for (const row of rows) {
        const folderName = toStr(row?.folder_name).trim();
        if (!folderName) continue;
        const key = `${account} ${folderName}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const entry: ErpImapFolder = { account, folderName };
        const appendTo = toStr(row?.append_to).trim();
        if (appendTo) entry.appendTo = appendTo;
        out.push(entry);
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Volledige mailinhoud (HTML) plus de op de Communication gehangen Files. */
export async function getMessageBody(
  name: string
): Promise<{ html: string; attachments: BerichtBijlage[] }> {
  const [doc, files] = await Promise.all([
    fetchDocument<{ content?: string }>("Communication", name),
    fetchAttachments("Communication", name).catch(() => [] as FileInfo[]),
  ]);
  return {
    // Platte tekst krijgt zijn regelovergangen terug; echte HTML blijft zoals
    // hij is. Zie `bewaarRegelovergangen` voor waarom dat nodig is.
    html: bewaarRegelovergangen(toStr(doc?.content)),
    attachments: files.map((f) => ({
      name: f.name, file_url: f.file_url, file_name: f.file_name,
    })),
  };
}

/**
 * Een bijlage bij een bericht.
 *
 * `name` is de docnaam van het `File`. Die is niet cosmetisch: het versturen
 * heeft hem nodig om dezelfde bijlage aan een doorsturing te hangen. Hij werd
 * hier eerder weggegooid, en dáárom ging bij doorsturen de bijlage niet mee.
 */
export interface BerichtBijlage {
  name: string;
  file_url: string;
  file_name: string;
}

/**
 * Gelezen-status. Anders dan bij IMAP is dit een gewone documentupdate —
 * geen `\Seen`-STORE-race, dus de UI heeft hier geen TTL-overlay nodig.
 */
/**
 * De statusvelden gaan via `schrijfCommunicatieVelden`: die valt terug op het
 * Server Script wanneer Frappe struikelt over een adresveld dat wij niet eens
 * aanraken. Zie `communication-write.ts` voor waarom dat nodig is.
 */
const zetStatus = schrijfCommunicatieVelden;

export async function markRead(name: string): Promise<void> {
  await zetStatus(name, { seen: 1 });
}

export async function markUnread(name: string): Promise<void> {
  await zetStatus(name, { seen: 0 });
}

/**
 * Verplaats een bericht naar de Prullenbak.
 *
 * Dit is een gewone documentupdate op `email_status` — geen DELETE. Het
 * bericht verdwijnt daarmee uit élke andere maplijst (zie `NOT_TRASHED`) en
 * verschijnt in de Prullenbak, waar het teruggezet of definitief verwijderd
 * kan worden. Omdat het omkeerbaar is hoeft de UI hier **niet** om
 * bevestiging te vragen; dat hoort alleen bij `deleteForever`.
 *
 * Wat dit NIET doet: de originele mail op de mailserver aanraken. ERPNext
 * synchroniseert `email_status` niet terug naar IMAP, dus dit raakt
 * uitsluitend de ERPNext-kopie. De mappenkolom zegt dat met zoveel woorden.
 */
export async function moveToTrash(name: string): Promise<MailserverUitslag> {
  // Ook op de mailserver naar de prullenbak, zoals elk mailprogramma doet.
  // Omkeerbaar aan beide kanten, dus hier hoeft geen bevestiging voor.
  const uitslag = await verwijderOpMailserver([name], "prullenbak");
  await zetStatus(name, { email_status: EMAIL_STATUS_TRASH });
  return uitslag;
}

/** Haal een bericht weer uit de Prullenbak; het keert terug in zijn map. */
export async function restoreFromTrash(name: string): Promise<void> {
  await zetStatus(name, { email_status: EMAIL_STATUS_OPEN });
}

/**
 * Verwijder een bericht definitief: een echte DELETE op de Communication.
 *
 * Onomkeerbaar, dus alleen aan te bieden vanuit de Prullenbak en achter een
 * bevestiging. Vereist `delete` op Communication (permlevel 0) — die DocPerm
 * zet `scripts/provision-y-next.mjs`; zonder die regel geeft dit een 403 en
 * blijft `moveToTrash` het enige werkende pad.
 */
/**
 * Gooit de mail ook op de mailserver weg.
 *
 * Volgorde is dragend: eerst de server, dan ERPNext. Het Server Script zoekt
 * het bericht op via `Communication.message_id`, en dat veld is weg zodra de
 * Communication verwijderd is.
 *
 * Mislukt het op de server, dan gaat het verwijderen in ERPNext gewoon door.
 * Anders zou een onbereikbare mailserver betekenen dat je je prullenbak niet
 * meer kunt legen. De twee lopen dan uiteen — hinderlijk, maar minder erg dan
 * vastlopen.
 */
/** Wat het Server Script per opdracht terugmeldt. */
export interface MailserverUitslag {
  /** Hoeveel berichten er op de mailserver zijn verplaatst of weggegooid. */
  verwerkt: number;
  /** Hoeveel er aangeboden waren. */
  aangeboden: number;
  /** Berichten die op de mailserver niet teruggevonden werden. */
  nietgevonden: string[];
  /** Berichten die niet in een postbus van deze gebruiker zitten. */
  overgeslagen: { bericht: string; reden: string }[];
  fouten: string[];
}

const GEEN_UITSLAG: MailserverUitslag = {
  verwerkt: 0, aangeboden: 0, nietgevonden: [], overgeslagen: [], fouten: [],
};

/**
 * Laat het verwijderen doorwerken op de mailserver.
 *
 * Mislukt het daar, dan gaat het verwijderen in ERPNext gewoon door: een
 * onbereikbare mailserver hoort niet te betekenen dat je je prullenbak niet
 * meer kunt legen. Maar de uitslag komt wél terug, zodat de app kan zeggen
 * dat de twee uit elkaar zijn gelopen — dat stilzwijgend laten gebeuren is
 * precies waarom "verwijderen" jarenlang niets deed op de server.
 */
async function verwijderOpMailserver(
  names: string[], actie: "prullenbak" | "definitief",
): Promise<MailserverUitslag> {
  if (names.length === 0) return GEEN_UITSLAG;
  try {
    const res = (await callMethod("mail_verwijderen", {
      namen: names.join(","), actie,
    })) as Partial<MailserverUitslag> | null;
    return {
      verwerkt: Number(res?.verwerkt) || 0,
      aangeboden: Number(res?.aangeboden) || 0,
      nietgevonden: Array.isArray(res?.nietgevonden) ? res.nietgevonden : [],
      overgeslagen: Array.isArray(res?.overgeslagen) ? res.overgeslagen : [],
      fouten: Array.isArray(res?.fouten) ? res.fouten : [],
    };
  } catch (err) {
    return { ...GEEN_UITSLAG, aangeboden: names.length, fouten: [foutTekst(err)] };
  }
}

function foutTekst(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Is er op de mailserver iets níet gelukt? */
export function mailserverLiepMis(uitslag: MailserverUitslag): boolean {
  return uitslag.fouten.length > 0
    || uitslag.nietgevonden.length > 0
    || uitslag.overgeslagen.length > 0;
}

export async function deleteForever(name: string): Promise<MailserverUitslag> {
  // Eerst de mailserver: `mail_verwijderen` zoekt het bericht op via
  // `Communication.message_id`, en dat veld is weg zodra de Communication
  // verwijderd is.
  const uitslag = await verwijderOpMailserver([name], "definitief");
  await deleteDocument("Communication", name);
  return uitslag;
}

/**
 * Vink een bericht af als afgehandeld (`status = "Closed"`).
 *
 * Bewust hetzelfde soort documentupdate als `moveToTrash`: geen eigen veld,
 * geen tag, geen extra doctype — het veld dat ERPNext hiervoor al heeft.
 */
export async function markHandled(name: string): Promise<void> {
  await zetStatus(name, { status: COMM_STATUS_CLOSED });
}

/** Heropen een afgehandeld bericht (`status` terug naar `Open`). */
export async function markUnhandled(name: string): Promise<void> {
  await zetStatus(name, { status: COMM_STATUS_OPEN });
}

/**
 * Voer een bulkactie parallel uit over een lijst berichten.
 *
 * Twee dingen die de bulkvorm anders maken dan N losse calls:
 *
 * 1. **Eén cache-invalidatie.** Elke `updateDocument`/`deleteDocument`
 *    invalideert zelf al, maar die invalidaties vallen verspreid over de
 *    parallelle calls: een lijstfetch die tussen de eerste en de laatste
 *    binnenkomt, zet een halfbakken lijst terug in de cache. De expliciete
 *    invalidatie ná `allSettled` garandeert dat de eerstvolgende lijst vers
 *    van de server komt.
 * 2. **Deelfouten laten de rest staan.** Eén Communication zonder
 *    schrijfrecht mag de andere 49 niet ongedaan maken, dus per-item fouten
 *    worden verzameld in plaats van gegooid. Faalt *alles*, dan is er niets
 *    gebeurd en gaat de eerste fout alsnog naar de aanroeper.
 * 3. **Deelfouten worden gerapporteerd, niet ingeslikt.** De namen die het
 *    niet haalden komen terug, met de eerste fout erbij. Zonder dat zag de
 *    gebruiker "5 verwijderd" terwijl er vier bleven staan — een actie die
 *    beweert te zijn gelukt maar niets deed, zonder enige foutmelding. Dat is
 *    precies de klasse "de knop doet niets".
 */
export interface BulkOutcome {
  /** Namen waarvoor de actie mislukte. Leeg = alles gelukt. */
  failed: string[];
  /** Eerste fout van de mislukte items — de tekst voor de melding. */
  error?: unknown;
}

async function bulkApply(
  names: string[],
  op: (name: string) => Promise<unknown>,
): Promise<BulkOutcome> {
  const unique = [...new Set(names.filter(Boolean))];
  if (unique.length === 0) return { failed: [] };
  const results = await Promise.allSettled(unique.map((name) => op(name)));
  invalidateCache("Communication");
  const rejected = results.filter((r) => r.status === "rejected");
  if (rejected.length === results.length) {
    throw (rejected[0] as PromiseRejectedResult).reason;
  }
  const failed = unique.filter((_, i) => results[i].status === "rejected");
  return failed.length === 0
    ? { failed }
    : { failed, error: (rejected[0] as PromiseRejectedResult).reason };
}

export async function bulkMarkRead(names: string[]): Promise<BulkOutcome> {
  return bulkApply(names, (name) => markRead(name));
}

export async function bulkMarkUnread(names: string[]): Promise<BulkOutcome> {
  return bulkApply(names, (name) => markUnread(name));
}

export async function bulkMoveToTrash(names: string[]): Promise<BulkOutcome> {
  // Eén opdracht naar de mailserver voor de hele stapel, daarna pas de
  // statusupdates: per bericht een aparte aanroep zou bij vijftig berichten
  // vijftig keer opnieuw inloggen betekenen.
  await verwijderOpMailserver(names, "prullenbak");
  return bulkApply(names, (name) => zetStatus(name, { email_status: EMAIL_STATUS_TRASH }));
}

export async function bulkRestoreFromTrash(names: string[]): Promise<BulkOutcome> {
  return bulkApply(names, (name) => restoreFromTrash(name));
}

export async function bulkDeleteForever(names: string[]): Promise<BulkOutcome> {
  // Eén aanroep voor de hele selectie in plaats van één per bericht: het
  // Server Script logt per keer in op de mailserver, en dat is het dure deel.
  await verwijderOpMailserver(names, "definitief");
  return bulkApply(names, (name) => deleteDocument("Communication", name));
}

export async function bulkMarkHandled(names: string[]): Promise<BulkOutcome> {
  return bulkApply(names, (name) => markHandled(name));
}

export async function bulkMarkUnhandled(names: string[]): Promise<BulkOutcome> {
  return bulkApply(names, (name) => markUnhandled(name));
}

/**
 * De conversatie rond één bericht: de hele `in_reply_to`-boom waar het in
 * zit, chronologisch oplopend.
 *
 * Anders dan bij IMAP zijn er geen `References`-headers om overheen te
 * lopen — ERPNext legt de threading vast in het `in_reply_to`-veld van
 * Communication. De closure loopt daarom twee kanten op: omhoog langs de
 * ouderketen (één lookup per stap) en omlaag via `in_reply_to in [...]`
 * (één lookup per niveau, dus ook zijtakken/antwoorden van broers en zussen).
 *
 * Harde grens van `MAX_CONVERSATION_MESSAGES`: een pathologisch lange thread
 * mag geen tientallen round-trips kosten bij het openen van één mail.
 */
export async function getConversation(name: string): Promise<ErpMailMessage[]> {
  if (!name) return [];

  const found = new Map<string, ErpMailMessage>();

  /**
   * `includeTrashed` staat alleen aan voor het bronbericht: wie een mail in
   * de Prullenbak opent hoort zijn conversatie gewoon te zien. De rest van de
   * boom laat weggegooide berichten juist weg — die horen niet terug te komen
   * als thread-blokje boven een mail in Postvak IN.
   */
  async function fetchByNames(
    names: string[],
    opts?: { includeTrashed?: boolean }
  ): Promise<ErpMailMessage[]> {
    if (names.length === 0) return [];
    const filters: unknown[][] = [["communication_type", "=", "Communication"]];
    if (!opts?.includeTrashed) filters.push(NOT_TRASHED);
    filters.push(["name", "in", names]);
    const rows = await fetchList<Record<string, unknown>>("Communication", {
      fields: SEARCH_FIELDS,
      filters,
      limit_page_length: names.length,
    });
    return rows.map((row) => mapMessage(row, folderForRow(row)));
  }

  const root = (await fetchByNames([name], { includeTrashed: true }))[0];
  if (!root) return [];
  found.set(root.name, root);

  // Omhoog: de ouderketen. Stopt bij een ontbrekende of al bekende ouder
  // (dat laatste sluit ook een cyclus in corrupte data af).
  let parent = root.inReplyTo;
  while (parent && !found.has(parent) && found.size < MAX_CONVERSATION_MESSAGES) {
    const rows = await fetchByNames([parent]).catch(() => [] as ErpMailMessage[]);
    const msg = rows[0];
    if (!msg) break;
    found.set(msg.name, msg);
    parent = msg.inReplyTo;
  }

  // Omlaag: per niveau alle antwoorden op de tot nu toe bekende berichten.
  let frontier = [...found.keys()];
  while (frontier.length > 0 && found.size < MAX_CONVERSATION_MESSAGES) {
    const rows = await fetchList<Record<string, unknown>>("Communication", {
      fields: SEARCH_FIELDS,
      filters: [
        ["communication_type", "=", "Communication"],
        NOT_TRASHED,
        ["in_reply_to", "in", frontier],
      ],
      order_by: "communication_date asc",
      limit_page_length: MAX_CONVERSATION_MESSAGES,
    }).catch(() => [] as Record<string, unknown>[]);
    const next: string[] = [];
    for (const row of rows) {
      const msg = mapMessage(row, folderForRow(row));
      if (!msg.name || found.has(msg.name)) continue;
      if (found.size >= MAX_CONVERSATION_MESSAGES) break;
      found.set(msg.name, msg);
      next.push(msg.name);
    }
    frontier = next;
  }

  return [...found.values()].sort((a, b) => {
    if (a.date === b.date) return a.name.localeCompare(b.name);
    return a.date < b.date ? -1 : 1;
  });
}

/* ─── Gesprekken in de lijst: de ontbrekende leden erbij halen ─── */

/**
 * Hoeveel zichtbare berichten er hooguit meegaan in de aanvullende query. De
 * lijst toont er standaard 50 per pagina; wie tien keer "Meer laden" klikt
 * krijgt niet ook een `IN`-clausule met vijfhonderd namen.
 */
const MAX_COMPANION_SEEDS = 120;

/**
 * Hoeveel recent verzonden berichten er als gespreksleden meegaan. Ruim genoeg
 * voor de lopende correspondentie, en klein genoeg om één query te blijven.
 */
const MAX_SENT_COMPANIONS = 300;

/**
 * De berichten die de zichtbare gesprekken compleet maken, maar zelf niet in
 * de huidige map staan — in de praktijk je eigen verzonden antwoorden, die
 * alleen in "Verzonden" staan en dus in Postvak IN ontbreken.
 *
 * **Twee begrensde queries, geen scan van de Verzonden-map.** Beide lopen over
 * een `IN`-lijst van namen die de lijst al kent:
 *
 * 1. `in_reply_to in [zichtbare namen]` — alles wat een antwoord is op iets in
 *    beeld (jouw verzonden reactie, maar ook een antwoord dat in een andere
 *    map beland is).
 * 2. `name in [ontbrekende ouders]` — de berichten waarnaar een zichtbare mail
 *    verwijst maar die zelf niet in de lijst staan (`missingParentNames`).
 *
 * Dat is dus **hooguit twee extra requests per lijst**, ongeacht hoeveel rijen
 * er staan — geen query per regel. Mislukt een tak (rechten, netwerk), dan
 * levert hij een lege lijst: een gesprek dat één lid mist is een kleiner
 * probleem dan een lijst die niet laadt.
 *
 * Getrashte berichten blijven eruit (`NOT_TRASHED`): een weggegooid antwoord
 * hoort niet als thread-lid terug te komen onder een mail in Postvak IN.
 */
export async function fetchThreadCompanions(
  messages: { name: string; inReplyTo?: string }[],
): Promise<ErpMailMessage[]> {
  const seeds = messages.slice(0, MAX_COMPANION_SEEDS);
  const names = seeds.map((m) => m.name).filter(Boolean);
  if (names.length === 0) return [];

  const known = new Set(names);
  const parents: string[] = [];
  for (const msg of seeds) {
    const parent = msg.inReplyTo;
    if (!parent || known.has(parent) || parents.includes(parent)) continue;
    parents.push(parent);
  }

  const query = (filters: unknown[][], limiet = MAX_COMPANION_SEEDS) =>
    fetchList<Record<string, unknown>>("Communication", {
      fields: SEARCH_FIELDS,
      filters: [["communication_type", "=", "Communication"], NOT_TRASHED, ...filters],
      order_by: "communication_date desc",
      limit_page_length: limiet,
    }).catch(() => [] as Record<string, unknown>[]);

  // 3. Recent verzonden post. Een eigen antwoord hoort bij het gesprek, maar
  //    valt buiten de twee queries hierboven zodra `in_reply_to` leeg is - en
  //    dat is het bij alles van vóór de reparatie van de doorstuurroute, en bij
  //    mail die buiten deze app verstuurd is. `groupThreads` legt het verband
  //    dan alsnog op onderwerp plus gedeelde deelnemers.
  //
  //    Begrensd op de laatste `MAX_SENT_COMPANIONS`: een gesprek van jaren
  //    geleden krijgt zijn verzonden leden hier niet uit, en dat is de prijs
  //    voor één extra query in plaats van één per zichtbare regel. Extra's
  //    kunnen nooit een eigen regel in de lijst maken (zie `groupThreads`),
  //    dus meesturen wat niet past kost hoogstens wat geheugen.
  const [replies, ancestors, sent] = await Promise.all([
    query([["in_reply_to", "in", names]]),
    parents.length > 0 ? query([["name", "in", parents]]) : Promise.resolve([]),
    query([["sent_or_received", "=", "Sent"]], MAX_SENT_COMPANIONS),
  ]);

  const out: ErpMailMessage[] = [];
  const seen = new Set(known);
  for (const row of [...replies, ...ancestors, ...sent]) {
    const name = toStr(row.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(mapMessage(row, folderForRow(row)));
  }
  return out;
}

/**
 * De handtekening van de ingelogde medewerker, als HTML.
 *
 * Twee bronnen, in deze volgorde:
 *
 * 1. **`User.email_signature`** van de eigen gebruiker. Dat is de persoonlijke
 *    handtekening — naam, functie, eigen nummer — en dus wat er onder een mail
 *    hoort te staan. `scripts/generate-signatures.mjs` vult dit veld voor
 *    iedere medewerker uniform. Frappe staat elke gebruiker zijn eigen
 *    User-doc toe te lezen, dus dit pad werkt zonder extra rechten.
 * 2. **`Email Account.signature`** van het standaard uitgaande account, als
 *    terugval voor gebruikers die (nog) geen eigen handtekening hebben.
 *
 * `Email Account` is geen breed leesbaar DocType: een gewone medewerker
 * krijgt daar een 403. Dat mag de compose-view niet breken — een mail zonder
 * handtekening is prima, een compose-scherm dat niet opent niet. Elke fout
 * (403, ontbrekend doctype, netwerk) levert daarom een lege string op, op
 * beide niveaus.
 *
 * Het resultaat wordt voor de duur van de sessie onthouden: de handtekening
 * verandert niet tussen twee compose-vensters door, en zonder cache zou elke
 * Webmail-mount opnieuw twee requests doen. `resetSignatureCache()` wist hem
 * (uitloggen, en het opruimpad in tests).
 */
let cachedSignature: string | null = null;

/** Vergeet de onthouden handtekening (uitloggen, en het opruimpad in tests). */
export function resetSignatureCache(): void {
  cachedSignature = null;
}

export async function getSignature(mailbox?: string): Promise<string> {
  // Een gedeelde postbus heeft een eigen handtekening; die hoort vóór de
  // persoonlijke te gaan, anders ondertekent info@ met iemands eigen naam.
  // Deze tak wordt niet gecachet: hij verschilt per gekozen postbus.
  const box = toStr(mailbox).trim();
  if (box) {
    try {
      const mine = await fetchList<{ signature?: string }>("Email Account", {
        fields: ["name", "signature"],
        filters: [["name", "=", box]],
        limit_page_length: 1,
      });
      const sig = toStr(mine[0]?.signature);
      if (sig.trim()) return sig;
    } catch {
      // Geen leesrecht op Email Account — val terug op het persoonlijke veld.
    }
  }

  if (cachedSignature !== null) return cachedSignature;

  const user = await resolveSessionUser();
  if (user) {
    try {
      const doc = await fetchDocument<{ email_signature?: string }>("User", user);
      const own = toStr(doc?.email_signature);
      if (own.trim()) {
        cachedSignature = own;
        return own;
      }
    } catch {
      // Geen leesrecht of netwerkfout — val terug op het Email Account.
    }
  }

  try {
    // Terugval: het standaard uitgaande account.
    const rows = await fetchList<{ signature?: string }>("Email Account", {
      fields: ["name", "signature"],
      filters: [["default_outgoing", "=", 1]],
      limit_page_length: 1,
    });
    cachedSignature = toStr(rows[0]?.signature);
    return cachedSignature;
  } catch {
    cachedSignature = "";
    return "";
  }
}

/**
 * Aflever-status per verzonden Communication, uit de `Email Queue`.
 *
 * ERPNext verstuurt asynchroon: `communication.email.make` maakt de
 * Communication meteen, maar de daadwerkelijke aflevering doet de scheduler
 * daarna. Deze lookup laat de UI het verschil tonen tussen "in de wachtrij",
 * "verzonden" en "mislukt".
 *
 * `Email Queue` is net als `Email Account` niet standaard leesbaar voor
 * iedereen; bij een 403 (of welke fout dan ook) komt er een leeg object
 * terug en toont de UI simpelweg geen statuschip. De koppeling loopt via het
 * `communication`-veld, met `reference_name` als terugval voor rijen die de
 * queue zonder Communication-link heeft aangemaakt.
 */
export async function getQueueStatusFor(
  communicationNames: string[]
): Promise<Record<string, string>> {
  const unique = [...new Set((communicationNames ?? []).filter(Boolean))];
  if (unique.length === 0) return {};
  try {
    const rows = await fetchList<{
      communication?: string;
      reference_name?: string;
      status?: string;
    }>("Email Queue", {
      fields: ["name", "communication", "reference_name", "status"],
      filters: [["communication", "in", unique]],
      order_by: "creation desc",
      limit_page_length: unique.length * 2,
    });
    const wanted = new Set(unique);
    const out: Record<string, string> = {};
    for (const row of rows) {
      const key = row?.communication || row?.reference_name || "";
      const status = toStr(row?.status);
      // Nieuwste eerst: de eerste rij per Communication is de actuele status.
      if (!key || !wanted.has(key) || !status || out[key]) continue;
      out[key] = status;
    }
    return out;
  } catch {
    return {};
  }
}

/** Koppel een mail aan een ERPNext-document (de projectchip in de UI). */
export async function linkToDocument(name: string, doctype: string, docname: string): Promise<void> {
  await zetStatus(name, { reference_doctype: doctype, reference_name: docname });
}

/**
 * Versturen via ERPNext' eigen `communication.email.make`: dat maakt de
 * Communication, hangt de bijlagen eraan en zet de mail in de Email Queue,
 * die door de ERPNext-scheduler via het geconfigureerde outgoing Email
 * Account wordt afgeleverd.
 *
 * Bijlagen moeten eerst als (privé) File bestaan; `make` accepteert alleen
 * File-docnames, geen binaire payload. Ze worden aan het referentiedocument
 * gehangen wanneer dat er is, zodat ze ook zonder de mail vindbaar blijven.
 *
 * `in_reply_to` kent `make` niet als argument (onbekende kwargs worden
 * genegeerd), dus de threading-link wordt na afloop op het nieuwe document
 * gezet. Dat is wat de client-side conversatieweergave volgt.
 */
export async function sendMail(input: {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  html: string;
  attachments?: File[];
  /**
   * Docnamen van `File`-records die al op de server staan — de bijlagen van
   * een doorgestuurd bericht. ERPNext hangt dat bestand aan het nieuwe
   * bericht; er wordt niets opnieuw geüpload.
   */
  bestaandeBijlagen?: string[];
  inReplyTo?: string;
  reference?: { doctype: string; name: string };
  /**
   * Adres waarvandaan verstuurd wordt. Frappe zoekt het bijbehorende Email
   * Account op en verstuurt via dat account; zonder waarde pakt het het
   * standaard uitgaande account. Zo kun je een mail die bij info@ binnenkwam
   * beantwoorden vanaf je eigen adres, of andersom.
   */
  sender?: string;
}): Promise<{ name: string }> {
  const refDoctype = input.reference?.doctype ?? "";
  const refName = input.reference?.name ?? "";

  // Eerst wat er al staat (doorgestuurde bijlagen), dan wat de gebruiker er
  // zelf bij deed. Dubbelen eruit: dezelfde docnaam twee keer meesturen zou
  // het bestand twee keer aanhangen.
  const fileNames: string[] = [...new Set(input.bestaandeBijlagen ?? [])];
  // Bestaan ze nog? Een bijlage van een al verstuurd concept is met dat
  // concept opgeruimd; zonder deze controle weigert ERPNext met een fout die
  // niemand kan lezen.
  if (fileNames.length > 0) {
    const gevonden = await fetchList<{ name: string }>("File", {
      fields: ["name"],
      filters: [["name", "in", fileNames]],
      limit_page_length: fileNames.length,
    });
    const weg = ontbrekendeBijlagen(fileNames, gevonden.map((f) => f.name));
    if (weg.length > 0) {
      throw new Error(`Een bijlage bestaat niet meer op de server (${weg.join(", ")}). `
        + "Haal hem weg uit het bericht en voeg het bestand opnieuw toe.");
    }
  }
  // Uploaden zonder koppeling: `make` hangt het bestand daarna zelf aan de
  // Communication. Eerst aan het gekoppelde document (project, offerte)
  // hangen gaf dubbele bestanden daar, en liep vast op de bijlagelimiet van
  // dat doctype: een Project mag er standaard maar vier hebben, waarna geen
  // enkele mail met bijlage over dat project meer de deur uit kon.
  for (const file of input.attachments ?? []) {
    const uploaded = await uploadFile(file, "", "", true);
    if (uploaded?.name && !fileNames.includes(uploaded.name)) fileNames.push(uploaded.name);
  }

  const result = (await callMethod("frappe.core.doctype.communication.email.make", {
    doctype: refDoctype,
    name: refName,
    // Nooit leeg: dan vult ERPNext het zelf aan met de eerste 60 tekens HTML.
    subject: onderwerpVoorVerzenden(input.subject, input.html),
    content: input.html,
    recipients: input.to,
    cc: input.cc || "",
    bcc: input.bcc || "",
    send_email: 1,
    communication_medium: "Email",
    sent_or_received: "Sent",
    attachments: fileNames,
    ...(input.sender ? { sender: input.sender } : {}),
  })) as { name?: string } | null;

  const name = toStr(result?.name);

  // `callMethod` raakt de 30s-responscache van erpnext.ts niet (alleen
  // create/update/deleteDocument doen dat), dus zonder deze regel blijft de
  // Verzonden-map tot 30 s de lijst van vóór het versturen tonen. Expliciet
  // hier, niet leunen op de in_reply_to-update hieronder: die loopt alleen
  // op het reply-pad en kan bovendien falen.
  invalidateCache("Communication");

  if (name && input.inReplyTo) {
    try {
      await updateDocument("Communication", name, { in_reply_to: input.inReplyTo });
    } catch {
      // De mail is verstuurd; alleen de threading-link ontbreekt dan. Dat
      // mag geen verzendfout worden richting de gebruiker.
    }
  }
  return { name };
}

/** Badge-teller: ongelezen ontvangen e-mail. */
export async function unseenCount(mailbox?: string): Promise<number> {
  return fetchCount("Communication", withMailbox(filtersForFolder(MAIL_FOLDER_UNREAD), mailbox));
}

/** Teller van de map "Afgehandeld" — het totaal, niet het ongelezen deel. */
export async function handledCount(mailbox?: string): Promise<number> {
  return fetchCount("Communication", withMailbox(filtersForFolder(MAIL_FOLDER_HANDLED), mailbox));
}

/**
 * Of ERPNext überhaupt mail binnenhaalt. Zolang geen Email Account
 * `enable_incoming=1` heeft, blijft Communication leeg en toont de UI een
 * instructiekaart in plaats van een lege lijst zonder uitleg.
 *
 * `Email Account` is in Frappe standaard geen breed leesbaar DocType — een
 * gewone medewerker (geen System Manager) krijgt op deze call een 403. Voor
 * hén is `false` NIET de veilige uitkomst: "kan niet vaststellen" is iets
 * anders dan "niet geconfigureerd", en de kaart zou anders permanent blijven
 * hangen terwijl mail prima werkt. Bij 403 geven we daarom `true` terug (de
 * kaart is toch vooral een beheerdershint). Een echte 404 (doctype ontbreekt
 * op deze instance) komt via `fetchList`'s missing-doctype-cache al als lege
 * array terug, dus die blijft via `rows.length > 0` netjes `false`. Alle
 * overige fouten (netwerk, 5xx) vallen terug op `false` — dezelfde
 * conservatieve keuze als voorheen.
 */
export async function hasEnabledEmailAccount(): Promise<boolean> {
  try {
    const rows = await fetchList<{ name: string }>("Email Account", {
      fields: ["name"],
      filters: [["enable_incoming", "=", 1]],
      limit_page_length: 1,
    });
    return rows.length > 0;
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return true;
    return false;
  }
}
