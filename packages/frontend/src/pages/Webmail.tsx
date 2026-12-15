import {
  useState, useEffect, useCallback, useId, useMemo, useRef, lazy, Suspense,
  type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import { useIsMobile } from "../lib/useIsMobile";
import { volgSleep } from "../lib/volg-sleep";
import {
  Mail, Trash2, Star, Archive, FolderOpen, RefreshCw, Settings, Eye, EyeOff,
  User, PenSquare, Reply, ReplyAll, Forward, ChevronLeft, ChevronRight, Printer,
  ChevronDown, X, Paperclip, FileText, FileImage, File, FolderInput, Plus,
  ExternalLink, Check, Search, Loader2, FolderKanban, ChevronsLeft,
  ChevronsRight, Users, Users2, AlertTriangle, Send, Inbox, Info, Tag,
  FolderPlus, Clock, CircleAlert, MailOpen, RotateCcw, AtSign,
  ReceiptText, UserPlus, Link2, CheckCheck, Undo2, Box, Plane, Type,
  FileSpreadsheet, PenLine, AlertCircle, Maximize2, Image as ImageIcon,
} from "lucide-react";
import { getActiveInstanceId, getActiveInstance } from "../lib/instances";
import { projectLabel } from "../lib/project-onderwerp";
import { SaveToNasDialog } from "../components/SaveToNasDialog";
import { isInlineAttachment } from "../lib/attachment-utils";
import {
  readMailFolderCache as readMailFolderCacheIdb,
  persistMailFolderCache as persistMailFolderCacheIdb,
  deleteMailFolderCache as deleteMailFolderCacheIdb,
  migrateLocalStorageMailCache,
  readMailBody,
  persistMailBody,
  evictBodiesOlderThan,
  countCachedBodies,
  readAttachment,
  persistAttachment,
  evictAttachmentsOlderThan,
  evictAttachmentsFetchedBefore,
  deleteMailBody,
  deleteFolderBodies,
} from "../lib/mail-cache-db";
import { prefillBodies, syncNewBodies, type PrefillProgress } from "../lib/mail-body-prefill";
import {
  getMailCacheWindowDays,
  MAIL_CACHE_DEFAULT_DAYS, MAIL_CACHE_ALL_DAYS,
} from "../lib/mailCacheSettings";
import { getEmailProjectLinks, setEmailProjectLink, hydrateEmailProjectLinks } from "../lib/email-project-links";
import { matchProjectFromFolder } from "../lib/project-folder-match";
import { matchProjectFromMail } from "../lib/project-mail-match";
import { resolveProjectFolder, type MailSide } from "../lib/project-folder-resolve";
import { buildFolderProfiles, scoreFoldersFromHistory, historyConfidence } from "../lib/folder-profile-match";
import { SortToProjectDialog, type SortRowProposal, type SortMove } from "../components/SortToProjectDialog";
import { isDesktopApp, makeExternalLinkOpener } from "../lib/desktop";
import { isPermissionError, firstPermissionError } from "../lib/permission-error";
import { loadSession } from "../lib/session";
import { hydrateSignatureOverrides } from "../lib/mailSignature";
import { setBadgeCount } from "../lib/badges";
import { useProjects } from "../lib/DataContext";
import { useTranslation } from "react-i18next";
import {
  type MailMessage,
  type SharedMailbox,
  folderMsgCache,
  getImapConfig,
  getImapConfigForShared,
  getSharedMailboxes,
  saveSharedMailboxes,
  buildQuery,
  ensureMailConfigPushed,
  invalidateMailConfigPush,
} from "../lib/webmail-prefetch";
import {
  formatSender, formatAddress, formatDate, getDateGroup,
  formatFullDate, textBodyToHtml, attachExternalLinkHandler,
  getInitials, getAvatarColor,
} from "../lib/mail-format";
import type {
  MailMessageFull, MailFolder, ForwardedAttachment, ComposeState, SendPayload,
} from "../lib/mail-types";
import { shouldCountForBadge } from "../lib/mail-badge";
import { isSentContext } from "../lib/sent-detect";
import { getFolderIcon, getFolderIconColor } from "../lib/folder-icons";
import {
  trackLocalMarkRead, applyRecentReadOverlay, applyRecentReadOverlayToFolders,
} from "../lib/mail-markread";
import {
  getHiddenFolders,
  getSentFolderOverride, getTrashFolderOverride,
  hydrateFolderPrefs,
} from "../lib/folder-prefs";
import {
  clearPrimaryImapConfig, loadAccountOrder, saveAccountOrder, orderVaultAccounts,
  saveImapConfig,
} from "../lib/imap-config";
import { readMailFolderCache, persistMailFolderCache } from "../lib/mail-folder-cache-ls";
import {
  EMAIL_CATEGORIES, getCategoryMap, setCategoryForMessage,
  getRepliedMessages, markAsReplied, isReplied,
} from "../lib/mail-categories";
import { isFeatureEnabled, type ServerFeature } from "../lib/capabilities";
import {
  listVirtualFolders, listMailboxMessagesPaged, getMessageBody, markRead,
  markUnread, sendMail, linkToDocument, hasEnabledEmailAccount, projectOfFolder,
  searchMessages, searchByAttachment, searchByConnections, voegZoekresultatenSamen, bulkMoveToTrash,
  bulkRestoreFromTrash, bulkDeleteForever, namenInPrullenbak, ongelezenInPrullenbak, prullenbakStand,
  type PrullenbakStand,
  bulkMarkRead, bulkMarkUnread, getConversation, listMailboxes, bulkMarkHandled,
  bulkMarkUnhandled, filterUnhandled, getQueueStatusFor,
  createCustomFolder, deleteCustomFolder, tagMessage, unseenCount,
  fetchThreadCompanions, MAIL_FOLDER_INBOX, MAIL_FOLDER_SENT,
  MAIL_FOLDER_UNREAD, MAIL_FOLDER_TRASH, type ErpMailMessage, type BerichtBijlage,
  type ErpMailFolder, type ErpMailbox, MAIL_FOLDER_HANDLED,
  type BulkOutcome, haalNieuwePostOp,
} from "../lib/mail-erpnext";
import type { ZoekRichting } from "../lib/mail-erpnext";
import {
  groupThreads, neighbourInOrder, reactieOpBericht, visibleThreadOrder, gesprekVan,
  type MailThread, type ReactieLid, type Reactiesoort,
} from "../lib/mail-threads";
import { buildPrintHtml, printDocument } from "../lib/mail-print";
import {
  deleteDraft, draftForMessage, draftKeyFor, draftMessageNames, draftsForThread,
  loadDrafts, newDraftKey, saveDraft, standaloneDrafts,
  type MailDraftMap, type StoredMailDraft,
} from "../lib/mail-drafts";
import {
  categoryOfDoctype, connectionFolderId, describeConnectionFolder, invalidateConnectionIndex,
  isConnectionFolder, loadConnectionIndex, peekConnectionIndex,
  type ConnectionIndex, type ConnectionObject, type MailConnection, yNextPadVoor } from "../lib/mail-connections";
import ConnectionNav from "../components/mail/ConnectionNav";
import ZoekConnectieKeuze from "../components/mail/ZoekConnectieKeuze";
import { opdrachtgeverAdres } from "../lib/project-opdrachtgever";
import MailId from "../components/mail/MailId";
import PrullenbakMenu from "../components/mail/PrullenbakMenu";
import PrullenbakHerstel from "../components/mail/PrullenbakHerstel";
import {
  conceptenVoorGesprek, haalServerConcepten, verwijderServerConcept, type ServerConcept,
} from "../lib/mail-concepten";
import { buurAfbeeldingen, voorbeeldSoort, type BijlageSoort } from "../lib/bijlage-soort";
import AfbeeldingVoorbeeld from "../components/mail/AfbeeldingVoorbeeld";
import ImageLightbox from "../components/ImageLightbox";
import { zetBelangrijk } from "../lib/mail-belangrijk";
import MailConnectionChips from "../components/mail/MailConnectionChips";
import {
  buildOutgoingHtml, buildReplyRecipients,
  isValidFolderLabel, prefixSubject,
} from "../lib/mail-erpnext-compose";
import { adresMetNaam, rondAdresAf } from "../lib/recipient-field";
import AdresKnoppen from "../components/mail/AdresKnoppen";
import { KOLOM_SLEUTEL, KOLOM_START, begrensKolom, opgeslagenKolom, type MailKolom , VOORBEELD_SLEUTEL, VOORBEELD_START, begrensVoorbeeld, opgeslagenVoorbeeld } from "../lib/mail-kolommen";
import KolomGreep from "../components/mail/KolomGreep";
/*
 * De IFC-viewer sleept three.js en een WebAssembly-module mee — samen groter
 * dan de rest van de mailpagina. Lazy, zodat dat pas over de lijn komt als er
 * werkelijk op een bouwmodel geklikt wordt.
 */
const IfcVoorbeeld = lazy(() => import("../components/mail/IfcVoorbeeld"));
const OfficeVoorbeeld = lazy(() => import("../components/mail/OfficeVoorbeeld"));
// De CAD-viewer laadt pas bij de eerste tekening die je openklikt.
const CadVoorbeeld = lazy(() => import("../components/mail/CadVoorbeeld"));
import { leesZoekopdracht } from "../lib/mail-zoekopdracht";
import AfwezigheidInstelling from "../components/mail/AfwezigheidInstelling";
import { haalAfwezigheid, isActief, vanMailserver, type AfwezigheidStand } from "../lib/mail-afwezigheid";
import { maakAfbeeldingenAbsoluut, plakBestandsnaam } from "../lib/mail-afbeeldingen";
import { uploadFile } from "../lib/erpnext";
import { ondertekeningVoor } from "../lib/mail-signature-erpnext";
import {
  buildComposeBodyWithQuote, buildQuoteBlock, hasQuote,
  shouldCollapseQuote, splitQuoteFromBody, splitsOndertekening, voegOndertekeningIn,
} from "../lib/mail-quote";
import { fetchAttachments, getFileUrl, getErpNextLinkUrl } from "../lib/erpnext";
import MobileMailboxDropdown from "../components/mail/MobileMailboxDropdown";
import AddSharedMailboxDialog from "../components/mail/AddSharedMailboxDialog";
import CreateFolderModal from "../components/mail/CreateFolderModal";
import FolderTree from "../components/mail/FolderTree";
import ImapSetup from "../components/mail/ImapSetup";
import ReadingPane from "../components/mail/ReadingPane";
import FloatingMailWindow from "../components/mail/FloatingMailWindow";
import ComposeWindow from "../components/mail/ComposeWindow";
import RichTextEditor from "../components/mail/RichTextEditor";
import { toEmailHtml, ensureHtmlBody, htmlToPlainText } from "../lib/mail-html";
import ErpAttachmentList from "../components/mail/ErpAttachmentList";
import { echteBijlagen, kiesDoorstuurBijlagen, voegBijlagenSamen, type Doorstuurbijlage } from "../lib/mail-doorsturen";
import { htmlNaarMarkdown, markdownNaarHtml } from "../lib/mail-markdown";
import {
  fetchMailOpmaak, opmaakStijl, STANDAARD_MAIL_OPMAAK, type MailOpmaak,
} from "../lib/mailOpmaak";
import UitnodigingAgenda from "../components/mail/UitnodigingAgenda";
import UitnodigingBalk from "../components/mail/UitnodigingBalk";
import { useUitnodiging } from "../lib/useUitnodiging";
import GesprekStapel from "../components/mail/GesprekStapel";
import LinkAnythingDialog from "../components/mail/LinkAnythingDialog";
import RecipientField from "../components/mail/RecipientField";
import { bumpFrequency, parseRecipientEmails } from "../lib/contact-suggestions";
import {
  MAIL_SHORTCUT_KEYS, isEditableTarget, resolveMailShortcut,
} from "../lib/mail-shortcuts";
import { focusTrapAction, focusableWithin } from "../lib/focus-trap";
import BookPurchaseInvoiceDialog from "../components/BookPurchaseInvoiceDialog";
import CreateLeadDialog from "../components/CreateLeadDialog";
import CreateQuotationDialog from "../components/CreateQuotationDialog";
import QuoteActionButton from "../components/QuoteActionButton";
import AddRelationDialog from "../components/AddRelationDialog";
import SenderRelationAction, { type RelationSlotTone } from "../components/SenderRelationAction";
import {
  lookupExistingCached, primeRelationLookup, type ExistingRelation, type RelationResult,
} from "../lib/erp-relation";
import { handmatigeFactuurGok, plainTextFromHtml, type SupplierHint } from "../lib/invoice-detect";
import type { BookingResult } from "../lib/purchase-invoice";
import type { GeboekteKandidaat } from "../lib/purchase-invoice-duplicates";
import { useGeboekteFacturen } from "../lib/useGeboekteFacturen";
import { GeboekteFactuurBalk, GeboekteFactuurLabel } from "../components/mail/GeboekteFactuur";
import {
  classifyMailIntent, classifySender,
  type MailIntent, type MailIntentContext,
} from "../lib/mail-intent";
import { fetchMailIntentContext } from "../lib/lead";
import { decideQuoteAction, type QuoteParty } from "../lib/mail-quote-actions";
import { fetchIntentBodies, pickIntentBodyCandidates } from "../lib/mail-intent-bodies";
import {
  dismissMailSuggestion, isMailSuggestionDismissed, readDismissedMailSuggestions,
} from "../lib/mail-suggestions";
import { suggestProject, type ProjectSuggestion } from "../lib/project-suggest";
import {
  fetchProjectHints, fetchSenderProjectHistory, forgetSenderProjectHistory,
} from "../lib/project-link";
import { linkConversationTo } from "../lib/communication-link";

/* ─── Types ─── */

/**
 * Achtergrond-warmup: fetch headers voor alle folders die nog niet
 * recent in cache zitten. Concurrency-cap 5, niet-blocking. TTL 1u.
 *
 * Reserved for future inspection use (entire-folder-list audits):
 * getCachedFolderPaths from "../lib/mail-cache-db". Not imported here
 * to keep tsc --noEmit clean (noUnusedLocals).
 */
async function warmupAllFolders(
  instanceId: string,
  acct: string,
  folderPaths: string[],
  fetchOne: (folder: string) => Promise<void>,
  onProgress?: (done: number, total: number) => void,
  isUserBusy?: () => boolean,
  isCancelled?: () => boolean,
): Promise<void> {
  const STALE_TTL_MS = 60 * 60 * 1000;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const now = Date.now();
  const queue: string[] = [];
  for (const f of folderPaths) {
    const cached = await readMailFolderCacheIdb(instanceId, acct, f);
    if (!cached || now - cached.ts > STALE_TTL_MS) {
      queue.push(f);
    }
  }
  const total = queue.length;
  let done = 0;
  // total=0 → niets te warmen (alles vers in IDB): meld direct "klaar" zodat
  // de UI-chip niet blijft hangen op een koude render.
  onProgress?.(0, total);
  // Gun de gebruiker de eerste seconden: bodies/folder-opens die hij meteen na
  // het openen doet, moeten niet achter een warmup-fetch wachten.
  await sleep(2500);
  // Lagere concurrency (2 i.p.v. 5): minder gelijktijdige IMAP-ops betekent dat
  // een interactieve klik nooit ver achter de warmup-rij staat. De seriële
  // server-queue verwerkt ze toch één voor één; 5 parallel vulde alleen de rij.
  const concurrency = 2;
  for (let i = 0; i < queue.length; i += concurrency) {
    // Account-switch / unmount → stop deze warmup. Voorkomt dat de warmup van
    // een vorig account blijft doorlopen naast die van het nieuwe account
    // (dubbele IMAP-belasting op een gelimiteerde host → "Command failed").
    if (isCancelled?.()) return;
    // Pauzeer zolang de gebruiker actief klikt — zo concurreert de warmup niet
    // met het openen van mails / wisselen van mappen. Max ~30s wachten zodat de
    // warmup uiteindelijk toch doorloopt als de gebruiker blijft lezen.
    let waited = 0;
    while (isUserBusy?.() && waited < 30_000) {
      await sleep(500);
      waited += 500;
    }
    const batch = queue.slice(i, i + concurrency);
    await Promise.all(
      batch.map((f) =>
        fetchOne(f)
          .catch(() => {
            // single-folder fail mag warmup niet stoppen
          })
          .finally(() => {
            done++;
            onProgress?.(done, total);
          }),
      ),
    );
    // Spacing tussen batches: spreidt de IMAP-commando's over tijd zodat een
    // grote mappenboom (100+ mappen) de per-account rate-limit van de
    // mailserver niet triggert. Een burst liet Stalwart de verbinding resetten
    // (`read ECONNRESET`) → mail viel volledig uit. ~750ms/batch (concurrency 2)
    // = ~2-3 IMAP-ops/s; rustig genoeg, en de warmup blijft binnen ~1-2 min.
    if (i + concurrency < queue.length) await sleep(750);
  }
}

/* ─── Caches (persist across re-renders for speed) ─── */
// folderMsgCache lives in lib/webmail-prefetch.ts so the prefetch can warm
// it without dragging Webmail.tsx into App.tsx's main bundle.
const fullMsgCache = new Map<string, MailMessageFull>(); // key: folder:uid

/* ─── Helpers ─── */
// getImapConfig and buildQuery also live in lib/webmail-prefetch.ts.

// prefetchInbox lives in lib/webmail-prefetch.ts (with B04 stale-while-revalidate cache).

/** Determine if an attachment is an inline image (signature/logo) that should be hidden */

// `isInlineAttachment` is verplaatst naar lib/attachment-utils.ts en wordt
// daar geimport. Geen lokale dupe meer — Webmail én MailView delen dezelfde
// detectie-logica via MessageAttachments + die helper.

/* ─── Mobile detection hook ─── */


const PAGE_SIZE = 50;

// Toast-severity herkennen over NL/EN/DE heen (bug #1): niet alleen op het NL
// "mislukt" matchen — anders krijgt een mislukte actie onder EN/DE de neutrale/
// succes-styling (groene check) i.p.v. rood met kruis.
// Woorden komen uit de daadwerkelijke toast-strings in nl/en/de.json — bij een
// nieuwe fail-toast met andere formulering: hier toevoegen (of ooit alsnog naar
// een expliciete {text, kind}-toast-state, zie handoff-doc bug #1).
const TOAST_ERROR_RE = /mislukt|failed|fehlgeschlagen|fehler|kon niet|could not|konnte nicht|\bfout\b|\berror\b/i;
const TOAST_LOADING_RE = /\bwordt\b|bezig|being sent|sending|loading|\bwird\b/i;

/* ─── IMAP-variant (Express-brug) ─── */

/**
 * De klassieke, IMAP-gebonden Webmail. Draait op de `/api/mail/*`-endpoints
 * van de Y-app Express-server en is daarom alleen bereikbaar zolang de
 * feature `webmail` aanstaat. In Y-next (geen eigen server) staat die uit en
 * rendert `<Webmail>` hieronder de Communication-variant.
 *
 * Bewust niet verwijderd: dit is de volledige IMAP-implementatie (map-CRUD,
 * gedeelde postvakken, drag-move, IndexedDB-bodycache, warmup) die de Y-app-
 * deploy nog gebruikt. Onbereikbaar in Y-next, ongewijzigd voor Y-app.
 */
function ImapWebmail() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const [mobilePane, setMobilePane] = useState<"folders" | "list" | "message" | "compose">("list");
  const [config, setConfig] = useState(getImapConfig);
  const [showSetup, setShowSetup] = useState(!config.host || !config.user || (!config.pass && config.authMode !== "oauth2"));

  // Vault-backed email accounts
  const [vaultAccounts, setVaultAccounts] = useState<Array<{id: string; email: string; label: string}>>([]);
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  // Sleepbare volgorde van de account-tabs (Chrome-stijl). Per instance bewaard.
  const [accountOrder, setAccountOrder] = useState<string[]>(() => loadAccountOrder(getActiveInstanceId()));
  const dragAccountId = useRef<string | null>(null);
  const [vaultLoading, setVaultLoading] = useState(true);

  // Re-read config when active instance changes (Chinese wall between instances)
  const currentInstanceId = getActiveInstanceId();
  const prevInstanceRef = useRef(currentInstanceId);
  useEffect(() => {
    if (prevInstanceRef.current !== currentInstanceId) {
      prevInstanceRef.current = currentInstanceId;
      const fresh = getImapConfig();
      setConfig(fresh);
      setShowSetup(!fresh.host || !fresh.user || (!fresh.pass && fresh.authMode !== "oauth2"));
      invalidateMailConfigPush();
    }
  }, [currentInstanceId]);

  // Fetch email accounts from vault
  useEffect(() => {
    const instanceId = getActiveInstanceId();
    if (instanceId === "default") { setVaultLoading(false); return; }
    fetch(`/api/instances/${instanceId}/mail-accounts`, { credentials: "same-origin" })
      .then(r => r.json())
      .then(data => {
        const accounts = data.accounts || [];
        // Fase 3: zit de huidige primary (localStorage) al als vault-account in
        // de server-DB? Dan de localStorage-primary opruimen — één bron (vault),
        // geen schaduw-primary in platte browseropslag. (Veilig: de vault dekt
        // 'm; O365-primaries zonder vault-tegenhanger blijven ongemoeid.)
        const cfg = getImapConfig();
        if (cfg.user && accounts.some((a: { email: string }) => a.email?.toLowerCase() === cfg.user.toLowerCase())) {
          clearPrimaryImapConfig(instanceId);
          setConfig(getImapConfig());
        }
        setVaultAccounts(accounts);
        if (accounts.length > 0) {
          // Open het eerste account in de door de gebruiker gesleepte
          // tab-volgorde (Chrome-stijl: meest linkse tab = standaard geopend).
          // Zonder opgeslagen volgorde valt orderVaultAccounts terug op de
          // server-volgorde, dus dit verandert niets tot je tabs sleept.
          const ordered = orderVaultAccounts(accounts, loadAccountOrder(instanceId));
          setActiveAccountId(ordered[0].id);
          setShowSetup(false); // Vault has accounts, skip ImapSetup
        }
      })
      .catch(() => {})
      .finally(() => setVaultLoading(false));
  }, []);

  // Push the IMAP creds to the server-side mail-session cache whenever
  // the config changes (including on mount). Every /api/mail/* call
  // below awaits ensureMailConfigPushed() before firing, so the push
  // finishes before the first request that needs it. Invalidate first
  // so a freshly-saved config doesn't hit the memoized previous push.
  useEffect(() => {
    invalidateMailConfigPush();
    ensureMailConfigPushed();
  }, [config.host, config.user, config.pass, config.accessToken, config.authMode]);

  // ─── Shared mailbox state ───
  const [sharedMailboxes, setSharedMailboxes] = useState<SharedMailbox[]>(() =>
    getSharedMailboxes(getActiveInstanceId())
  );
  const [activeAcct, setActiveAcct] = useState<string | null>(null); // null = primary
  const [showAddShared, setShowAddShared] = useState(false);

  // Push config for shared mailboxes when primary config or shared list changes
  useEffect(() => {
    for (const sm of sharedMailboxes) {
      ensureMailConfigPushed(sm.email);
    }
  }, [sharedMailboxes, config.accessToken, config.pass]);

  // Helper: get the effective config for the active account
  const activeSharedMailbox = activeAcct ? sharedMailboxes.find(m => m.email === activeAcct) : null;
  const activeVaultAccount = activeAccountId ? vaultAccounts.find(a => a.id === activeAccountId) : null;
  // Bij een vault-account: primary-config als basis, maar met het vault-adres
  // als user. Anders sluiten de `if (!activeConfig.user)`-guards in
  // loadMessages/loadFolders zodra de localStorage-primary is opgeruimd (Fase 3)
  // → dan zou het vault-account niet meer laden. (De creds komen sowieso
  // server-side uit de vault via ?account=; de user hier is voor de guards + de
  // email= query-param, die de server negeert als account= aanwezig is.)
  const activeConfig = activeAcct
    ? getImapConfigForShared(activeAcct, activeSharedMailbox?.effectiveUser)
    : (activeVaultAccount ? { ...config, user: activeVaultAccount.email } : config);

  /** True zodra er ≥1 vault-account (eigen IMAP-login) voor deze instance is. */
  const useVault = vaultAccounts.length > 0;
  // Vault-accounts in de door de gebruiker gesleepte volgorde (voor de tabs).
  const orderedVaultAccounts = orderVaultAccounts(vaultAccounts, accountOrder);
  /** Verplaats account `fromId` naar de positie van `toId` (tab-slepen). */
  const reorderAccounts = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const ids = orderedVaultAccounts.map(a => a.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setAccountOrder(ids);
    saveAccountOrder(getActiveInstanceId(), ids);
  };

  // Cache key prefix for per-account caches. Een vault-account (eigen login)
  // krijgt prefix `v:<id>`, een gedeeld postvak z'n email, primary = "".
  // activeAccountId en activeAcct zijn wederzijds exclusief (zie de switch-
  // functies), zodat elk account een eigen cache-namespace heeft — anders zou
  // account A de gecachte mail van account B tonen.
  const acctCachePrefix = activeAccountId ? `v:${activeAccountId}` : (activeAcct || "");

  // E-mailadres van het ACTIEVE account, voor o.a. de profiel-header in het
  // mappaneel: vault-account → z'n eigen email, gedeeld postvak → activeAcct,
  // anders de primary. (activeConfig.user valt voor een vault-account terug op
  // de primary, dus die kun je hier niet gebruiken.)
  const activeAccountEmail = activeVaultAccount?.email || activeAcct || activeConfig.user;

  /** Shorthand for buildQuery that auto-injects the active shared account.
   *  When vault accounts are active, also injects ?account=<id>. */
  const bq = useCallback((extra?: Record<string, string>) => {
    const vaultExtra = useVault && activeAccountId
      ? { ...extra, account: activeAccountId }
      : extra;
    // Voor shared mailboxen: stuur primary email mee zodat de server ERPNext
    // kan bevragen voor de primary creds en daarna user vervangt.
    return buildQuery(activeConfig, vaultExtra, activeAcct, activeAcct ? config.user : null);
  }, [activeConfig, activeAcct, useVault, activeAccountId, config.user]);
  // Stabiele referentie naar bq zodat de achtergrond-warmup-effect NIET opnieuw
  // hoeft te draaien telkens als bq een nieuwe identiteit krijgt (gebeurt bij elke
  // folder-badge update). Zonder dit herstartte de warmup constant en ramde hij
  // de falende systeemmappen telkens opnieuw.
  const bqRef = useRef(bq);
  bqRef.current = bq;
  // Guard: warm één keer per (account, aantal mappen) i.p.v. bij elke re-render.
  const warmedKeyRef = useRef<string>("");
  // Run-token: bij een account-wissel bumpt dit, zodat de warmup van het vorige
  // account zichzelf afbreekt (cancel-check in warmupAllFolders).
  const warmupRunRef = useRef(0);
  // True zodra de lijst-warmup klaar is. De body-pre-fill wacht hierop zodat
  // beide niet tegelijk de ene IMAP-verbinding verstoppen (anders blijft de
  // pre-fill achter de warmup-queue hangen → "lijkt gestopt").
  const warmupDoneRef = useRef(false);
  // Laatste interactieve actie (mail openen / map wisselen). De achtergrond-
  // warmup pauzeert zolang dit < ~4s geleden is, zodat hij niet om de IMAP-
  // verbinding concurreert terwijl de gebruiker door mails klikt.
  const lastUserActivityRef = useRef(0);

  const [folders, setFolders] = useState<MailFolder[]>([]);
  const [activeFolder, setActiveFolder] = useState("INBOX");
  // Synchroon-leesbare spiegel van activeFolder voor race-guards. Bij snel
  // klikken op meerdere folders zou een laat-aankomende fetch voor folder A
  // anders setMessages overschrijven nadat de user al naar folder B is.
  const activeFolderRef = useRef("INBOX");
  useEffect(() => { activeFolderRef.current = activeFolder; }, [activeFolder]);
  // Mirror van activeAcct voor race-guards in async cache-reads bij snel
  // wisselen van postvak (zie switchAccount).
  const activeAcctRef = useRef<string | null>(null);
  useEffect(() => { activeAcctRef.current = activeAcct; }, [activeAcct]);
  // Mirror van het actieve vault-account, voor race-guards bij snel switchen
  // (zelfde patroon als activeAcctRef).
  const activeAccountIdRef = useRef<string | null>(null);
  useEffect(() => { activeAccountIdRef.current = activeAccountId; }, [activeAccountId]);
  // Init synchroon uit de module-level in-memory cache (overleeft remount) zodat
  // terug-navigeren naar Mail de gecachte INBOX-lijst DIRECT bij de eerste render
  // toont i.p.v. eerst leeg te renderen en pas na de async IndexedDB-hydratie te
  // vullen (voelde als merkbare vertraging). Verse data laadt async bij en
  // overschrijft. Default-mount = primaire INBOX (geen acct-prefix).
  const [messages, setMessages] = useState<MailMessage[]>(() => {
    const mem = folderMsgCache.get("INBOX");
    return mem ? applyRecentReadOverlay(mem.messages, "INBOX") : [];
  });
  const [total, setTotal] = useState(() => folderMsgCache.get("INBOX")?.total ?? 0);
  const [currentPage, setCurrentPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  // Achtergrond-warmup voortgang voor de cache-chip in de header. null = niet
  // bezig / klaar; {done,total} terwijl mappen op de achtergrond gevuld worden.
  const [warmupProgress, setWarmupProgress] = useState<{ done: number; total: number } | null>(null);
  // Body-cache (inhoud) pre-fill voortgang + totaal lokaal gecachte mails.
  const [bodyCacheProgress, setBodyCacheProgress] = useState<PrefillProgress | null>(null);
  const [bodyCacheCount, setBodyCacheCount] = useState<number>(0);
  // True tijdens een lichte delta-sync (alleen nieuwe mail bijwerken) → eigen,
  // subtielere melding dan de volledige pre-fill.
  const [bodyCacheSyncing, setBodyCacheSyncing] = useState(false);
  // True als de pre-fill stopte omdat de browseropslag vol is → toon een
  // waarschuwing i.p.v. een misleidend "✓ gecached".
  const [bodyCacheQuotaFull, setBodyCacheQuotaFull] = useState(false);
  // Ingesteld cache-venster (dagen) voor de chip-tekst.
  const [cacheWindowDays, setCacheWindowDays] = useState<number>(() => {
    const id = getActiveInstanceId();
    return id && id !== "default" ? getMailCacheWindowDays(id, activeAccountEmail) : MAIL_CACHE_DEFAULT_DAYS;
  });
  // True zodra een mail/map-load > ~5s duurt → toont een "trage verbinding /
  // cache vult nog" waarschuwing zodat een lege/koude weergave niet als kapot voelt.
  const [slowLoading, setSlowLoading] = useState(false);
  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<MailMessageFull | null>(null);
  const [loadingMsg, setLoadingMsg] = useState(false);
  // Floating mail windows — mails geopend via dubbelklik die bovenop de UI
  // blijven staan zodat je in het lees-paneel door kunt bladeren.
  const [floatingMails, setFloatingMails] = useState<Array<{ id: string; msg: MailMessageFull; folder: string }>>([]);
  const [error, setError] = useState("");
  const [compose, setCompose] = useState<ComposeState | null>(null);
  // Bug #3: een inline-concept kan naar een eigen (zwevend, sleepbaar) venster
  // ge-popout worden — dan rendert ComposeWindow niet-inline naast het
  // leespaneel. Reset naar inline bij elke nieuwe concept-opening.
  const [composeFloating, setComposeFloating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [categories, setCategories] = useState<Record<string, string>>(getCategoryMap);
  const [emailContextMenu, setEmailContextMenu] = useState<{ x: number; y: number; uid: number } | null>(null);
  const [mailSearch, setMailSearch] = useState("");
  const [searchSubfolders, setSearchSubfolders] = useState(false);
  const [subfolderMessages, setSubfolderMessages] = useState<MailMessage[]>([]);
  const [loadingSubfolders, setLoadingSubfolders] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => {
    try {
      const key = `webmail_collapsed_${getActiveInstanceId()}_${activeFolder}`;
      const saved = localStorage.getItem(key);
      if (saved) return new Set(JSON.parse(saved));
    } catch { /* ignore parse errors */ }
    return new Set();
  });
  // B07: reload collapse state when folder changes
  useEffect(() => {
    try {
      const key = `webmail_collapsed_${getActiveInstanceId()}_${activeFolder}`;
      const saved = localStorage.getItem(key);
      setCollapsedGroups(saved ? new Set(JSON.parse(saved)) : new Set());
    } catch {
      setCollapsedGroups(new Set());
    }
  }, [activeFolder]);

  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [folderWidth, setFolderWidth] = useState(() => {
    const saved = localStorage.getItem("webmail_folder_width");
    return saved ? parseInt(saved) : 208;
  });
  const [folderCollapsed, setFolderCollapsed] = useState(() => {
    return localStorage.getItem("webmail_folder_collapsed") === "true";
  });
  const [listWidth, setListWidth] = useState(() => {
    const saved = localStorage.getItem("webmail_list_width");
    return saved ? parseInt(saved) : 320;
  });
  const folderResizing = useRef(false);
  const listResizing = useRef(false);
  const mailContainerRef = useRef<HTMLDivElement>(null);
  const preloaded = useRef(false);
  const [repliedMap, setRepliedMap] = useState<Record<string, { repliedAt: string; sentMessageId?: string }>>(getRepliedMessages);
  const [conversationMsgs, setConversationMsgs] = useState<MailMessageFull[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [createFolderParent, setCreateFolderParent] = useState<string | null>(null);
  const allProjects = useProjects();

  // Hydrate email-project links from server bij Webmail-mount.
  // Server is bron van waarheid (cross-device); localStorage = sync fallback.
  useEffect(() => {
    hydrateEmailProjectLinks();
    // Handmatige handtekening-overrides (Instellingen → Email accounts).
    hydrateSignatureOverrides();
    // Idem voor favorite + hidden mail-folders. Server is bron van waarheid;
    // localStorage = sync fallback. Na hydrate hebben we de server-versie
    // in localStorage — FolderTree initialiseert state vanuit localStorage
    // bij mount, dus dit werkt voor eerstvolgende re-mount of folder-toggle.
    hydrateFolderPrefs();
  }, []);

  // Migreer bestaande localStorage mail-cache naar IndexedDB (idempotent).
  // Eenmalig bij mount; latere persists schrijven via dual-write naar beide.
  useEffect(() => {
    const instanceId = getActiveInstanceId();
    if (!instanceId || instanceId === "default") return;
    (async () => {
      try {
        const { migrated } = await migrateLocalStorageMailCache(instanceId, activeAcct || "");
        if (migrated > 0) console.log(`[mail-cache] migrated ${migrated} folders from localStorage`);
      } catch {
        // ignore
      }
    })();
  }, [activeAcct]);

  // Achtergrond-warmup van alle folders nadat folder-list geladen is.
  // Concurrency 5, 1u TTL. Niet-blocking: folder-open ervaart geen vertraging.
  useEffect(() => {
    if (folders.length === 0) return;
    const instanceId = getActiveInstanceId();
    if (!instanceId || instanceId === "default") return;
    // Eén warmup-run per (account, aantal mappen). Re-renders door badge-updates
    // (folders krijgt nieuwe identiteit) triggeren het effect wel, maar de guard
    // maakt het dan een no-op i.p.v. een volledige her-warmup.
    const warmKey = `${acctCachePrefix}:${folders.length}`;
    if (warmedKeyRef.current === warmKey) return;
    warmedKeyRef.current = warmKey;
    const warmRun = ++warmupRunRef.current; // bumpt bij account-wissel → oude warmup cancelt
    const bq = bqRef.current;
    const folderPaths = folders.map((f) => f.path);
    warmupAllFolders(
      instanceId,
      acctCachePrefix,
      folderPaths,
      async (folder) => {
        // Hergebruik exact dezelfde fetch-vorm als loadMessages (regel 4090):
        //   /api/mail/messages?<bq>  met folder + pageSize (page 1 default)
        // bq() injecteert imap-config, vault account, shared-mailbox primary.
        // bg=1: de server enqueuet deze warmup-fetch op lagere IMAP-prioriteit
        // zodat een interactieve map-wissel of mail-open er altijd vóór gaat.
        const res = await fetch(
          `/api/mail/messages?${bq({ folder, pageSize: String(PAGE_SIZE), bg: "1" })}`,
        );
        if (!res.ok) return;
        const text = await res.text();
        if (!text) return;
        const data = JSON.parse(text);
        if (data?.error) return;
        const msgs = data?.data?.messages || [];
        const tot = data?.data?.total || msgs.length;
        await persistMailFolderCacheIdb(instanceId, acctCachePrefix, folder, msgs, tot);
      },
      (done, tot) => {
        // tot=0 (niets te warmen) of done===tot (klaar) → chip verbergen.
        setWarmupProgress(tot > 0 && done < tot ? { done, total: tot } : null);
      },
      () => Date.now() - lastUserActivityRef.current < 4000,
      () => warmupRunRef.current !== warmRun, // cancel als er inmiddels een ander account actief is
    ).catch(() => {
      // entire-warmup fail mag de UI niet raken
    }).finally(() => {
      setWarmupProgress(null);
      warmupDoneRef.current = true; // body-pre-fill mag nu starten
    });
    // bq bewust NIET in deps — via bqRef gelezen zodat badge-updates de warmup
    // niet herstarten. De warmedKeyRef-guard dekt herhaalde runs af.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders, activeAcct, activeAccountId]);

  // Trage-verbinding waarschuwing: als een map-/mail-load > 5s duurt, toon een
  // amber hint zodat een lege/koude weergave niet als "kapot" voelt. Reset zodra
  // er niets meer laadt.
  useEffect(() => {
    if (!loading && !loadingMsg) {
      setSlowLoading(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoading(true), 5000);
    return () => clearTimeout(timer);
  }, [loading, loadingMsg]);

  // ─── Body-cache pre-fill (component 3) + rollende eviction (component 4) ───
  // Vult op de achtergrond de lokale body-cache met de mailinhoud van de
  // laatste N dagen (instelbaar, per apparaat) voor alle echte mappen, en
  // verwijdert bodies ouder dan het venster. Activity-aware: pauzeert terwijl
  // de gebruiker klikt. Eén run per (instance, acct, mappen, venster).
  const bodyPrefilledKeyRef = useRef<string>("");
  // Spiegel van folders zodat de pre-fill de paden leest zonder dat een
  // folder-badge-update (nieuwe `folders`-identiteit) het effect herstart.
  // Eerder brak dat de pre-fill: de cleanup zette cancelled=true en de re-run
  // werd door de guard geblokkeerd → de pre-fill viel na een paar mappen stil.
  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  // Bump zodat de pre-fill herstart wanneer de cache-instelling wijzigt.
  const [cacheCfgVersion, setCacheCfgVersion] = useState(0);
  useEffect(() => {
    const h = () => {
      setCacheCfgVersion((v) => v + 1);
      const id = getActiveInstanceId();
      if (id && id !== "default") setCacheWindowDays(getMailCacheWindowDays(id, activeAccountEmail));
    };
    window.addEventListener("y-app:mail-cache-window-changed", h);
    return () => window.removeEventListener("y-app:mail-cache-window-changed", h);
  }, []);
  useEffect(() => {
    if (folders.length === 0) return;
    const instId = getActiveInstanceId();
    if (!instId || instId === "default") return;
    const acct = acctCachePrefix;
    const windowDays = getMailCacheWindowDays(instId, activeAccountEmail);
    // Deps op folders.LENGTH (stabiel bij badge-updates), niet de folders-array
    // zelf — anders herstart/cancelt elke badge-update de pre-fill.
    const runKey = `${instId}:${acct}:${folders.length}:${windowDays}:${cacheCfgVersion}`;
    if (bodyPrefilledKeyRef.current === runKey) return;
    bodyPrefilledKeyRef.current = runKey;

    let cancelled = false;
    const bq = bqRef.current;
    (async () => {
      // Rollende eviction: gooi bodies ouder dan het venster weg. Bijlages:
      // desktop cachet ze bewust duurzaam mee (venster, op maildatum); web
      // houdt ze lazy en ruimt ze 10 min na ophalen op (op fetch-ts) zodat de
      // browser-opslag klein blijft.
      if (windowDays > 0) {
        const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
        await evictBodiesOlderThan(instId, acct, cutoff);
        if (isDesktopApp()) {
          await evictAttachmentsOlderThan(instId, acct, cutoff);
        } else {
          await evictAttachmentsFetchedBefore(instId, acct, Date.now() - 10 * 60 * 1000);
        }
        // Vraag (eenmalig) persistente opslag aan zodat de browser de cache niet
        // onder schijfdruk wist — net als Outlooks OST die blijft staan.
        try { await navigator.storage?.persist?.(); } catch { /* ignore */ }
      }
      const initialCount = await countCachedBodies(instId, acct);
      if (!cancelled) setBodyCacheCount(initialCount);
      if (windowDays <= 0) { if (!cancelled) setBodyCacheProgress(null); return; } // cache uit
      // Niet opnieuw scannen/ophalen bij elke F5: sla de pre-fill over als de
      // cache recent (< 15 min) volledig is gevuld. De rollende eviction draaide
      // hierboven al. Zo blijft de cache na een reload gewoon staan i.p.v.
      // opnieuw te lijken downloaden. Na 15 min draait hij weer (nieuwe mail +
      // eviction). Key incl. windowDays zodat een instellingswijziging wél meteen
      // her-vult (cacheCfgVersion forceert dan toch een nieuwe run).
      // Key incl. mapaantal: verschijnt er een nieuwe map (bijv. nieuw project-
      // archief), dan verandert de key → de pre-fill draait weer i.p.v. tot 12u
      // over te slaan.
      const lastFillKey = `mail_cache_lastfill_${instId}_${acct}_${windowDays}_${folders.length}`;
      const PREFILL_REFRESH_MS = 12 * 60 * 60 * 1000; // 12u — vol opnieuw scannen is zelden nodig; nieuwe mail komt via delta-sync binnen
      if (Date.now() - (parseInt(localStorage.getItem(lastFillKey) || "0", 10)) < PREFILL_REFRESH_MS) {
        if (!cancelled) setBodyCacheProgress(null);
        return;
      }
      // Wacht tot de lijst-warmup klaar is (anders vechten beide om de ene IMAP-
      // verbinding en blijft de pre-fill achter de warmup-queue hangen). Max 3
      // min als vangnet zodat het sowieso start. Folder-lijsten leest de pre-fill
      // daarna instant uit IndexedDB die de warmup vulde.
      let waitedWarmup = 0;
      while (!warmupDoneRef.current && waitedWarmup < 180_000 && !cancelled) {
        await new Promise((r) => setTimeout(r, 1000));
        waitedWarmup += 1000;
      }
      if (cancelled) return;
      // Skip Trash/Junk/Drafts op specialUse (locale-onafhankelijk; de naam-
      // regex in de pre-fill blijft als fallback voor systeemmappen zonder
      // specialUse). Sent/projectmappen worden wél gecached.
      const SKIP_SPECIAL = new Set(["\\Trash", "\\Junk", "\\Drafts"]);
      if (!cancelled) setBodyCacheQuotaFull(false); // verse run → reset
      await prefillBodies({
        instanceId: instId,
        acct,
        folders: foldersRef.current.filter((f) => !SKIP_SPECIAL.has(f.specialUse || "")).map((f) => f.path),
        windowDays,
        // pageSize wordt door de pre-fill gekozen: 50 (warm-cache-hit, snel) als
        // basis, en alleen voor drukke mappen een diepere ophaal (tot 1000) voor
        // volledige 30-dagen-dekking.
        fetchListUrl: (folder, pageSize) => `/api/mail/messages?${bq({ folder, pageSize: String(pageSize), bg: "1" })}`,
        fetchBodiesUrl: (folder, uids) => `/api/mail/bodies?${bq({ folder, uids: uids.join(","), bg: "1" })}`,
        isUserBusy: () => Date.now() - lastUserActivityRef.current < 4000,
        onProgress: (p) => {
          if (cancelled) return;
          setBodyCacheProgress(p);
          // Teller vloeiend laten meelopen zodat je het zíet downloaden.
          if (p) setBodyCacheCount(initialCount + p.done);
        },
        onQuotaFull: () => { if (!cancelled) { setToast(t("webmail.cache_full_warning")); setBodyCacheQuotaFull(true); } },
        isCancelled: () => cancelled,
      });
      if (!cancelled) {
        localStorage.setItem(lastFillKey, String(Date.now())); // markeer "recent volledig gevuld"
        const finalCount = await countCachedBodies(instId, acct);
        setBodyCacheCount(finalCount);
        setBodyCacheProgress(null);
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders.length, activeAcct, activeAccountId, cacheCfgVersion]);

  // ─── Delta-sync: alleen WIJZIGINGEN bijhouden ───
  // Op het `mail-changed` push-event (nieuwe mail via IMAP IDLE) cachet dit
  // alleen de net-binnengekomen mail in INBOX + de actieve map — lichtgewicht,
  // met een eigen "bijwerken…"-melding. De volledige pre-fill draait daardoor
  // zelden (12u), de cache blijft toch vers.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    const run = async () => {
      if (running) return;
      const instId = getActiveInstanceId();
      if (!instId || instId === "default") return;
      const windowDays = getMailCacheWindowDays(instId, activeAccountEmail);
      if (windowDays <= 0) return;
      running = true;
      setBodyCacheSyncing(true);
      try {
        const bq = bqRef.current;
        const acct = acctCachePrefix;
        const targets = Array.from(new Set([activeFolderRef.current, "INBOX"]));
        const added = await syncNewBodies({
          instanceId: instId, acct, folders: targets, windowDays,
          fetchListUrl: (folder, pageSize) => `/api/mail/messages?${bq({ folder, pageSize: String(pageSize), bg: "1" })}`,
          fetchBodiesUrl: (folder, uids) => `/api/mail/bodies?${bq({ folder, uids: uids.join(","), bg: "1" })}`,
        });
        if (added > 0) setBodyCacheCount(await countCachedBodies(instId, acct));
      } catch { /* ignore */ }
      finally { running = false; setBodyCacheSyncing(false); }
    };
    const onChanged = () => { if (timer) clearTimeout(timer); timer = setTimeout(run, 2000); };
    window.addEventListener("y-app:mail-changed", onChanged);
    return () => { window.removeEventListener("y-app:mail-changed", onChanged); if (timer) clearTimeout(timer); };
  }, [activeAcct, activeAccountId]);

  // F05: Multi-select state
  const [selectedUids, setSelectedUids] = useState<Set<number>>(new Set());
  const lastClickedUid = useRef<number | null>(null);
  // §11: timer voor single-vs-double-click discriminatie op mail-rij.
  // Single click opent in preview-paneel, dubbelklik opent popout-tab.
  // Zonder timer rent openMessage altijd en zet loadingMsg=true → button
  // disabled → tweede klik registreert niet → onDoubleClick vuurt nooit.
  const mailClickTimer = useRef<number | null>(null);
  // Race-guard bij snel achter elkaar mails aanklikken: spiegelt de
  // laatst-aangeklikte uid. Een traag laad-resultaat (IDB of server) van een
  // eerdere klik mag de huidige selectie NIET overschrijven — anders zie je
  // ineens een mail die je allang niet meer wilde zien.
  const selectedUidRef = useRef<number | null>(null);
  const [showBulkMoveDropdown, setShowBulkMoveDropdown] = useState(false);
  const [bulkMoveSearch, setBulkMoveSearch] = useState("");
  const bulkMoveDropdownRef = useRef<HTMLDivElement>(null);
  // "Sorteer in projectmap": per-mail folder-voorstel + reviewscherm.
  const [showSortModal, setShowSortModal] = useState(false);
  const [sortProposals, setSortProposals] = useState<SortRowProposal[]>([]);

  // Hydrate de initial-active folder (default INBOX) uit de generieke
  // per-folder localStorage-cache. 5 min TTL — server-fetch komt direct
  // erna en overschrijft als nodig (stale-while-revalidate). Apply de
  // TTL-Set-overlay (alleen UIDs die in de laatste 60 s lokaal gemarkeerd
  // zijn worden geforceerd op seen=true om IMAP \Seen STORE-race te
  // overbruggen). Andere mails: vertrouw localStorage (= server-truth).
  useEffect(() => {
    (async () => {
      try {
        const cached = (await readMailFolderCacheIdb(getActiveInstanceId(), "", "INBOX"))
          || readMailFolderCache(getActiveInstanceId(), "", "INBOX"); // fallback localStorage
        if (cached && cached.ts && Date.now() - cached.ts < 5 * 60 * 1000) {
          setMessages(applyRecentReadOverlay(cached.messages, "INBOX"));
          setTotal(cached.total);
        }
      } catch { /* ignore */ }
    })();
  }, []); // run once on mount

  // B04: Hydrate folder list from localStorage cache
  useEffect(() => {
    try {
      const cached = localStorage.getItem(`webmail_folders_${getActiveInstanceId()}`);
      if (cached) {
        const data = JSON.parse(cached);
        if (data.ts && Date.now() - data.ts < 10 * 60 * 1000) { // 10 min TTL
          setFolders(data.folders);
        }
      }
    } catch { /* ignore */ }
  }, []);

  // §1: Persist folders to localStorage on EVERY state change. Eerder werd
  // alleen na een verse fetch opgeslagen, waardoor optimistische unseen-
  // decrements (uit openMessage / handleMarkRead / handleMarkUnread) niet
  // bewaard bleven na reload — badge sprong terug op de oude unseen-count.
  // De key MOET dezelfde zijn als gebruikt in loadFolders voor shared
  // mailboxen, anders gaat de save naar een ander bucket dan het laden.
  useEffect(() => {
    if (folders.length === 0) return;
    try {
      const cacheKey = acctCachePrefix
        ? `webmail_folders_${getActiveInstanceId()}_${acctCachePrefix}`
        : `webmail_folders_${getActiveInstanceId()}`;
      localStorage.setItem(cacheKey, JSON.stringify({ folders, ts: Date.now() }));
    } catch { /* quota — ignore */ }
  }, [folders, acctCachePrefix]);

  // Auto-hide toast after 4 seconds (longer for send feedback)
  useEffect(() => {
    if (toast) { const t = setTimeout(() => setToast(null), 4000); return () => clearTimeout(t); }
  }, [toast]);

  // Close email context menu on click
  useEffect(() => {
    if (!emailContextMenu) return;
    const close = () => setEmailContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [emailContextMenu]);

  // F05: Close bulk move dropdown on click OUTSIDE the dropdown itself.
  // Eerdere implementatie luisterde op window-click — die ving de toggle-
  // button-click óók op (bubbeling), waardoor de dropdown nooit opende
  // (open + sluit in dezelfde tick).
  useEffect(() => {
    if (!showBulkMoveDropdown) return;
    const close = (e: MouseEvent) => {
      if (bulkMoveDropdownRef.current && !bulkMoveDropdownRef.current.contains(e.target as Node)) {
        setShowBulkMoveDropdown(false);
        setBulkMoveSearch("");
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [showBulkMoveDropdown]);

  const isConfigured = config.host && config.user && (config.pass || config.authMode === "oauth2");

  // F07: Get subfolders of the current active folder
  const getSubfolderPaths = useCallback((): string[] => {
    // Use the delimiter from the active folder's data (or any folder that has one)
    const activeF = folders.find(f => f.path === activeFolder);
    const delimiter = activeF?.delimiter || folders.find(f => f.delimiter)?.delimiter || ".";
    const prefix = activeFolder + delimiter;
    return folders
      .filter(f => f.path !== activeFolder && f.path.startsWith(prefix))
      .map(f => f.path);
  }, [folders, activeFolder]);

  // F07: Load messages from subfolders when toggle is active
  // Filtering by mailSearch happens in the useMemo below, not here
  useEffect(() => {
    if (!searchSubfolders || !activeConfig.user) {
      setSubfolderMessages([]);
      return;
    }
    const subPaths = getSubfolderPaths();
    if (subPaths.length === 0) { setSubfolderMessages([]); return; }

    let cancelled = false;
    setLoadingSubfolders(true);

    (async () => {
      await ensureMailConfigPushed(activeAcct);
      const allMsgs: MailMessage[] = [];
      for (const folder of subPaths) {
        const cached = folderMsgCache.get(folder);
        if (cached) {
          allMsgs.push(...cached.messages.map(m => ({ ...m, _folder: folder })));
          continue;
        }
        try {
          const res = await fetch(`/api/mail/messages?${bq({ folder, pageSize: String(PAGE_SIZE) })}`);
          const text = await res.text();
          if (!text || cancelled) continue;
          const data = JSON.parse(text);
          if (data.data?.messages) {
            const msgs = data.data.messages as MailMessage[];
            folderMsgCache.set(folder, { messages: msgs, total: data.data.total || msgs.length, ts: Date.now() });
            allMsgs.push(...msgs.map(m => ({ ...m, _folder: folder })));
          }
        } catch { /* skip unreachable subfolders */ }
      }
      if (!cancelled) {
        setSubfolderMessages(allMsgs);
        setLoadingSubfolders(false);
      }
    })();

    return () => { cancelled = true; };
  }, [searchSubfolders, activeFolder, config, getSubfolderPaths]);

  // Filtered messages based on search + unread filter (+ subfolder results for F07)
  const filteredMessages = useMemo(() => {
    // De datumgroepering (getDateGroup) verwacht een aflopend gesorteerde lijst:
    // ze zet een groepskop zodra het label wisselt t.o.v. de vorige rij. Zit een
    // mail out-of-order (bv. na een move: de verplaatste mail krijgt een nieuwe,
    // hoogste UID maar een oude datum en komt zo bovenaan de UID-gesorteerde
    // server-respons; of bij subfolder-search die twee lijsten concat), dan
    // zouden dezelfde groepskoppen dubbel verschijnen. Sorteer daarom expliciet
    // op datum aflopend voordat we renderen.
    const byDateDesc = (a: MailMessage, b: MailMessage) =>
      new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
    let filtered = messages;
    if (showUnreadOnly) filtered = filtered.filter(m => !m.seen);
    if (!mailSearch.trim()) return filtered.slice().sort(byDateDesc);
    const q = mailSearch.toLowerCase();
    const matchFn = (msg: MailMessage) => {
      const sender = msg.from?.[0];
      const senderStr = sender ? `${sender.name} ${sender.address}`.toLowerCase() : "";
      const subject = (msg.subject || "").toLowerCase();
      const toStr = msg.to?.map(t => `${t.name} ${t.address}`).join(" ").toLowerCase() || "";
      return senderStr.includes(q) || subject.includes(q) || toStr.includes(q);
    };
    const results = filtered.filter(matchFn);
    if (searchSubfolders && subfolderMessages.length > 0) {
      const subResults = subfolderMessages.filter(matchFn);
      const merged = showUnreadOnly
        ? [...results, ...subResults.filter(m => !m.seen)]
        : [...results, ...subResults];
      return merged.sort(byDateDesc);
    }
    return results.sort(byDateDesc);
  }, [messages, mailSearch, showUnreadOnly, searchSubfolders, subfolderMessages]);

  // Unread count for current folder
  const unreadCount = useMemo(() => messages.filter(m => !m.seen).length, [messages]);

  // Folder + list pane resize handler
  const folderWidthRef = useRef(folderWidth);
  const listWidthRef = useRef(listWidth);
  folderWidthRef.current = folderWidth;
  listWidthRef.current = listWidth;

  useEffect(() => {
    const endResize = () => {
      if (folderResizing.current) {
        folderResizing.current = false;
        localStorage.setItem("webmail_folder_width", String(folderWidthRef.current));
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
      if (listResizing.current) {
        listResizing.current = false;
        localStorage.setItem("webmail_list_width", String(listWidthRef.current));
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      // If no resize is active, or the primary button has been released
      // (e.g. mouseup consumed by an HTML5 drag-and-drop elsewhere), bail.
      if (!folderResizing.current && !listResizing.current) return;
      if ((e.buttons & 1) === 0) { endResize(); return; }
      const containerLeft = mailContainerRef.current?.getBoundingClientRect().left ?? 0;
      if (folderResizing.current) {
        const newWidth = Math.max(140, Math.min(400, e.clientX - containerLeft));
        setFolderWidth(newWidth);
      }
      if (listResizing.current) {
        const currentFolderW = folderCollapsed ? 48 : folderWidthRef.current;
        const listLeft = containerLeft + currentFolderW;
        const newWidth = Math.max(200, Math.min(700, e.clientX - listLeft));
        setListWidth(newWidth);
      }
    };
    // HTML5 drag starting anywhere (mail drag to folder) aborts any splitter drag.
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", endResize);
    window.addEventListener("dragstart", endResize, true);
    window.addEventListener("blur", endResize);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", endResize);
      window.removeEventListener("dragstart", endResize, true);
      window.removeEventListener("blur", endResize);
    };
  }, [folderCollapsed]);

  const loadFolders = useCallback(async () => {
    if (!activeConfig.user) return;
    try {
      await ensureMailConfigPushed(activeAcct);
      const res = await fetch(`/api/mail/folders?${bq()}`);
      const text = await res.text();
      if (!text) return;
      const data = JSON.parse(text);
      if (data.data) {
        // Merge fresh server folders met de bestaande state. Enige uitzondering:
        // wanneer fresh.unseen=null (server kent count nog niet, A4-fix:
        // fetchFolders doet client.list() zonder statusQuery, counts komen
        // async via refreshFolderCountsAsync) bewaren we local zodat de UI
        // niet leeg gaat staan tussen de listfetch en de async status-update.
        //
        // Voor ALLE andere gevallen: vertrouw server. Eerder logica was
        // "local <= fresh → preserve local" voor optimistic mark-read race-
        // protection, maar die preserveerde ook wanneer fresh hoger was door
        // NIEUWE ongelezen mails (bv. IMAP IDLE arrival of mark-as-unread vanuit
        // andere client). Gevolg: badge bleef stuck op oud cijfer (4) terwijl
        // server al 7 zei. Optimistic decrement in openMessage werkt nog steeds
        // binnen dezelfde render — pas bij de volgende fresh-fetch wint server.
        setFolders((prev) => {
          let merged: MailFolder[];
          if (prev.length === 0) {
            merged = data.data;
          } else {
            const prevByPath = new Map(prev.map((f: MailFolder) => [f.path, f]));
            merged = data.data.map((fresh: MailFolder) => {
              if (fresh.unseen !== null && fresh.unseen !== undefined) return fresh;
              const local = prevByPath.get(fresh.path);
              return local ? { ...fresh, unseen: local.unseen ?? null } : fresh;
            });
          }
          // TTL-Set correctie: server-folder.unseen min recent lokaal-
          // gemarkeerde uids waarvan \Seen STORE nog niet door is. Zonder
          // dit zegt sidebar-badge 7 terwijl panel-header 5 toont (mismatch).
          return applyRecentReadOverlayToFolders(merged);
        });
        // Sidebar "Email" badge is derived from `folders` via the
        // useEffect below — no need to setBadgeCount here. That keeps
        // a single source of truth so optimistic decrements (open
        // message, mark read) stay in sync without scattered calls.
        // localStorage-persist gebeurt automatisch via de useEffect die
        // op `folders` state-changes hangt; daar wordt de merged state
        // opgeslagen i.p.v. de raw fresh-data (anders verlies je weer
        // de optimistic unseen-decrement).
      }
    } catch (err) { console.error("[Webmail] loadFolders error:", err); }
  }, [activeConfig, activeAcct, bq]);

  // Single source of truth for the sidebar Email badge: total unseen
  // restricted to INBOX-tree. Sent/Drafts/Trash/Junk/Archive are
  // excluded by SPECIAL-USE flag with name-based fallback for IMAP
  // servers that don't advertise SPECIAL-USE.
  useEffect(() => {
    const total = folders
      .filter(shouldCountForBadge)
      .reduce((sum, f) => sum + (f.unseen || 0), 0);
    setBadgeCount("webmail", total);
  }, [folders]);

  const loadMessages = useCallback(async (folder?: string, force = false, page = 1) => {
    if (!activeConfig.user) return;
    const f = folder || activeFolder;

    // Use cache if available and fresh (< 30s) — only for page 1
    const cacheKey = acctCachePrefix ? `${acctCachePrefix}:${f}` : f;
    if (!force && page === 1) {
      const cached = folderMsgCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < 30_000) {
        setMessages(cached.messages);
        setTotal(cached.total);
        return;
      }
    }

    if (page === 1) { setLoading(true); } else { setLoadingMore(true); }
    setError("");
    try {
      await ensureMailConfigPushed(activeAcct);
      const res = await fetch(`/api/mail/messages?${bq({ folder: f, pageSize: String(PAGE_SIZE), page: String(page) })}`);
      // Race-guard: als de user inmiddels naar een andere folder is geklikt,
      // gooi dit resultaat weg. Alleen relevant voor page-1 (load-more is
      // per definitie binnen dezelfde folder).
      if (page === 1 && f !== activeFolderRef.current) {
        setLoading(false);
        setLoadingMore(false);
        return;
      }
      const text = await res.text();
      if (!text) { setError(t("webmail.empty_server_response")); if (page === 1) setMessages([]); setLoading(false); setLoadingMore(false); return; }
      const data = JSON.parse(text);
      if (data.error) {
        setError(data.detail ? `${data.error}\n${data.detail}` : data.error); if (page === 1) setMessages([]);
      } else {
        const msgs = data.data?.messages || [];
        const tot = data.data?.total || 0;
        // TTL-Set-overlay: alleen UIDs die in de laatste 60 s lokaal als
        // gelezen gemarkeerd zijn → forceer seen=true. Vertrouw server voor
        // alle andere mails (externe mark-as-unread, oude reads, nieuwe
        // arrivals). localStorage krijgt RAW server-msgs zodat F5 of cross-
        // client mark-as-unread direct correct werken.
        let displayMsgs: MailMessage[] = msgs;
        if (page === 1) {
          displayMsgs = applyRecentReadOverlay(msgs, f);
          setMessages(displayMsgs);
        } else {
          setMessages(prev => [...prev, ...msgs]);
        }
        setTotal(tot);
        const allMsgs = page === 1 ? displayMsgs : [...(folderMsgCache.get(cacheKey)?.messages || []), ...msgs];
        folderMsgCache.set(cacheKey, { messages: allMsgs, total: tot, ts: Date.now() });
        if (page === 1) {
          persistMailFolderCacheIdb(getActiveInstanceId(), acctCachePrefix, f, msgs, tot);
          persistMailFolderCache(getActiveInstanceId(), acctCachePrefix, f, msgs, tot); // dual-write voor rollback
        }
      }
    } catch (err) { setError((err as Error).message); }
    finally { setLoading(false); setLoadingMore(false); }
  }, [activeConfig, activeAcct, activeFolder, acctCachePrefix, bq]);

  // Auto-load config from ERPNext, then preload mail
  // Background send handler — compose window closes immediately
  const handleBackgroundSend = useCallback(async (payload: SendPayload) => {
    // Extract and remove reply tracking fields (not sent to server)
    const replyToUid = payload._replyToUid;
    const replyToFolder = payload._replyToFolder;
    // `account` (vault-id) zit niet via bq() in de body — send gebruikt geen
    // querystring. Expliciet meesturen zodat de server met dít account z'n
    // eigen creds verstuurt (juiste From + SMTP-auth).
    const serverPayload = {
      ...payload,
      acct: activeAcct || undefined,
      account: useVault && activeAccountId ? activeAccountId : undefined,
      // Expliciete Verzonden-map (leeg → server doet auto-detectie).
      sentFolder: getSentFolderOverride(activeAccountEmail) || undefined,
    };
    delete serverPayload._replyToUid;
    delete serverPayload._replyToFolder;

    setToast(t("webmail.message_sending"));
    try {
      await ensureMailConfigPushed(activeAcct);
      const res = await fetch("/api/mail/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(serverPayload),
      });
      const text = await res.text();
      let sentMessageId: string | undefined;
      let sentSaved: boolean | null | undefined;
      if (text) {
        let data: { ok?: boolean; error?: string; messageId?: string; sentSaved?: boolean | null; sentFolder?: string };
        try { data = JSON.parse(text); } catch { throw new Error(`Server error (${res.status})`); }
        if (data.error) throw new Error(data.error);
        sentMessageId = data.messageId;
        sentSaved = data.sentSaved;
      } else if (!res.ok) {
        throw new Error(`Server returned ${res.status}`);
      }

      // Track reply in localStorage
      if (replyToUid && replyToFolder) {
        markAsReplied(replyToFolder, replyToUid, sentMessageId);
        setRepliedMap(getRepliedMessages());
      }

      // Verzonden, maar de IMAP-kopie naar de Verzonden-map faalde of geen map
      // gevonden → niet stil houden zodat de gebruiker het weet (en evt. de
      // Verzonden-map kan instellen via het mappen-contextmenu).
      setToast(sentSaved === false
        ? t("webmail.sent_not_saved", { defaultValue: "Verzonden, maar niet in de Verzonden-map opgeslagen" })
        : t("webmail.message_sent"));
      loadMessages(undefined, true);
    } catch (err) {
      setToast(t("webmail.send_failed", { message: (err as Error).message }));
    }
  }, [loadMessages]);

  // Server handles token refresh — frontend just sends instance + email
  const autoLoaded = useRef(false);
  useEffect(() => {
    if (autoLoaded.current) return;
    autoLoaded.current = true;

    const instanceId = getActiveInstanceId();

    (async () => {
      let finalConfig = config;

      if (!isConfigured) {
        // Not configured — try auto-config with employee email
        const defaultEmployee = localStorage.getItem(`pref_${instanceId}_employee`) || "";
        let email = "";
        try {
          const empResp = await fetch(`/api/resource/Employee?fields=${encodeURIComponent(JSON.stringify(["name","company_email","user_id"]))}&limit_page_length=50`, { credentials: "same-origin" });
          const empData = await empResp.json();
          const employees = empData?.data || [];
          if (defaultEmployee) {
            const emp = employees.find((e: any) => e.name === defaultEmployee);
            email = emp?.company_email || emp?.user_id || "";
          }
          if (!email && employees.length > 0) {
            const withEmail = employees.find((e: any) => e.company_email);
            email = withEmail?.company_email || employees[0]?.user_id || "";
          }
        } catch { /* ignore */ }

        if (email) {
          try {
            const res = await fetch(`/api/mail/auto-config?email=${encodeURIComponent(email)}`, { credentials: "same-origin" });
            if (res.ok) {
              const { data } = await res.json();
              if (data?.host) {
                finalConfig = {
                  host: data.host, port: String(data.port || 993), user: data.user || email,
                  pass: data.pass || "", secure: data.secure !== false,
                  authMode: data.authMode || "password",
                  accessToken: data.accessToken, refreshToken: data.refreshToken,
                  clientId: data.clientId, clientSecret: data.clientSecret, tokenUri: data.tokenUri,
                  smtpHost: data.smtpHost, smtpPort: String(data.smtpPort || 587), smtpSecure: data.smtpSecure || false,
                };
                saveImapConfig(finalConfig);
                if (data.signature) localStorage.setItem(`pref_${instanceId}_email_signature`, data.signature);
                setConfig(finalConfig);
                setShowSetup(false);
              }
            }
          } catch { /* ignore */ }
        }
      }

      // Preload mail — server resolves credentials from instance + email
      const ready = finalConfig.host && finalConfig.user;
      if (!ready || preloaded.current) return;
      preloaded.current = true;

      // finalConfig was just saved to localStorage; make sure the server
      // session cache sees the fresh values before the parallel fetches.
      invalidateMailConfigPush();
      await ensureMailConfigPushed(activeAcct);

      const q = buildQuery(finalConfig);

      // Load folders + messages in parallel for speed
      setLoading(true);
      const [foldersPromise, messagesPromise] = [
        fetch(`/api/mail/folders?${q}`).then(r => r.text()).then(t => t ? JSON.parse(t) : null).catch(() => null),
        fetch(`/api/mail/messages?${q}&folder=INBOX&pageSize=${PAGE_SIZE}`).then(r => r.text()).then(t => t ? JSON.parse(t) : null).catch(() => null),
      ];

      const [fData, mData] = await Promise.all([foldersPromise, messagesPromise]);

      // Als er inmiddels een vault-account actief is geworden (de vault-fetch
      // resolvet async en zet activeAccountId), NIET deze primary-preload tonen.
      // De reload-useEffect laadt dan het juiste vault-account; zonder deze guard
      // kan een trage primary-fetch het vault-resultaat overschrijven.
      if (activeAccountIdRef.current) { setLoading(false); return; }

      if (fData?.data) {
        // Trust server voor unseen-counts. Enige uitzondering: fresh.unseen=null
        // (A4-fix: fetchFolders doet eerst client.list() zonder statusQuery,
        // counts komen async via refreshFolderCountsAsync). In dat geval
        // behouden we local zodat de UI niet kort leeg gaat tot de status-
        // update binnenkomt. Optimistic mark-read decrement blijft binnen
        // dezelfde render werken; pas bij volgende fresh fetch wint server.
        setFolders((prev) => {
          let merged: MailFolder[];
          if (prev.length === 0) {
            merged = fData.data;
          } else {
            const prevByPath = new Map(prev.map((f: MailFolder) => [f.path, f]));
            merged = fData.data.map((fresh: MailFolder) => {
              if (fresh.unseen !== null && fresh.unseen !== undefined) return fresh;
              const local = prevByPath.get(fresh.path);
              return local ? { ...fresh, unseen: local.unseen ?? null } : fresh;
            });
          }
          return applyRecentReadOverlayToFolders(merged);
        });
      }
      if (mData?.error) {
        setError(mData.detail ? `${mData.error}\n${mData.detail}` : mData.error);
      } else if (mData?.data) {
        const msgs = mData.data.messages || [];
        const tot = mData.data.total || 0;
        // Apply TTL-Set-overlay zodat in laatste 60 s lokaal gemarkeerde
        // uids seen=true blijven (anti-race tegen \Seen STORE-propagatie).
        const displayMsgs = applyRecentReadOverlay(msgs, "INBOX");
        setMessages(displayMsgs);
        setTotal(tot);
        folderMsgCache.set("INBOX", { messages: displayMsgs, total: tot, ts: Date.now() });
        persistMailFolderCacheIdb(instanceId, "", "INBOX", msgs, tot);
        persistMailFolderCache(instanceId, "", "INBOX", msgs, tot); // dual-write voor rollback
      }
      setLoading(false);
    })();
  }, []);

  // Reload folders + messages when the active account changes — zowel een
  // gedeeld postvak (activeAcct) als een vault-account (activeAccountId).
  const prevAcct = useRef(activeAcct);
  const prevAccountId = useRef(activeAccountId);
  useEffect(() => {
    if (prevAcct.current === activeAcct && prevAccountId.current === activeAccountId) return;
    prevAcct.current = activeAcct;
    prevAccountId.current = activeAccountId;
    loadFolders();
    loadMessages("INBOX", true);
  }, [activeAcct, activeAccountId, loadFolders, loadMessages]);

  // Auto-refresh bij IMAP IDLE push-event. Zonder dit zou de mail-lijst pas
  // bij F5 of folder-switch nieuwe mails tonen, terwijl folder.unseen-badge
  // wel direct stijgt via /unseen-summary. Resultaat: badge=4 maar lijst=1
  // ongelezen, verwarrend. Refresh huidige folder + folders-counts.
  useEffect(() => {
    const onMailChanged = () => {
      loadFolders();
      loadMessages(activeFolder, true);
    };
    window.addEventListener("y-app:mail-changed", onMailChanged);
    return () => window.removeEventListener("y-app:mail-changed", onMailChanged);
  }, [activeFolder, loadFolders, loadMessages]);

  // Keep-alive re-activation: Webmail stays mounted while the user is on other
  // pages (see KeepAliveWebmail in App.tsx). When they return to Mail this
  // event fires so the saved view is verified against the server. Silent —
  // loadMessages(...,true) refetches in place without blanking the list
  // (the loading skeleton only shows when messages.length === 0).
  useEffect(() => {
    const onActivated = () => {
      loadFolders();
      loadMessages(activeFolder, true);
    };
    window.addEventListener("y-app:webmail-activated", onActivated);
    return () => window.removeEventListener("y-app:webmail-activated", onActivated);
  }, [activeFolder, loadFolders, loadMessages]);

  // Desktop popout-fout: op de desktop dispatcht popoutMail een CustomEvent
  // (y-app:open-popout) naar de Tauri-laag, die een echt nieuw venster maakt.
  // Faalt dat (ontbrekende capability, geblokkeerde webview, …), dan meldt de
  // desktop-laag het via y-app:popout-error terug — zonder dit zou het venster
  // 100% stil falen. Web gebruikt window.open en raakt dit pad nooit.
  useEffect(() => {
    const onPopoutError = (e: Event) => {
      const msg = (e as CustomEvent).detail?.message as string | undefined;
      setToast(t("webmail.popout_failed", { error: msg || "?" }));
    };
    window.addEventListener("y-app:popout-error", onPopoutError);
    return () => window.removeEventListener("y-app:popout-error", onPopoutError);
  }, [t]);

  // Deep-link: /webmail?msg=<uid>&folder=<path>&acct=<email>
  // Set by the double-click handler in the message list to open a mail in
  // a real new browser tab. We run the switch ONCE on mount; the message
  // is opened from cache if available, otherwise after the folder loads.
  const deeplinkHandled = useRef(false);
  useEffect(() => {
    if (deeplinkHandled.current) return;
    const url = new URL(window.location.href);
    const uidParam = url.searchParams.get("msg");
    const folderParam = url.searchParams.get("folder");
    const acctParam = url.searchParams.get("acct");
    if (!uidParam) return;
    deeplinkHandled.current = true;

    const uid = parseInt(uidParam, 10);
    if (Number.isNaN(uid)) return;

    // Switch shared mailbox first if needed
    if (acctParam && acctParam !== activeAcct) {
      setActiveAcct(acctParam);
    }
    // Switch folder if needed
    if (folderParam && folderParam !== activeFolder) {
      setActiveFolder(folderParam);
    }

    // Try to open from the in-memory cache; if the folder hasn't loaded
    // yet, retry briefly. After ~3s give up silently — the user can still
    // click the message manually.
    let attempts = 0;
    const tryOpen = () => {
      attempts++;
      const targetFolder = folderParam || activeFolder;
      // bug #5: cache-key moet account-bewust zijn (zoals loadMessages), anders
      // mist de lookup voor gedeelde/vault-mailboxen. (Dit ?msg=-pad wordt nu
      // niet meer geproduceerd — dubbelklik opent /mail/view — maar klopt zo
      // wél mocht het herleven.)
      const targetKey = acctCachePrefix ? `${acctCachePrefix}:${targetFolder}` : targetFolder;
      const cached = folderMsgCache.get(targetKey);
      const found = cached?.messages.find((m) => m.uid === uid);
      if (found) {
        openMessage(found);
        return;
      }
      if (attempts < 15) setTimeout(tryOpen, 200);
    };
    setTimeout(tryOpen, 200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The floating-mail subsystem (FloatingMailWindow component + floatingMails
  // state) is no longer reachable: message-list double-click now opens a
  // real new browser tab via window.open() per the user's request ("echt
  // los, geen hover in het scherm"). The window-component definition stays
  // until a future cleanup removes the FloatingMailWindow JSX too.
  function closeFloatingMail(id: string) {
    setFloatingMails(prev => prev.filter(f => f.id !== id));
  }

  // Genamespacede in-memory body-cache-key (per instance+acct, anders kan een
  // gelijke folder+uid in een andere mailbox de verkeerde body serveren).
  const fmKey = useCallback(
    (folder: string, uid: number) => `${getActiveInstanceId() || "default"}::${acctCachePrefix}::${folder}:${uid}`,
    [acctCachePrefix],
  );

  // Mark-read coalescer (#13): bodies uit de cache markeren we los read op de
  // server. Bij snel triëren van veel net-gesyncte ongelezen mail zou dat een
  // burst losse POSTs geven; we verzamelen ze 400ms en sturen ze dan serieel.
  const markReadQueueRef = useRef<Array<{ folder: string; uid: number }>>([]);
  const markReadTimerRef = useRef<number | null>(null);
  const flushMarkRead = useCallback(async () => {
    const q = markReadQueueRef.current;
    markReadQueueRef.current = [];
    for (const { folder, uid } of q) {
      try {
        await ensureMailConfigPushed(activeAcct);
        await fetch(`/api/mail/mark-read?${bq({ folder, uid: String(uid) })}`, { method: "POST" });
      } catch { /* best-effort */ }
    }
  }, [activeAcct, bq]);
  const markReadCoalesced = useCallback((folder: string, uid: number) => {
    markReadQueueRef.current.push({ folder, uid });
    if (markReadTimerRef.current) window.clearTimeout(markReadTimerRef.current);
    markReadTimerRef.current = window.setTimeout(() => { markReadTimerRef.current = null; flushMarkRead(); }, 400);
  }, [flushMarkRead]);

  async function openMessage(msg: MailMessage) {
    lastUserActivityRef.current = Date.now(); // pauzeer warmup tijdens actief klikken
    if (isMobile) setMobilePane("message");
    // F07: Use msg._folder for subfolder search results, otherwise activeFolder
    const msgFolder = msg._folder || activeFolder;
    setSelectedUid(msg.uid);
    selectedUidRef.current = msg.uid; // race-guard baseline (zie selectedUidRef)
    setConversationMsgs([]); // Clear previous conversation

    // Server's get-message auto-sets \Seen (mirrored in desktop
    // op_get_message). Decrement the in-memory folder count so the
    // sidebar badge reflects the new state immediately — the badge
    // useEffect below derives the total from `folders` so we don't
    // need to touch setBadgeCount here.
    if (!msg.seen) {
      setFolders(prev =>
        prev.map(f =>
          f.path === msgFolder && f.unseen ? { ...f, unseen: Math.max(0, (f.unseen || 0) - 1) } : f,
        ),
      );
    }

    const instId = getActiveInstanceId();
    const cacheKey = fmKey(msgFolder, msg.uid);
    // Staleness-guard: een gecachte body hoort alleen geserveerd te worden als
    // 'ie nog bij DEZE lijst-rij hoort. IMAP-UIDs worden hergebruikt na
    // expunge/move → onderwerp+datum vergelijken vangt het geval dat dezelfde
    // (folder,uid) inmiddels een ánder bericht is. Mismatch → niet serveren,
    // verse server-fetch.
    const matchesRow = (b: MailMessageFull) =>
      (b.subject || "") === (msg.subject || "") && (b.date || "") === (msg.date || "");

    // 1) In-memory cache (deze sessie).
    const cached = fullMsgCache.get(cacheKey);
    if (cached && matchesRow(cached)) {
      setSelectedMsg(cached);
      setMessages(prev => prev.map(m => m.uid === msg.uid ? { ...m, seen: true } : m));
      applyOptimisticReadFlag(msg.uid, true, msgFolder);
      if (!msg.seen) markReadCoalesced(msgFolder, msg.uid);
      loadConversation(cached, msgFolder);
      return;
    }

    // 2) Lokale body-cache (IndexedDB): instant + offline. Bodies komen via PEEK
    // binnen (server kent \Seen nog niet) → bij een ongelezen mail markeren we
    // 'm hier alsnog read (fire-and-forget).
    if (instId && instId !== "default") {
      const idb = await readMailBody<MailMessageFull>(instId, acctCachePrefix, msgFolder, msg.uid);
      // Race-guard: gebruiker klikte intussen een andere mail aan → verwerp.
      if (selectedUidRef.current !== msg.uid) return;
      if (idb?.body && matchesRow(idb.body)) {
        setSelectedMsg(idb.body);
        fullMsgCache.set(cacheKey, idb.body);
        setMessages(prev => prev.map(m => m.uid === msg.uid ? { ...m, seen: true } : m));
        applyOptimisticReadFlag(msg.uid, true, msgFolder);
        if (!msg.seen) {
          markReadCoalesced(msgFolder, msg.uid);
        }
        loadConversation(idb.body, msgFolder);
        return;
      }
      // Stale (UID hergebruikt) of niet aanwezig → ruim een stale entry op en
      // val door naar de server.
      if (idb?.body) deleteMailBody(instId, acctCachePrefix, msgFolder, msg.uid).catch(() => {});
    }

    setLoadingMsg(true);
    try {
      await ensureMailConfigPushed(activeAcct);
      const res = await fetch(`/api/mail/message?${bq({ folder: msgFolder, uid: String(msg.uid) })}`);
      const data = await res.json();
      // Race-guard: laat-binnenkomend resultaat van een eerdere klik niet de
      // huidige selectie overschrijven. (We cachen 'm wel nog, zie onder.)
      const stillSelected = selectedUidRef.current === msg.uid;
      if (data.data) {
        // Cachen gebeurt ALTIJD (we hebben de body al) — ook als de gebruiker
        // intussen verder klikte; dat maakt de volgende keer openen instant.
        fullMsgCache.set(cacheKey, data.data);
        if (instId && instId !== "default") {
          const mailDate = data.data.date ? new Date(data.data.date).getTime() : Date.now();
          persistMailBody(instId, acctCachePrefix, msgFolder, msg.uid, data.data, mailDate || Date.now())
            .then((r) => { if (r.quotaExceeded) setToast(t("webmail.cache_full_warning")); })
            .catch(() => { /* ignore */ });
        }
        // Weergeven ALLEEN als dit nog de geselecteerde mail is (race-guard):
        // anders zie je een mail die je allang niet meer wilde zien.
        if (stillSelected) {
          setSelectedMsg(data.data);
          setMessages(prev => prev.map(m => m.uid === msg.uid ? { ...m, seen: true } : m));
          applyOptimisticReadFlag(msg.uid, true, msgFolder);
          loadConversation(data.data, msgFolder);
        }
      }
    } catch { /* ignore */ }
    finally { setLoadingMsg(false); }
  }

  async function loadConversation(msg: MailMessageFull, msgFolder: string) {
    // Only load conversation if the message has threading info or looks like part of a thread
    const hasRePrefix = /^(Re|Fwd|FW|AW|Antw|Doorgestuurd):\s*/i.test(msg.subject);
    // bug #4: gebruik de map waaruit de mail geopend is (msg._folder bij een
    // submap-zoekresultaat), niet de actieve map — anders faalt de thread-lookup.
    const hasThreading = msg.messageId || msg.inReplyTo || msg.references || hasRePrefix || isReplied(msgFolder, msg.uid);
    if (!hasThreading) return;

    setLoadingConversation(true);
    try {
      await ensureMailConfigPushed(activeAcct);
      // Server doet nu zelf de header-based matching + transitive closure.
      // We sturen folder + uid; subject als fallback voor backward-compat.
      const params = new URLSearchParams({
        ...Object.fromEntries(new URLSearchParams(bq())),
        folder: msgFolder,
        uid: String(msg.uid),
        subject: msg.subject,
      });
      const res = await fetch(`/api/mail/conversation?${params}`);
      if (res.ok) {
        const data = await res.json();
        const thread = (data.data || []) as MailMessageFull[];
        // Race-guard: alleen tonen als deze mail nog geselecteerd is — anders
        // hoort de thread bij een mail die de gebruiker al verlaten heeft.
        if (thread.length > 1 && selectedUidRef.current === msg.uid) {
          setConversationMsgs(thread);
        }
      }
    } catch { /* ignore conversation loading errors */ }
    finally { setLoadingConversation(false); }
  }

  function switchFolder(folder: string) {
    lastUserActivityRef.current = Date.now(); // pauzeer warmup tijdens actief klikken
    setActiveFolder(folder);
    setCurrentPage(1);
    setSelectedUid(null);
    setSelectedMsg(null);
    setConversationMsgs([]);
    setSelectedUids(new Set());
    lastClickedUid.current = null;
    setSubfolderMessages([]); // F07: Clear subfolder results on folder switch
    // Try cache first for instant switch (alle paden door applyRecentReadOverlay
    // zodat in laatste 60 s lokaal gemarkeerde mails seen=true blijven, ook
    // als de gecachte snapshot ouder is dan de mark-read).
    const cached = folderMsgCache.get(acctCachePrefix ? `${acctCachePrefix}:${folder}` : folder);
    if (cached) {
      setMessages(applyRecentReadOverlay(cached.messages, folder));
      setTotal(cached.total);
      if (Date.now() - cached.ts > 30_000) loadMessages(folder, true);
    } else {
      // Async IDB-lookup met localStorage fallback. setMessages([]) als beide
      // leeg zijn — server-fetch (loadMessages) komt direct erna en vult.
      // Race-guard: bij snel-klikken op meerdere folders mag een laat-
      // aankomende IDB-lookup voor folder A niet de UI overschrijven nadat
      // de user al naar folder B is.
      (async () => {
        const persisted = (await readMailFolderCacheIdb(getActiveInstanceId(), acctCachePrefix, folder))
          || readMailFolderCache(getActiveInstanceId(), acctCachePrefix, folder);
        if (folder !== activeFolderRef.current) return; // stale
        if (persisted && persisted.messages && persisted.messages.length > 0) {
          setMessages(applyRecentReadOverlay(persisted.messages, folder));
          setTotal(persisted.total);
        } else {
          setMessages([]);
        }
      })();
      loadMessages(folder, true);
    }
  }

  /**
   * Invalideer alle 3 cache-lagen voor één folder na move/delete. Zonder
   * dit blijft een verwijderde mail in localStorage staan en "komt terug"
   * bij browser-refresh tot de server-fetch hem corrigeert (cache-flicker).
   */
  function invalidateFolderCache(folder: string) {
    const memKey = acctCachePrefix ? `${acctCachePrefix}:${folder}` : folder;
    folderMsgCache.delete(memKey);
    const instId = getActiveInstanceId();
    try {
      localStorage.removeItem(`webmail_msglist_cache_${instId}_${acctCachePrefix}_${folder}`);
    } catch { /* ignore */ }
    deleteMailFolderCacheIdb(instId, acctCachePrefix, folder); // fire-and-forget
    // Ook de body-cache van deze map wissen, anders blijft verwijderde/verplaatste
    // inhoud lokaal staan (en kan via UID-hergebruik later verkeerd opduiken).
    if (instId && instId !== "default") deleteFolderBodies(instId, acctCachePrefix, folder).catch(() => {});
  }

  function handleDeleteMsg(uid: number, skipConfirm = false) {
    // Confirm alleen bij PERMANENT delete (binnen Verwijderde items / Trash-folder).
    // Bij andere folders: backend verplaatst naar Trash — herstelbaar, geen confirm
    // nodig. Trash herkennen via specialUse OF naam-fallback (gelijk aan
    // getFolderIconColor logic): "\\Trash" / "verwijderde" / "deleted" / "prullenbak".
    const currentFolder = folders.find(f => f.path === activeFolder);
    const isInTrash = !!currentFolder && (
      currentFolder.specialUse === "\\Trash" ||
      /verwijderde|deleted|prullenbak|^trash$/i.test(currentFolder.name)
    );
    if (isInTrash && !skipConfirm) {
      if (!window.confirm(t("webmail.confirm_permanent_delete", "Deze e-mail permanent verwijderen? Dit kan niet ongedaan gemaakt worden."))) {
        return;
      }
    }
    // Check if the deleted message was unread
    const deletedMsg = messages.find(m => m.uid === uid);
    const wasUnread = deletedMsg && !deletedMsg.seen;
    // Optimistic: remove from UI immediately
    setMessages(prev => prev.filter(m => m.uid !== uid));
    if (selectedUid === uid) { setSelectedUid(null); setSelectedMsg(null); if (isMobile) setMobilePane("list"); }
    invalidateFolderCache(activeFolder);
    fullMsgCache.delete(fmKey(activeFolder, uid));
    { const _i = getActiveInstanceId(); if (_i && _i !== "default") deleteMailBody(_i, acctCachePrefix, activeFolder, uid).catch(() => {}); }
    // Update folder counts optimistically
    if (wasUnread) {
      setFolders(prev => prev.map(f => f.path === activeFolder && f.unseen ? { ...f, unseen: Math.max(0, (f.unseen || 0) - 1) } : f));
    }
    // Fire-and-forget: backend moves to Trash (or permanently deletes if already in Trash).
    // Await the config push so the server session cache is guaranteed to be populated —
    // otherwise the DELETE could race a just-updated config and 400.
    const trashOv = getTrashFolderOverride(activeAccountEmail);
    ensureMailConfigPushed(activeAcct).then(() =>
      fetch(`/api/mail/message?${bq({ folder: activeFolder, uid: String(uid), ...(trashOv ? { trashFolder: trashOv } : {}) })}`, { method: "DELETE" })
    ).then(async r => {
      if (!r || !r.ok) {
        // Server-fail: optimistic UI is al "weg". Geef gebruiker feedback
        // zodat hij weet dat de actie niet doorging — anders denkt hij dat
        // de mail veilig in Trash zit, terwijl die nog op de server staat.
        setToast(t("webmail.delete_failed"));
        return;
      }
      try {
        const data = await r.json() as { action?: string; trashPath?: string | null };
        if (data?.action === "moved" && data.trashPath && data.trashPath !== activeFolder) {
          invalidateFolderCache(data.trashPath);
        }
      } catch { /* response not JSON — ignore */ }
    }).catch(() => {
      setToast(t("webmail.delete_failed"));
    });
  }

  function handleMoveMsg(uid: number, toFolder: string) {
    // Check if the moved message was unread
    const movedMsg = messages.find(m => m.uid === uid);
    const wasUnread = movedMsg && !movedMsg.seen;
    // Auto-koppel aan project op basis van target-folder. Verplaatsen naar
    // bv. "[IN] 3001 JM24-026 CLT Offemweg 8" → mail wordt automatisch aan
    // project 3001 gekoppeld. Persistent (server + localStorage).
    if (movedMsg) {
      const match = matchProjectFromFolder(toFolder, allProjects);
      if (match) {
        const emailKey = `${uid}:${movedMsg.subject || ""}`;
        setEmailProjectLink(emailKey, match.name);
      }
    }
    // Optimistic: remove from UI immediately
    setMessages(prev => prev.filter(m => m.uid !== uid));
    if (selectedUid === uid) { setSelectedUid(null); setSelectedMsg(null); if (isMobile) setMobilePane("list"); }
    invalidateFolderCache(activeFolder);
    invalidateFolderCache(toFolder);
    fullMsgCache.delete(fmKey(activeFolder, uid));
    { const _i = getActiveInstanceId(); if (_i && _i !== "default") deleteMailBody(_i, acctCachePrefix, activeFolder, uid).catch(() => {}); }
    // Update folder counts optimistically
    if (wasUnread) {
      setFolders(prev => prev.map(f => {
        if (f.path === activeFolder && f.unseen) return { ...f, unseen: Math.max(0, (f.unseen || 0) - 1) };
        if (f.path === toFolder) return { ...f, unseen: (f.unseen || 0) + 1 };
        return f;
      }));
    }
    // Fire-and-forget: backend moves in background
    ensureMailConfigPushed(activeAcct).then(() =>
      fetch(`/api/mail/move?${bq({ folder: activeFolder, uid: String(uid), toFolder })}`, { method: "POST" })
    ).then((r) => {
      if (!r || !r.ok) setToast(t("webmail.move_failed"));
    }).catch(() => {
      setToast(t("webmail.move_failed"));
    });
  }

  /**
   * Cross-account move (e.g. info@ → administratie@). Both mailboxes need
   * to have been opened in this Y-app session at least once so their creds
   * are in the server-side mail-session cache. The endpoint blocks until
   * the IMAP append+delete is confirmed, so we don't optimistically remove
   * the message — we await and only then update the UI. Worth the extra
   * latency: a cross-account move can fail (auth, quota, missing target
   * folder) and the user should know.
   */
  async function handleMoveMsgCrossAccount(uid: number, dstAcct: string | null, dstFolder: string) {
    // Make sure both accounts' creds are pushed to the server cache.
    try {
      await ensureMailConfigPushed(activeAcct);
      await ensureMailConfigPushed(dstAcct);
    } catch {
      alert(t("webmail.cross_account_creds_failed", { defaultValue: "Kon niet alle mailbox-credentials laden. Open beide mailboxen eerst." }));
      return;
    }
    try {
      const res = await fetch("/api/mail/move-cross-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          srcAcct: activeAcct || null,
          srcFolder: activeFolder,
          srcUid: uid,
          dstAcct: dstAcct || null,
          dstFolder,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        alert(data?.error || t("webmail.move_failed_http", { status: res.status, defaultValue: "Verplaatsen mislukt (HTTP {{status}})" }));
        return;
      }
      if (data.warning) alert(data.warning);
      // Remove from UI on success
      setMessages(prev => prev.filter(m => m.uid !== uid));
      if (selectedUid === uid) {
        setSelectedUid(null);
        setSelectedMsg(null);
        if (isMobile) setMobilePane("list");
      }
      invalidateFolderCache(activeFolder);
      fullMsgCache.delete(fmKey(activeFolder, uid));
    { const _i = getActiveInstanceId(); if (_i && _i !== "default") deleteMailBody(_i, acctCachePrefix, activeFolder, uid).catch(() => {}); }
    } catch (err) {
      alert(t("webmail.move_failed_detail", { detail: err instanceof Error ? err.message : String(err), defaultValue: "Verplaatsen mislukt: {{detail}}" }));
    }
  }

  const [showMoveDropdown, setShowMoveDropdown] = useState(false);

  // F05: Multi-select handlers
  function handleSelectEmail(uid: number, e: React.MouseEvent) {
    setSelectedUids(prev => {
      const next = new Set(prev);
      if (e.shiftKey && lastClickedUid.current !== null) {
        // Range select: replace selection with range from anchor to current
        const uids = filteredMessages.map(m => m.uid);
        const start = uids.indexOf(lastClickedUid.current);
        const end = uids.indexOf(uid);
        if (start !== -1 && end !== -1) {
          next.clear();
          const [from, to] = start < end ? [start, end] : [end, start];
          for (let i = from; i <= to; i++) next.add(uids[i]);
        }
        // Anchor stays — do NOT update lastClickedUid on shift-click
        return next;
      } else if (e.ctrlKey || e.metaKey) {
        // Toggle individual; set new anchor
        if (next.has(uid)) next.delete(uid); else next.add(uid);
      } else {
        // Shift+click without existing anchor: start new anchor
        next.clear();
        next.add(uid);
      }
      return next;
    });
    // Only update anchor on non-shift clicks
    if (!e.shiftKey) lastClickedUid.current = uid;
  }

  function handleSelectAll() {
    if (selectedUids.size === filteredMessages.length) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(filteredMessages.map(m => m.uid)));
    }
  }

  function handleBulkDelete() {
    // bug #7: bij bulk-delete in Verwijderde items éénmalig bevestigen i.p.v.
    // per geselecteerde mail een aparte window.confirm (was N dialogen).
    const cf = folders.find(f => f.path === activeFolder);
    const isInTrash = !!cf && (cf.specialUse === "\\Trash" || /verwijderde|deleted|prullenbak|^trash$/i.test(cf.name));
    if (isInTrash && !window.confirm(t("webmail.confirm_permanent_delete", "Deze e-mail permanent verwijderen? Dit kan niet ongedaan gemaakt worden."))) {
      return;
    }
    for (const uid of selectedUids) {
      handleDeleteMsg(uid, true);
    }
    setSelectedUids(new Set());
    lastClickedUid.current = null;
  }

  function handleBulkMove(toFolder: string) {
    for (const uid of selectedUids) {
      handleMoveMsg(uid, toFolder);
    }
    setSelectedUids(new Set());
    lastClickedUid.current = null;
    setShowBulkMoveDropdown(false);
  }

  // ── "Sorteer in projectmap": per-mail folder-voorstel ──────────────────────

  /** Bijlagenamen van de kandidaat-mail uit de warme client-caches (signaal F);
   *  geen servercall. */
  async function candidateAttachmentNames(instId: string, acct: string, folder: string, uid: number): Promise<string[]> {
    const mem = fullMsgCache.get(fmKey(folder, uid));
    if (mem?.attachments) return mem.attachments.map((a) => a.filename).filter(Boolean) as string[];
    const idb = await readMailBody<MailMessageFull>(instId, acct, folder, uid);
    return (idb?.body?.attachments || []).map((a) => a.filename).filter(Boolean) as string[];
  }

  function buildCreateName(project: { name: string; project_name: string }, side: MailSide): string {
    const prefix = side === "sent" ? "[OUT]" : "[IN]";
    const nr = project.name.replace(/^PROJ-/i, "");
    return `${prefix} ${nr} ${project.project_name}`;
  }

  /** Combineert deterministische (D/E) + geleerde (C) signalen tot één voorstel. */
  function buildProposal(
    msg: MailMessage,
    src: string,
    side: MailSide,
    det: ReturnType<typeof matchProjectFromMail>,
    hist: { path: string; score: number }[],
  ): SortRowProposal {
    const confRank = (c: string) => (c === "high" ? 3 : c === "medium" ? 2 : c === "low" ? 1 : 0);
    const histTop = hist[0];
    const histConf = histTop ? historyConfidence(histTop.score) : "none";

    let detFolder: string | null = null;
    let detCreate: string | null = null;
    let detAmbiguous = false;
    if (det.project) {
      const resolved = resolveProjectFolder(det.project, side, folders, isSentContext);
      if (resolved) { detFolder = resolved.path; detAmbiguous = resolved.ambiguous; }
      else detCreate = buildCreateName(det.project, side);
    }
    const detHasTarget = !!(detFolder || detCreate);
    const histHasTarget = !!(histTop && histConf !== "none");
    const agree = !!(detFolder && histTop && detFolder === histTop.path);

    let proposedFolder: string | null = null;
    let createFolderName: string | null = null;
    let confidence: SortRowProposal["confidence"] = "none";
    let reason = "none";
    let ambiguous = false;

    if (det.reason === "link" && detHasTarget) {
      proposedFolder = detFolder; createFolderName = detFolder ? null : detCreate;
      confidence = "high"; reason = "link"; ambiguous = detAmbiguous;
    } else if (agree) {
      proposedFolder = detFolder; confidence = "high"; reason = "history"; ambiguous = detAmbiguous;
    } else if (det.confidence === "high" && detHasTarget) {
      proposedFolder = detFolder; createFolderName = detFolder ? null : detCreate;
      confidence = "high"; reason = det.reason; ambiguous = detAmbiguous;
    } else if (histHasTarget && confRank(histConf) >= confRank(det.confidence)) {
      proposedFolder = histTop!.path; confidence = histConf; reason = "history";
    } else if (detHasTarget) {
      proposedFolder = detFolder; createFolderName = detFolder ? null : detCreate;
      confidence = det.confidence; reason = det.reason; ambiguous = detAmbiguous;
    } else if (histHasTarget) {
      proposedFolder = histTop!.path; confidence = histConf; reason = "history";
    }

    return {
      uid: msg.uid,
      subject: msg.subject || "",
      sourceFolder: src,
      side,
      proposedFolder,
      confidence,
      reason,
      createFolderName,
      ambiguous,
      alreadyHere: !!proposedFolder && proposedFolder === src,
    };
  }

  /** Signaal B: staat een eerder bericht uit de thread al in een projectmap
   *  aan de juiste kant? Retourneert dat mappad, of null. */
  async function threadProjectFolder(p: SortRowProposal): Promise<string | null> {
    try {
      await ensureMailConfigPushed(activeAcct);
      const params = new URLSearchParams({
        ...Object.fromEntries(new URLSearchParams(bq())),
        folder: p.sourceFolder,
        uid: String(p.uid),
        subject: p.subject,
      });
      const res = await fetch(`/api/mail/conversation?${params}`);
      if (!res.ok) return null;
      const data = await res.json();
      const thread = (data.data || []) as MailMessageFull[];
      for (const m of thread) {
        if (!m.folder || m.folder === p.sourceFolder) continue;
        const memberSide: MailSide = isSentContext(m.folder, folders) ? "sent" : "inbox";
        if (memberSide !== p.side) continue;
        if (matchProjectFromFolder(m.folder, allProjects)) return m.folder;
      }
      return null;
    } catch {
      return null;
    }
  }

  /** Verrijkt onzekere rijen (low/none) via de thread-lookup, concurrency 4. */
  async function enrichWithThread(base: SortRowProposal[]) {
    const uncertain = base.filter((p) => (p.confidence === "low" || p.confidence === "none") && !p.alreadyHere);
    if (!uncertain.length) return;
    const uncertainUids = new Set(uncertain.map((p) => p.uid));
    setSortProposals((prev) => prev.map((p) => (uncertainUids.has(p.uid) ? { ...p, loadingThread: true } : p)));
    const queue = [...uncertain];
    const runOne = async () => {
      for (;;) {
        const p = queue.shift();
        if (!p) return;
        const folder = await threadProjectFolder(p);
        setSortProposals((prev) => prev.map((pp) => {
          if (pp.uid !== p.uid) return pp;
          if (folder) {
            return { ...pp, proposedFolder: folder, createFolderName: null, confidence: "high", reason: "thread", ambiguous: false, alreadyHere: folder === pp.sourceFolder, loadingThread: false };
          }
          return { ...pp, loadingThread: false };
        }));
      }
    };
    await Promise.all([runOne(), runOne(), runOne(), runOne()]);
  }

  async function openSortModal() {
    setSortProposals([]);
    setShowSortModal(true);
    const instId = getActiveInstanceId() || "default";
    const acct = acctCachePrefix;
    const links = getEmailProjectLinks();
    const selected = filteredMessages.filter((m) => selectedUids.has(m.uid));
    const profiles = await buildFolderProfiles(instId, acct, folders, allProjects, isSentContext);
    const base: SortRowProposal[] = [];
    for (const msg of selected) {
      const src = msg._folder || activeFolder;
      const side: MailSide = isSentContext(src, folders) ? "sent" : "inbox";
      const attNames = await candidateAttachmentNames(instId, acct, src, msg.uid);
      const participants = [...(msg.from || []), ...(msg.to || [])].map((a) => a.address).filter(Boolean) as string[];
      const linkKey = `${msg.uid}:${msg.subject || ""}`;
      const det = matchProjectFromMail(
        { subject: msg.subject, attachmentNames: attNames, linkedProjectName: links[linkKey] || null },
        allProjects,
      );
      const hist = scoreFoldersFromHistory({ subject: msg.subject, participants, attachmentNames: attNames }, profiles, side);
      base.push(buildProposal(msg, src, side, det, hist));
    }
    setSortProposals(base);
    enrichWithThread(base);
  }

  /** Maakt een projectmap aan aan de juiste kant en geeft het volledige pad terug. */
  async function createProjectFolder(side: MailSide, folderName: string): Promise<string | null> {
    const parentPath = side === "sent"
      ? (folders.find((f) => f.specialUse === "\\Sent")?.path || getSentFolderOverride() || "INBOX")
      : "INBOX";
    const parentFolder = folders.find((f) => f.path === parentPath);
    const delimiter = parentFolder?.delimiter || folders.find((f) => f.delimiter)?.delimiter || ".";
    const fullPath = `${parentPath}${delimiter}${folderName}`;
    try {
      await ensureMailConfigPushed(activeAcct);
      const resp = await fetch(`/api/mail/folder?${bq({ name: fullPath })}`, { method: "POST" });
      if (!resp.ok) { setToast(t("webmail.folder_create_error", { message: resp.statusText })); return null; }
      loadFolders();
      return fullPath;
    } catch (err) {
      setToast(t("webmail.folder_create_error", { message: (err as Error).message }));
      return null;
    }
  }

  async function handleSortConfirm(moves: SortMove[]) {
    setShowSortModal(false);
    const createdCache = new Map<string, string | null>();
    for (const mv of moves) {
      if (mv.toFolder) {
        handleMoveMsg(mv.uid, mv.toFolder);
      } else if (mv.createFolderName) {
        const key = `${mv.side}:${mv.createFolderName}`;
        let target = createdCache.get(key);
        if (target === undefined) {
          target = await createProjectFolder(mv.side, mv.createFolderName);
          createdCache.set(key, target);
        }
        if (target) handleMoveMsg(mv.uid, target);
      }
    }
    setSelectedUids(new Set());
    lastClickedUid.current = null;
  }

  function handleCreateFolder(parentPath: string) {
    setCreateFolderParent(parentPath);
  }

  async function submitCreateFolder(folderName: string) {
    const parentPath = createFolderParent || "INBOX";
    setCreateFolderParent(null);
    // Use the delimiter from folder data (IMAP server tells us "." or "/")
    const parentFolder = folders.find(f => f.path === parentPath);
    const delimiter = parentFolder?.delimiter || folders.find(f => f.delimiter)?.delimiter || ".";
    const fullPath = parentPath ? `${parentPath}${delimiter}${folderName}` : folderName;
    try {
      await ensureMailConfigPushed(activeAcct);
      const resp = await fetch(`/api/mail/folder?${bq({ name: fullPath })}`, { method: "POST" });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        alert(t("webmail.folder_create_error", { message: data.error || resp.statusText }));
        return;
      }
      loadFolders();
    } catch (err) {
      alert(t("webmail.folder_create_error", { message: (err as Error).message }));
    }
  }

  async function handleRenameFolder(oldPath: string) {
    const currentName = oldPath.split(/[./]/).pop() || oldPath;
    const newName = prompt(t("webmail.new_name_prompt"), currentName);
    if (!newName?.trim() || newName.trim() === currentName) return;
    // Keep the parent path (including INBOX prefix), just change the last segment
    const sepIdx = Math.max(oldPath.lastIndexOf("/"), oldPath.lastIndexOf("."));
    const newPath = sepIdx > 0 ? `${oldPath.slice(0, sepIdx + 1)}${newName.trim()}` : newName.trim();
    try {
      await ensureMailConfigPushed(activeAcct);
      const resp = await fetch(`/api/mail/rename-folder?${bq()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldPath, newPath }),
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        alert(t("webmail.rename_error", { message: data.error || resp.statusText }));
        return;
      }
      loadFolders();
    } catch (err) {
      alert(t("webmail.rename_error", { message: (err as Error).message }));
    }
  }

  async function handleDeleteFolder(path: string) {
    const f = folders.find(ff => ff.path === path);
    const name = f?.name || path.split(/[./]/).pop() || path;
    if (!window.confirm(t("webmail.confirm_delete_folder", {
      name,
      defaultValue: `Map "${name}" en alle inhoud verwijderen? Dit kan niet ongedaan worden gemaakt.`,
    }))) return;
    try {
      await ensureMailConfigPushed(activeAcct);
      const resp = await fetch(`/api/mail/delete-folder?${bq({ path })}`, { method: "POST" });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setToast(t("webmail.delete_folder_failed", {
          message: data.error || resp.statusText, defaultValue: "Map verwijderen mislukt",
        }));
        return;
      }
      // Lokale caches van deze map wissen; als we erin staan → terug naar INBOX.
      invalidateFolderCache(path);
      if (activeFolder === path) switchFolder("INBOX");
      loadFolders();
      setToast(t("webmail.folder_deleted", { name, defaultValue: `Map "${name}" verwijderd` }));
    } catch (err) {
      setToast(t("webmail.delete_folder_failed", {
        message: (err as Error).message, defaultValue: "Map verwijderen mislukt",
      }));
    }
  }

  // Optimistic mark-read: registreer in TTL-Set (60 s) zodat de overlay-
  // helpers weten dat deze UID *recent* lokaal gemarkeerd is en seen=true
  // moeten preserveren over server-fetches (\Seen STORE race-window).
  // Plus update in-memory folderMsgCache zodat tab-switch binnen 30 s een
  // consistente UI toont. localStorage wordt NIET aangepast — bij volgende
  // fresh fetch wint server-truth, gemoduleerd door de TTL-Set-overlay.
  function applyOptimisticReadFlag(uid: number, seen: boolean, folder: string) {
    trackLocalMarkRead(folder, uid, seen);
    const cacheKey = acctCachePrefix ? `${acctCachePrefix}:${folder}` : folder;
    const cached = folderMsgCache.get(cacheKey);
    if (cached) {
      folderMsgCache.set(cacheKey, {
        ...cached,
        messages: cached.messages.map(m => m.uid === uid ? { ...m, seen } : m),
      });
    }
  }

  async function handleMarkUnread(uid: number) {
    try {
      await ensureMailConfigPushed(activeAcct);
      await fetch(`/api/mail/mark-unread?${bq({ folder: activeFolder, uid: String(uid) })}`, { method: "POST" });
      setMessages(prev => prev.map(m => m.uid === uid ? { ...m, seen: false } : m));
      if (selectedUid === uid && selectedMsg) setSelectedMsg({ ...selectedMsg, seen: false });
      applyOptimisticReadFlag(uid, false, activeFolder);
      setFolders(prev => prev.map(f => f.path === activeFolder ? { ...f, unseen: (f.unseen || 0) + 1 } : f));
    } catch { /* ignore */ }
  }

  async function handleMarkRead(uid: number) {
    try {
      await ensureMailConfigPushed(activeAcct);
      await fetch(`/api/mail/mark-read?${bq({ folder: activeFolder, uid: String(uid) })}`, { method: "POST" });
      setMessages(prev => prev.map(m => m.uid === uid ? { ...m, seen: true } : m));
      if (selectedUid === uid && selectedMsg) setSelectedMsg({ ...selectedMsg, seen: true });
      applyOptimisticReadFlag(uid, true, activeFolder);
      setFolders(prev => prev.map(f => f.path === activeFolder && f.unseen ? { ...f, unseen: Math.max(0, (f.unseen || 0) - 1) } : f));
    } catch { /* ignore */ }
  }

  const [attachPreview, setAttachPreview] = useState<{ url: string; filename: string; contentType: string } | null>(null);
  const [attachPreviewLoading, setAttachPreviewLoading] = useState(false);

  function closeAttachPreview() {
    if (attachPreview?.url) URL.revokeObjectURL(attachPreview.url);
    setAttachPreview(null);
  }

  /**
   * Haal een bijlage op: eerst uit de lokale cache (instant/offline), anders van
   * de server. Bij een cold fetch wordt de bijlage gecached MITS de mail-cache
   * aanstaat (windowDays > 0) — lazy: alleen wat je opent/downloadt. Eviction
   * volgt hetzelfde rollende venster als de bodies (zie de pre-fill-useEffect).
   */
  async function fetchAttachmentBlob(uid: number, index: number, folder: string): Promise<Blob> {
    const instId = getActiveInstanceId();
    const acct = acctCachePrefix;
    if (instId && instId !== "default") {
      const cached = await readAttachment(instId, acct, folder, uid, index);
      if (cached?.blob) return cached.blob;
    }
    await ensureMailConfigPushed(activeAcct);
    const resp = await fetch(`/api/mail/attachment?${bq({ folder, uid: String(uid), index: String(index) })}`);
    if (!resp.ok) throw new Error("attachment fetch failed");
    const blob = await resp.blob();
    if (instId && instId !== "default" && getMailCacheWindowDays(instId, activeAccountEmail) > 0) {
      const att = selectedMsg?.attachments?.[index];
      const mailDate = selectedMsg?.date ? new Date(selectedMsg.date).getTime() : Date.now();
      persistAttachment(
        instId, acct, folder, uid, index, blob,
        att?.filename || "attachment",
        att?.contentType || resp.headers.get("content-type") || "",
        mailDate || Date.now(),
      ).then((r) => { if (r.quotaExceeded) setToast(t("webmail.cache_full_warning")); })
        .catch(() => { /* ignore */ });
    }
    return blob;
  }

  async function openAttachment(uid: number, index: number) {
    const att = selectedMsg?.attachments?.[index];
    const ct = att?.contentType || "";
    const fn = att?.filename || "attachment";

    // PDF → open fullscreen in een nieuw browser-tabblad (volledige native viewer,
    // alle tools). Het tabblad wordt SYNCHROON binnen de klik geopend, anders
    // blokkeert de popup-blocker het na de async blob-fetch. Daarna navigeren we
    // het naar de (gecachte → instant) blob-URL. De blob-URL pas na 60s vrijgeven,
    // anders breekt het net-geopende tabblad.
    //
    // Desktop: een Tauri-webview heeft geen echte browsertabs — window.open
    // hieronder faalt daar stil (retourneert null), waarna de code voorheen
    // terugviel op een ONZICHTBARE download (bestand verscheen zonder preview,
    // Piet's melding). Rust schrijft de bijlage nu rechtstreeks (géén blob/
    // base64-omweg — dat zou de al trage fetch verder vertragen) naar een
    // tijdelijk bestand en opent 'm met de OS-standaardviewer.
    if (ct === "application/pdf" && isDesktopApp()) {
      try {
        await ensureMailConfigPushed(activeAcct);
        const resp = await fetch(`/api/mail/attachment/open-external?${bq({ folder: activeFolder, uid: String(uid), index: String(index) })}`, { method: "POST" });
        if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          throw new Error(data?.error || `HTTP ${resp.status}`);
        }
      } catch (err) {
        console.error("PDF open failed:", err);
        setToast(t("webmail.pdf_open_failed"));
      }
      return;
    }
    if (ct === "application/pdf") {
      const win = window.open("", "_blank");
      if (win) {
        try { win.document.write('<!doctype html><title>' + fn + '</title><body style="margin:0;font-family:Segoe UI,sans-serif;color:#64748b;display:flex;align-items:center;justify-content:center;height:100vh">PDF laden…</body>'); } catch { /* ignore */ }
      }
      try {
        const blob = await fetchAttachmentBlob(uid, index, activeFolder);
        const blobUrl = URL.createObjectURL(blob);
        if (win) {
          win.location.href = blobUrl;
        } else {
          // Popup geblokkeerd → val terug op een download.
          const a = document.createElement("a");
          a.href = blobUrl; a.download = fn;
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
        }
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      } catch (err) {
        console.error("PDF open failed:", err);
        if (win) { try { win.close(); } catch { /* ignore */ } }
      }
      return;
    }

    // Niet-previewbaar (geen image/text) → download.
    if (!(ct.startsWith("image/") || ct.startsWith("text/"))) {
      downloadAttachment(uid, index);
      return;
    }

    // Afbeeldingen / tekst → inline preview (modal).
    setAttachPreviewLoading(true);
    try {
      const blob = await fetchAttachmentBlob(uid, index, activeFolder);
      const blobUrl = URL.createObjectURL(blob);
      setAttachPreview({ url: blobUrl, filename: fn, contentType: ct });
    } catch (err) {
      console.error("Attachment preview failed:", err);
    } finally {
      setAttachPreviewLoading(false);
    }
  }

  /** Download attachment locally (triggers browser Save dialog) */
  async function downloadAttachment(uid: number, index: number) {
    const att = selectedMsg?.attachments?.[index];
    const fn = att?.filename || "attachment";
    try {
      const blob = await fetchAttachmentBlob(uid, index, activeFolder);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fn;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
    } catch (err) {
      console.error("Download failed:", err);
    }
  }

  /** Download all (non-inline) attachments locally */
  async function downloadAllAttachments(uid: number) {
    const atts = selectedMsg?.attachments;
    if (!atts) return;
    for (let i = 0; i < atts.length; i++) {
      if (!isInlineAttachment(atts[i], selectedMsg?.htmlBody)) {
        await downloadAttachment(uid, i);
      }
    }
  }

  /** Upload a single attachment to NextCloud */
  const [ncSaving, setNcSaving] = useState<string | null>(null); // filename being saved or "all"
  const ncSaveTarget = "/Email Attachments";

  /** Save-to-NAS dialog state */
  const [saveToNasOpen, setSaveToNasOpen] = useState(false);
  const saveToNasAttachments = useMemo(() => {
    if (!selectedMsg?.attachments) return [];
    return selectedMsg.attachments
      .map((a, idx) => ({ att: a, index: idx }))
      .filter(({ att }) => !isInlineAttachment(att, selectedMsg.htmlBody))
      .map(({ att, index }) => ({
        index,
        filename: att.filename || `bijlage-${index}`,
        size: att.size || 0,
      }));
  }, [selectedMsg]);
  const fetchAttachmentBytesForNas = useCallback(async (index: number): Promise<ArrayBuffer> => {
    if (!selectedUid) throw new Error("No message selected");
    await ensureMailConfigPushed(activeAcct);
    const url = `/api/mail/attachment?${bq({ folder: activeFolder, uid: String(selectedUid), index: String(index) })}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.arrayBuffer();
  }, [selectedUid, activeAcct, activeFolder, bq]);

  async function saveAttachmentToNextCloud(uid: number, index: number) {
    const att = selectedMsg?.attachments?.[index];
    if (!att) return;
    const fn = att.filename;
    setNcSaving(fn);
    try {
      await ensureMailConfigPushed(activeAcct);
      const url = `/api/mail/attachment?${bq({ folder: activeFolder, uid: String(uid), index: String(index) })}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(t("webmail.attachment_fetch_failed"));
      const blob = await resp.blob();

      const ncPath = `${ncSaveTarget.replace(/\/$/, "")}/${fn}`;
      const uploadResp = await fetch(`/api/nextcloud/upload?path=${encodeURIComponent(ncPath)}`, {
        method: "PUT",
        headers: { "Content-Type": att.contentType || "application/octet-stream" },
        credentials: "same-origin",
        body: blob,
      });
      if (!uploadResp.ok) {
        const err = await uploadResp.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error || t("webmail.upload_failed"));
      }
    } catch (err) {
      console.error("NextCloud save failed:", err);
      alert(t("webmail.nextcloud_save_failed", { message: (err as Error).message }));
    } finally {
      setNcSaving(null);
    }
  }

  /** Upload all (non-inline) attachments to NextCloud */
  async function saveAllAttachmentsToNextCloud(uid: number) {
    const atts = selectedMsg?.attachments;
    if (!atts) return;
    setNcSaving("all");
    try {
      for (let i = 0; i < atts.length; i++) {
        if (!isInlineAttachment(atts[i], selectedMsg?.htmlBody)) {
          await saveAttachmentToNextCloud(uid, i);
        }
      }
    } finally {
      setNcSaving(null);
    }
  }

  /* ─── Compose helpers ─── */

  /**
   * Open een mail als standalone popout (/mail/view) in een echt nieuw
   * browser-tabblad — alleen de mail-inhoud, geen sidebar. De drie verplichte
   * URL-parameters (instance/email/acct) gaan mee zodat de popout de juiste
   * IMAP-creds resolvet (zie CLAUDE.md "Popout tabs"). Gedeeld door de rij-
   * dubbelklik én de popout-knop in het leespaneel.
   */
  function popoutMail(uid: number, folder: string, title?: string) {
    const params = new URLSearchParams();
    params.set("uid", String(uid));
    params.set("folder", folder);
    if (activeAcct) params.set("acct", activeAcct);
    if (activeConfig?.user) params.set("email", activeConfig.user);
    if (useVault && activeAccountId) params.set("account", activeAccountId);
    const instId = getActiveInstanceId();
    if (instId && instId !== "default") params.set("instance", instId);
    if (isDesktopApp()) {
      // Desktop: echt popout-VENSTER via de Tauri-laag (window.open zou de ene
      // webview weg-navigeren). DesktopApp vangt dit event af.
      window.dispatchEvent(new CustomEvent("y-app:open-popout", {
        detail: { route: `/mail/view?${params.toString()}`, title: title || "Y-app — mail" },
      }));
      return;
    }
    window.open(`/mail/view?${params.toString()}`, "_blank", "noopener");
  }

  function openCompose() {
    setComposeFloating(false);
    if (isMobile) setMobilePane("compose");
    setCompose({ mode: "new", from: activeConfig.user, to: "", cc: "", bcc: "", subject: "", body: "\n\n" });
  }

  function openReply(msgArg?: MailMessageFull, folderArg?: string) {
    const msg = msgArg || selectedMsg;
    const folder = folderArg || activeFolder;
    if (!msg) return;
    setComposeFloating(false);
    if (isMobile) setMobilePane("compose");
    // In Verzonden: de afzender ben je zelf — beantwoord aan de oorspronkelijke ontvanger(s).
    const fromSent = isSentContext(folder, folders);
    const quoteParty = formatSender(msg.from); // naam/email voor citaat-header blijft de afzender van het bericht
    const replyTo = fromSent ? msg.to.map(a => a.address).filter(Boolean).join(", ") : formatSender(msg.from).email;
    setCompose({
      mode: "reply", from: activeConfig.user, to: replyTo, cc: "", bcc: "",
      subject: msg.subject.startsWith("Re:") ? msg.subject : `Re: ${msg.subject}`,
      body: `\n\n---\n${t("webmail.reply_quote_header", { date: formatFullDate(msg.date), name: quoteParty.name, email: quoteParty.email })}\n\n`,
      inReplyTo: msg.messageId,
      references: [msg.references, msg.messageId].filter(Boolean).join(" "),
      replyToUid: msg.uid,
      replyToFolder: folder,
      quoteHtml: msg.htmlBody || textBodyToHtml(msg.textBody),
    });
  }

  function openReplyAll(msgArg?: MailMessageFull, folderArg?: string) {
    const msg = msgArg || selectedMsg;
    const folder = folderArg || activeFolder;
    if (!msg) return;
    setComposeFloating(false);
    if (isMobile) setMobilePane("compose");
    const fromSent = isSentContext(folder, folders);
    const quoteParty = formatSender(msg.from);
    let to: string;
    let cc: string;
    if (fromSent) {
      // In Verzonden: primaire ontvanger(s) blijven in "Aan", cc-ontvangers in "CC".
      to = msg.to.map(a => a.address).filter(Boolean).join(", ");
      cc = (msg.cc || []).map(a => a.address).filter(Boolean).join(", ");
    } else {
      const primary = formatSender(msg.from);
      const others = [...msg.to, ...(msg.cc || [])].filter(a => a.address && a.address !== activeConfig.user && a.address !== primary.email);
      to = primary.email;
      cc = others.map(a => a.address).join(", ");
    }
    setCompose({
      mode: "replyAll", from: activeConfig.user, to, cc, bcc: "",
      subject: msg.subject.startsWith("Re:") ? msg.subject : `Re: ${msg.subject}`,
      body: `\n\n---\n${t("webmail.reply_quote_header", { date: formatFullDate(msg.date), name: quoteParty.name, email: quoteParty.email })}\n\n`,
      inReplyTo: msg.messageId,
      references: [msg.references, msg.messageId].filter(Boolean).join(" "),
      replyToUid: msg.uid,
      replyToFolder: folder,
      quoteHtml: msg.htmlBody || textBodyToHtml(msg.textBody),
    });
  }

  function openForward(msgArg?: MailMessageFull, folderArg?: string) {
    const msg = msgArg || selectedMsg;
    const folder = folderArg || activeFolder;
    if (!msg) return;
    setComposeFloating(false);
    if (isMobile) setMobilePane("compose");
    const sender = formatSender(msg.from);
    // Bijlages uit oorspronkelijk bericht meenemen (filter inline-images uit handtekeningen)
    const atts = msg.attachments || [];
    const forwardedAttachments: ForwardedAttachment[] = atts
      .map((att, idx) => ({ att, idx }))
      .filter(({ att }) => !isInlineAttachment(att, msg.htmlBody))
      .map(({ att, idx }) => ({
        url: `/api/mail/attachment?${bq({ folder, uid: String(msg.uid), index: String(idx) })}`,
        filename: att.filename,
        contentType: att.contentType,
        size: att.size,
      }));
    setCompose({
      mode: "forward", from: activeConfig.user, to: "", cc: "", bcc: "",
      subject: msg.subject.startsWith("Fwd:") ? msg.subject : `Fwd: ${msg.subject}`,
      body: `\n\n---\n${t("webmail.forward_quote_header", { name: sender.name, email: sender.email, date: formatFullDate(msg.date) })}\n\n`,
      quoteHtml: msg.htmlBody || textBodyToHtml(msg.textBody),
      forwardedAttachments: forwardedAttachments.length > 0 ? forwardedAttachments : undefined,
    });
  }

  // Vault accounts override the old localStorage-based ImapSetup flow.
  // When vault has accounts, skip ImapSetup entirely (the vault path handles auth).
  // When vault is still loading, also skip — avoid flashing ImapSetup briefly.
  if (showSetup && !useVault && !vaultLoading) {
    return <ImapSetup config={config} folders={folders} onSave={(c) => { setConfig(c); setShowSetup(false); }} onCancel={() => setShowSetup(false)} />;
  }

  const hasSelection = !!selectedMsg;

  /** Switch to a primary/shared mailbox (null = primary). Wist een eventueel
   *  actief vault-account (wederzijds exclusief). */
  function switchAccount(acct: string | null) {
    if (acct === activeAcct && activeAccountId === null) return;
    const prefix = acct || "";
    const instId = getActiveInstanceId();
    // Vault-selectie opheffen → cache-prefix valt terug op `acct || ""`.
    setActiveAccountId(null);
    activeAccountIdRef.current = null;
    setActiveAcct(acct);
    activeAcctRef.current = acct;
    setActiveFolder("INBOX");
    activeFolderRef.current = "INBOX";
    setCurrentPage(1);
    setSelectedUid(null);
    setSelectedMsg(null);
    setSelectedUids(new Set());
    setConversationMsgs([]);
    setSubfolderMessages([]);
    setError("");

    // Optimistisch: toon de gecachte folder-lijst + INBOX van het DOEL-account
    // meteen i.p.v. de UI te blanken. De reload-useEffect (op activeAcct) ververst
    // daarna op de achtergrond. De lijst-spinner toont alleen bij messages.length
    // === 0, dus gecachte content onderdrukt 'm vanzelf → instant switch-gevoel.
    // (Eerder: setFolders([]) + setMessages([]) → blank + spinner ondanks cache.)
    try {
      const fKey = prefix ? `webmail_folders_${instId}_${prefix}` : `webmail_folders_${instId}`;
      const rawF = localStorage.getItem(fKey);
      const parsedF = rawF ? JSON.parse(rawF) : null;
      setFolders(parsedF?.folders && Array.isArray(parsedF.folders) ? parsedF.folders : []);
    } catch { setFolders([]); }

    const memKey = prefix ? `${prefix}:INBOX` : "INBOX";
    const mem = folderMsgCache.get(memKey);
    if (mem) {
      setMessages(applyRecentReadOverlay(mem.messages, "INBOX"));
      setTotal(mem.total);
    } else {
      setMessages([]);
      setTotal(0);
      // Async fallback: IndexedDB → localStorage. Race-guard op activeAcctRef
      // zodat een laat-aankomende lookup voor account A de UI niet overschrijft
      // nadat de gebruiker al naar B is geklikt.
      (async () => {
        const persisted = (await readMailFolderCacheIdb(instId, prefix, "INBOX"))
          || readMailFolderCache(instId, prefix, "INBOX");
        if (activeAcctRef.current !== acct) return; // stale
        if (persisted?.messages?.length) {
          setMessages(applyRecentReadOverlay(persisted.messages, "INBOX"));
          setTotal(persisted.total);
        }
      })();
    }
    // Config push + verse fetch gebeuren via de useEffect deps on activeAcct.
  }

  /** Switch to a vault account (eigen IMAP-login). Wist een eventueel actief
   *  gedeeld postvak (wederzijds exclusief) en herlaadt het doel-account.
   *  Spiegelt switchAccount, maar keyt op `v:<id>` en activeAccountIdRef. */
  function switchVaultAccount(id: string) {
    if (id === activeAccountId) return;
    const prefix = `v:${id}`;
    const instId = getActiveInstanceId();
    setActiveAccountId(id);
    activeAccountIdRef.current = id;
    setActiveAcct(null);
    activeAcctRef.current = null;
    setActiveFolder("INBOX");
    activeFolderRef.current = "INBOX";
    setCurrentPage(1);
    setSelectedUid(null);
    setSelectedMsg(null);
    setSelectedUids(new Set());
    setConversationMsgs([]);
    setSubfolderMessages([]);
    setError("");

    // Optimistisch: toon de gecachte folder-lijst + INBOX van het doel-account
    // meteen (instant switch-gevoel); de reload-useEffect ververst daarna.
    try {
      const rawF = localStorage.getItem(`webmail_folders_${instId}_${prefix}`);
      const parsedF = rawF ? JSON.parse(rawF) : null;
      setFolders(parsedF?.folders && Array.isArray(parsedF.folders) ? parsedF.folders : []);
    } catch { setFolders([]); }

    const mem = folderMsgCache.get(`${prefix}:INBOX`);
    if (mem) {
      setMessages(applyRecentReadOverlay(mem.messages, "INBOX"));
      setTotal(mem.total);
    } else {
      setMessages([]);
      setTotal(0);
      (async () => {
        const persisted = (await readMailFolderCacheIdb(instId, prefix, "INBOX"))
          || readMailFolderCache(instId, prefix, "INBOX");
        if (activeAccountIdRef.current !== id) return; // stale: user klikte al verder
        if (persisted?.messages?.length) {
          setMessages(applyRecentReadOverlay(persisted.messages, "INBOX"));
          setTotal(persisted.total);
        }
      })();
    }
    // Verse fetch via de reload-useEffect (deps op activeAccountId).
  }

  /** Remove a shared mailbox tab */
  function removeSharedMailbox(email: string) {
    const updated = sharedMailboxes.filter(m => m.email !== email);
    setSharedMailboxes(updated);
    saveSharedMailboxes(getActiveInstanceId(), updated);
    if (activeAcct === email) switchAccount(null);
  }

  // Gedeeld-postvak-tab + "+"-knop — hergebruikt in beide account-balk-varianten
  // (vault-modus en de klassieke primary-modus) zodat gedeelde postvakken in
  // beide bereikbaar blijven.
  const renderSharedTab = (sm: typeof sharedMailboxes[number]) => (
    <button
      key={sm.email}
      onClick={() => switchAccount(sm.email)}
      onContextMenu={(e) => {
        e.preventDefault();
        if (confirm(t("webmail.remove_shared_mailbox_confirm", { email: sm.email }))) {
          removeSharedMailbox(sm.email);
        }
      }}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
        activeAcct === sm.email
          ? "bg-blue-50 text-blue-700 border border-blue-200 border-b-white -mb-px"
          : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
      }`}
    >
      <Users size={12} />
      {sm.label || sm.email}
    </button>
  );
  const addSharedBtn = (
    <button
      onClick={() => setShowAddShared(true)}
      className="flex items-center gap-1 px-2 py-1.5 text-slate-400 hover:text-blue-600 rounded text-xs cursor-pointer"
      title={t("webmail.add_shared_mailbox")}
    >
      <Plus size={14} />
    </button>
  );

  return (
    <div className="flex flex-col h-full bg-slate-100">
      {/* ─── Account-balk ─── */}
      {/* Eén balk: primary (ERPNext) + vault-accounts (eigen login) + gedeelde
          postvakken. De primary blijft altijd zichtbaar zodat het toevoegen van
          extra accounts puur additief is. Vault-accounts hebben hun eigen IMAP-
          creds (Settings → Email accounts); gedeelde postvakken lopen via
          delegatie van de primary (alleen zinvol bij O365/FullAccess). */}
      {!isMobile && (
        <div className="flex items-center gap-1 px-3 py-1 bg-white border-b border-slate-200 flex-shrink-0 overflow-x-auto">
          {/* Primary account tab — verborgen zodra dezelfde mailbox óók als
              vault-account bestaat (anders twee identieke tabs). Zo kun je piet
              naar de vault verhuizen zonder dubbeling, of 'm als primary laten. */}
          {config.user && !vaultAccounts.some(a => a.email?.toLowerCase() === config.user.toLowerCase()) && (
            <button
              onClick={() => switchAccount(null)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeAcct === null && activeAccountId === null
                  ? "bg-blue-50 text-blue-700 border border-blue-200 border-b-white -mb-px"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Mail size={12} />
              {config.user || t("webmail.primary_mailbox")}
            </button>
          )}
          {/* Vault-accounts (eigen login) — sleepbaar om de volgorde te wijzigen
              (Chrome-stijl). Native HTML5 drag-and-drop; volgorde per instance
              bewaard in localStorage. */}
          {orderedVaultAccounts.map(acc => (
            <button
              key={acc.id}
              onClick={() => switchVaultAccount(acc.id)}
              draggable
              onDragStart={(e) => { dragAccountId.current = acc.id; e.dataTransfer.effectAllowed = "move"; }}
              onDragOver={(e) => { if (dragAccountId.current && dragAccountId.current !== acc.id) e.preventDefault(); }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragAccountId.current) reorderAccounts(dragAccountId.current, acc.id);
                dragAccountId.current = null;
              }}
              onDragEnd={() => { dragAccountId.current = null; }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeAccountId === acc.id
                  ? "bg-blue-50 text-blue-700 border border-blue-200 border-b-white -mb-px"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Mail size={12} />
              {acc.label || acc.email}
            </button>
          ))}
          {/* Gedeelde postvakken (delegatie via primary) */}
          {sharedMailboxes.map(renderSharedTab)}
          {addSharedBtn}
        </div>
      )}

      {/* ─── Mobile: compact mailbox dropdown ─── */}
      {sharedMailboxes.length > 0 && isMobile && (
        <MobileMailboxDropdown
          activeAcct={activeAcct}
          primaryLabel={config.user || t("webmail.primary_mailbox")}
          sharedMailboxes={sharedMailboxes}
          onSelect={switchAccount}
          onAdd={() => setShowAddShared(true)}
        />
      )}
      {/* Ribbon — hidden on mobile when viewing a message (actions move to bottom bar) */}
      {(!isMobile || mobilePane === "list") && <div className={`flex items-center gap-1 px-3 py-1.5 bg-white border-b border-slate-200 flex-shrink-0 ${isMobile ? "justify-between" : ""}`}>
        <button onClick={openCompose} className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 cursor-pointer">
          <PenSquare size={14} /> <span className="hidden md:inline">{t("common.new")}</span>
        </button>
        <div className="w-px h-6 bg-slate-200 mx-1" />
        <button onClick={() => openReply()} disabled={!hasSelection} className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
          <Reply size={14} /> <span className="hidden md:inline">{t("webmail.reply")}</span>
        </button>
        <button onClick={() => openReplyAll()} disabled={!hasSelection} className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
          <ReplyAll size={14} /> <span className="hidden md:inline">{t("webmail.reply_all")}</span>
        </button>
        <button onClick={() => openForward()} disabled={!hasSelection} className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
          <Forward size={14} /> <span className="hidden md:inline">{t("webmail.forward")}</span>
        </button>
        <div className="w-px h-6 bg-slate-200 mx-1" />
        <button onClick={() => {
          // F05: Handle multi-select delete from ribbon
          if (selectedUids.size > 0) { handleBulkDelete(); }
          else if (selectedUid) { handleDeleteMsg(selectedUid); }
        }} disabled={!hasSelection && selectedUids.size === 0}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-red-50 hover:text-red-600 disabled:opacity-30 disabled:cursor-default cursor-pointer">
          <Trash2 size={14} /> <span className="hidden md:inline">{t("webmail.delete_btn")}</span>
        </button>
        {/* Move dropdown */}
        <div className="relative">
          <button onClick={() => setShowMoveDropdown(!showMoveDropdown)} disabled={!hasSelection && selectedUids.size === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
            <FolderInput size={14} /> <span className="hidden md:inline">{t("webmail.move")}</span> <ChevronDown size={10} />
          </button>
          {showMoveDropdown && (selectedUid || selectedUids.size > 0) && (
            <div className="absolute top-full left-0 mt-1 w-48 bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-50 max-h-64 overflow-y-auto">
              {/* Folders in the currently-active mailbox */}
              {folders.filter(f => f.path !== activeFolder).map(f => {
                const FIcon = getFolderIcon(f.name, f.specialUse);
                return (
                  <button key={f.path} onClick={() => {
                    // F05: Handle multi-select move from ribbon
                    if (selectedUids.size > 0) { handleBulkMove(f.path); }
                    else if (selectedUid) { handleMoveMsg(selectedUid, f.path); }
                    setShowMoveDropdown(false);
                  }}
                    className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer flex items-center gap-2">
                    <FIcon size={12} className={getFolderIconColor(f.name, f.specialUse, false)} /> {f.name}
                  </button>
                );
              })}

              {/* Cross-account targets: shared mailboxes + (if currently in
                  one) the primary account. Moves into the INBOX of the
                  target; user can re-file from there. Bulk moves are
                  intentionally not supported here yet — cross-account move
                  is per-message and awaits server confirmation. */}
              {(() => {
                const crossTargets: Array<{ acct: string | null; label: string }> = [];
                if (activeAcct !== null) {
                  // From a shared mailbox we can move back to the primary.
                  crossTargets.push({ acct: null, label: t("webmail.primary_mailbox", { defaultValue: "Hoofdpostvak" }) });
                }
                for (const sm of sharedMailboxes) {
                  if (sm.email === activeAcct) continue;
                  crossTargets.push({ acct: sm.email, label: sm.label || sm.email });
                }
                if (crossTargets.length === 0) return null;
                return (
                  <>
                    <div className="border-t border-slate-200 my-1" />
                    <div className="px-3 py-1 text-[10px] uppercase tracking-wide text-slate-400">
                      {t("webmail.other_mailboxes", { defaultValue: "Andere mailboxen" })}
                    </div>
                    {crossTargets.map((tgt) => (
                      <button
                        key={`x:${tgt.acct ?? "__primary__"}`}
                        disabled={selectedUids.size > 0 || !selectedUid}
                        title={selectedUids.size > 0 ? t("webmail.cross_account_no_bulk", { defaultValue: "Cross-mailbox verplaatsen werkt nog niet voor meerdere berichten tegelijk" }) as string : undefined}
                        onClick={() => {
                          if (!selectedUid) return;
                          handleMoveMsgCrossAccount(selectedUid, tgt.acct, "INBOX");
                          setShowMoveDropdown(false);
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-purple-50 hover:text-purple-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
                      >
                        <Users size={12} className="text-purple-500" />
                        <span className="truncate">{tgt.label}</span>
                        <span className="text-slate-400 text-[10px] ml-auto">INBOX</span>
                      </button>
                    ))}
                  </>
                );
              })()}
            </div>
          )}
        </div>
        <button disabled={!hasSelection} className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
          <Archive size={14} /> <span className="hidden md:inline">{t("webmail.archive")}</span>
        </button>
        <button disabled={!hasSelection} className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-amber-50 hover:text-amber-600 disabled:opacity-30 disabled:cursor-default cursor-pointer">
          <Star size={14} />
        </button>
        <div className="flex-1" />
        {(() => {
          const windowLabel = cacheWindowDays >= MAIL_CACHE_ALL_DAYS
            ? t("webmail.body_cache_window_all", { defaultValue: "alles" })
            : `${cacheWindowDays}d`;

          // Cache uit → toon alleen de interne lijst-warmup als die loopt.
          if (cacheWindowDays <= 0) {
            return warmupProgress ? (
              <span className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-slate-500 whitespace-nowrap"
                title={t("webmail.cache_progress_title")}>
                <Loader2 size={11} className="animate-spin" />
                <span className="hidden sm:inline">{t("webmail.cache_progress", { done: warmupProgress.done, total: warmupProgress.total })}</span>
              </span>
            ) : null;
          }

          // Cache aan → ÉÉN gecombineerde indicator: de lijst-warmup vult de
          // eerste helft van het %, de mail-inhoud (pre-fill) de tweede helft.
          if (warmupProgress || bodyCacheProgress) {
            let pct = 0;
            if (bodyCacheProgress) {
              pct = 50 + (bodyCacheProgress.folderTotal > 0
                ? Math.round((bodyCacheProgress.folderIndex / bodyCacheProgress.folderTotal) * 50) : 0);
            } else if (warmupProgress && warmupProgress.total > 0) {
              pct = Math.round((warmupProgress.done / warmupProgress.total) * 50);
            }
            pct = Math.min(99, Math.max(1, pct));
            return (
              <span className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-teal-600 whitespace-nowrap"
                title={t("webmail.body_cache_progress_title", { count: bodyCacheCount })}>
                <Loader2 size={11} className="animate-spin" />
                <span className="hidden sm:inline">{t("webmail.body_cache_progress", { window: windowLabel, pct })}</span>
              </span>
            );
          }
          if (bodyCacheSyncing) {
            return (
              <span className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-slate-400 whitespace-nowrap"
                title={t("webmail.body_cache_syncing_title")}>
                <RefreshCw size={11} className="animate-spin" />
                <span className="hidden sm:inline">{t("webmail.body_cache_syncing")}</span>
              </span>
            );
          }
          if (bodyCacheQuotaFull) {
            return (
              <span className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-amber-600 whitespace-nowrap"
                title={t("webmail.cache_full_warning")}>
                <AlertTriangle size={11} />
                <span className="hidden sm:inline">{t("webmail.body_cache_quota_full")}</span>
              </span>
            );
          }
          if (bodyCacheCount > 0) {
            return (
              <span className="flex items-center gap-1 px-2 py-1 text-[11px] text-slate-400 whitespace-nowrap"
                title={t("webmail.body_cache_done_title", { count: bodyCacheCount })}>
                <Check size={11} className="text-teal-500" />
                <span className="hidden md:inline">{t("webmail.body_cache_done", { window: windowLabel })}</span>
              </span>
            );
          }
          return null;
        })()}
        <button onClick={() => loadMessages(undefined, true)} disabled={loading}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-500 rounded text-xs hover:bg-slate-100 cursor-pointer disabled:opacity-50">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
        </button>
      </div>}

      {/* 3-pane layout (horizontal on desktop, vertical stack on mobile) */}
      <div ref={mailContainerRef} className={`flex flex-1 min-h-0 ${isMobile ? "flex-col" : ""}`}>
        {/* Folder pane — resizable & collapsible (hidden on mobile) */}
        {!isMobile && <div className="bg-slate-50 border-r border-slate-200 flex flex-col flex-shrink-0 relative overflow-x-hidden transition-[width] duration-150" style={{ width: folderCollapsed ? 48 : folderWidth }}>
          {folderCollapsed ? (
            <>
              <div className="flex items-center justify-center py-3 border-b border-slate-200">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold ${activeAcct ? "bg-purple-600" : "bg-blue-600"}`} title={activeConfig.user}>
                  {activeAcct ? <Users size={14} /> : <User size={14} />}
                </div>
              </div>
              <FolderTree folders={folders} activeFolder={activeFolder} onSelect={switchFolder}
                onDropMessage={(toFolder) => {
                  // F05: Handle multi-select drop
                  if (selectedUids.size > 0) { handleBulkMove(toFolder); }
                  else if (selectedUid) { handleMoveMsg(selectedUid, toFolder); }
                }}
                onCreateFolder={handleCreateFolder}
                onRenameFolder={handleRenameFolder}
                onDeleteFolder={handleDeleteFolder}
                collapsed />
              {!useVault && (
                <div className="border-t border-slate-200 flex items-center justify-center py-2">
                  <button onClick={() => setShowSetup(true)} className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer" title={t("nav.settings")}>
                    <Settings size={14} />
                  </button>
                </div>
              )}
              <button
                onClick={() => { setFolderCollapsed(false); localStorage.setItem("webmail_folder_collapsed", "false"); }}
                className="absolute -right-3 top-3 w-6 h-6 bg-white border border-slate-200 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-50 cursor-pointer shadow-sm z-20"
                title={t("webmail.tt_expand_folder_pane")}
              >
                <ChevronsRight size={12} />
              </button>
            </>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${activeAcct ? "bg-purple-600" : "bg-blue-600"}`}>
                    {activeAcct ? <Users size={14} /> : <User size={14} />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{activeAccountEmail.split("@")[0]}</p>
                    <p className="text-[10px] text-slate-400 truncate">{activeAccountEmail}</p>
                  </div>
                </div>
              </div>
              <FolderTree folders={folders} activeFolder={activeFolder} onSelect={switchFolder}
                onDropMessage={(toFolder) => {
                  // F05: Handle multi-select drop
                  if (selectedUids.size > 0) { handleBulkMove(toFolder); }
                  else if (selectedUid) { handleMoveMsg(selectedUid, toFolder); }
                }}
                onCreateFolder={handleCreateFolder}
                onRenameFolder={handleRenameFolder}
                onDeleteFolder={handleDeleteFolder} />
              <div className="p-2 border-t border-slate-200 flex items-center gap-1">
                {/* Bij vault-accounts is ImapSetup uitgeschakeld (creds komen uit de
                    server-vault, zie render-guard), dus deze knop opende niets →
                    dode knop. Alleen tonen voor non-vault (legacy IMAP-config). */}
                {!useVault && (
                  <button onClick={() => setShowSetup(true)} className="flex-1 flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer">
                    <Settings size={12} /> {t("webmail.settings_label")}
                  </button>
                )}
                <button
                  onClick={() => setShowAddShared(true)}
                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded cursor-pointer"
                  title={t("webmail.add_shared_mailbox")}
                >
                  <Plus size={12} />
                </button>
                <button
                  onClick={() => { setFolderCollapsed(true); localStorage.setItem("webmail_folder_collapsed", "true"); }}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                  title={t("webmail.tt_collapse_folder_pane")}
                >
                  <ChevronsLeft size={12} />
                </button>
              </div>
              {/* Resize handle */}
              <div
                onMouseDown={(e) => { if (e.button !== 0) return; e.preventDefault(); folderResizing.current = true; document.body.style.cursor = "col-resize"; document.body.style.userSelect = "none"; }}
                className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-blue-400/40 active:bg-blue-500/50 z-10"
              />
            </>
          )}
        </div>}

        {/* Mobile folder selector (quick switcher + button to full folder tree) */}
        {isMobile && mobilePane === "list" && (
          <div className="flex items-center gap-2 px-3 py-2 bg-white border-b border-slate-200 md:hidden w-full">
            <button onClick={() => setMobilePane("folders")} className="p-2 -ml-1 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 flex-shrink-0" title={t("webmail.folders")}>
              <FolderOpen size={18} />
            </button>
            <select value={activeFolder} onChange={e => switchFolder(e.target.value)}
              className="flex-1 text-sm font-medium bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              {folders.filter(f => !getHiddenFolders().has(f.path)).map(f => (
                <option key={f.path} value={f.path}>
                  {f.name}{f.unseen ? ` (${f.unseen})` : ""}
                </option>
              ))}
            </select>
            {!useVault && (
              <button onClick={() => setShowSetup(true)} className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 flex-shrink-0">
                <Settings size={18} />
              </button>
            )}
          </div>
        )}

        {/* Mobile full-screen folder pane */}
        {isMobile && mobilePane === "folders" && (
          <div className="fixed inset-0 z-40 bg-white flex flex-col pt-[env(safe-area-inset-top,0px)]">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-white flex-shrink-0">
              <button onClick={() => setMobilePane("list")} className="p-2 -ml-1 rounded-lg hover:bg-slate-100">
                <ChevronLeft size={20} className="text-slate-600" />
              </button>
              <span className="text-sm font-semibold text-slate-800 flex-1">{t("webmail.folders")}</span>
              {!useVault && (
                <button onClick={() => setShowSetup(true)} className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100">
                  <Settings size={18} />
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              <FolderTree folders={folders} activeFolder={activeFolder} onSelect={(path) => {
                switchFolder(path);
                setMobilePane("list");
              }}
                onDropMessage={(toFolder) => {
                  if (selectedUids.size > 0) { handleBulkMove(toFolder); }
                  else if (selectedUid) { handleMoveMsg(selectedUid, toFolder); }
                }}
                onCreateFolder={handleCreateFolder}
                onRenameFolder={handleRenameFolder}
                onDeleteFolder={handleDeleteFolder} />
            </div>
          </div>
        )}

        {/* Message list pane with delete-on-hover — resizable */}
        {(!isMobile || mobilePane === "list") && <div
          className={`bg-white ${isMobile ? "flex-1" : "border-r border-slate-200 flex-shrink-0 relative"} flex flex-col`}
          style={isMobile ? undefined : { width: listWidth }}>
          <div className="px-4 py-2.5 border-b border-slate-200 flex-shrink-0 bg-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-800">{activeFolder}</span>
                <span className="text-xs text-slate-400">{mailSearch || showUnreadOnly ? `${filteredMessages.length}/` : ""}{total}</span>
                {unreadCount > 0 && <span className="text-[10px] text-blue-600 font-medium">{t("webmail.unread_count", { count: unreadCount })}</span>}
                {(() => {
                  // Fix 4: "Shared (ERP)" stub — alleen tonen als de folder
                  // matched aan een ERPNext-project. Klik = toast met uitleg
                  // over toekomstige feature (gedeeld postvak via ERPNext
                  // Communication). Geen functionaliteit nu, alleen visuele
                  // aanwezigheid van het idee.
                  const projectMatch = matchProjectFromFolder(activeFolder, allProjects);
                  if (!projectMatch) return null;
                  return (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setToast(t("webmail.shared_inbox_future", {
                          defaultValue: `Toekomstige feature: koppel mail via ERPNext Communication aan project ${projectMatch.name} — maakt mail-verkeer zichtbaar voor alle teamleden.`,
                          project: projectMatch.name,
                        }));
                      }}
                      title={t("webmail.shared_inbox_tooltip", { defaultValue: "Toekomstige feature: gedeeld postvak per project" })}
                      className="flex items-center gap-0.5 text-slate-400 hover:text-violet-600 cursor-pointer"
                    >
                      <Users2 size={13} />
                      <FolderKanban size={13} />
                    </button>
                  );
                })()}
              </div>
              <button
                onClick={() => setShowUnreadOnly(prev => !prev)}
                title={showUnreadOnly ? t("webmail.show_all_messages") : t("webmail.show_unread_only")}
                className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                  showUnreadOnly ? "bg-blue-100 text-blue-600" : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                }`}
              >
                {showUnreadOnly ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </div>
            <div className="relative mt-2">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={mailSearch}
                onChange={(e) => setMailSearch(e.target.value)}
                placeholder={t("webmail.search_placeholder")}
                className="w-full pl-8 pr-8 py-1.5 bg-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 border-0"
              />
              {mailSearch && (
                <button onClick={() => setMailSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X size={12} />
                </button>
              )}
            </div>
            {/* F07: Subfolder search toggle */}
            {getSubfolderPaths().length > 0 && (
              <label className="flex items-center gap-1.5 mt-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={searchSubfolders}
                  onChange={(e) => setSearchSubfolders(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-y-teal accent-[#45B6A8]"
                />
                <span className="text-[11px] text-slate-500">{t("webmail.search_subfolders")}</span>
                {loadingSubfolders && <span className="text-[10px] text-slate-400 ml-1">...</span>}
              </label>
            )}
          </div>
          {error && messages.length > 0 && <div className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs text-red-600">{error}</div>}
          {/* F05: Bulk action bar */}
          {selectedUids.size > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 bg-violet-50 border-b border-violet-200 flex-shrink-0">
              <input
                type="checkbox"
                checked={selectedUids.size === filteredMessages.length && filteredMessages.length > 0}
                ref={(el) => { if (el) el.indeterminate = selectedUids.size > 0 && selectedUids.size < filteredMessages.length; }}
                onChange={handleSelectAll}
                className="w-3.5 h-3.5 rounded border-slate-300 text-violet-600 cursor-pointer"
              />
              <span className="text-xs text-violet-700 font-medium">
                {t("webmail.n_selected", { count: selectedUids.size })}
              </span>
              <div className="flex-1" />
              <div className="relative" ref={bulkMoveDropdownRef}>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowBulkMoveDropdown(!showBulkMoveDropdown);
                  }}
                  className="text-xs px-3 py-1 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer flex items-center gap-1.5"
                >
                  <FolderInput size={12} /> {t("webmail.move")} <ChevronDown size={10} />
                </button>
                {showBulkMoveDropdown && (() => {
                  const q = bulkMoveSearch.trim().toLowerCase();
                  const filtered = folders
                    .filter(f => f.path !== activeFolder)
                    .filter(f => !q || f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q));
                  return (
                    <div className="absolute top-full left-0 mt-1 w-72 bg-white rounded-lg shadow-lg border border-slate-200 z-[100] flex flex-col max-h-80">
                      <div className="p-2 border-b border-slate-100">
                        <input
                          type="search"
                          autoFocus
                          value={bulkMoveSearch}
                          onChange={(e) => setBulkMoveSearch(e.target.value)}
                          placeholder={t("webmail.search_folders", { defaultValue: "Zoek mappen..." })}
                          className="w-full px-2 py-1 text-xs border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-400"
                        />
                      </div>
                      <div className="flex-1 overflow-y-auto py-1">
                        {folders.length === 0 ? (
                          <p className="text-xs text-slate-400 italic px-3 py-2">{t("common.loading")}</p>
                        ) : filtered.length === 0 ? (
                          <p className="text-xs text-slate-400 italic px-3 py-2">
                            {t("webmail.no_folder_matches", { defaultValue: "Geen mappen gevonden" })}
                          </p>
                        ) : filtered.map(f => {
                          const FIcon = getFolderIcon(f.name, f.specialUse);
                          return (
                            <button key={f.path} onClick={() => { handleBulkMove(f.path); setShowBulkMoveDropdown(false); setBulkMoveSearch(""); }}
                              className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer flex items-center gap-2">
                              <FIcon size={12} className={getFolderIconColor(f.name, f.specialUse, false)} /> {f.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
              <button
                onClick={openSortModal}
                title={t("webmail.sort_to_project.button_tooltip")}
                className="text-xs px-3 py-1 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer flex items-center gap-1.5"
              >
                <FolderKanban size={12} /> {t("webmail.sort_to_project.button")}
              </button>
              <button
                onClick={handleBulkDelete}
                className="text-xs px-3 py-1 bg-red-50 border border-red-200 text-red-600 rounded-lg hover:bg-red-100 cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 size={12} /> {t("webmail.delete_btn")}
              </button>
              <button
                onClick={() => { setSelectedUids(new Set()); lastClickedUid.current = null; }}
                className="text-xs px-2 py-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                title={t("webmail.clear_selection")}
              >
                <X size={14} />
              </button>
            </div>
          )}
          <div className="flex-1 overflow-y-auto">
            {loading && messages.length === 0 && (
              <div className="p-8 text-center">
                <div className="flex items-center justify-center gap-2 text-sm text-slate-400">
                  <Loader2 size={16} className="animate-spin" /> {t("webmail.loading_email")}
                </div>
                {slowLoading && (
                  <div className="mx-auto mt-4 max-w-sm flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs text-amber-700">
                    <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                    <span>{t("common.slow_loading_warning")}</span>
                  </div>
                )}
              </div>
            )}
            {!loading && messages.length === 0 && error && (
              <div className="m-6 p-4 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-sm font-medium text-red-700">{t("webmail.load_failed")}</p>
                <p className="mt-1 text-xs text-red-600 break-words">{error}</p>
                <button
                  onClick={() => { loadMessages(undefined, true); loadFolders(); }}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-300 text-red-700 rounded-lg text-xs font-medium hover:bg-red-100 cursor-pointer">
                  <RefreshCw size={12} /> {t("webmail.retry")}
                </button>
              </div>
            )}
            {!loading && filteredMessages.length === 0 && !error && (
              <div className="p-8 text-center text-sm text-slate-400">
                {mailSearch ? t("webmail.no_results") : t("webmail.no_messages")}
              </div>
            )}
            {(() => {
              let lastGroup = "";
              return filteredMessages.map((msg) => {
                const isSelected = selectedUid === msg.uid;
                const msgFolder = msg._folder || activeFolder;
                // In Verzonden / sub-folders daarvan: toon de ontvanger i.p.v.
                // de afzender (die ben je zelf).
                const showAsSent = isSentContext(msgFolder, folders);
                const primaryAddr = showAsSent && msg.to.length > 0 ? msg.to : msg.from;
                const sender = formatSender(primaryAddr);
                const displayName = showAsSent
                  ? (formatAddress(msg.to) || sender.name)
                  : sender.name;
                const catId = categories[`${msgFolder}:${msg.uid}`];
                const cat = catId ? EMAIL_CATEGORIES.find(c => c.id === catId) : null;
                const group = getDateGroup(msg.date);
                const showHeader = group !== lastGroup;
                lastGroup = group;
                const isCollapsed = collapsedGroups.has(group);
                const groupCount = showHeader ? filteredMessages.filter(m => getDateGroup(m.date) === group).length : 0;
                return (
                  <div key={msg._folder ? `${msg._folder}:${msg.uid}` : msg.uid}>
                    {showHeader && (
                      <button
                        onClick={() => setCollapsedGroups(prev => {
                          const next = new Set(prev);
                          if (next.has(group)) next.delete(group); else next.add(group);
                          try {
                            const key = `webmail_collapsed_${getActiveInstanceId()}_${activeFolder}`;
                            localStorage.setItem(key, JSON.stringify([...next]));
                          } catch { /* ignore */ }
                          return next;
                        })}
                        className="sticky top-0 z-10 w-full flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border-b border-slate-200 cursor-pointer hover:bg-slate-100 transition-colors"
                      >
                        {isCollapsed ? <ChevronRight size={12} className="text-slate-400" /> : <ChevronDown size={12} className="text-slate-400" />}
                        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{group}</span>
                        <span className="text-[10px] text-slate-400 ml-1">{groupCount}</span>
                      </button>
                    )}
                    {!isCollapsed && <div draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/x-mail-uid", String(msg.uid));
                        e.dataTransfer.effectAllowed = "move";
                        // F05: Include all selected UIDs for multi-select drag
                        if (selectedUids.size > 1 && selectedUids.has(msg.uid)) {
                          e.dataTransfer.setData("text/x-mail-uids", JSON.stringify([...selectedUids]));
                        }
                        setSelectedUid(msg.uid);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setEmailContextMenu({ x: e.clientX, y: e.clientY, uid: msg.uid });
                        setSelectedUid(msg.uid);
                      }}
                      className={`group relative border-b border-slate-100 transition-colors ${
                      selectedUids.has(msg.uid) ? "bg-violet-50 border-l-2 border-l-violet-500"
                      : isSelected ? "bg-blue-100 border-l-4 border-l-blue-600"
                      : !msg.seen ? "bg-white border-l-2 border-l-blue-400 hover:bg-slate-50"
                      : "border-l-2 border-l-transparent hover:bg-slate-50"
                    }`}>
                      <div className="flex items-start">
                        <button
                          onClick={(e) => {
                            if (e.shiftKey) {
                              e.preventDefault();
                              handleSelectEmail(msg.uid, e);
                              return;
                            }
                            if (e.ctrlKey || e.metaKey) {
                              e.preventDefault();
                              handleSelectEmail(msg.uid, e);
                              return;
                            }
                            // Direct openMessage — geen 250ms wachttijd meer.
                            // Originele code wachtte op dblclick-detectie zodat
                            // dblclick-popout kon onderscheppen voordat
                            // openMessage `loadingMsg=true` zette en de button
                            // disabled werd. Maar `disabled` is allang weg uit
                            // het button-element; de dblclick-handler kan
                            // gewoon parallel afvuren (browser stuurt eerst 2
                            // click-events en dan 1 dblclick — onze handler
                            // opent dan de popout-tab terwijl het preview-paneel
                            // links al laadt). Resultaat: typische klik wordt
                            // 250ms sneller (was de grootste post-cache-HIT
                            // wig in mail-open latency).
                            lastClickedUid.current = msg.uid;
                            setSelectedUids(new Set());
                            openMessage(msg);
                          }}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            // Cancel pending single-click open: we doen popout i.p.v. preview.
                            if (mailClickTimer.current !== null) {
                              window.clearTimeout(mailClickTimer.current);
                              mailClickTimer.current = null;
                            }
                            // Open de standalone mail-view in een echt nieuw
                            // browser-tabblad. Gedeelde logica met de popout-knop
                            // in het leespaneel (zie popoutMail).
                            popoutMail(msg.uid, msg._folder || activeFolder, msg.subject || "Y-app — mail");
                          }}
                          title={t("webmail.dblclick_to_popout", "Dubbelklik om in nieuw tabblad te openen")}
                          className={`flex-1 min-w-0 text-left pl-5 pr-10 ${isMobile ? "py-3.5" : "py-2.5"} cursor-pointer ${loadingMsg ? "opacity-70" : ""}`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              {cat && <span className={`w-2 h-2 rounded-full ${cat.color} flex-shrink-0`} title={t(cat.nameKey)} />}
                              <span className={`text-sm truncate ${!msg.seen ? "font-semibold text-slate-900" : "text-slate-700"}`}>{displayName}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {repliedMap[`${msgFolder}:${msg.uid}`] && <span title={t("webmail.replied")}><Reply size={11} className="text-green-500" /></span>}
                              {(() => {
                                // Server-flag msg.hasAttachments wordt door
                                // pre-deploy productie nog true gegeven voor
                                // mails met alleen inline sig-CIDs. Als we
                                // de full-msg al gecachet hebben kunnen we
                                // de echte staat afleiden en de paperclip
                                // verbergen bij sig-only mails.
                                if (!msg.hasAttachments) return null;
                                const cached = fullMsgCache.get(fmKey(msgFolder, msg.uid));
                                if (cached && cached.attachments) {
                                  const hasReal = cached.attachments.some(
                                    a => !isInlineAttachment(a, cached.htmlBody),
                                  );
                                  if (!hasReal) return null;
                                }
                                return <Paperclip size={11} className="text-slate-400" />;
                              })()}
                              {msg.flagged && <Star size={11} className="text-amber-400 fill-amber-400" />}
                              <span className="text-[11px] text-slate-400">{formatDate(msg.date)}</span>
                            </div>
                          </div>
                          <p className={`text-xs truncate mt-0.5 ${!msg.seen ? "font-medium text-slate-800" : "text-slate-500"}`}>
                            {msg.subject || t("webmail.no_subject")}
                          </p>
                          {msg._folder && (
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                              {msg._folder.split("/").pop() || msg._folder.split(".").pop() || msg._folder}
                            </p>
                          )}
                        </button>
                      </div>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDeleteMsg(msg.uid); }}
                        className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded hover:bg-red-100 text-slate-400 hover:text-red-600 transition-opacity cursor-pointer ${isMobile ? "opacity-70" : "opacity-0 group-hover:opacity-100"}`}
                        title={t("common.delete_tooltip")}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>}
                  </div>
                );
              });
            })()}
            {messages.length < total && (
              <button
                onClick={() => {
                  const next = currentPage + 1;
                  setCurrentPage(next);
                  loadMessages(undefined, false, next);
                }}
                disabled={loadingMore}
                className="w-full py-3 text-sm text-slate-500 hover:text-slate-700 hover:bg-slate-50 transition-colors border-t border-slate-100 cursor-pointer flex items-center justify-center gap-2"
              >
                {loadingMore ? (
                  <><Loader2 size={14} className="animate-spin" /> {t("webmail.loading_message")}</>
                ) : (
                  <>{t("webmail.load_more")} ({messages.length} / {total})</>
                )}
              </button>
            )}
            {/* Email context menu */}
            {emailContextMenu && (
              <div className="fixed bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-50 min-w-[180px]"
                style={{ left: Math.min(emailContextMenu.x, window.innerWidth - 200), top: Math.min(emailContextMenu.y, window.innerHeight - 300) }}>
                {(() => {
                  const ctxMsg = messages.find(m => m.uid === emailContextMenu.uid);
                  return ctxMsg?.seen ? (
                    <button onClick={() => { handleMarkUnread(emailContextMenu.uid); setEmailContextMenu(null); }}
                      className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer flex items-center gap-2">
                      <EyeOff size={12} /> {t("webmail.mark_unread")}
                    </button>
                  ) : (
                    <button onClick={() => { handleMarkRead(emailContextMenu.uid); setEmailContextMenu(null); }}
                      className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer flex items-center gap-2">
                      <Eye size={12} /> {t("webmail.mark_read")}
                    </button>
                  );
                })()}
                <div className="border-t border-slate-100 my-0.5" />
                <div className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase">{t("webmail.category")}</div>
                {EMAIL_CATEGORIES.map(c => {
                  const isActive = categories[`${activeFolder}:${emailContextMenu.uid}`] === c.id;
                  return (
                    <button key={c.id} onClick={() => {
                      const key = `${activeFolder}:${emailContextMenu.uid}`;
                      if (isActive) {
                        setCategoryForMessage(activeFolder, emailContextMenu.uid, null);
                        setCategories(prev => { const n = { ...prev }; delete n[key]; return n; });
                      } else {
                        setCategoryForMessage(activeFolder, emailContextMenu.uid, c.id);
                        setCategories(prev => ({ ...prev, [key]: c.id }));
                      }
                      setEmailContextMenu(null);
                    }}
                      className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${c.color}`} />
                      {t(c.nameKey)}
                      {isActive && <Check size={12} className="ml-auto text-blue-600" />}
                    </button>
                  );
                })}
                {categories[`${activeFolder}:${emailContextMenu.uid}`] && (
                  <button onClick={() => {
                    setCategoryForMessage(activeFolder, emailContextMenu.uid, null);
                    setCategories(prev => { const n = { ...prev }; delete n[`${activeFolder}:${emailContextMenu.uid}`]; return n; });
                    setEmailContextMenu(null);
                  }}
                    className="w-full text-left px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 cursor-pointer flex items-center gap-2">
                    <X size={12} /> {t("webmail.remove_category")}
                  </button>
                )}
              </div>
            )}
          </div>
          {/* List resize handle */}
          {!isMobile && <div
            onMouseDown={(e) => { if (e.button !== 0) return; e.preventDefault(); listResizing.current = true; document.body.style.cursor = "col-resize"; document.body.style.userSelect = "none"; }}
            className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-blue-400/40 active:bg-blue-500/50 z-10"
          />}
        </div>}

        {/* Reading pane */}
        {(!isMobile || mobilePane === "message") && (
          <div className={isMobile ? "fixed inset-0 z-40 bg-white flex flex-col pt-[env(safe-area-inset-top,0px)]" : "flex-1 flex flex-col"}>
            {isMobile && (
              <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-white flex-shrink-0">
                <button onClick={() => { setMobilePane("list"); setSelectedMsg(null); setSelectedUid(null); }}
                  className="p-2 -ml-1 rounded-lg hover:bg-slate-100">
                  <ChevronRight size={20} className="rotate-180 text-slate-600" />
                </button>
                <span className="text-sm font-medium text-slate-800 truncate flex-1">{selectedMsg?.subject || ""}</span>
              </div>
            )}
            {compose && !isMobile && !composeFloating ? (
              // Nieuwe mail / beantwoorden verschijnt INLINE in het leespaneel
              // (geen zwevend sleepbaar popup-venster meer). Op mobiel blijft
              // het de full-screen overlay hieronder. De popout-knop zet
              // composeFloating → het concept verhuist naar een eigen zwevend
              // venster (hieronder gerenderd) en het leespaneel komt weer vrij.
              <ComposeWindow inline compose={compose} onClose={() => setCompose(null)}
                onSendBackground={handleBackgroundSend} config={activeConfig}
                onPopout={() => setComposeFloating(true)} />
            ) : loadingMsg ? (
              // Toon de spinner zodra een mail laadt — óók als er nog een vorige
              // mail in beeld stond. Anders bleef de oude mail zichtbaar tijdens
              // het laden ("ik zie niet dat er wat geladen wordt / ik zie de
              // oude"). Cache-hits (in-memory/IDB) zetten loadingMsg niet, dus
              // die openen nog steeds zonder spinner-flits.
              <div className="flex-1 flex items-center justify-center bg-slate-50/50">
                <div className="text-center text-slate-400">
                  <RefreshCw size={24} className="mx-auto mb-2 animate-spin text-blue-500" />
                  <p className="text-sm">{t("webmail.loading_message")}</p>
                </div>
              </div>
            ) : (
              <ReadingPane message={selectedMsg} onReply={() => openReply()} onReplyAll={() => openReplyAll()} onForward={() => openForward()}
                onPopout={selectedUid ? () => popoutMail(selectedUid, activeFolder, selectedMsg?.subject) : undefined}
                onDelete={() => selectedUid && handleDeleteMsg(selectedUid)}
                onOpenAttachment={(idx) => selectedUid && openAttachment(selectedUid, idx)}
                onDownloadAttachment={(idx) => selectedUid && downloadAttachment(selectedUid, idx)}
                onDownloadAll={() => selectedUid && downloadAllAttachments(selectedUid)}
                onSaveToNextCloud={(idx) => selectedUid && saveAttachmentToNextCloud(selectedUid, idx)}
                onSaveAllToNextCloud={() => selectedUid && saveAllAttachmentsToNextCloud(selectedUid)}
                ncSaving={ncSaving}
                onSaveToNas={() => setSaveToNasOpen(true)}
                currentFolder={activeFolder}
                accountEmail={activeAccountEmail || ""}
                conversationMessages={conversationMsgs}
                loadingConversation={loadingConversation}
                onOpenThreadMessage={(m) => {
                  // Click op een thread-blokje opent die mail. Server-resultaten
                  // hebben een `folder` veld (kan andere folder zijn dan activeFolder).
                  const targetFolder = m.folder || activeFolder;
                  if (targetFolder !== activeFolder) {
                    switchFolder(targetFolder);
                  }
                  openMessage({ ...m, _folder: targetFolder } as MailMessage);
                }}
                onFollowUp={(action) => {
                  if (!selectedMsg) return;
                  const inst = getActiveInstance();
                  if (!inst?.url) { setToast(t("webmail.erpnext_url_unavailable")); return; }

                  const subject = selectedMsg.subject || "";
                  const senderName = selectedMsg.from?.[0]?.name || selectedMsg.from?.[0]?.address || "";
                  const senderEmail = selectedMsg.from?.[0]?.address || "";
                  const bodyPreview = (selectedMsg.textBody || "").slice(0, 500);

                  switch (action) {
                    case "task": {
                      const p = new URLSearchParams();
                      p.set("subject", subject);
                      if (bodyPreview) p.set("description", `${t("webmail.from_prefix")}: ${senderName} <${senderEmail}>\n${t("webmail.subject_prefix")}: ${subject}\n\n${bodyPreview}`);
                      window.open(`${inst.url}/app/task/new?${p}`, "_blank");
                      break;
                    }
                    case "quotation": {
                      const p = new URLSearchParams();
                      if (subject) p.set("title", subject);
                      if (senderName) p.set("party_name", senderName);
                      window.open(`${inst.url}/app/quotation/new?${p}`, "_blank");
                      break;
                    }
                    case "project": {
                      // Open the in-app project sidebar instead of redirecting to
                      // ERPNext. Customer hint = sender name; Projects.tsx tries
                      // an exact match against Customer.name / customer_name once
                      // its list loads, otherwise it leaves the hint in the
                      // customer search box for the user to refine.
                      const p = new URLSearchParams();
                      p.set("create", "1");
                      if (senderName) p.set("customer", senderName);
                      navigate(`/projects?${p.toString()}`);
                      break;
                    }
                    case "purchase-invoice": {
                      const p = new URLSearchParams();
                      if (subject) p.set("bill_no", subject);
                      window.open(`${inst.url}/app/purchase-invoice/new?${p}`, "_blank");
                      break;
                    }
                  }
                }} />
            )}
          </div>
        )}
      </div>

      {/* Attachment preview loading */}
      {attachPreviewLoading && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative flex items-center gap-3 bg-white rounded-xl px-6 py-4 shadow-xl">
            <Loader2 className="animate-spin text-blue-500" size={20} />
            <span className="text-sm text-slate-600">{t("webmail.loading_attachment", "Loading attachment...")}</span>
          </div>
        </div>
      )}

      {/* Attachment preview panel */}
      {attachPreview && (
        <div className="fixed inset-0 z-[55] flex pt-[env(safe-area-inset-top,0px)]">
          <div className="absolute inset-0 bg-black/40" onClick={closeAttachPreview} />
          <div className="relative ml-auto w-full md:w-[55%] max-w-[800px] h-full bg-white shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50 flex-shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {attachPreview.contentType.startsWith("image/") ? <FileImage size={16} className="text-green-500 shrink-0" /> :
                 attachPreview.contentType === "application/pdf" ? <FileText size={16} className="text-red-500 shrink-0" /> :
                 <File size={16} className="text-slate-400 shrink-0" />}
                <span className="text-sm font-medium text-slate-700 truncate">{attachPreview.filename}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a href={attachPreview.url} download={attachPreview.filename}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 cursor-pointer">
                  <ExternalLink size={12} /> {t("webmail.download")}
                </a>
                <button onClick={closeAttachPreview} className="p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer rounded hover:bg-slate-200">
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center p-4">
              {attachPreview.contentType.startsWith("image/") ? (
                <img src={attachPreview.url} alt={attachPreview.filename} className="max-w-full max-h-full object-contain rounded shadow-lg" />
              ) : attachPreview.contentType === "application/pdf" ? (
                // #view=FitH: open de pagina meteen passend op de smalle preview-
                // panel i.p.v. een ongunstige zoom. De volledige native werkbalk
                // (roteren, zoom, zoeken, print, download) blijft bewust behouden.
                <iframe src={`${attachPreview.url}#view=FitH`} className="w-full h-full border-0 rounded shadow-lg bg-white" title={attachPreview.filename} />
              ) : (
                <iframe src={attachPreview.url} className="w-full h-full border-0 rounded shadow-lg bg-white font-mono text-sm" title={attachPreview.filename} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compose — alleen op mobiel als full-screen overlay. Op desktop
          rendert compose INLINE in de leespaneel-kolom (zie hierboven), geen
          zwevend/sleepbaar popup-venster meer. */}
      {compose && isMobile && (
        <ComposeWindow compose={compose} onClose={() => {
          setCompose(null);
          if (mobilePane === "compose") setMobilePane(selectedMsg ? "message" : "list");
        }} onSendBackground={handleBackgroundSend} config={activeConfig} />
      )}

      {/* Bug #3: uit-gepopoute concept — zwevend/sleepbaar eigen venster naast
          het (weer vrijgekomen) leespaneel. Hergebruikt ComposeWindow niet-inline. */}
      {compose && !isMobile && composeFloating && (
        <ComposeWindow compose={compose} onClose={() => { setCompose(null); setComposeFloating(false); }}
          onSendBackground={handleBackgroundSend} config={activeConfig} />
      )}

      {/* Floating mail windows — geopend via dubbelklik. Blijven bovenop de UI
          staan zodat je in het achterliggende lees-paneel door kunt bladeren. */}
      {floatingMails.map((f, idx) => (
        <FloatingMailWindow key={f.id}
          offsetIndex={idx}
          msg={f.msg}
          folder={f.folder}
          onClose={() => closeFloatingMail(f.id)}
          onReply={() => openReply(f.msg, f.folder)}
          onReplyAll={() => openReplyAll(f.msg, f.folder)}
          onForward={() => openForward(f.msg)}
        />
      ))}

      {/* F06: Create folder modal */}
      {createFolderParent !== null && (
        <CreateFolderModal
          parentPath={createFolderParent}
          projects={allProjects}
          onConfirm={submitCreateFolder}
          onCancel={() => setCreateFolderParent(null)}
        />
      )}

      {/* "Sorteer in projectmap" reviewscherm */}
      <SortToProjectDialog
        open={showSortModal}
        onClose={() => setShowSortModal(false)}
        proposals={sortProposals}
        folders={folders}
        onConfirm={handleSortConfirm}
      />

      {/* Add shared mailbox dialog */}
      {showAddShared && (
        <AddSharedMailboxDialog
          primaryEmail={config.user || ""}
          onAdd={(email, label, effectiveUser) => {
            const updated = [...sharedMailboxes, { email, label, effectiveUser }];
            setSharedMailboxes(updated);
            saveSharedMailboxes(getActiveInstanceId(), updated);
            setShowAddShared(false);
            setToast(t("webmail.shared_added", { email }));
          }}
          onCancel={() => setShowAddShared(false)}
          existingEmails={[config.user, ...sharedMailboxes.map(m => m.email)]}
        />
      )}

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] animate-fade-in">
          <div className={`flex items-center gap-2.5 px-5 py-3 rounded-xl shadow-lg ${TOAST_ERROR_RE.test(toast) ? "bg-red-700 text-white" : "bg-slate-800 text-white"}`}>
            {TOAST_LOADING_RE.test(toast) ? (
              <Loader2 size={16} className="text-blue-300 animate-spin" />
            ) : TOAST_ERROR_RE.test(toast) ? (
              <X size={16} className="text-red-300" />
            ) : (
              <Check size={16} className="text-green-400" />
            )}
            <span className="text-sm font-medium">{toast}</span>
          </div>
        </div>
      )}

      {/* Save-to-NAS dialog */}
      <SaveToNasDialog
        open={saveToNasOpen}
        onClose={() => setSaveToNasOpen(false)}
        instanceId={getActiveInstanceId()}
        subject={selectedMsg?.subject || ""}
        from={selectedMsg?.from?.[0]?.name || selectedMsg?.from?.[0]?.address}
        attachments={saveToNasAttachments}
        fetchAttachmentBytes={fetchAttachmentBytesForNas}
        onToast={setToast}
        linkedProjectName={
          selectedMsg
            ? getEmailProjectLinks()[`${selectedMsg.uid}:${selectedMsg.subject}`] || undefined
            : undefined
        }
        currentFolder={activeFolder}
      />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   Y-next — Webmail op ERPNext `Communication`
   ══════════════════════════════════════════════════════════════════════════

   Dezelfde schermindeling als de IMAP-variant hierboven (mappen | lijst |
   leespaneel), maar met `lib/mail-erpnext.ts` als enige databron. Er is geen
   Express-server, geen IMAP-verbinding en geen IndexedDB-bodycache: elke
   lijst- of leesactie is een gewone ERPNext-resourcecall, die door de
   30s-responscache van `erpnext.ts` heen loopt.

   Wat hier ANDERS is dan bij IMAP, en waarom:

   - **Mappen zijn geen mappen.** De vaste vier (Postvak IN / Verzonden /
     Ongelezen / Prullenbak) zijn filters, de projectmappen zijn
     `reference_doctype`-koppelingen en de eigen mappen zijn ERPNext-tags
     (`mail/<naam>`). Een mail "verplaatsen" is dus taggen of koppelen, niet
     kopiëren-en-wissen: hij blijft in Postvak IN staan en verschijnt er *ook*
     in de eigen map. Daarom heet de sleepactie in de UI ook "toevoegen aan",
     niet "verplaatsen uit".
   - **Verwijderen gaat in twee stappen.** De prullenbakknop werkt direct en
     zonder bevestiging: hij zet `email_status` op `Trash`, waarmee de mail uit
     alle andere mappen verdwijnt en in de Prullenbak verschijnt. Pas *binnen*
     de Prullenbak biedt de UI "terugzetten" en "definitief verwijderen" aan —
     die laatste achter een bevestiging, want dat is een echte DELETE.
     Belangrijk: dit raakt alleen de ERPNext-kopie. ERPNext synchroniseert
     `email_status` niet terug naar IMAP, dus de mail blijft op de mailserver
     staan. De voetnoot onder de mappenkolom zegt dat er met zoveel woorden bij.
   - **De IMAP-mappensectie is informatief, niet klikbaar.** Zie
     `listImapFolders()` in de adapter: ERPNext legt de bronmap van een
     binnengehaalde mail niet vast, dus er valt niet per IMAP-map te filteren.
     Een klikbare maplijst zou hier dus iets beloven wat de data niet kan.
   - **Een eigen map verwijderen laat de mails staan.** Alleen het Tag-document
     verdwijnt; de bevestigingstekst zegt dat expliciet, want anders leest
     "map verwijderen" als "mail weg".

   Wat hier bewust ONTBREEKT: hernoemen van mappen, gedeelde postvakken,
   warmup/cache-chip en het bulk-sorteren naar projectmappen met voorspeller.
   Die UI hoort bij de IMAP-variant en blijft daar achter
   `isFeatureEnabled("webmail")`.
*/

/** Feature-gate voor de Communication-mail (Y-next, geen eigen server). */
const ERPNEXT_MAIL: ServerFeature = "erpnext-mail";

/** Paginagrootte van de berichtenlijst (gelijk aan de adapter-default). */
const ERP_PAGE_SIZE = 50;

/**
 * Hoe diep een teruggekeerde map maximaal opnieuw wordt opgehaald. Wie in
 * Postvak IN tien keer "Meer laden" heeft geklikt en daarna heen en weer
 * springt, hoeft niet elke keer 500 berichten opnieuw over de lijn te trekken.
 */
const ERP_MAX_RESTORE = 200;

/**
 * Met "Niet afgehandeld" aan: zoveel open mails in één keer. Het filter zit dan
 * in de query zelf, dus dit zijn alleen mails die nog iets van je vragen — en
 * die horen allemaal in beeld, niet de helft achter "Meer laden".
 */
const ERP_OPEN_PAGE_SIZE = 500;

/** Poll-interval van de verstoetser (nieuwe mail + mappentellers). */
const ERP_POLL_MS = 60_000;

/** Zoekterm-debounce. Elke toetsaanslag is anders een lijstquery. */
const ERP_SEARCH_DEBOUNCE_MS = 330;

/**
 * Hoe lang de opsteller stil moet zijn voordat het concept wordt weggeschreven.
 * Kort genoeg dat een snelle wissel niets kost, lang genoeg dat normaal typen
 * niet elke aanslag naar localStorage schrijft. Het wegklikken/wisselen
 * schrijft daarnaast altijd meteen weg (`persistDraft`), dus dit venster kan
 * nooit tekst kosten.
 */
const DRAFT_SAVE_DEBOUNCE_MS = 500;

/**
 * De gesplitste weergave bij beantwoorden: je antwoord bovenin, de mail waar
 * je op reageert eronder. Zo hoef je niet te wisselen om te lezen wat er
 * eigenlijk stond — dezelfde indeling als Outlook.
 *
 * `OPSTEL_MIN` is de hoogte waaronder het typvak niets meer waard is: de
 * adresregels en de knoppenbalk nemen al ruim honderd pixels.
 */
const OPSTEL_MIN = 220;
/**
 * Startshoogte van het typvak. Ruim, want schrijven is waar je hier bent: bij
 * 340 zag je nog geen vier regels tekst boven je handtekening. Wat de
 * gebruiker zelf versleept wint en blijft bewaard.
 */
const OPSTEL_START = 480;
/** Meeverhuisd met de ruimere standaard; zie waar hij uitgelezen wordt. */
const OPSTEL_HOOGTE_SLEUTEL = "mail_opsteller_hoogte_v2";

/** Bijlagetype dat `sendMail` accepteert. Afgeleid uit de adapter-signatuur,
 *  want het lucide-icoon `File` schaduwt de globale `File`-naam in dit
 *  bestand — `File[]` zou hier dus het verkeerde ding betekenen. */
type MailAttachmentFile = NonNullable<Parameters<typeof sendMail>[0]["attachments"]>[number];

interface ErpDraft {
  mode: "new" | "reply" | "replyAll" | "forward";
  /**
   * Sleutel waaronder dit concept lokaal bewaard wordt (zie `lib/mail-drafts`).
   * Zit in de opsteller-state zodat élke toetsaanslag naar dezelfde sleutel
   * schrijft, ook nadat de gebruiker tussendoor een andere mail opende.
   */
  draftKey: string;
  /** Communication waarop dit een antwoord/doorsturen is — voor het lijstlabel. */
  draftMessageName?: string;
  /**
   * De documentnaam van het serverconcept waar dit uit komt. Na versturen of
   * weggooien verdwijnt dat concept van de server; anders zou het er na het
   * versturen nog staan.
   */
  serverConcept?: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  /**
   * De volledige inhoud van het opstelvenster (HTML).
   *
   * Bij beantwoorden en doorsturen zit het geciteerde origineel hier ín, als
   * afsluitend `<blockquote data-y-quote>` — zie `lib/mail-quote`. Zo is het
   * tijdens het schrijven te lezen én te bewerken; vlak vóór verzenden splitst
   * `splitQuoteFromBody` het er weer af zodat de handtekening boven het citaat
   * belandt.
   */
  body: string;
  /**
   * Email Account waarvandaan verstuurd wordt (docname). Leeg = de eigen
   * postbus; de keuzelijst in de opsteller vult hem zodra je wisselt.
   */
  from?: string;
  /**
   * Gaat de handtekening onder dít bericht mee? Standaard ja; het
   * opstelvenster toont hem live en laat hem per bericht uitzetten.
   */
  includeSignature: boolean;
  /**
   * Staat de ondertekening als gewone tekst in `body`? Dan is hij daar één keer
   * ingevoegd (zie `voegOndertekeningIn`) en gaat bij verzenden precies dát mee.
   */
  signatureInBody?: boolean;
  inReplyTo?: string;
  reference?: { doctype: string; name: string };
  /** Zelf gekozen bestanden; die worden bij het versturen geüpload. */
  files: MailAttachmentFile[];
  /**
   * Bijlagen die met een doorsturing meegaan. Die staan al op de server, dus
   * ze reizen als docnaam mee in plaats van als bestand.
   */
  bestaandeBijlagen?: Doorstuurbijlage[];
}

/**
 * Onthoudt "alleen niet-afgehandeld" per instance. Bewust de `pref_`-prefix:
 * dit is een gewone gebruikersvoorkeur die mág meereizen naar een ander
 * apparaat (anders dan het mail-cachevenster, dat juist per apparaat hoort).
 */
/**
 * Onthoudt of er ook in de berichttekst gezocht wordt. Per instance en met de
 * `pref_`-prefix, net als "alleen niet-afgehandeld": wie het aanzet omdat hij
 * altijd op inhoud zoekt, hoort het niet elke keer opnieuw te moeten aanzetten.
 */
function zoekInInhoudPrefKey(instanceId: string): string {
  return `pref_${instanceId}_mail_search_content`;
}

function readZoekInInhoudPref(instanceId: string): boolean {
  try {
    return localStorage.getItem(zoekInInhoudPrefKey(instanceId)) === "1";
  } catch {
    return false;
  }
}

function saveZoekInInhoudPref(instanceId: string, value: boolean): void {
  try {
    if (value) localStorage.setItem(zoekInInhoudPrefKey(instanceId), "1");
    else localStorage.removeItem(zoekInInhoudPrefKey(instanceId));
  } catch {
    /* opslag geblokkeerd — dan geldt het alleen voor dit bezoek */
  }
}

/**
 * Onthoudt welke kant van de post er doorzocht wordt. Standaard alleen
 * inkomend: wie zoekt, zoekt meestal wat hij binnenkreeg, en de eigen
 * antwoorden met hetzelfde onderwerp maken de lijst anders dubbel zo lang.
 */
function zoekRichtingPrefKey(instanceId: string): string {
  return `pref_${instanceId}_mail_search_direction`;
}

function readZoekRichtingPref(instanceId: string): ZoekRichting {
  try {
    const waarde = localStorage.getItem(zoekRichtingPrefKey(instanceId));
    return waarde === "verzonden" || waarde === "alles" ? waarde : "inkomend";
  } catch {
    return "inkomend";
  }
}

function saveZoekRichtingPref(instanceId: string, value: ZoekRichting): void {
  try {
    if (value === "inkomend") localStorage.removeItem(zoekRichtingPrefKey(instanceId));
    else localStorage.setItem(zoekRichtingPrefKey(instanceId), value);
  } catch {
    /* opslag geblokkeerd — dan geldt het alleen voor dit bezoek */
  }
}

/**
 * Onthoudt of een gesprek als stapel getoond wordt. Standaard aan: een gesprek
 * lees je als berichten onder elkaar. Alleen de keuze "uit" wordt bewaard.
 */
function gesprekStapelPrefKey(instanceId: string): string {
  return `pref_${instanceId}_mail_thread_stacked`;
}

/** Sleutel voor "staat de kop van de geopende mail open?". */
function kopSleutel(instanceId: string): string {
  return `pref_${instanceId}_mail_kop_open`;
}

/** Sleutel voor "staat de conversatiebalk open?". */
function gesprekSleutel(instanceId: string): string {
  return `pref_${instanceId}_mail_gesprek_open`;
}

/** Een aan/uit-voorkeur lezen; standaard open. */
function leesOpenPref(sleutel: string): boolean {
  try {
    return localStorage.getItem(sleutel) !== "0";
  } catch {
    return true;
  }
}

function bewaarOpenPref(sleutel: string, open: boolean): void {
  try {
    localStorage.setItem(sleutel, open ? "1" : "0");
  } catch { /* privémodus */ }
}

function readGesprekStapelPref(instanceId: string): boolean {
  try {
    return localStorage.getItem(gesprekStapelPrefKey(instanceId)) !== "0";
  } catch {
    return true;
  }
}

function saveGesprekStapelPref(instanceId: string, value: boolean): void {
  try {
    if (value) localStorage.removeItem(gesprekStapelPrefKey(instanceId));
    else localStorage.setItem(gesprekStapelPrefKey(instanceId), "0");
  } catch {
    /* opslag geblokkeerd — dan geldt het alleen voor dit bezoek */
  }
}

function unhandledOnlyPrefKey(instanceId: string): string {
  return `pref_${instanceId}_mail_unhandled_only`;
}

function readUnhandledOnlyPref(instanceId: string): boolean {
  try {
    return localStorage.getItem(unhandledOnlyPrefKey(instanceId)) === "1";
  } catch {
    return false;
  }
}

function saveUnhandledOnlyPref(instanceId: string, value: boolean): void {
  try {
    if (value) localStorage.setItem(unhandledOnlyPrefKey(instanceId), "1");
    else localStorage.removeItem(unhandledOnlyPrefKey(instanceId));
  } catch {
    /* privémodus / vol quotum: het filter werkt gewoon, alleen niet onthouden */
  }
}

/** Eén map plus het geheugen van hoe diep hij al geladen was. */
interface ErpFolderSnapshot {
  messages: ErpMailMessage[];
  hasMore: boolean;
}

/**
 * Eén "pagina" berichten, of dat nu uit een map of uit een zoekactie komt.
 *
 * `searchMessages` kent geen offset — het is één query over alle mappen heen.
 * De paginering snijdt daarom zelf: haal `start + limit` treffers op en gooi
 * de eerste `start` weg. Prijs is dat "Meer laden" in zoekmodus de al getoonde
 * treffers opnieuw ophaalt; winst is dat de lijstcode maar één vorm kent.
 */
async function fetchErpSlice(
  folder: string,
  term: string,
  start: number,
  limit: number,
  mailbox: string,
  inInhoud = false,
  richting: ZoekRichting = "inkomend",
  alleenOpen = false,
): Promise<{ rows: ErpMailMessage[]; hasMore: boolean }> {
  // Zoeken bínnen een connectie blijft binnen die connectie. Voor de gewone
  // mappen is zoeken bewust wél mapoverstijgend (dat is wat je van een
  // zoekbalk verwacht), maar een connectie is een *selectie* die de gebruiker
  // zelf heeft aangezet — die mag een toetsaanslag niet stilletjes opheffen.
  if (isConnectionFolder(folder)) {
    const page = await listMailboxMessagesPaged(folder, { start, limit, search: term });
    return { rows: page.messages, hasMore: page.hasMore };
  }
  if (term) {
    const window = start + limit;
    // `*.ifc` is een vraag naar een soort bijlage, geen tekst om op te zoeken.
    const vraag = leesZoekopdracht(term);
    // Binnen de gekozen postbus, net als bladeren; zonder dit zocht een
    // beheerder door de post van alle collega's heen.
    // Naast onderwerp, afzender en ontvangers ook de mails die gekoppeld zijn
    // aan een project, klant, leverancier of lead waar de zoekterm bij past.
    const rows = vraag.soort === "bijlage"
      ? await searchByAttachment(vraag.extensie, { limit: window, mailbox, richting })
      : await Promise.all([
        searchMessages(vraag.term, { limit: window, mailbox, includeContent: inInhoud, richting }),
        searchByConnections(vraag.term, { limit: window, mailbox, richting }).catch(() => [] as ErpMailMessage[]),
      ]).then(([tekst, connecties]) => voegZoekresultatenSamen(tekst, connecties, window));
    return { rows: rows.slice(start), hasMore: rows.length === window };
  }
  const page = await listMailboxMessagesPaged(folder, { start, limit, mailbox, alleenOpen });
  return { rows: page.messages, hasMore: page.hasMore };
}

/**
 * Sleutel voor het maponthoud. Dezelfde map in een andere postbus is een
 * andere lijst; zonder de postbus in de sleutel toont een wissel eerst nog
 * even de berichten van de vorige postbus.
 */
function snapKey(mailbox: string, folder: string, alleenOpen = false): string {
  // Met en zonder "Niet afgehandeld" zijn twee verschillende lijsten.
  return JSON.stringify([mailbox, folder, alleenOpen]);
}

function ErpNextWebmail() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const projects = useProjects();

  const [setupOk, setSetupOk] = useState<boolean | null>(null);
  const [selfEmail, setSelfEmail] = useState("");

  /*
   * De afwezigheidsmelding van je eigen postbus. Een keer ophalen bij het
   * openen van de mail: zolang hij aan staat, hoort dat in beeld te staan. Een
   * melding die blijft lopen terwijl je allang terug bent, merk je anders pas
   * als een klant ernaar vraagt.
   */
  const [afwezigheid, setAfwezigheid] = useState<AfwezigheidStand | null>(null);
  const [toonAfwezigheid, setToonAfwezigheid] = useState(false);
  useEffect(() => {
    let afgebroken = false;
    haalAfwezigheid()
      .then((stand) => { if (!afgebroken) setAfwezigheid(stand); })
      .catch(() => { /* geen postbus op de mailserver: dan geen balk */ });
    return () => { afgebroken = true; };
  }, []);

  const [folders, setFolders] = useState<ErpMailFolder[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>(MAIL_FOLDER_INBOX);
  // Synchroon leesbare spiegels voor de race-guard in loadList: een laat
  // antwoord voor map/zoekterm A mag de lijst van B niet overschrijven.
  const activeFolderRef = useRef(MAIL_FOLDER_INBOX);
  const searchRef = useRef("");

  const [messages, setMessages] = useState<ErpMailMessage[]>([]);
  const messagesRef = useRef<ErpMailMessage[]>([]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  /** Laadgeheugen per map, zodat terugkeren niet bij pagina 1 begint. */
  const snapshotsRef = useRef(new Map<string, ErpFolderSnapshot>());

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [zoekFocus, setZoekFocus] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  /**
   * "Alleen niet-afgehandeld". Standaard **uit**: een filter dat mail verbergt
   * mag niemand overkomen zonder dat hij het zelf aanzette. De keuze staat per
   * apparaat/gebruiker in localStorage zodat hij een herlaadbeurt overleeft.
   */
  const [unhandledOnly, setUnhandledOnly] = useState(
    () => readUnhandledOnlyPref(getActiveInstanceId()),
  );
  useEffect(() => {
    saveUnhandledOnlyPref(getActiveInstanceId(), unhandledOnly);
  }, [unhandledOnly]);
  const unhandledOnlyRef = useRef(unhandledOnly);
  const [zoekInInhoud, setZoekInInhoud] = useState(
    () => readZoekInInhoudPref(getActiveInstanceId()),
  );
  const zoekInInhoudRef = useRef(zoekInInhoud);
  useEffect(() => {
    saveZoekInInhoudPref(getActiveInstanceId(), zoekInInhoud);
  }, [zoekInInhoud]);
  const [zoekRichting, setZoekRichting] = useState<ZoekRichting>(
    () => readZoekRichtingPref(getActiveInstanceId()),
  );
  const zoekRichtingRef = useRef(zoekRichting);
  useEffect(() => {
    saveZoekRichtingPref(getActiveInstanceId(), zoekRichting);
  }, [zoekRichting]);

  const [selected, setSelected] = useState<ErpMailMessage | null>(null);
  const [body, setBody] = useState<{ html: string; attachments: BerichtBijlage[] } | null>(null);

  /**
   * De pdf die naast de mail staat.
   *
   * Naast de mail en niet in een nieuw tabblad: bij een factuur of tekening
   * wil je de bijlage lezen mét de mail ernaast, niet in plaats daarvan.
   */
  /**
   * Wat er naast de mail staat. Eén kolom, dus één bijlage tegelijk; het soort
   * bepaalt wie hem tekent — een pdf de browser zelf, een bouwmodel de
   * IFC-viewer.
   */
  const [voorbeeld, setVoorbeeld] = useState<{
    url: string; naam: string; soort: BijlageSoort;
    /** Bij een afbeelding: bladeren langs álle plaatjes, ook die uit de mailtekst. */
    metOpmaak?: boolean;
  } | null>(null);
  /**
   * Een afbeelding over het hele scherm. Alleen op een smal scherm (telefoon):
   * daar is geen kolom naast de mail, dus zou een klik op een foto niets doen.
   */
  const [lichtbak, setLichtbak] = useState<{ url: string; naam: string } | null>(null);

  /**
   * De uitnodiging die bij de geopende mail hoort.
   *
   * Eén keer hier, en van hieruit naar de balk boven het bericht én de kolom
   * ernaast. Zouden die het allebei zelf ophalen, dan gaat er per mail twee
   * keer een verzoek naar de mailserver en kunnen ze een andere stand tonen.
   */
  /*
   * Antwoord je op een uitnodiging, dan is die mail daarmee afgehandeld. Het
   * afvinken zelf gebeurt met `applyHandled`, verderop in dit bestand — via
   * deze ref, zodat de volgorde van het bestand niet om hoeft.
   */
  const afhandelenRef = useRef<(naam: string) => void>(() => {});
  const uitnodiging = useUitnodiging(
    body?.attachments ?? [], selected?.name,
    useCallback((naam: string) => afhandelenRef.current(naam), []),
  );

  /**
   * Het gesprek als stapel lezen in plaats van één bericht tegelijk.
   *
   * Een keuze en geen vervanging: bij een lange draad wil je doorlezen, bij
   * één losse mail is de stapel alleen maar een extra regel eromheen. De
   * stand blijft staan terwijl je door de lijst loopt, zodat je hem niet bij
   * elk bericht opnieuw aanzet.
   */
  // Standaard aan: een gesprek lees je als berichten onder elkaar. Wie de
  // stapel uitzet, houdt dat - zie `readGesprekStapelPref`.
  /**
   * De kop van de geopende mail (ontvangers, kenmerk, koppelingen) en de
   * conversatiebalk zijn in te klappen. Wie de hele dag in de mail zit, wil
   * vooral de tekst zien; de keuze blijft bewaard per omgeving.
   */
  const [kopOpen, setKopOpen] = useState(() => leesOpenPref(kopSleutel(getActiveInstanceId())));
  const [gesprekOpen, setGesprekOpen] = useState(() => leesOpenPref(gesprekSleutel(getActiveInstanceId())));
  const wisselKop = useCallback(() => {
    setKopOpen((open) => {
      bewaarOpenPref(kopSleutel(getActiveInstanceId()), !open);
      return !open;
    });
  }, []);
  const wisselGesprek = useCallback(() => {
    setGesprekOpen((open) => {
      bewaarOpenPref(gesprekSleutel(getActiveInstanceId()), !open);
      return !open;
    });
  }, []);

  const [gesprekStapel, setGesprekStapel] = useState(
    () => readGesprekStapelPref(getActiveInstanceId()),
  );
  useEffect(() => {
    saveGesprekStapelPref(getActiveInstanceId(), gesprekStapel);
  }, [gesprekStapel]);

  /**
   * De huisstijl voor uitgaande post — één instelling voor de hele
   * organisatie (`lib/mailOpmaak`). Eén keer ophalen per keer dat de
   * mailpagina opent; hij verandert zelden en een mislukte ophaalpoging valt
   * stil terug op de standaard.
   */
  const [mailOpmaak, setMailOpmaak] = useState<MailOpmaak>(STANDAARD_MAIL_OPMAAK);
  useEffect(() => {
    let afgebroken = false;
    void fetchMailOpmaak().then((o) => { if (!afgebroken) setMailOpmaak(o); });
    return () => { afgebroken = true; };
  }, []);
  const huisstijl = useMemo(() => opmaakStijl(mailOpmaak), [mailOpmaak]);
  const [bodyLoading, setBodyLoading] = useState(false);
  const [thread, setThread] = useState<ErpMailMessage[]>([]);

  /**
   * De verzonden (of anderszins buiten deze map staande) berichten die de
   * zichtbare gesprekken compleet maken. Aparte state, bewust níet samengevoegd
   * met `messages`: ze mogen geen eigen regel worden en niet meetellen in de
   * paginering of de mappentellers — zie `groupThreads` in `lib/mail-threads`.
   */
  const [threadExtras, setThreadExtras] = useState<ErpMailMessage[]>([]);
  /** Welke gesprekken staan uitgeklapt? Standaard alles dicht, met een teller. */
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(() => new Set());

  /** Meervoudige selectie voor de bulkbalk. */
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const lastClickedRef = useRef<number | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);

  const [draft, setDraft] = useState<ErpDraft | null>(null);
  const [sending, setSending] = useState(false);
  /**
   * Alle lokaal bewaarde concepten van deze instance. Eén keer inlezen bij het
   * openen van de mailpagina; daarna is deze state de bron voor het
   * "Concept"-label in de lijst en houdt `persistDraft` hem gelijk met
   * localStorage.
   */
  const [drafts, setDrafts] = useState<MailDraftMap>(() => loadDrafts(getActiveInstanceId()));
  /**
   * Concepten die op de server staan in plaats van in deze browser — zie
   * `lib/mail-concepten`. Ze staan bij de losse concepten bovenaan Postvak IN.
   */
  const [serverConcepten, setServerConcepten] = useState<ServerConcept[]>([]);
  const haalConcepten = useCallback(() => {
    void haalServerConcepten().then(setServerConcepten);
  }, []);
  useEffect(() => { haalConcepten(); }, [haalConcepten]);

  const [showLinkPicker, setShowLinkPicker] = useState(false);
  /** De "koppel aan wat je maar wil"-dialoog; los van de snelle projectkiezer. */
  const [koppelDialoog, setKoppelDialoog] = useState(false);

  /**
   * Hoogte van het opstelvenster in de gesplitste weergave, in pixels. Blijft
   * bewaard: hoe je de verhouding zet is een voorkeur, geen instelling per
   * mail.
   */
  const [opstelHoogte, setOpstelHoogte] = useState(() => {
    // Nieuwe sleutel bij een nieuwe standaardhoogte. De oude werd bij elke
    // montage weggeschreven, ook zonder dat iemand ooit gesleept had, dus
    // iedereen droeg de vorige waarde mee en zou de ruimere start nooit zien.
    try {
      const opgeslagen = Number(localStorage.getItem(OPSTEL_HOOGTE_SLEUTEL));
      if (Number.isFinite(opgeslagen) && opgeslagen >= OPSTEL_MIN) return opgeslagen;
    } catch { /* privémodus */ }
    return OPSTEL_START;
  });
  useEffect(() => {
    try { localStorage.setItem(OPSTEL_HOOGTE_SLEUTEL, String(opstelHoogte)); } catch { /* privémodus */ }
  }, [opstelHoogte]);

  /** Slepen aan de scheiding tussen antwoord en origineel. */
  const startSplitSleep = useCallback((e: ReactMouseEvent) => {
    e.preventDefault();
    const beginY = e.clientY;
    const beginHoogte = opstelHoogte;
    volgSleep({
      cursor: "row-resize",
      beweeg: (ev) => {
        const ruimte = window.innerHeight - 160; // kop van de app en de lijstbalk
        setOpstelHoogte(Math.min(Math.max(beginHoogte + (ev.clientY - beginY), OPSTEL_MIN), ruimte));
      },
    });
  }, [opstelHoogte]);

  /**
   * Breedte van de mappenkolom en de berichtenlijst, te verslepen aan hun
   * rechterrand. Zie `mail-kolommen.ts` voor de grenzen.
   */
  const [mappenBreedte, setMappenBreedte] = useState(() => {
    try { return opgeslagenKolom("mappen", localStorage.getItem(KOLOM_SLEUTEL.mappen)); } catch { return KOLOM_START.mappen; }
  });
  const [lijstBreedte, setLijstBreedte] = useState(() => {
    try { return opgeslagenKolom("lijst", localStorage.getItem(KOLOM_SLEUTEL.lijst)); } catch { return KOLOM_START.lijst; }
  });

  /** Slepen aan de rand van een kolom. Pas bij loslaten bewaren, niet bij elke pixel. */
  const startKolomSleep = useCallback((kolom: MailKolom, e: ReactMouseEvent<HTMLElement>) => {
    e.preventDefault();
    const beginX = e.clientX;
    const begin = kolom === "mappen" ? mappenBreedte : lijstBreedte;
    const andere = kolom === "mappen" ? lijstBreedte : mappenBreedte;
    // De rij met de drie kolommen, zodat de zijbalk van de app niet meetelt.
    const ruimte = e.currentTarget.parentElement?.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
    const zet = kolom === "mappen" ? setMappenBreedte : setLijstBreedte;
    let laatste = begin;
    volgSleep({
      cursor: "col-resize",
      beweeg: (ev) => {
        laatste = begrensKolom(kolom, begin + (ev.clientX - beginX), ruimte, andere);
        zet(laatste);
      },
      klaar: () => {
        try { localStorage.setItem(KOLOM_SLEUTEL[kolom], String(laatste)); } catch { /* privémodus */ }
      },
    });
  }, [mappenBreedte, lijstBreedte]);

  /**
   * Breedte van het voorbeeldpaneel naast de mail. Te slepen aan zijn
   * linkerrand; dubbelklikken zet hem terug. Een tekening wil je breed, een
   * pdf vaak smaller — dat is een keuze van het moment, dus versleepbaar.
   */
  const [voorbeeldBreedte, setVoorbeeldBreedte] = useState(() => {
    try { return opgeslagenVoorbeeld(localStorage.getItem(VOORBEELD_SLEUTEL)); } catch { return VOORBEELD_START; }
  });

  const startVoorbeeldSleep = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    e.preventDefault();
    const beginX = e.clientX;
    const begin = voorbeeldBreedte;
    // De rij met de mail en het voorbeeld ernaast.
    const ruimte = e.currentTarget.parentElement?.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
    let laatste = begin;
    // Via `volgSleep`: dit paneel bevat de pdf-preview (een iframe), en een
    // loslaten boven dat iframe kwam hier eerder nooit aan.
    volgSleep({
      cursor: "col-resize",
      beweeg: (ev) => {
        // Naar links slepen maakt het paneel breder: het staat rechts.
        laatste = begrensVoorbeeld(begin - (ev.clientX - beginX), ruimte);
        setVoorbeeldBreedte(laatste);
      },
      klaar: () => {
        try { localStorage.setItem(VOORBEELD_SLEUTEL, String(laatste)); } catch { /* privémodus */ }
      },
    });
  }, [voorbeeldBreedte]);

  const herstelVoorbeeld = useCallback(() => {
    setVoorbeeldBreedte(VOORBEELD_START);
    try { localStorage.removeItem(VOORBEELD_SLEUTEL); } catch { /* privémodus */ }
  }, []);

  const herstelKolom = useCallback((kolom: MailKolom) => {
    (kolom === "mappen" ? setMappenBreedte : setLijstBreedte)(KOLOM_START[kolom]);
    try { localStorage.removeItem(KOLOM_SLEUTEL[kolom]); } catch { /* privémodus */ }
  }, []);
  const [projectSearch, setProjectSearch] = useState("");

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderMenu, setFolderMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  /** Het contextmenu van de Prullenbak, met de stand van die Prullenbak (null = nog niet geteld). */
  const [prullenbakMenu, setPrullenbakMenu] = useState<{ x: number; y: number; stand: PrullenbakStand | null } | null>(null);
  /** Het overzicht "Verwijderde items herstellen"; draagt de postbus waar het over gaat. */
  const [herstelVoor, setHerstelVoor] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const dragNamesRef = useRef<string[]>([]);

  /** Aflever-status per verzonden Communication (leeg = geen leesrecht). */
  const [queueStatus, setQueueStatus] = useState<Record<string, string>>({});

  /** IMAP-mappen die ERPNext synct — alleen-lezen info, zie `listImapFolders`. */
  /**
   * Momentopname van de koppelingen. Wordt **lui** geladen: bij het openen van
   * een mail (voor de connectiechips) of bij het uitklappen van de
   * connectiekolom — niet bij het openen van de mailpagina, zodat die niet
   * eerst op drie extra queries wacht.
   */
  const [connIndex, setConnIndex] = useState<ConnectionIndex | null>(() => peekConnectionIndex());
  /** Bumpen zodra er iets aan de koppelingen verandert (koppelen, weggooien). */
  const [connToken, setConnToken] = useState(0);

  /** Vraag de momentopname op (en ververs hem na een koppelactie). */
  const ensureConnIndex = useCallback((force?: boolean) => {
    loadConnectionIndex(force ? { force: true } : undefined)
      .then(setConnIndex)
      .catch(() => { /* connecties zijn een navigatiehulp; de lijst werkt door */ });
  }, []);

  /**
   * Er is iets aan de koppelingen veranderd. De momentopname is dan verouderd
   * én de connectiekolom moet opnieuw tellen — maar alleen als hij al eens
   * geladen is: anders zou een koppelactie de luiheid tenietdoen.
   */
  const connectionsChanged = useCallback(() => {
    invalidateConnectionIndex();
    setConnToken((n) => n + 1);
    if (peekConnectionIndex()) ensureConnIndex(true);
  }, [ensureConnIndex]);

  /* ─── Mailherkenning: inkoopfactuur / lead / offerteaanvraag / project ─── */
  /**
   * Leveranciers, klanten en eigen maildomeinen — alles wat `classifyMailIntent`
   * nodig heeft. Leeg = herkenning staat uit (bv. zonder leesrecht op Supplier
   * en Customer); de webmail merkt daar verder niets van.
   */
  const [intentCtx, setIntentCtx] = useState<MailIntentContext>(
    () => ({ suppliers: [], customers: [] }),
  );
  /** Mails waarvan de gebruiker zei "dit is het niet" (per apparaat, per soort). */
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissedMailSuggestions());
  const [bookingFor, setBookingFor] = useState<{ msg: ErpMailMessage; intent: MailIntent } | null>(null);
  const [leadFor, setLeadFor] = useState<{ msg: ErpMailMessage; intent: MailIntent } | null>(null);
  /** Open staat de offertedialoog voor deze mail, met de partij die vaststaat. */
  const [quoteFor, setQuoteFor] = useState<{ msg: ErpMailMessage; party: QuoteParty } | null>(null);
  /** Melding na een geslaagde boeking, met een klikbaar factuurnummer. */
  const [bookedNotice, setBookedNotice] = useState<BookingResult | null>(null);
  /** Melding na een aangemaakte lead/offerteaanvraag. */
  const [createdNotice, setCreatedNotice] = useState<
    { doctype: "Lead" | "Opportunity"; result: BookingResult } | null
  >(null);
  /** Melding na een aangemaakte concept-offerte. */
  const [quoteNotice, setQuoteNotice] = useState<BookingResult | null>(null);

  /* ─── Afzender → relatie ─── */
  /** Open staat de `AddRelationDialog` voor deze mail. */
  const [relationFor, setRelationFor] = useState<ErpMailMessage | null>(null);
  /**
   * Is de afzender van de open mail al bekend in ERPNext? Het adres gaat mee
   * in de state (zelfde patroon als `senderHistory`): zo kan de uitkomst van
   * de vórige mail nooit heel even bij de huidige afzender horen.
   */
  const [senderRelation, setSenderRelation] = useState<
    { email: string; found: ExistingRelation } | null
  >(null);

  /* ─── Projectsuggestie ─── */
  const [projectHints, setProjectHints] = useState<
    { name: string; projectName: string; customer?: string }[]
  >([]);
  /**
   * Projecten waaraan eerdere mails van de afzender van de open mail hingen.
   * Het adres gaat mee in de state: zo hoeft er bij een wissel geen
   * synchrone reset te gebeuren en kan de historie van de vórige afzender
   * nooit even meetellen voor de huidige.
   */
  const [senderHistory, setSenderHistory] = useState<{ sender: string; projects: string[] }>(
    () => ({ sender: "", projects: [] }),
  );
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);

  /**
   * Postbussen waar deze gebruiker in mag kijken: zijn eigen adres plus de
   * gedeelde bussen. De lijst komt uit `listMailboxes` en is dus per gebruiker
   * anders — wie geen eigen Email Account heeft, ziet alleen de gedeelde.
   */
  const [signature, setSignature] = useState("");
  const [mailboxes, setMailboxes] = useState<ErpMailbox[]>([]);
  /** Actieve postbus (docname van het Email Account); "" = alles door elkaar. */
  const [mailbox, setMailbox] = useState("");
  // Synchroon leesbaar voor de race-guard in loadList, net als activeFolderRef.
  const mailboxRef = useRef("");

  const [toast, setToast] = useState("");
  const [mobilePane, setMobilePane] = useState<"list" | "message">("list");

  const bodyFrameRef = useRef<HTMLIFrameElement>(null);
  const openExternal = useMemo(() => makeExternalLinkOpener(), []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  /* ─── Bootstrap: haalt ERPNext überhaupt mail binnen? ─── */
  useEffect(() => {
    let cancelled = false;
    hasEnabledEmailAccount()
      .then((ok) => { if (!cancelled) setSetupOk(ok); })
      .catch(() => { if (!cancelled) setSetupOk(false); });
    loadSession()
      .then((s) => { if (!cancelled) setSelfEmail(s.user); })
      .catch(() => { /* zonder eigen adres werkt alles; alleen reply-all is ruimer */ });
    // (De handtekening laadt in een eigen effect verderop: die hangt aan de
    // gekozen postbus en verandert dus wél tijdens een sessie.)
    // De IMAP-mappenlijst verandert alleen wanneer een beheerder het Email
    // Account aanpast — één keer per paginabezoek volstaat. De adapter geeft
    // bij een 403 (geen leesrecht op Email Account) gewoon [] terug, waarmee
    // de sectie stilletjes verdwijnt.
    // Postbussen: één keer per paginabezoek. Zonder leesrecht op Email Account
    // komt hier [] uit en verdwijnt de kiezer — de lijst toont dan gewoon
    // alles wat de gebruiker mag zien.
    listMailboxes()
      .then((rows) => {
        if (cancelled) return;
        setMailboxes(rows);
        // Tabbladen tonen één bus tegelijk. `listMailboxes` zet de eigen bus
        // vooraan, dus die staat open zodra de pagina klaar is.
        if (rows.length > 0) setMailbox((prev) => prev || rows[0].name);
      })
      .catch(() => { /* de tabbladen zijn optioneel */ });
    // Leveranciers, klanten en eigen maildomeinen voor de mailherkenning. Eén
    // keer per paginabezoek (de modules cachen nog eens 10 minuten). Zonder
    // leesrecht blijven de lijsten leeg en verschijnt er simpelweg geen
    // labeltje — de rest van de webmail merkt er niets van.
    fetchMailIntentContext()
      .then((ctx) => { if (!cancelled) setIntentCtx(ctx); })
      .catch(() => { /* herkenning uit; geen foutmelding voor een hulpmiddel */ });
    // Projecten voor de "hoort dit bij…"-suggestie. Alleen naam, projectnaam
    // en klant — zie `fetchProjectHints`.
    fetchProjectHints()
      .then((rows) => { if (!cancelled) setProjectHints(rows); })
      .catch(() => { /* geen projectsuggestie; de handmatige koppelknop blijft */ });
    return () => { cancelled = true; };
  }, []);

  // De tellers horen bij het open tabblad: "Postvak IN 475" naast een lijst
  // van 35 berichten leest als een fout. `mailboxRef` in plaats van `mailbox`
  // houdt de callback stabiel, zodat de poll-timer niet elke wissel herstart;
  // het effect eronder trapt hem af zodra de postbus verandert.
  const refreshFolders = useCallback(() => {
    listVirtualFolders(mailboxRef.current)
      .then(setFolders)
      .catch(() => { /* mappen zijn afgeleid — de lijst zelf blijft werken */ });
  }, []);

  useEffect(() => {
    // Ref vóór de aanroep: dit effect staat boven het map-/zoekeffect dat de
    // ref normaal bijwerkt, dus zonder deze regel ververst de eerste ronde na
    // een wissel nog met de vorige postbus.
    mailboxRef.current = mailbox;
    refreshFolders();
  }, [refreshFolders, mailbox]);

  /**
   * Van map wisselen. Eén helper in plaats van vier losse `setActiveFolder`-
   * aanroepen, want er hangt meer aan: het leespaneel, de conversatie én de
   * selectie horen mee te resetten. Vergeet je dat laatste, dan verwijdert de
   * bulkbalk berichten uit een map waar je niet meer naar kijkt.
   */
  /** Het e-mailadres achter een Email Account-docname. */
  const adresVan = useCallback(
    (naam: string) => mailboxes.find((m) => m.name === naam)?.emailId ?? "",
    [mailboxes]);

  /**
   * Vanuit welke postbus een nieuw concept vertrekt: die van het tabblad waar
   * je in kijkt. Antwoord je op een mail bij info@, dan gaat het antwoord ook
   * vanaf info@ — en met de keuzelijst in het concept kun je dat omzetten
   * naar je eigen adres.
   */
  const standaardAfzender = useCallback(
    () => mailbox || mailboxes.find((m) => m.own)?.name || mailboxes[0]?.name || "",
    [mailbox, mailboxes]);

  /**
   * De ondertekening hoort bij de afzender, dus hij wordt opnieuw opgehaald
   * zodra die verandert. Vers uit ERPNext: een gewijzigd telefoonnummer of
   * een nieuwe profielfoto staat er meteen in.
   */
  /**
   * De handtekening wordt live uit ERPNext opgebouwd (naam, telefoon, foto,
   * bedrijfsadres), zodat een gewijzigd telefoonnummer meteen meekomt. Voor
   * een gedeelde postbus wint de handtekening die op dat account staat.
   */
  const laadOndertekening = useCallback(() => {
    const box = mailbox;
    // Altijd de persoon die schrijft, ook vanuit een gedeelde postbus: wie
    // namens info@ antwoordt ondertekent nog steeds met zijn eigen naam.
    // De postbus telt alleen mee als terugval wanneer er geen persoon achter
    // het adres zit.
    void ondertekeningVoor(selfEmail || adresVan(box), box || undefined)
      .then(setSignature)
      .catch(() => { /* zonder handtekening kun je nog steeds mailen */ });
  }, [adresVan, mailbox, selfEmail]);

  /**
   * De enige plek die de handtekening zet. Dat is met opzet: eerder schreef
   * ook een tweede lader naar dit veld, en wie van de twee als laatste
   * binnenkwam bepaalde wat eronder je mail stond. Dat leverde de
   * handtekening van het standaard uitgaande account op — logo en adres, maar
   * zonder naam. Eén bron, en hij draait ook opnieuw bij het wisselen van
   * postbus, want de afzender verandert dan mee.
   */
  useEffect(() => { laadOndertekening(); }, [laadOndertekening]);

  /**
   * Vangnet voor bestanden die naast het opstelvenster landen.
   *
   * Laat je een bestand ergens anders op de pagina los, dan navigeert de
   * browser ernaartoe en opent hij het — je mailpagina is dan weg. Hier vangen
   * we dat af zodat er simpelweg niets gebeurt. Het toevoegen zelf zit op het
   * opstelvenster; dat roept `stopPropagation` niet aan maar wel
   * `preventDefault`, dus deze luisteraar zit hem niet in de weg.
   */
  useEffect(() => {
    function tegenhouden(e: globalThis.DragEvent) {
      if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
      e.preventDefault();
    }
    window.addEventListener("dragover", tegenhouden);
    window.addEventListener("drop", tegenhouden);
    return () => {
      window.removeEventListener("dragover", tegenhouden);
      window.removeEventListener("drop", tegenhouden);
    };
  }, []);

  const switchFolder = useCallback((id: string) => {
    setActiveFolder(id);
    setSelected(null);
    setBody(null);
    setThread([]);
    setChecked(new Set());
    // Uitgeklapte gesprekken horen bij de lijst die nu vervangen wordt; ze
    // laten staan zou in de nieuwe map willekeurige rijen opengevouwen tonen.
    setExpandedThreads(new Set());
    setThreadExtras([]);
    lastClickedRef.current = null;
  }, []);

  /** Van postbus wisselen. Dezelfde opruiming als bij een mapwissel: het
   *  geopende bericht hoort niet bij de bus waar je nu naar kijkt. */
  const switchMailbox = useCallback((name: string) => {
    setMailbox((prev) => {
      if (prev === name) return prev;
      setSelected(null);
      setBody(null);
      setThread([]);
      setChecked(new Set());
      lastClickedRef.current = null;
      return name;
    });
  }, []);

  // Zoekterm ontdubbelen: zoeken is een servervraag over álle mappen heen.
  // De selectie gaat mee leeg — hij slaat op de lijst die nu vervangen wordt.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setChecked(new Set());
      lastClickedRef.current = null;
    }, ERP_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  /**
   * Laad (een deel van) de lijst. `start > 0` betekent aanvullen; `silent`
   * onderdrukt spinner en leegmaken, zodat een achtergrondverversing de
   * scrollpositie en de zichtbare lijst niet laat knipperen.
   */
  const loadList = useCallback(async (
    folder: string,
    term: string,
    opts?: { start?: number; limit?: number; silent?: boolean },
  ) => {
    const start = opts?.start ?? 0;
    const limit = opts?.limit ?? (unhandledOnlyRef.current && !term ? ERP_OPEN_PAGE_SIZE : ERP_PAGE_SIZE);
    const append = start > 0;
    const silent = opts?.silent ?? false;

    if (!silent) setLoading(true);
    if (!append && !silent) {
      // Verse pagina 1: leegmaken zodat de lijst niet kort de vorige map toont
      // en de spinner (die op `messages.length === 0` hangt) daadwerkelijk
      // verschijnt.
      setError("");
      setMessages([]);
      setHasMore(false);
    }
    const mb = mailboxRef.current;
    try {
      const { rows, hasMore: more } = await fetchErpSlice(
        folder, term, start, limit, mb, zoekInInhoudRef.current, zoekRichtingRef.current,
        unhandledOnlyRef.current);
      if (activeFolderRef.current !== folder || searchRef.current !== term
        || mailboxRef.current !== mb) return;
      const next = append ? [...messagesRef.current, ...rows] : rows;
      messagesRef.current = next;
      setMessages(next);
      setHasMore(more);
      setError("");
      // Zoekresultaten zijn geen map: die horen niet in het maponthoud.
      if (!term) snapshotsRef.current.set(snapKey(mb, folder, unhandledOnlyRef.current), { messages: next, hasMore: more });
    } catch (err) {
      if (activeFolderRef.current !== folder || searchRef.current !== term
        || mailboxRef.current !== mb) return;
      if (!silent) {
        setError(err instanceof Error ? err.message : String(err));
        if (!append) setMessages([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Map- of zoekwissel. De refs worden hier expliciet meegezet zodat de
  // race-guard in loadList niet afhangt van de volgorde waarin React de
  // effects afwerkt.
  useEffect(() => {
    activeFolderRef.current = activeFolder;
    searchRef.current = search;
    mailboxRef.current = mailbox;
    zoekInInhoudRef.current = zoekInInhoud;
    zoekRichtingRef.current = zoekRichting;
    const alleenOpen = unhandledOnly && activeFolder === MAIL_FOLDER_INBOX;
    unhandledOnlyRef.current = alleenOpen;

    if (search) {
      void loadList(activeFolder, search);
      return;
    }
    const snap = snapshotsRef.current.get(snapKey(mailbox, activeFolder, alleenOpen));
    if (snap && snap.messages.length > 0) {
      // Toon meteen wat we hadden (inclusief de eerder bijgeladen pagina's) en
      // ververs daarna stil op dezelfde diepte.
      messagesRef.current = snap.messages;
      setMessages(snap.messages);
      setHasMore(snap.hasMore);
      setError("");
      void loadList(activeFolder, "", {
        limit: alleenOpen
          ? Math.max(snap.messages.length, ERP_OPEN_PAGE_SIZE)
          : Math.min(snap.messages.length, ERP_MAX_RESTORE),
        silent: true,
      });
      return;
    }
    void loadList(activeFolder, "");
  }, [activeFolder, search, mailbox, loadList, zoekInInhoud, zoekRichting, unhandledOnly]);

  /** Ververs de zichtbare lijst op de huidige diepte, zonder spinner. */
  const silentReload = useCallback(() => {
    const depth = unhandledOnlyRef.current && !searchRef.current
      ? Math.max(messagesRef.current.length, ERP_OPEN_PAGE_SIZE)
      : Math.min(Math.max(messagesRef.current.length, ERP_PAGE_SIZE), ERP_MAX_RESTORE);
    void loadList(activeFolderRef.current, searchRef.current, { limit: depth, silent: true });
  }, [loadList]);

  const refreshAll = useCallback(() => {
    void loadList(activeFolderRef.current, searchRef.current);
    refreshFolders();
  }, [loadList, refreshFolders]);

  /**
   * De knop "Vernieuwen": eerst ERPNext bij de mailserver laten kijken, dan
   * pas de lijst opnieuw ophalen. Zonder die eerste stap zie je alleen wat er
   * bij de vorige ronde van de planner binnenkwam.
   */
  const [ophalen, setOphalen] = useState(false);
  const vernieuwEnHaalOp = useCallback(async () => {
    setOphalen(true);
    try {
      const nieuw = await haalNieuwePostOp(mailbox || undefined);
      refreshAll();
      if (nieuw > 0) setToast(t("y_next.mail_fetched_new", { count: nieuw }));
    } finally {
      setOphalen(false);
    }
  }, [mailbox, refreshAll, t]);

  /* ─── Verstoetser: 60s-poll op de ongelezen-teller + de actieve lijst ─── */

  /**
   * Laatst gemeten ongelezen-teller. `null` = nog geen nulmeting gedaan.
   *
   * De poll meldt "nieuwe e-mail" bij een stijging. Zelf een bericht op
   * ongelezen zetten laat die teller óók stijgen, dus elke lokale
   * gelezen/ongelezen-actie corrigeert deze referentie meteen — anders
   * krijgt de gebruiker een minuut later een melding over zijn eigen klik.
   */
  const lastUnseenRef = useRef<number | null>(null);
  const shiftUnseenBaseline = useCallback((delta: number) => {
    if (lastUnseenRef.current !== null) {
      lastUnseenRef.current = Math.max(0, lastUnseenRef.current + delta);
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.hidden) return;
      unseenCount()
        .then((n) => {
          setBadgeCount("webmail", n);
          const prev = lastUnseenRef.current;
          lastUnseenRef.current = n;
          // Alleen melden bij een échte stijging; de eerste ronde is een
          // nulmeting en mag dus geen "nieuwe mail" roepen.
          if (prev !== null && n > prev) setToast(t("y_next.mail_new_mail"));
        })
        .catch(() => { /* teller mist een ronde; volgende tick probeert opnieuw */ });
      refreshFolders();
      silentReload();
    };
    const id = window.setInterval(tick, ERP_POLL_MS);
    return () => window.clearInterval(id);
  }, [refreshFolders, silentReload, t]);

  const isUnreadFolder = activeFolder === MAIL_FOLDER_UNREAD;
  const isSentFolder = activeFolder === MAIL_FOLDER_SENT;
  /**
   * In de Prullenbak wisselt de betekenis van élke verwijderknop: daar is
   * "verwijderen" definitief (en dus achter een bevestiging) en komt er een
   * "terugzetten" naast te staan.
   */
  const isTrashFolder = activeFolder === MAIL_FOLDER_TRASH;
  /** In de map "Afgehandeld" zou het niet-afgehandeld-filter alles wegfilteren. */
  const isHandledFolder = activeFolder === MAIL_FOLDER_HANDLED;
  const isInboxFolder = activeFolder === MAIL_FOLDER_INBOX;
  /**
   * Afhandelen hoort bij binnenkomende post: in Postvak IN, en in de map
   * Afgehandeld om iets terug te zetten. In Verzonden, de Prullenbak of een
   * eigen map is er niets af te handelen, dus daar staan knop, filter en
   * sneltoets niet.
   */
  const afhandelenHier = isInboxFolder || isHandledFolder;
  const searching = search.length > 0;

  const filteredMessages = useMemo(() => {
    let rows = messages;
    if (unreadOnly && !isUnreadFolder) rows = rows.filter((m) => !m.seen);
    // Combineert vanzelf met zoeken en met de connectie-selectie: die bepalen
    // wélke berichten er in `messages` zitten, dit filter wat er van overblijft.
    if (unhandledOnly && isInboxFolder) rows = filterUnhandled(rows);
    return rows;
  }, [messages, unreadOnly, isUnreadFolder, unhandledOnly, isInboxFolder]);

  /* ─── Gesprekken in de lijst ─── */

  /**
   * Haal de ontbrekende gespreksleden erbij (typisch je eigen verzonden
   * antwoorden, die alleen in "Verzonden" staan).
   *
   * Hangt aan `messages`, niet aan `filteredMessages`: de lijstfilters bepalen
   * wat je ziet, niet welk gesprek er bestaat — anders zou elke klik op
   * "alleen ongelezen" opnieuw twee queries afvuren. De handtekening van de
   * namen voorkomt dat een verse array met dezelfde inhoud (stille
   * achtergrondverversing) het effect opnieuw laat lopen.
   */
  const messageSignature = useMemo(() => messages.map((m) => m.name).join(","), [messages]);
  useEffect(() => {
    let cancelled = false;
    // Via de ref, zodat de handtekening de enige afhankelijkheid is: een verse
    // array met dezelfde namen mag geen tweede ronde queries opleveren.
    const seeds = messagesRef.current.map((m) => ({
      name: m.name, ...(m.inReplyTo ? { inReplyTo: m.inReplyTo } : {}),
    }));
    fetchThreadCompanions(seeds)
      .then((rows) => { if (!cancelled) setThreadExtras(rows); })
      // Zonder de aanvulling toont de lijst gewoon de gesprekken die uit de
      // map zelf af te leiden zijn — een gemist verzonden antwoord is geen
      // reden om een foutmelding te tonen.
      .catch(() => { if (!cancelled) setThreadExtras([]); });
    return () => { cancelled = true; };
  }, [messageSignature]);

  /**
   * De zichtbare regels. Gefilterd wordt vóór het groeperen: de filters zeggen
   * "toon me alleen deze mails", dus een weggefilterd lid hoort ook niet
   * ingeklapt onder een kop mee te reizen.
   */
  const threads = useMemo(
    () => groupThreads(filteredMessages, threadExtras),
    [filteredMessages, threadExtras],
  );

  /**
   * Welke berichten je beantwoord of doorgestuurd hebt. Uit de gesprekken zelf
   * afgeleid, dus zonder extra query: de verzonden leden zitten er al in via
   * `fetchThreadCompanions`.
   */
  const reactiePerBericht = useMemo(() => {
    const leden: ReactieLid[] = [];
    for (const thread of threads) {
      for (const m of thread.messages) {
        leden.push({
          name: m.name, subject: m.subject,
          ...(m.inReplyTo ? { inReplyTo: m.inReplyTo } : {}),
          verzonden: m.folder === MAIL_FOLDER_SENT,
        });
      }
    }
    const uit = new Map<string, Reactiesoort>();
    for (const lid of leden) {
      const soort = reactieOpBericht(lid.name, leden);
      if (soort) uit.set(lid.name, soort);
    }
    return uit;
  }, [threads]);

  /** Het pictogram bij een beantwoorde of doorgestuurde mail. */
  function ReactieMerk({ naam, size = 11 }: { naam: string; size?: number }) {
    const soort = reactiePerBericht.get(naam);
    if (!soort) return null;
    const Icoon = soort === "doorgestuurd" ? Forward : Reply;
    const label = soort === "doorgestuurd"
      ? t("y_next.mail_forwarded") : t("y_next.mail_replied");
    return <Icoon size={size} className="text-blue-500 flex-shrink-0" aria-label={label}>
      <title>{label}</title>
    </Icoon>;
  }

  const toggleThread = useCallback((id: string) => {
    setExpandedThreads((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  /**
   * Welke rijen in de lijst een "Inkoopfactuur"-labeltje krijgen.
   *
   * De lijst kent alleen onderwerp, afzender en `has_attachment` — geen
   * bijlagenamen en geen body. De herkenning komt daarmee hooguit op `medium`
   * uit; zodra de mail geopend is, herrekent `selectedIntent` hem mét
   * bijlagen en body. Dat is bewust: een labeltje in de lijst is een uitnodiging
   * om te kijken, en het openen kost geen extra call (de body wordt toch al
   * opgehaald).
   */
  const herkenningAan = intentCtx.suppliers.length > 0 || intentCtx.customers.length > 0;

  /**
   * Mailteksten van de twijfelgevallen in de zichtbare lijst.
   *
   * Zonder tekst haalt een offerteaanvraag of lead waarvan het bewijs in de
   * body staat de drempel niet, en verschijnt het label pas bij het openen van
   * de mail — terwijl het in de inbox hoort te staan, net als het
   * inkoopfactuurlabel. Zie `mail-intent-bodies.ts` voor waarom dit ná de
   * eerste render gebeurt en niet als extra veld in de lijstquery.
   */
  const [intentBodies, setIntentBodies] = useState<Map<string, string>>(() => new Map());

  // `intentBodies` staat bewust in de deps: `fetchIntentBodies` zet élke
  // gevraagde naam in de map (ook de mails zonder bruikbare tekst), dus de
  // volgende ronde levert een lege kandidatenlijst en het effect komt tot
  // stilstand. Een ref zou hier alleen de lus verbergen, niet voorkomen.
  useEffect(() => {
    if (!herkenningAan || filteredMessages.length === 0) return;
    const names = pickIntentBodyCandidates(
      filteredMessages.map((m) => ({
        name: m.name,
        subject: m.subject,
        sender: m.sender,
        senderName: m.senderName,
        date: m.date,
        hasAttachments: m.hasAttachments,
        sent: m.folder === MAIL_FOLDER_SENT,
        ...(m.reference?.doctype ? { linkedDoctype: m.reference.doctype } : {}),
      })),
      intentCtx,
      new Set(intentBodies.keys()),
    );
    if (names.length === 0) return;
    let cancelled = false;
    void fetchIntentBodies(names).then((fetched) => {
      if (cancelled || fetched.size === 0) return;
      setIntentBodies((prev) => {
        const next = new Map(prev);
        for (const [k, v] of fetched) next.set(k, v);
        return next;
      });
    });
    return () => { cancelled = true; };
  }, [filteredMessages, intentCtx, herkenningAan, intentBodies]);

  const listIntents = useMemo(() => {
    const out = new Map<string, MailIntent>();
    if (!herkenningAan) return out;
    for (const m of filteredMessages) {
      const bodyText = intentBodies.get(m.name);
      const intent = classifyMailIntent({
        subject: m.subject,
        sender: m.sender,
        senderName: m.senderName,
        attachmentNames: [],
        hasAttachment: m.hasAttachments,
        mailDate: m.date,
        direction: m.folder === MAIL_FOLDER_SENT ? "sent" : "received",
        ...(bodyText ? { bodyText } : {}),
        ...(m.reference?.doctype ? { linkedDoctype: m.reference.doctype } : {}),
      }, intentCtx);
      if (intent.kind === "none") continue;
      if (isMailSuggestionDismissed(dismissed, m.name, intent.kind)) continue;
      out.set(m.name, intent);
    }
    return out;
  }, [filteredMessages, intentCtx, dismissed, herkenningAan, intentBodies]);

  /** Dezelfde herkenning voor de geopende mail, nu mét bijlagen en body. */
  const selectedIntent = useMemo(() => {
    if (!selected || !herkenningAan) return null;
    const intent = classifyMailIntent({
      subject: selected.subject,
      sender: selected.sender,
      senderName: selected.senderName,
      attachmentNames: (body?.attachments ?? []).map((a) => a.file_name),
      hasAttachment: selected.hasAttachments,
      bodyText: body?.html ? plainTextFromHtml(body.html) : undefined,
      mailDate: selected.date,
      direction: selected.folder === MAIL_FOLDER_SENT ? "sent" : "received",
      ...(selected.reference?.doctype ? { linkedDoctype: selected.reference.doctype } : {}),
    }, intentCtx);
    if (intent.kind === "none") return null;
    if (isMailSuggestionDismissed(dismissed, selected.name, intent.kind)) return null;
    return intent;
  }, [selected, body, intentCtx, dismissed, herkenningAan]);

  /**
   * Een mail zelf als inkoopfactuur aanwijzen. Zelfde venster als bij een
   * herkende factuur, gevuld met wat er uit de mail te halen viel.
   */
  const startHandmatigeBoeking = useCallback(() => {
    if (!selected) return;
    const invoice = handmatigeFactuurGok({
      subject: selected.subject,
      sender: selected.sender,
      attachmentNames: (body?.attachments ?? []).map((a) => a.file_name),
      hasAttachment: selected.hasAttachments,
      bodyText: body?.html ? plainTextFromHtml(body.html) : undefined,
      mailDate: selected.date,
    }, intentCtx.suppliers as SupplierHint[]);
    setBookingFor({
      msg: selected,
      intent: { kind: "purchase-invoice", confidence: invoice.confidence, reasons: invoice.reasons, invoice },
    });
  }, [selected, body, intentCtx]);

  /**
   * Factuurmails waarvan de factuur al in ERPNext staat. Die krijgen geen
   * voorstel "inboeken?" maar een melding dat hij al ingeboekt of betaald is —
   * vaak met de hand in ERPNext geboekt, zodat de mail er niet aan hangt.
   */
  const factuurKandidaten = useMemo(() => {
    const out: GeboekteKandidaat[] = [];
    for (const [naam, intent] of listIntents) {
      const gok = intent.kind === "purchase-invoice" ? intent.invoice : undefined;
      if (gok?.invoiceNo) out.push({ naam, billNo: gok.invoiceNo, ...(gok.supplier ? { supplier: gok.supplier } : {}) });
    }
    // De geopende mail als laatste: die is mét bijlagen en tekst herkend en gaat voor.
    const gok = selectedIntent?.kind === "purchase-invoice" ? selectedIntent.invoice : undefined;
    if (selected && gok?.invoiceNo) {
      out.push({ naam: selected.name, billNo: gok.invoiceNo, ...(gok.supplier ? { supplier: gok.supplier } : {}) });
    }
    return out;
  }, [listIntents, selected, selectedIntent]);
  const geboekteFacturen = useGeboekteFacturen(factuurKandidaten);

  const handleDismissIntent = useCallback((name: string, kind: Parameters<typeof dismissMailSuggestion>[1]) => {
    dismissMailSuggestion(name, kind);
    setDismissed(readDismissedMailSuggestions());
  }, []);

  /**
   * Historie van de afzender: projecten waaraan eerdere mails van dit adres
   * gekoppeld zijn. Alleen ophalen voor de mail die openstaat — voor elke rij
   * in de lijst zou dit een query per bericht betekenen.
   */
  useEffect(() => {
    const sender = selected?.sender;
    if (!sender) return;
    let cancelled = false;
    fetchSenderProjectHistory(sender)
      .then((rows) => { if (!cancelled) setSenderHistory({ sender, projects: rows }); })
      .catch(() => { /* signaal valt weg; de andere drie blijven */ });
    return () => { cancelled = true; };
  }, [selected?.sender]);

  // Gememoiseerd: een verse array bij elke render zou de `useMemo` van de
  // projectsuggestie elke keer opnieuw laten rekenen.
  const senderProjects = useMemo(
    () => (senderHistory.sender && senderHistory.sender === selected?.sender ? senderHistory.projects : []),
    [senderHistory, selected?.sender],
  );

  /* ─── Afzender → relatie: is dit adres al bekend in ERPNext? ─── */
  /**
   * Alleen bij ontvangen mail: bij verzonden mail ben jíj de afzender en valt
   * er niets vast te leggen. De check loopt via `lookupExistingCached`, dus
   * hooguit één keer per adres per sessie — vijf mails van dezelfde persoon
   * openen kost één ronde queries, niet vijf.
   */
  const relationSender = selected && selected.folder !== MAIL_FOLDER_SENT ? selected.sender : "";
  useEffect(() => {
    // Geen afzender om na te kijken (verzonden mail, of nog niets open): niets
    // te doen. Bewust géén `setSenderRelation(null)` — een uitslag draagt het
    // adres waar hij bij hoort, dus een oude uitslag kan hier nooit doorheen
    // lekken, en een setState in de effect-body is precies de cascade-render
    // die React afraadt.
    if (!relationSender) return;
    let cancelled = false;
    lookupExistingCached(relationSender)
      .then((found) => { if (!cancelled) setSenderRelation({ email: relationSender, found }); })
      // Mislukt de check (rechten, netwerk), dan telt het adres als onbekend:
      // de knop verschijnt en ERPNext blijft bij het aanmaken zelf het vangnet.
      .catch(() => { if (!cancelled) setSenderRelation({ email: relationSender, found: {} }); });
    return () => { cancelled = true; };
  }, [relationSender]);

  /** `null` zolang de check loopt; de actie rendert dan nog niets. */
  const relationExisting = senderRelation?.email === relationSender ? senderRelation.found : null;

  /**
   * Na het vastleggen. `createRelation` heeft de sessiecache al goedgezet op
   * het adres uit de dialoog; hier gaat hij óók onder het adres uit de mail in
   * de cache. Dat verschilt alleen wanneer de gebruiker het e-mailveld in de
   * dialoog aanpaste — en dan zou de chip bij déze mail anders uitblijven
   * terwijl er wel degelijk iets is aangemaakt.
   */
  const handleRelationCreated = useCallback((email: string, result: RelationResult) => {
    const found: ExistingRelation = { contact: result.contact };
    if (result.customer) found.customer = result.customer;
    if (result.supplier) found.supplier = result.supplier;
    primeRelationLookup(email, found);
    setSenderRelation({ email, found });
  }, []);

  /**
   * De relatie-actie staat altijd op precies één plek: in de actiebalk van de
   * herkende bedoeling als die er is, anders in de chipregel onder de kop.
   * Kleur en opschrift verschillen per plek, de rest niet.
   */
  const relationSlot = (tone: RelationSlotTone, label: string) => (
    relationSender ? (
      <SenderRelationAction
        existing={relationExisting}
        tone={tone}
        label={label}
        onAdd={() => { if (selected) setRelationFor(selected); }}
      />
    ) : null
  );

  /**
   * De offerte-actie. Zelfde bron als de andere knoppen in de balk — de
   * beslisregel staat in `mail-quote-actions.ts` zodat de webmail en de
   * popout-lezer niet uit elkaar kunnen lopen, en zodat "waarom zie ik die
   * knop (niet)?" met `node --test` te beantwoorden is.
   *
   * De klant komt uit dezelfde `classifySender` als de rest van de
   * herkenning; de lead komt uit de adres-check die de relatie-actie tóch al
   * doet (`relationExisting`), dus dit kost geen extra query.
   */
  const quoteAction = useMemo(() => {
    if (!selected) return decideQuoteAction({ intentKind: "none", direction: "received" });
    const facts = classifySender(selected.sender, intentCtx);
    return decideQuoteAction({
      intentKind: selectedIntent?.kind ?? "none",
      direction: selected.folder === MAIL_FOLDER_SENT ? "sent" : "received",
      ...(facts.customer ? { customer: facts.customer } : {}),
      ...(relationExisting?.lead ? { lead: relationExisting.lead } : {}),
      ...(selected.reference?.doctype ? { linkedDoctype: selected.reference.doctype } : {}),
    });
  }, [selected, intentCtx, selectedIntent, relationExisting]);

  /**
   * Klik op "Offerte maken" terwijl er nog geen klant of lead is. Bij een
   * herkende lead is de leaddialoog de juiste eerste stap (die maakt meteen
   * een partij waaraan geofferteerd kan worden); anders het vastleggen van de
   * relatie. In beide gevallen biedt de melding daarna de offerte aan.
   */
  const handleQuoteNeedsParty = useCallback(() => {
    if (!selected) return;
    if (selectedIntent && (selectedIntent.kind === "lead" || selectedIntent.kind === "quote-request")) {
      setLeadFor({ msg: selected, intent: selectedIntent });
      return;
    }
    setRelationFor(selected);
  }, [selected, selectedIntent]);

  /**
   * "Hoort dit bij project X?" — alleen wanneer er geen andere bedoeling is
   * herkend (hooguit één voorstel per mail) en de mail nog nergens aan hangt.
   */
  const projectSuggestion: ProjectSuggestion | null = useMemo(() => {
    if (!selected || projectHints.length === 0) return null;
    if (isMailSuggestionDismissed(dismissed, selected.name, "project")) return null;
    const facts = classifySender(selected.sender, intentCtx);
    return suggestProject({
      subject: selected.subject,
      sender: selected.sender,
      attachmentNames: (body?.attachments ?? []).map((a) => a.file_name),
      bodyText: body?.html ? plainTextFromHtml(body.html) : undefined,
      threadProjects: thread
        .filter((m) => m.name !== selected.name && m.reference?.doctype === "Project")
        .map((m) => m.reference!.name),
      senderProjects,
      ...(facts.customer ? { senderCustomer: facts.customer } : {}),
      direction: selected.folder === MAIL_FOLDER_SENT ? "sent" : "received",
      ...(selected.reference?.doctype ? { linkedDoctype: selected.reference.doctype } : {}),
      intentKind: selectedIntent?.kind ?? "none",
    }, projectHints);
  }, [selected, body, thread, senderProjects, projectHints, intentCtx, dismissed, selectedIntent]);

  /**
   * Na een geslaagde boeking. De koppeling `Communication → Purchase Invoice`
   * gaat ook lokaal meteen in de lijst en het leespaneel, zodat het labeltje
   * verdwijnt en er in zijn plaats het factuurnummer staat — anders zou de
   * gebruiker dezelfde mail nog eens kunnen boeken voordat de lijst ververst.
   */
  const handleInvoiceBooked = useCallback((communication: string, result: BookingResult) => {
    setBookingFor(null);
    setBookedNotice(result);
    if (result.linkFailed) return;
    const reference = { doctype: "Purchase Invoice", name: result.name };
    setMessages((prev) => prev.map((m) => (m.name === communication ? { ...m, reference } : m)));
    setSelected((prev) => (prev && prev.name === communication ? { ...prev, reference } : prev));
    connectionsChanged();
  }, [connectionsChanged]);

  /** Idem voor een aangemaakte lead of offerteaanvraag. */
  /** Idem voor een aangemaakte concept-offerte. */
  const handleQuoteCreated = useCallback((communication: string, result: BookingResult) => {
    setQuoteFor(null);
    setQuoteNotice(result);
    if (result.linkFailed) return;
    const reference = { doctype: "Quotation", name: result.name };
    setMessages((prev) => prev.map((m) => (m.name === communication ? { ...m, reference } : m)));
    setSelected((prev) => (prev && prev.name === communication ? { ...prev, reference } : prev));
    connectionsChanged();
  }, [connectionsChanged]);

  const handleLeadCreated = useCallback((
    communication: string,
    doctype: "Lead" | "Opportunity",
    result: BookingResult,
  ) => {
    setLeadFor(null);
    setCreatedNotice({ doctype, result });
    if (result.linkFailed) return;
    const reference = { doctype, name: result.name };
    setMessages((prev) => prev.map((m) => (m.name === communication ? { ...m, reference } : m)));
    setSelected((prev) => (prev && prev.name === communication ? { ...prev, reference } : prev));
    connectionsChanged();
  }, [connectionsChanged]);

  const customFolders = useMemo(() => folders.filter((f) => f.kind === "custom"), [folders]);
  const fixedFolders = useMemo(
    () => folders.filter((f) => f.kind !== "project" && f.kind !== "custom"),
    [folders],
  );
  /**
   * Leesbare naam van een map- of connectie-selectie. Connecties staan niet in
   * `folders` (ze komen uit de momentopname), dus die krijgen hun eigen
   * afleiding: "Projecten" of "Projecten · Kade Noord".
   */
  const folderLabel = useCallback(
    (id: string) => {
      const conn = describeConnectionFolder(id, connIndex);
      if (conn) {
        const cat = t(conn.category.labelKey);
        return conn.objectLabel ? `${cat} · ${conn.objectLabel}` : cat;
      }
      return folders.find((f) => f.id === id)?.label || id;
    },
    [folders, connIndex, t],
  );

  /* ─── Connecties: momentopname, chips en koppel-acties ─── */

  /**
   * De connecties van de geopende mail.
   *
   * De momentopname is de bron, maar niet de enige: een koppeling die zojuist
   * in dit scherm is gemaakt (factuur geboekt, project gekozen) staat er nog
   * niet in en zou dan tot de volgende verversing onzichtbaar zijn. De live
   * `reference` van de rij wordt daarom altijd meegenomen.
   */
  const selectedConnections = useMemo<MailConnection[]>(() => {
    if (!selected) return [];
    const out = [...(connIndex?.byMessage.get(selected.name) ?? [])];
    const ref = selected.reference;
    if (ref) {
      const category = categoryOfDoctype(ref.doctype);
      if (category && !out.some((c) => c.doctype === ref.doctype && c.name === ref.name)) {
        out.push({ doctype: ref.doctype, name: ref.name, label: ref.name, category });
      }
    }
    return out;
  }, [selected, connIndex]);



  /* ─── Aflever-status van verzonden mail ─── */
  const sentNames = useMemo(
    () => messages.filter((m) => m.folder === MAIL_FOLDER_SENT).map((m) => m.name),
    [messages],
  );
  useEffect(() => {
    if (sentNames.length === 0) return;
    let cancelled = false;
    getQueueStatusFor(sentNames)
      // Samenvoegen in plaats van vervangen: de statussen zijn per
      // Communication-docname, dus een oude entry kan nooit bij een nieuw
      // bericht terechtkomen. Zo blijft de map behouden bij het bijladen van
      // een volgende pagina, en hoeft de lege map niet gereset te worden.
      .then((map) => { if (!cancelled) setQueueStatus((prev) => ({ ...prev, ...map })); })
      .catch(() => { /* de adapter geeft al {} bij een 403 — dit is de vangnet-tak */ });
    return () => { cancelled = true; };
  }, [sentNames]);

  /**
   * Zet `seen` optimistisch in de lijst én in de mappentellers, en schrijft
   * daarna pas naar ERPNext. Anders dan bij IMAP is dit een gewone
   * documentupdate — er is geen `\Seen`-STORE-race — dus een mislukte
   * schrijfactie mag gewoon terugdraaien in plaats van een TTL-overlay nodig
   * te hebben.
   *
   * `silent` dempt alleen ruis (de automatische mark-read bij het openen van
   * een mail). Een RECHTENfout is nooit ruis: zonder DocPerm `write` op
   * permlevel 0 faalt élke mark-read, en zonder melding ziet de gebruiker
   * alleen dat het bericht weer vetgedrukt wordt — precies het feedbackloze
   * patroon dat eerder "de Boeken-knop doet niets" opleverde. Die melding
   * komt er dus altijd doorheen, mét de handeling die het oplost (draai de
   * provisioning: `ensurePermissions` zet dit recht).
   */
  /**
   * Een mail als belangrijk markeren. Meteen in beeld, daarna pas naar de
   * server; gaat dat mis, dan springt de markering terug en zegt de melding
   * waarom. De markering is van jou alleen — een collega ziet hem niet.
   */
  const wisselBelangrijk = useCallback((name: string, aan: boolean) => {
    const zet = (waarde: boolean) => {
      setMessages((prev) => prev.map((m) => (m.name === name ? { ...m, belangrijk: waarde } : m)));
      setSelected((prev) => (prev && prev.name === name ? { ...prev, belangrijk: waarde } : prev));
    };
    zet(aan);
    void zetBelangrijk(name, aan).catch((err: unknown) => {
      zet(!aan);
      setToast(err instanceof Error ? err.message : String(err));
    });
  }, []);

  const applySeen = useCallback((name: string, seen: boolean, opts?: { silent?: boolean }) => {
    const delta = seen ? -1 : 1;
    const patch = (value: boolean) => {
      setMessages((prev) => prev.map((m) => (m.name === name ? { ...m, seen: value } : m)));
      setSelected((prev) => (prev && prev.name === name ? { ...prev, seen: value } : prev));
    };
    patch(seen);
    setFolders((prev) => prev.map((f) => (f.kind === "sent" ? f : { ...f, unseen: Math.max(0, f.unseen + delta) })));
    shiftUnseenBaseline(delta);

    const write = seen ? markRead(name) : markUnread(name);
    void write.catch((err: unknown) => {
      patch(!seen);
      setFolders((prev) => prev.map((f) => (f.kind === "sent" ? f : { ...f, unseen: Math.max(0, f.unseen - delta) })));
      shiftUnseenBaseline(-delta);
      if (isPermissionError(err)) setToast(t("y_next.mail_no_write_permission"));
      else if (!opts?.silent) setToast(t("webmail.load_failed"));
    });
  }, [shiftUnseenBaseline, t]);

  /* ─── Concepten: automatisch bewaren, lokaal per apparaat ─── */

  /** De instance wisselt niet terwijl deze pagina openstaat. */
  const instanceId = useMemo(() => getActiveInstanceId(), []);

  /**
   * Spiegel van het open concept, synchroon leesbaar. Het wegklikken van de
   * opsteller ruimt de gedebouncete timer op — zonder deze spiegel zouden de
   * laatste toetsaanslagen dáármee verdwijnen, precies het verlies dat deze
   * hele functie moet voorkomen.
   */
  const draftRef = useRef<ErpDraft | null>(null);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  /**
   * Concepten die net verstuurd zijn. Het tussentijds bewaren loopt op een
   * vertraging; drukte je binnen die pauze op Verzenden, dan schreef de
   * vertraagde bewaaractie het concept ná het versturen opnieuw weg. Dan stond
   * er een concept van een mail die al weg was — met bijlagen die intussen
   * waren opgeruimd. Wat hierin staat, wordt niet meer bewaard.
   */
  const verzondenConcepten = useRef<Set<string>>(new Set());

  const persistDraft = useCallback((d: ErpDraft | null) => {
    if (!d || verzondenConcepten.current.has(d.draftKey)) return;
    setDrafts(saveDraft(instanceId, {
      key: d.draftKey,
      mode: d.mode,
      ...(d.draftMessageName ? { messageName: d.draftMessageName } : {}),
      to: d.to, cc: d.cc, bcc: d.bcc, subject: d.subject, body: d.body,
      includeSignature: d.includeSignature,
      ...(d.signatureInBody ? { signatureInBody: true } : {}),
      // Leeg: het citaat zit tegenwoordig in `body`. De velden blijven in de
      // opslagvorm staan zodat een concept van vóór die wijziging nog te
      // herstellen is — zie `draftFromStored`.
      quoteHtml: "", quoteLabel: "",
      ...(d.inReplyTo ? { inReplyTo: d.inReplyTo } : {}),
      ...(d.reference ? { reference: d.reference } : {}),
      ...(d.bestaandeBijlagen?.length ? { bestaandeBijlagen: d.bestaandeBijlagen } : {}),
    }));
  }, [instanceId]);

  // Tijdens het typen: één schrijfactie per rustmoment in plaats van per
  // toetsaanslag.
  useEffect(() => {
    if (!draft) return;
    const id = window.setTimeout(() => persistDraft(draft), DRAFT_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [draft, persistDraft]);

  // Vangnet bij het verlaten van de mailpagina (navigeren, tab sluiten).
  useEffect(() => () => { persistDraft(draftRef.current); }, [persistDraft]);

  /** Sluit de opsteller, maar bewaar eerst wat er staat. */
  const closeDraft = useCallback(() => {
    persistDraft(draftRef.current);
    setDraft(null);
  }, [persistDraft]);

  /** Een bewaard concept terug naar de vorm die de opsteller kent. */
  const draftFromStored = useCallback((d: StoredMailDraft): ErpDraft => {
    // Concepten van vóór de opmaak-editor staan als platte tekst opgeslagen;
    // `ensureHtmlBody` maakt daar HTML van (en filtert HTML die er al is), zodat
    // een oud concept zijn regeleindes houdt in plaats van één lange zin te worden.
    let body = ensureHtmlBody(d.body);
    // Concept van vóór "citaat in de opsteller": het origineel stond toen in
    // een apart veld. Hier hangen we het alsnog onder de tekst, zodat een
    // hervat antwoord zijn citaat niet verliest.
    if (d.quoteHtml && !hasQuote(body)) {
      body += buildComposeBodyWithQuote(
        buildQuoteBlock({ label: "", bodyHtml: d.quoteHtml })
      );
    }
    return {
      mode: d.mode,
      draftKey: d.key,
      ...(d.messageName ? { draftMessageName: d.messageName } : {}),
      to: d.to, cc: d.cc, bcc: d.bcc, subject: d.subject,
      body,
      includeSignature: d.includeSignature,
      ...(d.signatureInBody ? { signatureInBody: true } : {}),
      ...(d.inReplyTo ? { inReplyTo: d.inReplyTo } : {}),
      ...(d.reference ? { reference: d.reference } : {}),
      // Zelf gekozen bestanden zijn niet serialiseerbaar — zie
      // `lib/mail-drafts`. De bijlagen van een doorsturing staan al op de
      // server en reizen als docnaam wél mee.
      files: [],
      ...(d.bestaandeBijlagen?.length ? { bestaandeBijlagen: d.bestaandeBijlagen } : {}),
    };
  }, []);

  const resumeDraft = useCallback((stored: StoredMailDraft) => {
    persistDraft(draftRef.current);
    setDraft(draftFromStored(stored));
    setShowLinkPicker(false);
    if (isMobile) setMobilePane("message");
  }, [draftFromStored, isMobile, persistDraft]);

  /** Een serverconcept openen in het opstelvenster. */
  const openServerConcept = useCallback((c: ServerConcept) => {
    persistDraft(draftRef.current);
    const draftKey = newDraftKey();
    setDraft({
      mode: "new",
      draftKey,
      serverConcept: c.name,
      // Een concept dat als antwoord is klaargezet, hoort na versturen in
      // hetzelfde gesprek te staan.
      ...(c.inReplyTo ? { inReplyTo: c.inReplyTo } : {}),
      to: c.aan,
      cc: c.cc,
      bcc: c.bcc,
      subject: c.onderwerp,
      body: c.inhoud,
      from: c.afzender,
      includeSignature: true,
      files: [],
      ...(c.reference ? { reference: c.reference } : {}),
    });
    setShowLinkPicker(false);
    if (isMobile) setMobilePane("message");
    /*
     * Bijlagen die bij het concept klaargezet zijn — een creditnota, een
     * offerte — hangen als File aan het concept. Ze gaan mee als bestaande
     * bijlagen, net als bij doorsturen: niets opnieuw uploaden. Pas erbij
     * zetten als het venster nog op dit concept staat.
     */
    fetchAttachments("Communication", c.name)
      .then((bestanden) => {
        if (bestanden.length === 0) return;
        setDraft((prev) => prev && prev.draftKey === draftKey
          ? {
            ...prev,
            bestaandeBijlagen: [
              ...(prev.bestaandeBijlagen ?? []),
              ...bestanden.map((f) => ({ name: f.name, fileName: f.file_name })),
            ],
          }
          : prev);
      })
      .catch(() => { /* zonder bijlagen is het concept nog steeds te openen */ });
  }, [isMobile, persistDraft]);

  const gooiServerConceptWeg = useCallback(async (naam: string) => {
    try {
      await verwijderServerConcept(naam);
      setServerConcepten((vorige) => vorige.filter((c) => c.name !== naam));
      setDraft((prev) => (prev && prev.serverConcept === naam ? null : prev));
      setToast(t("y_next.mail_draft_discarded"));
    } catch (err) {
      setToast(err instanceof Error ? err.message : String(err));
    }
  }, [t]);

  /**
   * Weggooien gaat meteen: een concept weggooien is iets wat je vaak doet en
   * een vraag ervoor staat elke keer in de weg.
   */
  const discardDraft = useCallback((key: string) => {
    setDrafts(deleteDraft(instanceId, key));
    setDraft((prev) => (prev && prev.draftKey === key ? null : prev));
    setToast(t("y_next.mail_draft_discarded"));
  }, [instanceId, t]);

  /**
   * Splitsen we het paneel? Alleen wanneer het concept bij de mail hoort die
   * openstaat: dan is er een origineel om onder te zetten. Een nieuw bericht
   * of een concept van een andere mail krijgt gewoon het hele paneel — er valt
   * dan niets naast te leggen. Op een telefoon nooit: daar past het niet.
   */
  const gesplitsteOpsteller = Boolean(
    draft && selected && draft.draftMessageName === selected.name && !isMobile,
  );

  /** Berichten met een onafgemaakt antwoord — voor het label in de lijst. */
  const draftNames = useMemo(() => draftMessageNames(drafts), [drafts]);
  /** Losstaande nieuwe berichten; die horen bij geen enkele regel. */
  const looseDrafts = useMemo(() => standaloneDrafts(drafts), [drafts]);
  const selectedDraft = useMemo(
    () => (selected ? draftForMessage(drafts, selected.name) : undefined),
    [drafts, selected],
  );

  const openMessage = useCallback(async (msg: ErpMailMessage) => {
    setSelected(msg);
    // Eerste geopende mail is het moment waarop de connecties nodig zijn — en
    // laat genoeg dat de mailpagina er niet op wacht.
    ensureConnIndex();
    // Naar een andere mail springen mag een half getypt antwoord niet kosten —
    // dat is precies waar de conceptopslag voor is.
    persistDraft(draftRef.current);
    setDraft(null);
    setShowLinkPicker(false);
    // De boekingsmelding hoort bij de vórige mail; hem laten staan zou het
    // factuurnummer van mail A boven mail B tonen.
    setBookedNotice(null);
    setBody(null);
    // De bijlage hoort bij de vórige mail; naast een ander bericht laten
    // staan zou de factuur van A naast mail B zetten.
    setVoorbeeld(null);
    setLichtbak(null);
    setThread([]);
    setBodyLoading(true);
    if (isMobile) setMobilePane("message");

    if (!msg.seen) applySeen(msg.name, true, { silent: true });

    try {
      const loaded = await getMessageBody(msg.name);
      setBody(loaded);
    } catch (err) {
      setBody({ html: "", attachments: [] });
      setToast(err instanceof Error ? err.message : t("webmail.load_failed"));
    } finally {
      setBodyLoading(false);
    }
  }, [applySeen, isMobile, t, ensureConnIndex, persistDraft]);

  /* ─── Conversatie: serverzijdig over de in_reply_to-graaf ─── */
  const selectedName = selected?.name ?? "";

  /**
   * De namen van de mails in de volgorde waarin ze op het scherm staan. Dit is
   * waar de pijltjestoetsen langs lopen; zie `visibleThreadOrder`.
   */
  const zichtbareOrde = useMemo(
    () => visibleThreadOrder(threads, expandedThreads, selectedName),
    [threads, expandedThreads, selectedName],
  );

  /** Eén mail omhoog of omlaag in de lijst, zoals de pijltjestoetsen doen. */
  const stapNaarBuur = useCallback((richting: -1 | 1) => {
    const buur = neighbourInOrder(zichtbareOrde, selectedName, richting);
    if (!buur) return;
    const doel = messagesRef.current.find((m) => m.name === buur);
    if (doel) void openMessage(doel);
  }, [zichtbareOrde, selectedName, openMessage]);
  useEffect(() => {
    // Leegmaken hoeft hier niet: elk pad dat de selectie loslaat
    // (`openMessage`, `switchFolder`, verwijderen) zet `thread` zelf al leeg.
    if (!selectedName) return;
    let cancelled = false;
    getConversation(selectedName)
      .then((rows) => { if (!cancelled) setThread(rows); })
      .catch(() => { if (!cancelled) setThread([]); });
    return () => { cancelled = true; };
  }, [selectedName]);

  /**
   * Wat er als conversatie bóven de mail staat: de vereniging van twee
   * bronnen. De server loopt de `in_reply_to`-boom af (ook buiten de geladen
   * lijst), de lijstgroepering pakt daarnaast de doorgestuurde en
   * losgeraakte berichten op (onderwerp + deelnemers) plus de apart opgehaalde
   * verzonden antwoorden.
   *
   * Zonder die vereniging zou de lijstregel "4 berichten" zeggen en het
   * leespaneel eronder "(2)" — één conversatie, twee getallen.
   */
  const conversationRows = useMemo(() => {
    if (!selected) return [] as ErpMailMessage[];
    const byName = new Map<string, ErpMailMessage>();
    for (const m of thread) byName.set(m.name, m);
    const listThread = threads.find((th) => th.names.includes(selected.name));
    if (listThread) for (const m of listThread.messages) if (!byName.has(m.name)) byName.set(m.name, m);
    byName.set(selected.name, byName.get(selected.name) ?? selected);
    // Nieuwste bovenaan, zoals de berichtenlijst zelf. Het laatste bericht is
    // waar het gesprek staat; dat onderaan zetten betekent scrollen om te
    // zien waar je gebleven was.
    return [...byName.values()].sort((a, b) => {
      if (a.date === b.date) return b.name.localeCompare(a.name);
      return a.date < b.date ? 1 : -1;
    });
  }, [thread, threads, selected]);

  /**
   * De hele reeks rond de geopende mail — dat is waar een koppeling op slaat.
   * `conversationRows` verenigt de conversatie uit de server met het gesprek
   * uit de lijst, dus dit is de volledigste verzameling die we hebben.
   */
  const gesprekNamen = useMemo(() => {
    if (!selected) return [] as string[];
    const namen = conversationRows.map((m) => m.name);
    return namen.includes(selected.name) ? namen : [selected.name, ...namen];
  }, [conversationRows, selected]);

  /**
   * De onafgemaakte antwoorden in dit gesprek, klaar om als bericht te tonen.
   *
   * Een concept is onderdeel van de conversatie — het staat er alleen nog niet
   * in. Zonder dit zie je het alleen als label op één regel in de lijst, en in
   * de stapel eronder ontbreekt precies het bericht waar je zelf mee bezig was.
   * Het citaat gaat eraf: dat is het origineel dat er al staat.
   */
  const openConcept = draft?.draftKey;
  const gesprekConcepten = useMemo(
    () => draftsForThread(drafts, gesprekNamen, openConcept).map((d) => ({
      key: d.key,
      html: splitQuoteFromBody(d.body).typed,
      subject: d.subject,
      to: d.to,
      updatedAt: d.updatedAt,
    })),
    [drafts, gesprekNamen, openConcept],
  );

  /** Concepten van de server die bij dit gesprek horen. */
  const gesprekServerConcepten = useMemo(
    () => (selected ? conceptenVoorGesprek(serverConcepten, gesprekNamen, selected.subject) : []),
    [serverConcepten, gesprekNamen, selected],
  );

  /* ─── Selectie ─── */

  /**
   * Een vinkje op een regel zet het hele gesprek aan of uit — dat is wat de
   * regel voorstelt. Bulkacties raken daardoor álle leden; de bulkbalk toont
   * het aantal berichten, niet het aantal regels, zodat "3 berichten
   * verwijderen" nooit als verrassing komt.
   */
  const toggleChecked = useCallback((names: string[]) => {
    setChecked((prev) => {
      const next = new Set(prev);
      const on = names.some((n) => !next.has(n));
      for (const name of names) { if (on) next.add(name); else next.delete(name); }
      return next;
    });
  }, []);

  const handleRowClick = useCallback((
    thread: MailThread<ErpMailMessage>, index: number, e: React.MouseEvent,
  ) => {
    if (e.ctrlKey || e.metaKey) {
      toggleChecked(thread.names);
      lastClickedRef.current = index;
      return;
    }
    if (e.shiftKey && lastClickedRef.current !== null) {
      const [from, to] = [lastClickedRef.current, index].sort((a, b) => a - b);
      setChecked((prev) => {
        const next = new Set(prev);
        for (const th of threads.slice(from, to + 1)) for (const name of th.names) next.add(name);
        return next;
      });
      return;
    }
    lastClickedRef.current = index;
    setChecked(new Set());
    // Een gesprek aanklikken klapt het open: dan zie je meteen welke berichten
    // erbij horen. Via de set en niet afgedwongen, zodat de teller hem nog
    // gewoon dicht kan klappen.
    if (thread.count > 1) {
      setExpandedThreads((prev) => (prev.has(thread.id) ? prev : new Set([...prev, thread.id])));
    }
    void openMessage(thread.head);
  }, [threads, openMessage, toggleChecked]);

  /** Alle namen die op de zichtbare regels staan (kop + leden). */
  const visibleNames = useMemo(() => threads.flatMap((th) => th.names), [threads]);
  const allChecked = visibleNames.length > 0 && visibleNames.every((n) => checked.has(n));
  const toggleAll = useCallback(() => {
    setChecked((prev) => (prev.size >= visibleNames.length && visibleNames.length > 0
      ? new Set()
      : new Set(visibleNames)));
  }, [visibleNames]);

  /* ─── Prullenbak: weggooien, terugzetten, definitief verwijderen ─── */

  /**
   * Gedeelde romp van de drie acties die rijen uit de zichtbare lijst laten
   * verdwijnen. Alle drie doen exact hetzelfde met de UI — optimistisch uit de
   * lijst halen, bij totale mislukking terugrollen, daarna hertellen — en
   * verschillen alleen in de serveractie en de meldingen. Eén helper in plaats
   * van drie bijna-kopieën, want juist het terugrol- en herteltak is het deel
   * dat stilletjes uiteen gaat lopen zodra je hem dupliceert.
   */
  const applyRemoval = useCallback(async (
    names: string[],
    run: (names: string[]) => Promise<BulkOutcome>,
    okMessage: (count: number) => string,
    failMessage: string,
    permissionMessage: string,
  ) => {
    if (names.length === 0) return;
    const doomed = new Set(names);
    const before = messagesRef.current;
    const next = before.filter((m) => !doomed.has(m.name));
    messagesRef.current = next;
    setMessages(next);
    setChecked(new Set());
    if (selectedName && doomed.has(selectedName)) { setSelected(null); setBody(null); setThread([]); }

    try {
      const { failed, error } = await run(names);
      if (failed.length === 0) {
        setToast(okMessage(names.length));
      } else {
        // Deelfout: precies de berichten die het niet haalden komen terug in de
        // lijst, en de gebruiker krijgt het te zien. Zonder dit meldde de UI
        // "5 verwijderd" terwijl er vier bleven staan — een geslaagd ogende
        // actie die niets deed, zonder enige foutmelding.
        const stuck = new Set(failed);
        const restored = before.filter((m) => !doomed.has(m.name) || stuck.has(m.name));
        messagesRef.current = restored;
        setMessages(restored);
        setToast(isPermissionError(error)
          ? permissionMessage
          : `${failMessage} (${failed.length}/${names.length})`
            + (error instanceof Error ? `: ${error.message}` : ""));
      }
    } catch (err) {
      // Alles faalde (de bulk-adapter gooit alleen dán) — de lijst terugzetten
      // is eerlijker dan berichten laten verdwijnen die er nog zijn.
      messagesRef.current = before;
      setMessages(before);
      setToast(isPermissionError(err)
        ? permissionMessage
        : failMessage + (err instanceof Error ? `: ${err.message}` : ""));
    } finally {
      // Deelfouten slikt de bulk-adapter in, dus alleen een verse lijst vertelt
      // wat er werkelijk gebeurd is.
      refreshFolders();
      // Een weggegooide mail hoort ook uit zijn connecties te verdwijnen: de
      // momentopname sluit getrashte mail uit.
      connectionsChanged();
      silentReload();
    }
  }, [connectionsChanged, refreshFolders, selectedName, silentReload]);

  /**
   * Naar de Prullenbak. Bewust géén bevestiging: de actie is omkeerbaar, en
   * een popup bij elke weggegooide mail is precies waarom de vorige versie
   * traag aanvoelde.
   */
  const handleTrash = useCallback((names: string[]) => applyRemoval(
    names,
    bulkMoveToTrash,
    (count) => (count === 1
      ? t("y_next.mail_moved_to_trash")
      : t("y_next.mail_moved_to_trash_many", { count })),
    t("webmail.delete_failed"),
    t("y_next.mail_no_write_permission"),
  ), [applyRemoval, t]);

  /** Terug uit de Prullenbak; het bericht keert terug in zijn eigen map. */
  const handleRestore = useCallback((names: string[]) => applyRemoval(
    names,
    bulkRestoreFromTrash,
    (count) => (count === 1
      ? t("y_next.mail_restored")
      : t("y_next.mail_restored_many", { count })),
    t("y_next.mail_restore_failed"),
    t("y_next.mail_no_write_permission"),
  ), [applyRemoval, t]);

  /**
   * Definitief weg. Alleen bereikbaar vanuit de Prullenbak, en als enige van
   * de drie achter een bevestiging — dit is een echte DELETE op de
   * Communication en er is daarna geen weg terug.
   */
  const handleDeleteForever = useCallback((names: string[]) => {
    if (names.length === 0) return;
    const ok = window.confirm(names.length === 1
      ? t("webmail.confirm_permanent_delete")
      : t("y_next.mail_confirm_delete_many", { count: names.length }));
    if (!ok) return;
    void applyRemoval(
      names,
      bulkDeleteForever,
      (count) => (count === 1
        ? t("y_next.mail_deleted")
        : t("y_next.mail_deleted_many", { count })),
      t("webmail.delete_failed"),
      t("y_next.mail_no_delete_permission"),
    );
  }, [applyRemoval, t]);

  /**
   * De hele Prullenbak van deze postbus in één keer leeg, ook wat nog niet in
   * beeld geladen is. Achter een bevestiging met het aantal: dit is definitief,
   * en loopt via dezelfde weg als "Definitief verwijderen".
   */
  const handleLeegPrullenbak = useCallback(async () => {
    let namen: string[];
    try {
      namen = await namenInPrullenbak(mailboxRef.current);
    } catch (err) {
      setToast(t("webmail.delete_failed") + (err instanceof Error ? `: ${err.message}` : ""));
      return;
    }
    if (namen.length === 0) {
      setToast(t("y_next.mail_trash_already_empty"));
      return;
    }
    if (!window.confirm(t("y_next.mail_confirm_empty_trash", { count: namen.length }))) return;
    void applyRemoval(
      namen,
      bulkDeleteForever,
      (count) => (count === 1
        ? t("y_next.mail_deleted")
        : t("y_next.mail_deleted_many", { count })),
      t("webmail.delete_failed"),
      t("y_next.mail_no_delete_permission"),
    );
  }, [applyRemoval, t]);

  /**
   * Rechtsklikken op de Prullenbak. Het menu gaat meteen open; de stand van
   * déze Prullenbak (van de postbus die openstaat, welke map er ook open is)
   * wordt erbij geteld, zodat acties die niets kunnen doen uit staan. Lukt het
   * tellen niet, dan blijven ze aan en melden ze zelf wat er is.
   */
  const openPrullenbakMenu = useCallback((x: number, y: number) => {
    setFolderMenu(null);
    setPrullenbakMenu({ x, y, stand: null });
    prullenbakStand(mailboxRef.current)
      .then((stand) => setPrullenbakMenu((menu) => (menu ? { ...menu, stand } : menu)))
      .catch(() => { /* onbekend: de acties blijven aan */ });
  }, []);

  /**
   * Alles in de Prullenbak van deze postbus als gelezen markeren, ook wat nog
   * niet in beeld geladen is. Een deelfout wordt gemeld met het aantal dat het
   * niet haalde; de tellers en de lijst worden daarna hoe dan ook opnieuw
   * gelezen, zodat het scherm toont wat er werkelijk staat.
   */
  const handlePrullenbakGelezen = useCallback(async () => {
    let namen: string[];
    try {
      namen = await ongelezenInPrullenbak(mailboxRef.current);
    } catch (err) {
      setToast(t("y_next.mail_trash_mark_read_failed") + (err instanceof Error ? `: ${err.message}` : ""));
      return;
    }
    if (namen.length === 0) {
      setToast(t("y_next.mail_trash_hint_no_unread"));
      return;
    }
    try {
      const { failed, error } = await bulkMarkRead(namen);
      const mislukt = new Set(failed);
      const gelukt = new Set(namen.filter((n) => !mislukt.has(n)));
      const bijgewerkt = messagesRef.current.map((m) => (gelukt.has(m.name) && !m.seen ? { ...m, seen: true } : m));
      messagesRef.current = bijgewerkt;
      setMessages(bijgewerkt);
      if (failed.length === 0) {
        setToast(t("y_next.mail_trash_marked_read", { count: namen.length }));
      } else {
        setToast(isPermissionError(error)
          ? t("y_next.mail_no_write_permission")
          : `${t("y_next.mail_trash_mark_read_failed")} (${failed.length}/${namen.length})`
            + (error instanceof Error ? `: ${error.message}` : ""));
      }
    } catch (err) {
      setToast(isPermissionError(err)
        ? t("y_next.mail_no_write_permission")
        : t("y_next.mail_trash_mark_read_failed") + (err instanceof Error ? `: ${err.message}` : ""));
    } finally {
      refreshFolders();
      silentReload();
    }
  }, [refreshFolders, silentReload, t]);

  /**
   * Wat de prullenbakknop doet, hangt af van waar je staat. Buiten de
   * Prullenbak: weggooien. Erbinnen: definitief verwijderen.
   */
  const handleDeleteAction = useCallback((names: string[]) => {
    if (isTrashFolder) handleDeleteForever(names);
    else void handleTrash(names);
  }, [handleDeleteForever, handleTrash, isTrashFolder]);

  /**
   * Waar een knop in de lintbalk op werkt.
   *
   * De aangevinkte berichten gaan vóór op het geopende bericht: wie
   * vakjes aanzet heeft daarmee al gezegd waar de volgende actie over gaat.
   * Zonder deze regel bleef de knop "Verwijderen" in de lintbalk grijs zolang
   * er geen mail geopend was — je kon vinkjes zetten en er gebeurde niets. Dat
   * was de "de verwijderknop doet niets"-klacht.
   */
  const actionTargets = useMemo(
    () => (checked.size > 0 ? [...checked] : selected ? [selected.name] : []),
    [checked, selected],
  );

  /**
   * Zijn álle doelen al afgehandeld? Dan betekent de knop "heropenen". Een
   * gemengde selectie vinkt af — dat is de richting die de gebruiker bedoelt
   * als hij een stapel selecteert.
   */
  const allTargetsHandled = useMemo(() => {
    if (actionTargets.length === 0) return false;
    const byName = new Map(messages.map((m) => [m.name, m]));
    return actionTargets.every((name) => (byName.get(name) ?? selected)?.handled === true);
  }, [actionTargets, messages, selected]);

  /**
   * Zelfde regel voor gelezen/ongelezen: is álles al gelezen, dan betekent de
   * U-toets "terug naar ongelezen"; anders "markeer als gelezen".
   */
  const allTargetsSeen = useMemo(() => {
    if (actionTargets.length === 0) return false;
    const byName = new Map(messages.map((m) => [m.name, m]));
    return actionTargets.every((name) => (byName.get(name) ?? selected)?.seen === true);
  }, [actionTargets, messages, selected]);

  /* ─── Afgehandeld: `Communication.status` ─── */

  /**
   * Vink af of heropen. Anders dan verwijderen verdwijnt het bericht hier
   * niet uit de lijst — behalve wanneer het filter of de map dat afdwingt, en
   * dat regelt `filteredMessages` vanzelf op de bijgewerkte rij.
   */
  const applyHandled = useCallback(async (names: string[], handled: boolean) => {
    if (names.length === 0) return;
    // Afvinken geldt voor het hele gesprek, vanuit elke ingang: de knop boven
    // de mail, de regel in de lijst, de sneltoets en de uitnodigingsbalk. Anders
    // bleef het gesprek in "Niet afgehandeld" staan zolang één bericht (vaak je
    // eigen antwoord in Verzonden) nog open stond. Heropenen blijft per bericht:
    // wie iets terughaalt, bedoelt dat ene bericht.
    const doel = handled
      ? gesprekVan(names, [...threads.map((th) => th.names), gesprekNamen])
      : names;
    const target = new Set(doel);
    const before = messagesRef.current;
    const next = before.map((m) => (target.has(m.name) ? { ...m, handled } : m));
    messagesRef.current = next;
    setMessages(next);
    setSelected((prev) => (prev && target.has(prev.name) ? { ...prev, handled } : prev));
    setChecked(new Set());

    const revert = () => {
      messagesRef.current = before;
      setMessages(before);
      setSelected((prev) => {
        if (!prev || !target.has(prev.name)) return prev;
        const original = before.find((m) => m.name === prev.name);
        return original ? { ...prev, handled: original.handled } : prev;
      });
    };

    try {
      const { failed, error } = await (handled
        ? bulkMarkHandled(doel)
        : bulkMarkUnhandled(doel));
      if (failed.length === 0) {
        setToast(handled
          ? (doel.length === 1
            ? t("y_next.mail_marked_handled")
            : t("y_next.mail_marked_handled_many", { count: doel.length }))
          : t("y_next.mail_marked_unhandled"));
      } else {
        // Deelfout: alles terug naar de serverwaarheid en zeggen wat er misging.
        revert();
        setToast(isPermissionError(error)
          ? t("y_next.mail_no_write_permission")
          : `${t("y_next.mail_handled_failed")} (${failed.length}/${doel.length})`);
      }
    } catch (err) {
      revert();
      setToast(isPermissionError(err)
        ? t("y_next.mail_no_write_permission")
        : t("y_next.mail_handled_failed") + (err instanceof Error ? `: ${err.message}` : ""));
    } finally {
      refreshFolders();
      silentReload();
    }
  }, [refreshFolders, silentReload, t, threads, gesprekNamen]);

  // De uitnodigingsbalk hierboven vinkt de mail af zodra je ja of nee zegt.
  useEffect(() => {
    afhandelenRef.current = (naam: string) => { void applyHandled([naam], true); };
  }, [applyHandled]);

  /* ─── Bulk: gelezen / ongelezen ─── */

  /**
   * `names` is optioneel zodat de sneltoets dezelfde weg loopt als de
   * bulkbalk: die geeft de aangevinkte rijen door, de sneltoets
   * `actionTargets` (aangevinkt, anders de geopende mail).
   */
  const handleBulkSeen = useCallback(async (seen: boolean, names: string[] = [...checked]) => {
    if (names.length === 0) return;
    const target = new Set(names);
    const before = messagesRef.current;
    const next = before.map((m) => (target.has(m.name) ? { ...m, seen } : m));
    // Alleen berichten die daadwerkelijk van stand wisselen tellen mee voor de
    // ongelezen-referentie; opnieuw "gelezen" klikken op gelezen mail niet.
    const flipped = before.filter((m) => target.has(m.name) && m.seen !== seen).length;
    messagesRef.current = next;
    setMessages(next);
    setSelected((prev) => (prev && target.has(prev.name) ? { ...prev, seen } : prev));
    setChecked(new Set());
    shiftUnseenBaseline(seen ? -flipped : flipped);

    try {
      const { failed, error } = await (seen ? bulkMarkRead(names) : bulkMarkUnread(names));
      if (failed.length > 0) {
        // Zelfde regel als bij verwijderen: een deels mislukte actie mag niet
        // als geslaagd ogen. Terug naar de serverwaarheid en het zeggen.
        messagesRef.current = before;
        setMessages(before);
        shiftUnseenBaseline(seen ? flipped : -flipped);
        setToast(isPermissionError(error)
          ? t("y_next.mail_no_write_permission")
          : t("y_next.mail_action_failed", { count: failed.length }));
      }
    } catch (err) {
      messagesRef.current = before;
      setMessages(before);
      shiftUnseenBaseline(seen ? flipped : -flipped);
      setToast(isPermissionError(err) ? t("y_next.mail_no_write_permission") : t("webmail.load_failed"));
    } finally {
      refreshFolders();
      silentReload();
    }
  }, [checked, refreshFolders, shiftUnseenBaseline, silentReload, t]);

  /* ─── Sneltoetsen ─── */

  /**
   * Delete/Backspace, U, E, Enter en Escape doen hetzelfde als de knoppen in
   * de lintbalk — inclusief de regel welke berichten ze raken (`actionTargets`:
   * aangevinkte rijen, anders de geopende mail). De beslissing "mag deze toets
   * nú vuren?" staat in `lib/mail-shortcuts.ts` en is daar getest; hier staat
   * alleen de bedrading.
   *
   * De luisteraar hangt aan `window`, niet aan een rij: het lijstpaneel heeft
   * geen focus zolang je alleen vinkjes zet, en dan zou de toets nooit
   * aankomen — precies de klacht ("de Delete-toets doet niets").
   */
  const dialogOpen = Boolean(
    bookingFor || leadFor || relationFor || folderMenu || prullenbakMenu || herstelVoor !== null
    || assignOpen || showLinkPicker || projectPickerOpen || newFolderOpen
    // Ook de foto over het hele scherm: daarachter mag Delete de mail niet
    // weggooien en mogen de pijltjes geen andere mail openen.
    || koppelDialoog || lichtbak,
  );
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const action = resolveMailShortcut(e, {
        editing: isEditableTarget(e.target as HTMLElement | null),
        dialogOpen,
        composing: draft !== null,
        hasTargets: actionTargets.length > 0,
        inTrash: isTrashFolder,
      });
      if (!action) return;
      e.preventDefault();
      switch (action) {
        case "trash":
          handleDeleteAction(actionTargets);
          break;
        case "delete-forever":
          handleDeleteForever(actionTargets);
          break;
        case "toggle-read":
          void handleBulkSeen(!allTargetsSeen, actionTargets);
          break;
        case "toggle-handled":
          // In de Prullenbak bestaat "afhandelen" niet — daar staat de knop
          // ook niet, dus de toets hoort daar evenmin iets te doen.
          if (afhandelenHier) void applyHandled(actionTargets, !allTargetsHandled);
          break;
        case "open": {
          const target = messagesRef.current.find((m) => m.name === actionTargets[0]);
          if (target && target.name !== selectedName) void openMessage(target);
          break;
        }
        case "prev":
          stapNaarBuur(-1);
          break;
        case "next":
          stapNaarBuur(1);
          break;
        case "dismiss":
          // Eerst de selectie, dan het leespaneel: één Escape hoort niet
          // allebei weg te halen.
          if (checked.size > 0) setChecked(new Set());
          else if (selectedName) { setSelected(null); setBody(null); setThread([]); }
          break;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    actionTargets, afhandelenHier, allTargetsHandled, allTargetsSeen, applyHandled, checked.size,
    dialogOpen, draft, handleBulkSeen, handleDeleteAction, handleDeleteForever,
    isTrashFolder, openMessage, selectedName, stapNaarBuur,
  ]);

  /** "Verwijderen (Delete)" — het label met zijn toets erachter. */
  const withKeys = useCallback(
    (label: string, keys: string) => t("y_next.mail_shortcut_hint", { label, keys }),
    [t],
  );

  /* ─── Toewijzen aan een eigen map (tag) of projectmap (referentie) ─── */

  /**
   * Hang berichten aan een map. Twee soorten doelen, twee schrijfacties:
   * een eigen map is een tag op de Communication, een projectmap is de
   * `reference_doctype/reference_name`-koppeling. In beide gevallen blijft de
   * mail óók in Postvak IN staan — vandaar "toegevoegd aan", niet "verplaatst".
   */
  const assignToFolder = useCallback(async (folder: ErpMailFolder, names: string[]) => {
    if (names.length === 0) return;
    const target = new Set(names);

    // Vanuit de Prullenbak naar een echte map betekent onmiskenbaar "haal dit
    // terug". Zonder deze stap zou de mail wél zijn tag of koppeling krijgen,
    // maar getrasht blijven — en dus in geen enkele maplijst opduiken, want
    // die sluiten getrashte mail allemaal uit. Een actie die lijkt te lukken
    // en niets zichtbaars doet is erger dan geen actie.
    if (activeFolderRef.current === MAIL_FOLDER_TRASH) {
      try {
        await bulkRestoreFromTrash(names);
      } catch (err) {
        setToast(isPermissionError(err)
          ? t("y_next.mail_no_write_permission")
          : t("y_next.mail_restore_failed"));
        return;
      }
      const remaining = messagesRef.current.filter((m) => !target.has(m.name));
      messagesRef.current = remaining;
      setMessages(remaining);
    }

    if (folder.kind === "project" && folder.project) {
      const reference = { doctype: "Project", name: folder.project };
      const before = messagesRef.current;
      // Een Communication kan maar aan één document hangen. Sleep je vanuit
      // projectmap A naar B, dan hoort de rij dus uit A te verdwijnen — bij een
      // eigen map (tag) juist niet, want daar kan een mail er meerdere hebben.
      const leavesCurrent = projectOfFolder(activeFolderRef.current) !== null
        && projectOfFolder(activeFolderRef.current) !== folder.project;
      const next = leavesCurrent
        ? before.filter((m) => !target.has(m.name))
        : before.map((m) => (target.has(m.name) ? { ...m, reference } : m));
      messagesRef.current = next;
      setMessages(next);
      setSelected((prev) => (prev && target.has(prev.name) ? { ...prev, reference } : prev));
    }

    const op = folder.kind === "custom" && folder.tag
      ? (name: string) => tagMessage(name, folder.tag as string)
      : folder.kind === "project" && folder.project
        ? (name: string) => linkToDocument(name, "Project", folder.project as string)
        : null;
    if (!op) return;

    const results = await Promise.allSettled(names.map(op));
    const reasons = results
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => r.reason);
    if (reasons.length > 0) {
      // "Actie mislukt voor N bericht(en)" zonder reden laat de gebruiker met
      // lege handen achter. De verreweg meest voorkomende oorzaak is een
      // ontbrekend schrijfrecht op Communication (permlevel 0) — die krijgt
      // daarom zijn eigen, handelingsgerichte melding; de rest toont de
      // onderliggende fouttekst.
      const detail = reasons[0] instanceof Error ? reasons[0].message : "";
      setToast(firstPermissionError(reasons)
        ? t("y_next.mail_no_write_permission")
        : t("y_next.mail_action_failed", { count: reasons.length }) + (detail ? `: ${detail}` : ""));
      silentReload();
    } else {
      setToast(t("y_next.mail_added_to_folder", { name: folder.label }));
    }
    setChecked(new Set());
    refreshFolders();
    connectionsChanged();
  }, [connectionsChanged, refreshFolders, silentReload, t]);

  /* ─── Slepen ─── */

  const handleDragStart = useCallback((msg: ErpMailMessage, e: ReactDragEvent, threadNames?: string[]) => {
    // Sleep je een aangevinkt bericht, dan gaat de hele selectie mee; sleep je
    // een andere regel, dan gaat dat hele gesprek mee — dezelfde regel als het
    // vinkje en de rij-acties, zodat "deze regel" overal hetzelfde betekent.
    const names = checked.has(msg.name) ? [...checked] : (threadNames ?? [msg.name]);
    dragNamesRef.current = names;
    e.dataTransfer.setData("text/plain", names.join(","));
    e.dataTransfer.effectAllowed = "copyMove";
  }, [checked]);

  const handleDrop = useCallback((folder: ErpMailFolder, e: ReactDragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const fromRef = dragNamesRef.current;
    const names = fromRef.length > 0
      ? fromRef
      : (e.dataTransfer.getData("text/plain") || "").split(",").filter(Boolean);
    dragNamesRef.current = [];
    // Naar de Prullenbak slepen is de enige sleepactie die géén tag of
    // koppeling zet, maar `email_status` wijzigt — dus niet via
    // `assignToFolder`, die alleen custom- en projectmappen kent.
    if (folder.kind === "trash") { void handleTrash(names); return; }
    void assignToFolder(folder, names);
  }, [assignToFolder, handleTrash]);

  /**
   * Sleep een mail op een connectie-object. Alleen projecten zijn een zinnig
   * doel: dat is de koppeling die Y-next zelf zet. Een klant volgt uit het
   * e-mailadres en een factuur uit het boeken — die "toewijzen" zou een
   * onwaarheid vastleggen.
   */
  const handleDropOnConnection = useCallback((obj: ConnectionObject, e: ReactDragEvent) => {
    e.preventDefault();
    const fromRef = dragNamesRef.current;
    const names = fromRef.length > 0
      ? fromRef
      : (e.dataTransfer.getData("text/plain") || "").split(",").filter(Boolean);
    dragNamesRef.current = [];
    if (names.length === 0 || obj.doctype !== "Project") return;
    void assignToFolder(
      { id: connectionFolderId({ category: obj.category, doctype: obj.doctype, docname: obj.name }),
        label: obj.label, unseen: 0, kind: "project", project: obj.name },
      names,
    );
  }, [assignToFolder]);

  /* ─── Eigen mappen: aanmaken en verwijderen ─── */

  const submitNewFolder = useCallback(async () => {
    const label = newFolderName.trim();
    // Vooraf afvangen: de adapter gooit op leeg/komma, en een rejected promise
    // is een slechtere melding dan een gerichte zin.
    if (!isValidFolderLabel(label)) { setToast(t("y_next.mail_folder_label_invalid")); return; }
    if (customFolders.some((f) => f.tag === label)) { setToast(t("y_next.mail_folder_exists")); return; }
    try {
      await createCustomFolder(label);
      setNewFolderName("");
      setNewFolderOpen(false);
      setToast(t("y_next.mail_folder_created", { name: label }));
      refreshFolders();
    } catch (err) {
      setToast(t("webmail.folder_create_error", { message: err instanceof Error ? err.message : String(err) }));
    }
  }, [customFolders, newFolderName, refreshFolders, t]);

  const removeCustomFolder = useCallback(async (folder: ErpMailFolder) => {
    setFolderMenu(null);
    if (!folder.tag) return;
    if (!window.confirm(t("y_next.mail_confirm_delete_folder", { name: folder.label }))) return;
    try {
      await deleteCustomFolder(folder.tag);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      snapshotsRef.current.delete(folder.id);
      if (activeFolderRef.current === folder.id) switchFolder(MAIL_FOLDER_INBOX);
      setToast(t("webmail.folder_deleted", { name: folder.label }));
      refreshFolders();
    } catch (err) {
      setToast(t("webmail.delete_folder_failed") + (err instanceof Error ? `: ${err.message}` : ""));
    }
  }, [refreshFolders, switchFolder, t]);

  /* ─── Opstellen / beantwoorden / doorsturen ─── */

  /** Project van de actieve map — een nieuwe mail vanuit een projectmap krijgt
   *  die koppeling meteen mee (en belandt zo in dezelfde virtuele map). */
  function folderReference(): { doctype: string; name: string } | undefined {
    const project = projectOfFolder(activeFolder);
    return project ? { doctype: "Project", name: project } : undefined;
  }

  function openCompose() {
    persistDraft(draftRef.current);
    setDraft({
      mode: "new", draftKey: newDraftKey(), from: standaardAfzender(),
      to: "", cc: "", bcc: "", subject: "", body: "",
      includeSignature: true,
      reference: folderReference(),
      files: [],
    });
    setShowLinkPicker(false);
    if (isMobile) setMobilePane("message");
  }

  /** Nieuwe mail aan één adres — vanuit de afzender of een geadresseerde in de kop. */
  function openComposeTo(adres: string) {
    persistDraft(draftRef.current);
    setDraft({
      mode: "new", draftKey: newDraftKey(), from: standaardAfzender(),
      to: rondAdresAf(adres), cc: "", bcc: "", subject: "", body: "",
      includeSignature: true,
      reference: folderReference(),
      files: [],
    });
    setShowLinkPicker(false);
    if (isMobile) setMobilePane("message");
  }

  function openReply(all: boolean) {
    const msg = selected;
    if (!msg) return;
    // Was er al een antwoord begonnen op deze mail? Dan is "beantwoorden"
    // hetzelfde als "hervatten" — een leeg venster zou de bewaarde tekst
    // overschrijven zodra de gebruiker weer iets typt.
    const key = draftKeyFor(all ? "replyAll" : "reply", msg.name);
    const saved = drafts[key];
    if (saved) { resumeDraft(saved); return; }
    const label = t("webmail.reply_quote_header", {
      date: formatFullDate(msg.date),
      name: msg.senderName || msg.sender,
      email: msg.sender,
    });
    const recipients = buildReplyRecipients(msg, selfEmail, all);
    persistDraft(draftRef.current);
    setDraft({
      mode: all ? "replyAll" : "reply",
      draftKey: key,
      draftMessageName: msg.name,
      // Als blokjes, niet als lopende tekst: zonder de afsluitende komma stond
      // het adres als half getypt in het veld, en typte je er zo achteraan.
      to: rondAdresAf(recipients.to),
      cc: rondAdresAf(recipients.cc),
      bcc: "",
      subject: prefixSubject(msg.subject, "Re"),
      // Het citaat gaat mee ín de opsteller: zichtbaar tijdens het schrijven,
      // en te bewerken of te wissen als je het niet wilt meesturen.
      body: buildComposeBodyWithQuote(buildQuoteBlock({ label, bodyHtml: body?.html || "" })),
      includeSignature: true,
      inReplyTo: msg.name,
      reference: msg.reference,
      files: [],
    });
    if (isMobile) setMobilePane("message");
  }

  /**
   * Vult de bijlagen van een doorstuurconcept aan vanaf de server. Voor een
   * bewaard concept dat zonder bijlagen is opgeslagen — omdat er op
   * Doorsturen werd geklikt terwijl de mail nog laadde.
   */
  async function vulDoorstuurBijlagenAan(draftKey: string, naam: string) {
    try {
      const bron = await getMessageBody(naam);
      const erbij = kiesDoorstuurBijlagen(bron.attachments ?? [], bron.html ?? "");
      if (erbij.length === 0) return;
      setDraft((prev) => prev && prev.draftKey === draftKey
        ? { ...prev, bestaandeBijlagen: voegBijlagenSamen(prev.bestaandeBijlagen, erbij) }
        : prev);
    } catch { /* zonder aanvulling blijft het concept zoals het was */ }
  }

  async function openForward() {
    const msg = selected;
    if (!msg) return;
    const fwdKey = draftKeyFor("forward", msg.name);
    const savedFwd = drafts[fwdKey];
    if (savedFwd) {
      resumeDraft(savedFwd);
      if (!savedFwd.bestaandeBijlagen?.length) void vulDoorstuurBijlagenAan(fwdKey, msg.name);
      return;
    }
    const label = t("webmail.forward_quote_header", {
      name: msg.senderName || msg.sender,
      email: msg.sender,
      date: formatFullDate(msg.date),
    });
    // Is de mail nog aan het laden, dan zijn tekst en bijlagen er nog niet.
    // Dan halen we ze hier zelf op: zonder dit ging een doorsturing die je
    // vlak na het openen van de mail startte zonder bijlagen (en zonder de
    // doorgestuurde tekst) de deur uit.
    let bron = body;
    if (!bron) {
      try { bron = await getMessageBody(msg.name); } catch { bron = null; }
    }
    // De bijlagen van het origineel gaan mee. Ze staan al als `File` op de
    // server, dus het versturen krijgt hun docnaam en hoeft niets opnieuw te
    // uploaden. Plaatjes uit de opmaak vallen af — die zitten al in de
    // doorgestuurde tekst; zie `kiesDoorstuurBijlagen`.
    const meeBijlagen = kiesDoorstuurBijlagen(bron?.attachments ?? [], bron?.html ?? "");
    persistDraft(draftRef.current);
    setDraft({
      mode: "forward",
      draftKey: fwdKey,
      draftMessageName: msg.name,
      to: "",
      cc: "",
      bcc: "",
      subject: prefixSubject(msg.subject, "Fwd"),
      body: buildComposeBodyWithQuote(buildQuoteBlock({
        label, bodyHtml: bron?.html || "",
      })),
      includeSignature: true,
      // Ook een doorsturing hoort aan het origineel te hangen. Zonder deze
      // verwijzing staat hij los in Verzonden: hij valt buiten de conversatie
      // én je ziet aan de oorspronkelijke mail niet dat je hem doorstuurde.
      inReplyTo: msg.name,
      reference: msg.reference,
      files: [],
      ...(meeBijlagen.length > 0 ? { bestaandeBijlagen: meeBijlagen } : {}),
    });
    if (isMobile) setMobilePane("message");
  }

  async function handleSend() {
    if (!draft) return;
    if (!draft.to.trim()) { setToast(t("webmail.fill_recipient")); return; }
    if (!draft.subject.trim() && !window.confirm(t("webmail.confirm_no_subject"))) return;
    setSending(true);
    setToast(t("webmail.message_sending"));
    // Het citaat staat ín het tekstvak (zodat je het tijdens het schrijven
    // ziet en kunt bijwerken); hier gaat het er weer af, want de handtekening
    // hoort ertússen — tekst → handtekening → citaat, zoals elke mailclient.
    // Wat de gebruiker uit het citaat wegknipte, is dus ook echt weg.
    // `buildOutgoingHtml` deelt zijn handtekening-afleiding met de preview in
    // het opstelvenster, dus een uitgezette schakelaar betekent hier ook echt
    // geen handtekening. `toEmailHtml` maakt van de opgemaakte tekst
    // mailclient-veilige HTML: whitelist, inline styles, geen classes.
    const { typed, quote } = splitQuoteFromBody(draft.body);
    // De ondertekening staat als gewone tekst in het vak. Hij gaat er hier
    // apart uit, want `toEmailHtml` haalt base64-afbeeldingen weg en de foto zit
    // er juist zo in. Staat hij in het vak, dan gaat precies dát mee, ook als je
    // hem daar aanpaste; haalde je hem weg, dan gaat er geen mee.
    const { tekst, ondertekening } = splitsOndertekening(typed);
    // Geplakte afbeeldingen staan als /files/… in het tekstvak; bij de
    // ontvanger laden ze alleen met een volledig adres.
    const html = maakAfbeeldingenAbsoluut(buildOutgoingHtml({
      bodyHtml: toEmailHtml(tekst),
      signature: draft.signatureInBody ? ondertekening : signature,
      includeSignature: draft.signatureInBody ? Boolean(ondertekening.trim()) : draft.includeSignature,
      quoteHtml: quote,
      opmaakStijl: huisstijl,
    }), window.location.origin);
    try {
      await sendMail({
        to: draft.to.trim(),
        cc: draft.cc.trim() || undefined,
        bcc: draft.bcc.trim() || undefined,
        subject: draft.subject,
        html,
        attachments: draft.files.length > 0 ? draft.files : undefined,
        ...(draft.bestaandeBijlagen?.length
          ? { bestaandeBijlagen: draft.bestaandeBijlagen.map((b) => b.name) }
          : {}),
        inReplyTo: draft.inReplyTo,
        reference: draft.reference,
        sender: adresVan(draft.from || "") || undefined,
      });
      // De ranking van de adressuggesties leert van wat je écht verstuurt,
      // niet alleen van wat je uit de lijst koos — een adres dat je intikte of
      // plakte hoort de volgende keer bovenaan te staan. Leeg label: dat laat
      // een eerder onthouden naam staan (zie `bumpFrequency`).
      const instanceId = getActiveInstanceId();
      for (const address of parseRecipientEmails([draft.to, draft.cc, draft.bcc].filter(Boolean).join(", "))) {
        bumpFrequency(instanceId, address, "");
      }
      // Verstuurd = afgemaakt: het concept hoort weg, anders blijft er een
      // "Concept"-label staan bij een mail die je net beantwoord hebt.
      verzondenConcepten.current.add(draft.draftKey);
      setDrafts(deleteDraft(instanceId, draft.draftKey));
      if (draft.serverConcept) {
        const naam = draft.serverConcept;
        await verwijderServerConcept(naam).catch(() => undefined);
        setServerConcepten((vorige) => vorige.filter((c) => c.name !== naam));
      }
      setDraft(null);
      setToast(t("webmail.message_sent"));
      refreshAll();
    } catch (err) {
      setToast(t("webmail.send_failed", { message: err instanceof Error ? err.message : String(err) }));
    } finally {
      setSending(false);
    }
  }

  /* ─── Projectkoppeling — native Communication-referentie, geen localStorage ─── */
  async function linkToProject(projectName: string) {
    const msg = selected;
    if (!msg) return;
    setShowLinkPicker(false);
    setProjectPickerOpen(false);
    const reference = { doctype: "Project", name: projectName };
    // Het hele gesprek, niet alleen de geopende mail: wie een mail aan een
    // project hangt bedoelt de correspondentie, en anders staat de projectmap
    // straks half gevuld.
    const namen = gesprekNamen.length > 0 ? gesprekNamen : [msg.name];
    const raakt = new Set(namen);
    setSelected((prev) => (prev && raakt.has(prev.name) ? { ...prev, reference } : prev));
    setMessages((prev) => prev.map((m) => (raakt.has(m.name) ? { ...m, reference } : m)));
    try {
      // Zet `reference_*` én een `timeline_links`-rij, zodat de mail in de
      // projecttijdlijn blijft staan ook als hij later aan iets anders wordt
      // gekoppeld — zie `communication-link.ts`.
      const uit = await linkConversationTo(namen, "Project", projectName);
      forgetSenderProjectHistory(msg.sender);
      setToast(uit.mislukt.length === 0
        ? t("y_next.mail_thread_linked", { count: uit.gelukt.length, name: projectName })
        : t("y_next.mail_thread_linked_partly", {
            count: uit.gelukt.length, failed: uit.mislukt.length, name: projectName,
          }));
      refreshFolders();
      connectionsChanged();
    } catch (err) {
      setToast(t("webmail.link_create_error", { message: err instanceof Error ? err.message : String(err) }));
    }
  }

  /**
   * Koppel de mail aan een willekeurig document. Zelfde schrijfpad als de
   * projectkoppeling — `reference_*` plus een tijdlijnrij — alleen kies je hier
   * zelf het soort. Herkent de app een factuur niet als factuur, dan wijs je
   * hem gewoon aan.
   */
  async function koppelAanDocument(doctype: string, docname: string) {
    const msg = selected;
    if (!msg) return;
    setKoppelDialoog(false);
    const reference = { doctype, name: docname };
    const namen = gesprekNamen.length > 0 ? gesprekNamen : [msg.name];
    const raakt = new Set(namen);
    setSelected((prev) => (prev && raakt.has(prev.name) ? { ...prev, reference } : prev));
    setMessages((prev) => prev.map((m) => (raakt.has(m.name) ? { ...m, reference } : m)));
    try {
      const uit = await linkConversationTo(namen, doctype, docname);
      setToast(uit.mislukt.length === 0
        ? t("y_next.mail_thread_linked", { count: uit.gelukt.length, name: docname })
        : t("y_next.mail_thread_linked_partly", {
            count: uit.gelukt.length, failed: uit.mislukt.length, name: docname,
          }));
      refreshFolders();
      connectionsChanged();
    } catch (err) {
      setToast(t("webmail.link_create_error", { message: err instanceof Error ? err.message : String(err) }));
    }
  }

  const projectMatches = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    const list = q
      ? projects.filter((p) =>
          (p.project_name || "").toLowerCase().includes(q) ||
          (p.name || "").toLowerCase().includes(q) ||
          (p.customer_name || "").toLowerCase().includes(q))
      : projects;
    return list.slice(0, 20);
  }, [projects, projectSearch]);

  /**
   * Popout. Eén stabiele sleutel volstaat — de Communication-docname; de
   * IMAP-parameters (instance/email/acct/folder/uid) bestaan hier niet meer.
   * De hash-route houdt de Web-Page-URL (`/y-next`) intact.
   */
  function popoutMessage(name: string) {
    const url = `${window.location.pathname}${window.location.search}#/mail/view?msg=${encodeURIComponent(name)}`;
    try {
      window.open(url, "_blank", "noopener");
    } catch (err) {
      setToast(t("webmail.popout_failed", { error: err instanceof Error ? err.message : String(err) }));
    }
  }

  /* ─── Mail-body in een iframe: geen scripts, links naar buiten ─── */
  useEffect(() => {
    const frame = bodyFrameRef.current;
    if (!frame || !body) return;
    const handler = () => {
      const doc = frame.contentDocument;
      if (doc) attachExternalLinkHandler(doc, openExternal);
    };
    frame.addEventListener("load", handler);
    return () => frame.removeEventListener("load", handler);
  }, [body, openExternal]);

  /**
   * De geopende mail afdrukken: kop plus inhoud, zonder de app eromheen.
   *
   * De inhoud zit in een iframe, dus `window.print()` op de pagina zou de
   * mappenlijst en de knoppenbalk meenemen en juist de kop (van, aan, datum)
   * missen — die staat buiten dat frame. Zie `lib/mail-print`.
   */
  const printMail = useCallback(() => {
    if (!selected) return;
    const html = buildPrintHtml({
      subject: selected.subject,
      sender: selected.sender,
      senderName: selected.senderName,
      recipients: selected.recipients,
      cc: selected.cc,
      datum: formatFullDate(selected.date),
      bodyHtml: body?.html ?? "",
      bijlagen: (body?.attachments ?? []).map((a) => a.file_name),
    }, {
      van: t("webmail.from_prefix"),
      aan: t("webmail.to_prefix"),
      cc: "Cc",
      datum: t("y_next.mail_print_date"),
      bijlagen: t("y_next.mail_print_attachments"),
      zonderOnderwerp: t("webmail.no_subject"),
    });
    if (!printDocument(html)) setToast(t("y_next.mail_print_failed"));
  }, [selected, body, t]);

  const bodySrcDoc = useMemo(() => {
    if (!body) return "";
    const html = body.html || `<p style="color:#94a3b8">${t("webmail.no_content")}</p>`;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><base href="${getFileUrl("/")}" target="_blank">`
      + `<style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;color:#334155;line-height:1.6;margin:16px 24px;word-wrap:break-word;overflow-wrap:anywhere;}`
      + `img{max-width:100%}a{color:#2563eb}pre,code{white-space:pre-wrap;word-break:break-word}table{max-width:100%}`
      + `blockquote{border-left:2px solid #cbd5e1;margin:0;padding-left:12px;color:#475569}</style>`
      + `</head><body>${html}</body></html>`;
  }, [body, t]);

  /* ─── Render ─── */

  const folderIcon = (kind: ErpMailFolder["kind"]) =>
    kind === "sent" ? Send
      : kind === "unread" ? EyeOff
      : kind === "handled" ? CheckCheck
      : kind === "trash" ? Trash2
      : kind === "project" ? FolderKanban
      : kind === "custom" ? Tag
      : Inbox;

  const renderFolderButton = (f: ErpMailFolder) => {
    const Icon = folderIcon(f.kind);
    const active = f.id === activeFolder;
    // De Prullenbak is óók een droptarget: slepen is de snelste manier om een
    // mail weg te gooien, en `handleDrop` kent die kant apart af.
    const droppable = f.kind === "custom" || f.kind === "project" || f.kind === "trash";
    const isDragTarget = dragOver === f.id;
    return (
      <div
        key={f.id}
        className="group relative"
        onDragOver={droppable ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOver(f.id); } : undefined}
        onDragLeave={droppable ? () => setDragOver((prev) => (prev === f.id ? null : prev)) : undefined}
        onDrop={droppable ? (e) => handleDrop(f, e) : undefined}
        onContextMenu={f.kind === "custom"
          ? (e) => { e.preventDefault(); setFolderMenu({ id: f.id, x: e.clientX, y: e.clientY }); }
          : f.kind === "trash"
            ? (e) => {
              e.preventDefault();
              // Via het toetsenbord (Shift+F10, de menutoets) is er geen
              // aanwijzer: dan onder de map zelf.
              const r = e.currentTarget.getBoundingClientRect();
              const viaToetsenbord = e.clientX === 0 && e.clientY === 0;
              openPrullenbakMenu(viaToetsenbord ? r.left + 24 : e.clientX, viaToetsenbord ? r.bottom : e.clientY);
            }
            : undefined}
      >
        <button
          onClick={() => {
            switchFolder(f.id);
            if (isMobile) setMobilePane("list");
          }}
          className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg cursor-pointer transition-colors ${
            isDragTarget ? "bg-blue-200 text-blue-800 ring-1 ring-blue-400"
              : active ? "bg-blue-100 text-blue-700 font-semibold"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Icon size={13} className={active ? "text-blue-600" : "text-slate-400"} />
          <span className="truncate flex-1 text-left">{f.label}</span>
          {f.unseen > 0 && <span className="text-[10px] font-semibold text-blue-600">{f.unseen}</span>}
          {/* "Afgehandeld" telt een totaal, geen ongelezen — grijs, want het
              is een stand van zaken en geen "hier moet je nog wat mee". */}
          {f.unseen === 0 && (f.total ?? 0) > 0 && (
            <span className="text-[10px] font-medium text-slate-400">{f.total}</span>
          )}
        </button>
        {f.kind === "custom" && (
          <button
            onClick={(e) => { e.stopPropagation(); void removeCustomFolder(f); }}
            title={t("webmail.delete_folder")}
            className="absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex p-1 rounded text-slate-400 hover:text-red-600 hover:bg-white cursor-pointer"
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>
    );
  };

  /**
   * Tabbladen per postbus, bovenin. Bewust géén samengevoegde weergave: elke
   * bus is zijn eigen lijst, zoals je in een mailprogramma per account kijkt.
   * Bij één bus valt er niets te kiezen en blijft de strip weg.
   */
  const mailboxTabs = mailboxes.length > 1 ? (
    <div
      role="tablist"
      aria-label={t("y_next.mail_mailboxes_section")}
      className="flex items-end gap-1 px-3 pt-1.5 bg-white border-b border-slate-200 flex-shrink-0 overflow-x-auto"
    >
      {mailboxes.map((m) => {
        const active = mailbox === m.name;
        return (
          <button
            key={m.name}
            role="tab"
            aria-selected={active}
            onClick={() => switchMailbox(m.name)}
            title={m.emailId}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap rounded-t-lg border border-b-0 cursor-pointer transition-colors ${
              active
                ? "bg-slate-100 border-slate-200 text-blue-700 font-semibold"
                : "border-transparent text-slate-500 hover:bg-slate-50"
            }`}
          >
            <AtSign size={12} className={active ? "text-blue-600" : "text-slate-400"} />
            {m.emailId}
          </button>
        );
      })}
    </div>
  ) : null;

  const folderPane = (
    <>
      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {afwezigheid?.aan && (() => {
          const formulier = vanMailserver(afwezigheid);
          const dag = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("nl-NL", { day: "numeric", month: "long" });
          const tekst = isActief(afwezigheid)
            ? (formulier.tot ? t("webmail.away_active_until", { datum: dag(formulier.tot) }) : t("webmail.away_active"))
            : (afwezigheid.van && Date.parse(afwezigheid.van) > Date.now()
              ? t("webmail.away_planned", { datum: dag(formulier.van) })
              : "");
          // Aan maar verlopen: de mailserver stuurt niets meer, dan ook geen balk.
          if (!tekst) return null;
          return (
            <button type="button" onClick={() => setToonAfwezigheid(true)}
              className="mb-2 flex w-full cursor-pointer items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-left text-[11px] text-amber-800 hover:bg-amber-100">
              <Plane size={12} className="mt-0.5 flex-shrink-0" />
              <span>{tekst}</span>
            </button>
          );
        })()}
        {fixedFolders.map(renderFolderButton)}

        {/* Connecties — de hoofdstructuur. Een mail hoort bij de documenten
            waar hij aan hangt (project, klant, inkoopfactuur, offerte, lead),
            en kan er dus in meerdere tegelijk staan. */}
        <ConnectionNav
          activeFolder={activeFolder}
          onSelect={(id) => { switchFolder(id); if (isMobile) setMobilePane("list"); }}
          onDropOnObject={handleDropOnConnection}
          reloadToken={connToken}
        />

        {/* Eigen mappen — ERPNext-tags. Blijven bestaan als handmatig label,
            maar staan onder de connecties: ze zijn de uitzondering, niet de
            ordening. */}
        <div className="flex items-center justify-between px-3 pt-3 pb-1">
          <span className="text-[10px] uppercase tracking-wide text-slate-400">
            {t("y_next.mail_folders_section")}
          </span>
          <button
            onClick={() => { setNewFolderOpen((v) => !v); setNewFolderName(""); }}
            title={t("webmail.new_folder")}
            className="p-0.5 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-200 cursor-pointer"
          >
            <FolderPlus size={12} />
          </button>
        </div>
        {newFolderOpen && (
          <div className="px-2 pb-1">
            <input
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); void submitNewFolder(); }
                if (e.key === "Escape") { setNewFolderOpen(false); setNewFolderName(""); }
              }}
              placeholder={t("webmail.folder_name_placeholder")}
              className="w-full px-2 py-1 text-xs border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-400"
            />
          </div>
        )}
        {customFolders.length === 0 && !newFolderOpen && (
          <p className="px-3 py-1 text-[11px] text-slate-400 italic">{t("y_next.mail_no_custom_folders")}</p>
        )}
        {customFolders.map(renderFolderButton)}
      </div>
      <button type="button" onClick={() => setToonAfwezigheid(true)}
        className="flex items-center gap-1.5 px-3 py-2 border-t border-slate-200 text-xs text-slate-600 hover:bg-slate-100 cursor-pointer">
        <Plane size={12} className="text-slate-400" /> {t("webmail.away_button")}
      </button>
      <div className="flex items-start gap-1.5 px-3 py-2 border-t border-slate-200 text-[10px] leading-snug text-slate-400">
        <Info size={11} className="mt-0.5 flex-shrink-0" />
        <span>{t("y_next.conn_note")}</span>
      </div>
    </>
  );

  const selectedMenuFolder = folderMenu ? folders.find((f) => f.id === folderMenu.id) : null;

  return (
    <div className="flex flex-col h-full bg-slate-100">
      {(!isMobile || mobilePane === "list") && mailboxTabs}
      {/* Ribbon */}
      {(!isMobile || mobilePane === "list") && (
        <div className="flex items-center gap-1 px-3 py-1.5 bg-white border-b border-slate-200 flex-shrink-0">
          <button onClick={openCompose}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 cursor-pointer">
            <PenSquare size={14} /> <span className="hidden md:inline">{t("common.new")}</span>
          </button>
          <div className="w-px h-6 bg-slate-200 mx-1" />
          <button onClick={() => openReply(false)} disabled={!selected}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
            <Reply size={14} /> <span className="hidden md:inline">{t("webmail.reply")}</span>
          </button>
          <button onClick={() => openReply(true)} disabled={!selected}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
            <ReplyAll size={14} /> <span className="hidden md:inline">{t("webmail.reply_all")}</span>
          </button>
          <button onClick={openForward} disabled={!selected}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer">
            <Forward size={14} /> <span className="hidden md:inline">{t("webmail.forward")}</span>
          </button>
          {/* In de Prullenbak komt "terugzetten" ernaast; de prullenbakknop
              zelf betekent daar "definitief verwijderen". */}
          {isTrashFolder && (
            <button onClick={() => actionTargets.length > 0 && void handleRestore(actionTargets)}
              disabled={actionTargets.length === 0}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-30 disabled:cursor-default cursor-pointer">
              <RotateCcw size={14} /> <span className="hidden md:inline">{t("y_next.mail_restore")}</span>
            </button>
          )}
          {/* Alles in één keer weg, ook wat nog niet geladen is. */}
          {isTrashFolder && (
            <button onClick={() => void handleLeegPrullenbak()}
              title={t("y_next.mail_empty_trash")}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-red-600 rounded text-xs font-medium hover:bg-red-50 cursor-pointer">
              <Trash2 size={14} /> <span className="hidden md:inline">{t("y_next.mail_empty_trash")}</span>
            </button>
          )}
          {/* Afvinken hoort naast beantwoorden: het is de andere manier om een
              mail "weg te werken" zonder hem kwijt te raken. */}
          {afhandelenHier && (
            <button
              onClick={() => actionTargets.length > 0 && void applyHandled(actionTargets, !allTargetsHandled)}
              disabled={actionTargets.length === 0}
              title={withKeys(allTargetsHandled ? t("y_next.mail_reopen") : t("y_next.mail_mark_handled"), MAIL_SHORTCUT_KEYS.toggleHandled)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-30 disabled:cursor-default cursor-pointer">
              {allTargetsHandled ? <Undo2 size={14} /> : <CheckCheck size={14} />}
              <span className="hidden md:inline">
                {allTargetsHandled ? t("y_next.mail_reopen") : t("y_next.mail_handled")}
              </span>
            </button>
          )}
          <button onClick={() => actionTargets.length > 0 && handleDeleteAction(actionTargets)}
            disabled={actionTargets.length === 0}
            title={isTrashFolder
              ? withKeys(t("y_next.mail_delete_forever"), MAIL_SHORTCUT_KEYS.deleteForever)
              : withKeys(t("y_next.mail_move_to_trash"), MAIL_SHORTCUT_KEYS.trash)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs font-medium hover:bg-red-50 hover:text-red-600 disabled:opacity-30 disabled:cursor-default cursor-pointer">
            <Trash2 size={14} />
            <span className="hidden md:inline">
              {isTrashFolder ? t("y_next.mail_delete_forever") : t("webmail.delete_btn")}
            </span>
          </button>
          <div className="flex-1" />
          <button onClick={() => void vernieuwEnHaalOp()} disabled={loading || ophalen}
            title={t("y_next.mail_fetch_now")}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-500 rounded text-xs hover:bg-slate-100 cursor-pointer disabled:opacity-50">
            <RefreshCw size={13} className={loading || ophalen ? "animate-spin" : ""} />
          </button>
        </div>
      )}

      <div className={`flex flex-1 min-h-0 ${isMobile ? "flex-col" : ""}`}>
        {/* Mappenpaneel */}
        {!isMobile && (
          <div className="relative bg-slate-50 border-r border-slate-200 flex flex-col flex-shrink-0"
            style={{ width: mappenBreedte }}>
            {folderPane}
            <KolomGreep label={t("webmail.column_resize")}
              onStart={(e) => startKolomSleep("mappen", e)} onReset={() => herstelKolom("mappen")} />
          </div>
        )}

        {/* Berichtenlijst */}
        {(!isMobile || mobilePane === "list") && (
          <div className={`bg-white flex flex-col ${isMobile ? "flex-1" : "relative border-r border-slate-200 flex-shrink-0"}`}
            style={isMobile ? undefined : { width: lijstBreedte }}>
            {!isMobile && (
              <KolomGreep label={t("webmail.column_resize")}
                onStart={(e) => startKolomSleep("lijst", e)} onReset={() => herstelKolom("lijst")} />
            )}
            {isMobile && (
              <div className="border-b border-slate-200">
                <select value={activeFolder}
                  onChange={(e) => switchFolder(e.target.value)}
                  className="w-full text-sm font-medium bg-slate-50 border-0 px-3 py-2">
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}{f.unseen ? ` (${f.unseen})` : ""}</option>
                  ))}
                  {/* Een connectie staat niet in `folders`; zonder deze optie
                      zou de selector op mobiel leeg staan bij een connectie. */}
                  {isConnectionFolder(activeFolder) && (
                    <option value={activeFolder}>{folderLabel(activeFolder)}</option>
                  )}
                </select>
              </div>
            )}
            <div className="px-4 py-2.5 border-b border-slate-200 flex-shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-semibold text-slate-800 truncate">
                    {searching && !isConnectionFolder(activeFolder)
                      ? t("y_next.mail_search_results")
                      : folderLabel(activeFolder)}
                  </span>
                  <span className="text-xs text-slate-400">{filteredMessages.length}</span>
                  {/* Filtert de lijst op een connectie? Dan hoort dat zichtbaar
                      te zijn én in één klik weg te kunnen — anders lijkt een
                      lege lijst een lege mailbox. */}
                  {isConnectionFolder(activeFolder) && (
                    <button onClick={() => switchFolder(MAIL_FOLDER_INBOX)}
                      title={t("y_next.conn_clear")}
                      className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-100 cursor-pointer flex-shrink-0">
                      <Link2 size={9} /> {t("y_next.conn_clear")} <X size={9} />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {/* In de map "Afgehandeld" zou dit filter de hele lijst
                      wegfilteren — daar heeft het geen betekenis. */}
                  {isInboxFolder && (
                    <button onClick={() => setUnhandledOnly((v) => !v)}
                      title={unhandledOnly
                        ? t("y_next.mail_show_all_handled")
                        : t("y_next.mail_only_unhandled")}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
                        unhandledOnly
                          ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                          : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      }`}>
                      <CheckCheck size={10} /> {t("y_next.mail_only_unhandled_short")}
                    </button>
                  )}
                  {/* In de virtuele map "Ongelezen" zou dit filter niets doen — dan niet tonen. */}
                  {!isUnreadFolder && (
                    <button onClick={() => setUnreadOnly((v) => !v)}
                      title={unreadOnly ? t("webmail.show_all_messages") : t("webmail.show_unread_only")}
                      className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                        unreadOnly ? "bg-blue-100 text-blue-600" : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      }`}>
                      {unreadOnly ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                  )}
                </div>
              </div>
              <div className="relative mt-2">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
                  onFocus={() => setZoekFocus(true)} onBlur={() => setZoekFocus(false)}
                  onKeyDown={(e) => { if (e.key === "Escape") setZoekFocus(false); }}
                  placeholder={t("webmail.search_placeholder")}
                  className="w-full pl-8 pr-8 py-1.5 bg-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 border-0" />
                {searchInput && (
                  <button onClick={() => setSearchInput("")} title={t("common.close")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                    <X size={12} />
                  </button>
                )}
                {/* Project of relatie kiezen: opent de connectiemap met alle
                    mail die eraan gekoppeld is, in plaats van op tekst te zoeken. */}
                <ZoekConnectieKeuze term={searchInput} open={zoekFocus}
                  onKies={(k) => {
                    setSearchInput("");
                    setSearch("");
                    setZoekFocus(false);
                    switchFolder(connectionFolderId({ category: k.category, doctype: k.doctype, docname: k.name }));
                  }} />
              </div>
              {searching && (() => {
                const vraag = leesZoekopdracht(search);
                // Standaard inkomend: wie zoekt, zoekt meestal wat hij
                // binnenkreeg. Geldt ook voor zoeken op een soort bijlage.
                const richtingKeuze = (
                  <div role="radiogroup" aria-label={t("y_next.mail_search_direction")}
                    className="mt-1.5 flex items-center gap-1">
                    {(["inkomend", "verzonden", "alles"] as const).map((r) => (
                      <button key={r} type="button" role="radio" aria-checked={zoekRichting === r}
                        onClick={() => setZoekRichting(r)}
                        className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] transition-colors ${
                          zoekRichting === r
                            ? "border-slate-700 bg-slate-700 text-white"
                            : "border-slate-200 bg-white text-slate-500 hover:bg-slate-100"}`}>
                        {t(`y_next.mail_search_direction_${r}`)}
                      </button>
                    ))}
                  </div>
                );
                if (vraag.soort === "bijlage") {
                  return (
                    <>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {t("y_next.mail_search_attachment", { ext: vraag.extensie })}
                      </p>
                      {richtingKeuze}
                    </>
                  );
                }
                return (
                  <>
                    <div className="mt-1 flex items-center gap-2">
                      <p className="flex-1 text-[10px] text-slate-400">{t("y_next.mail_search_hint")}</p>
                      {/* Standaard uit: zoeken in de berichttekst scant elke mail
                          en duurt op een volle postbus merkbaar langer. */}
                      <label title={t("y_next.mail_search_content_hint")}
                        className="flex flex-shrink-0 cursor-pointer items-center gap-1 text-[10px] text-slate-500">
                        <input type="checkbox" checked={zoekInInhoud}
                          onChange={(e) => setZoekInInhoud(e.target.checked)}
                          className="h-3 w-3 cursor-pointer" />
                        {t("y_next.mail_search_content")}
                      </label>
                    </div>
                    {richtingKeuze}
                  </>
                );
              })()}
            </div>

            {/* Bulkbalk */}
            {checked.size > 0 && (
              <div className="flex items-center gap-1 px-3 py-1.5 bg-blue-50 border-b border-blue-100 flex-shrink-0">
                <input type="checkbox" checked={allChecked} onChange={toggleAll}
                  title={t("y_next.mail_select_all")}
                  className="mr-1 cursor-pointer" />
                {/* Expliciet het aantal *berichten*: een vinkje op een
                    gespreksregel selecteert al zijn leden, en de bulkactie
                    hoort niet meer te raken dan hier staat. */}
                <span className="text-[11px] font-medium text-blue-800">
                  {t("y_next.mail_n_messages_selected", { count: checked.size })}
                </span>
                <div className="flex-1" />
                <button onClick={() => void handleBulkSeen(true)} title={withKeys(t("webmail.mark_read"), MAIL_SHORTCUT_KEYS.toggleRead)}
                  className="p-1.5 rounded text-slate-500 hover:bg-white hover:text-blue-600 cursor-pointer">
                  <MailOpen size={13} />
                </button>
                <button onClick={() => void handleBulkSeen(false)} title={withKeys(t("webmail.mark_unread"), MAIL_SHORTCUT_KEYS.toggleRead)}
                  className="p-1.5 rounded text-slate-500 hover:bg-white hover:text-blue-600 cursor-pointer">
                  <Mail size={13} />
                </button>
                <div className="relative">
                  <button onClick={() => setAssignOpen((v) => !v)} title={t("y_next.mail_assign_folder")}
                    className="p-1.5 rounded text-slate-500 hover:bg-white hover:text-blue-600 cursor-pointer">
                    <Tag size={13} />
                  </button>
                  {assignOpen && (
                    <div className="absolute right-0 top-full mt-1 w-52 bg-white rounded-lg shadow-lg border border-slate-200 z-50 max-h-60 overflow-y-auto py-1">
                      {customFolders.length === 0 ? (
                        <p className="px-3 py-2 text-[11px] text-slate-400 italic">{t("y_next.mail_no_custom_folders")}</p>
                      ) : customFolders.map((f) => (
                        <button key={f.id}
                          onClick={() => { setAssignOpen(false); void assignToFolder(f, [...checked]); }}
                          className="w-full flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer truncate">
                          <Tag size={11} className="text-slate-400 flex-shrink-0" /> {f.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {afhandelenHier && (
                  <button
                    onClick={() => void applyHandled([...checked], !allTargetsHandled)}
                    title={withKeys(allTargetsHandled ? t("y_next.mail_reopen") : t("y_next.mail_mark_handled"), MAIL_SHORTCUT_KEYS.toggleHandled)}
                    className="p-1.5 rounded text-slate-500 hover:bg-white hover:text-emerald-700 cursor-pointer">
                    {allTargetsHandled ? <Undo2 size={13} /> : <CheckCheck size={13} />}
                  </button>
                )}
                {isTrashFolder && (
                  <button onClick={() => void handleRestore([...checked])} title={t("y_next.mail_restore")}
                    className="p-1.5 rounded text-slate-500 hover:bg-white hover:text-emerald-700 cursor-pointer">
                    <RotateCcw size={13} />
                  </button>
                )}
                <button onClick={() => handleDeleteAction([...checked])}
                  title={isTrashFolder
                    ? withKeys(t("y_next.mail_delete_forever"), MAIL_SHORTCUT_KEYS.deleteForever)
                    : withKeys(t("y_next.mail_move_to_trash"), MAIL_SHORTCUT_KEYS.trash)}
                  className="p-1.5 rounded text-slate-500 hover:bg-white hover:text-red-600 cursor-pointer">
                  <Trash2 size={13} />
                </button>
                <button onClick={() => setChecked(new Set())} title={withKeys(t("webmail.clear_selection"), MAIL_SHORTCUT_KEYS.dismiss)}
                  className="p-1.5 rounded text-slate-500 hover:bg-white hover:text-slate-700 cursor-pointer">
                  <X size={13} />
                </button>
              </div>
            )}

            {/* Instructiekaart: ERPNext haalt pas mail op zodra een Email
                Account incoming/outgoing aan heeft. De UI blijft bruikbaar. */}
            {setupOk === false && (
              <div className="m-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 flex-shrink-0">
                <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                <span>{t("y_next.mail_setup_required")}</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto">
              {loading && messages.length === 0 && (
                <div className="p-8 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin" /> {t("webmail.loading_email")}
                </div>
              )}
              {!loading && error && (
                <div className="m-6 p-4 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm font-medium text-red-700">{t("webmail.load_failed")}</p>
                  <p className="mt-1 text-xs text-red-600 break-words">{error}</p>
                  <button onClick={refreshAll}
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-300 text-red-700 rounded-lg text-xs font-medium hover:bg-red-100 cursor-pointer">
                    <RefreshCw size={12} /> {t("webmail.retry")}
                  </button>
                </div>
              )}
              {!loading && !error && threads.length === 0 && (
                <div className="p-8 text-center text-sm text-slate-400">
                  {searching ? t("webmail.no_results") : t("webmail.no_messages")}
                </div>
              )}
              {/* Losstaande concepten — nieuwe berichten die nog niet de deur
                  uit zijn. Ze hangen aan geen enkele mail, dus staan ze op één
                  plek: bovenaan Postvak IN. Bewust niet óók in een eigen map;
                  twee plekken voor hetzelfde concept is precies hoe je er één
                  kwijtraakt. */}
              {!searching && activeFolder === MAIL_FOLDER_INBOX && (looseDrafts.length > 0 || serverConcepten.length > 0) && (
                <div className="border-b border-amber-200 bg-amber-50/50">
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                    {t("y_next.mail_drafts_section")}{" "}
                    <span className="font-normal text-amber-600">({looseDrafts.length + serverConcepten.length})</span>
                  </div>
                  {/* Concepten van de server: klaargezet op een andere plek dan
                      deze browser, bijvoorbeeld door een assistent. */}
                  {serverConcepten.map((c) => (
                    <div
                      key={`erp:${c.name}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => openServerConcept(c)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openServerConcept(c); }
                      }}
                      title={t("y_next.mail_draft_resume")}
                      className="group flex cursor-pointer items-start gap-2 border-t border-amber-100 py-2 pl-3 pr-3 hover:bg-amber-100/50">
                      <PenSquare size={12} className="mt-1 flex-shrink-0 text-amber-600" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm text-slate-700">
                            {c.aan || t("y_next.mail_draft_no_recipient")}
                          </span>
                          <span className="text-[11px] text-slate-400">{formatDate(c.gewijzigd)}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {c.onderwerp || t("webmail.no_subject")}
                        </p>
                      </div>
                      <button
                        onClick={(e) => { e.stopPropagation(); void gooiServerConceptWeg(c.name); }}
                        title={t("y_next.mail_draft_discard")}
                        className="mt-0.5 cursor-pointer rounded p-1 text-amber-500 hover:bg-white hover:text-red-600">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  {looseDrafts.map((d) => (
                    <div
                      key={d.key}
                      role="button"
                      tabIndex={0}
                      onClick={() => resumeDraft(d)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); resumeDraft(d); }
                      }}
                      title={t("y_next.mail_draft_resume")}
                      className="group flex cursor-pointer items-start gap-2 border-t border-amber-100 py-2 pl-3 pr-3 hover:bg-amber-100/50">
                      <PenSquare size={12} className="mt-1 flex-shrink-0 text-amber-600" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm text-slate-700">
                            {d.to || t("y_next.mail_draft_no_recipient")}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatDate(new Date(d.updatedAt).toISOString())}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {d.subject || t("webmail.no_subject")}
                        </p>
                      </div>
                      <button
                        onClick={(e) => { e.stopPropagation(); discardDraft(d.key); }}
                        title={t("y_next.mail_draft_discard")}
                        className="mt-0.5 cursor-pointer rounded p-1 text-amber-500 hover:bg-white hover:text-red-600">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {(() => {
                let lastGroup = "";
                return threads.map((thread, index) => {
                  // Eén regel per gesprek: de kop is het nieuwste bericht uit
                  // deze map, de rest zit eronder (ingeklapt met een teller).
                  const msg = thread.head;
                  const group = getDateGroup(msg.date);
                  const showHeader = group !== lastGroup;
                  lastGroup = group;
                  const isActive = selected?.name === msg.name;
                  const isChecked = checked.has(msg.name);
                  // In "Verzonden" is de afzender jijzelf — toon de ontvanger.
                  const sentRow = isSentFolder || msg.folder === MAIL_FOLDER_SENT;
                  const who = sentRow ? (msg.recipients || msg.sender) : (msg.senderName || msg.sender);
                  const queue = queueStatus[msg.name];
                  const members = thread.messages.filter((m) => m.name !== msg.name);
                  // Staat er een ánder lid open, dan klapt het gesprek vanzelf
                  // uit — anders is de mail die je leest onvindbaar in de lijst.
                  const openMember = Boolean(selected && selected.name !== msg.name
                    && thread.names.includes(selected.name));
                  const expanded = expandedThreads.has(thread.id) || openMember;
                  // De regel stáát voor het gesprek: vinkje en rij-acties raken
                  // álle leden, en zeggen dat er met zoveel woorden bij.
                  const rowNames = thread.names;
                  const many = thread.count > 1;
                  const countLabel = t("y_next.mail_thread_count", { count: thread.count });
                  // Ongelezen op gespreksniveau: één ongelezen lid maakt de
                  // regel vet, ook als de kop zelf al gelezen is.
                  const unread = thread.unread;
                  const hasDraft = rowNames.some((n) => draftNames.has(n));
                  return (
                    <div key={thread.id}>
                      {showHeader && (
                        <div className="sticky top-0 z-10 px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          {group}
                        </div>
                      )}
                      <div
                        role="button"
                        tabIndex={0}
                        draggable
                        onDragStart={(e) => handleDragStart(msg, e, rowNames)}
                        onDragEnd={() => { dragNamesRef.current = []; setDragOver(null); }}
                        onClick={(e) => handleRowClick(thread, index, e)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void openMessage(msg); }
                        }}
                        onDoubleClick={(e) => { e.preventDefault(); popoutMessage(msg.name); }}
                        title={t("webmail.open_in_new_tab")}
                        className={`group relative w-full text-left pl-3 pr-3 py-2.5 border-b border-slate-100 cursor-pointer transition-colors ${
                          isChecked ? "bg-blue-50 border-l-4 border-l-blue-500"
                            : isActive ? "bg-blue-100 border-l-4 border-l-blue-600"
                            : unread ? "bg-white border-l-2 border-l-blue-400 hover:bg-slate-50"
                            : "border-l-2 border-l-transparent hover:bg-slate-50"
                        }`}>
                        <div className={`flex items-start gap-2 ${
                          // Afgehandeld = gedaan: subtiel gedimd, zodat de rij
                          // herkenbaar is zonder te verdwijnen.
                          msg.handled && afhandelenHier && !sentRow && !isActive ? "opacity-60" : ""
                        }`}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => { toggleChecked(rowNames); lastClickedRef.current = index; }}
                            title={many
                              ? t("y_next.mail_thread_select_all", { count: thread.count })
                              : t("y_next.mail_select_all")}
                            className={`mt-1 cursor-pointer flex-shrink-0 ${isChecked ? "" : "opacity-0 group-hover:opacity-100"}`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`flex items-center gap-1 text-sm truncate ${unread ? "font-semibold text-slate-900" : "text-slate-700"}`}>
                                {msg.handled && afhandelenHier && !sentRow && (
                                  <CheckCheck size={11} className="text-emerald-600 flex-shrink-0"
                                    aria-label={t("y_next.mail_handled")} />
                                )}
                                {msg.belangrijk && (
                                  <AlertCircle size={11} className="flex-shrink-0 text-amber-500"
                                    aria-label={t("y_next.mail_important")} />
                                )}
                                <span className="truncate">{who || t("webmail.no_subject")}</span>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <ReactieMerk naam={msg.name} />
                                {msg.hasAttachments && <Paperclip size={11} className="text-slate-400" />}
                                <span className="text-[11px] text-slate-400">{formatDate(msg.date)}</span>
                              </div>
                            </div>
                            <p className={`text-xs truncate mt-0.5 ${unread ? "font-medium text-slate-800" : "text-slate-500"}`}>
                              {msg.subject || t("webmail.no_subject")}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5">
                              {/* Gesprek: teller + uitklapper. Standaard dicht,
                                  zodat de lijst één regel per gesprek blijft. */}
                              {many && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); toggleThread(thread.id); }}
                                  title={expanded ? t("y_next.mail_thread_collapse") : t("y_next.mail_thread_expand")}
                                  className="inline-flex flex-shrink-0 cursor-pointer items-center gap-0.5 rounded-full bg-slate-100 px-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-200">
                                  {expanded ? <ChevronDown size={9} /> : <ChevronRight size={9} />}
                                  {countLabel}
                                </button>
                              )}
                              {/* Hier moet je nog iets afmaken. */}
                              {hasDraft && (
                                <span title={t("y_next.mail_draft_resume")}
                                  className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-medium text-amber-800">
                                  <PenSquare size={9} /> {t("y_next.mail_draft_label")}
                                </span>
                              )}
                              {msg.reference?.doctype === "Project" && (
                                <span className="text-[10px] text-emerald-600 truncate flex items-center gap-1">
                                  <FolderKanban size={10} /> {msg.reference.name}
                                </span>
                              )}
                              {msg.reference?.doctype === "Purchase Invoice" && (
                                <span title={t("y_next.pinv_booked_as", { name: msg.reference.name })}
                                  className="text-[10px] text-indigo-600 truncate flex items-center gap-1">
                                  <ReceiptText size={10} /> {msg.reference.name}
                                </span>
                              )}
                              {msg.reference?.doctype === "Sales Invoice" && (
                                // Een link, geen label: klikken opent de factuur,
                                // niet de mail eronder.
                                <a href={yNextPadVoor("Sales Invoice", msg.reference.name)}
                                  onClick={(e) => e.stopPropagation()}
                                  title={t("y_next.mail_sinv_linked", { name: msg.reference.name })}
                                  className="text-[10px] text-teal-600 hover:underline truncate flex items-center gap-1">
                                  <ReceiptText size={10} /> {msg.reference.name}
                                </a>
                              )}
                              {(msg.reference?.doctype === "Lead" || msg.reference?.doctype === "Opportunity") && (
                                <span title={t("y_next.lead_created_as", { name: msg.reference.name })}
                                  className="flex items-center gap-1 truncate text-[10px] text-violet-600">
                                  <UserPlus size={10} /> {msg.reference.name}
                                </span>
                              )}
                              {/* Voorstel: inkoopfactuur, lead of offerteaanvraag — hooguit één per rij. */}
                              {(() => {
                                const hint = listIntents.get(msg.name);
                                if (!hint) return null;
                                if (hint.kind === "purchase-invoice") {
                                  const geboekt = geboekteFacturen.get(msg.name);
                                  if (geboekt) return <GeboekteFactuurLabel factuur={geboekt} />;
                                  return (
                                    <span title={t("y_next.pinv_label_hint")}
                                      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-medium text-amber-800">
                                      <ReceiptText size={9} /> {t("y_next.pinv_label")}
                                    </span>
                                  );
                                }
                                const quote = hint.kind === "quote-request";
                                return (
                                  <span title={t(quote ? "y_next.quote_label_hint" : "y_next.lead_label_hint")}
                                    className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-1.5 text-[10px] font-medium text-violet-800">
                                    <UserPlus size={9} /> {t(quote ? "y_next.quote_label" : "y_next.lead_label")}
                                  </span>
                                );
                              })()}
                              {/* Herkomst tonen zodra de rij niet uit de actieve map komt (zoekmodus). */}
                              {searching && (
                                <span className="text-[10px] text-slate-400 truncate">
                                  {t("y_next.mail_result_folder", { folder: folderLabel(msg.folder) })}
                                </span>
                              )}
                              {queue && queue !== "Sent" && (
                                <span
                                  title={t("y_next.mail_queue_status", { status: queue })}
                                  className={`inline-flex items-center gap-1 px-1.5 rounded-full text-[10px] font-medium ${
                                    /error|fail|expired/i.test(queue)
                                      ? "bg-red-50 text-red-600"
                                      : "bg-amber-50 text-amber-700"
                                  }`}>
                                  {/error|fail|expired/i.test(queue)
                                    ? <><CircleAlert size={9} /> {t("y_next.mail_queue_failed")}</>
                                    : <><Clock size={9} /> {t("y_next.mail_queue_pending")}</>}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        {/* Rij-acties. Op een aanraakscherm bestaat "hover"
                            niet, dus daar staan ze permanent — anders is de
                            prullenbak op mobiel simpelweg onbereikbaar. Op
                            desktop verschijnen ze bij hover én bij
                            toetsenbordfocus. Ze werken op het hele gesprek; de
                            tooltip zegt om hoeveel berichten het gaat. */}
                        <div className={`absolute right-2 bottom-2 items-center gap-1 ${
                          isMobile ? "flex" : "hidden group-hover:flex group-focus-within:flex"
                        }`}>
                          {isTrashFolder && (
                            <button
                              onClick={(e) => { e.stopPropagation(); void handleRestore(rowNames); }}
                              title={many ? `${t("y_next.mail_restore")} · ${countLabel}` : t("y_next.mail_restore")}
                              className="p-1 rounded bg-white/90 text-slate-400 hover:text-emerald-700 cursor-pointer">
                              <RotateCcw size={12} />
                            </button>
                          )}
                          {afhandelenHier && !sentRow && (
                            <button
                              onClick={(e) => { e.stopPropagation(); void applyHandled(rowNames, !msg.handled); }}
                              title={`${msg.handled ? t("y_next.mail_reopen") : t("y_next.mail_mark_handled")}${many ? ` · ${countLabel}` : ""}`}
                              className={`p-1 rounded bg-white/90 cursor-pointer ${
                                msg.handled ? "text-emerald-600 hover:text-slate-500" : "text-slate-400 hover:text-emerald-700"
                              }`}>
                              {msg.handled ? <Undo2 size={12} /> : <CheckCheck size={12} />}
                            </button>
                          )}
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDeleteAction(rowNames); }}
                            title={`${isTrashFolder ? t("y_next.mail_delete_forever") : t("y_next.mail_move_to_trash")}${many ? ` · ${countLabel}` : ""}`}
                            className="p-1 rounded bg-white/90 text-slate-400 hover:text-red-600 cursor-pointer">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                      {/* De vorige berichten van dit gesprek: ingesprongen achter
                          een dun lijntje, chronologisch (oudste eerst). Wat jij
                          zelf verstuurde krijgt een pijltje en een label, zodat
                          je in één oogopslag ziet wie wat zei. */}
                      {expanded && members.length > 0 && (
                        <div className="border-b border-slate-100 bg-slate-50/60 pl-6">
                          <div className="border-l border-slate-200">
                            {members.map((m) => {
                              const memberSent = m.folder === MAIL_FOLDER_SENT;
                              const memberWho = memberSent
                                ? (m.recipients || m.sender)
                                : (m.senderName || m.sender);
                              const memberActive = selected?.name === m.name;
                              const memberChecked = checked.has(m.name);
                              return (
                                <div
                                  key={m.name}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => void openMessage(m)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void openMessage(m); }
                                  }}
                                  className={`flex cursor-pointer items-center gap-2 border-t border-slate-100 py-1.5 pl-3 pr-3 text-xs first:border-t-0 ${
                                    memberActive ? "bg-blue-100" : memberChecked ? "bg-blue-50" : "hover:bg-white"
                                  }`}>
                                  {memberSent
                                    ? <Reply size={11} className="flex-shrink-0 -scale-x-100 text-blue-500"
                                        aria-label={t("y_next.mail_thread_sent_label")} />
                                    : <Mail size={11} className="flex-shrink-0 text-slate-400" />}
                                  <span className={`truncate ${m.seen ? "text-slate-600" : "font-semibold text-slate-900"}`}>
                                    {memberSent ? t("y_next.mail_thread_sent_label") : memberWho}
                                  </span>
                                  {memberSent && (
                                    <span className="truncate text-[11px] text-slate-400">{memberWho}</span>
                                  )}
                                  {draftNames.has(m.name) && (
                                    <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-medium text-amber-800">
                                      <PenSquare size={9} /> {t("y_next.mail_draft_label")}
                                    </span>
                                  )}
                                  <div className="flex-1" />
                                  {/* Waar dit bericht staat. Een gesprek loopt door
                                      Postvak IN, Verzonden en Concepten heen; zonder
                                      dat etiket weet je van een regel niet waar hij
                                      vandaan komt. */}
                                  <span className="hidden flex-shrink-0 rounded bg-slate-200/70 px-1.5 text-[10px] text-slate-500 sm:inline">
                                    {folderLabel(m.folder)}
                                  </span>
                                  {m.hasAttachments && <Paperclip size={10} className="flex-shrink-0 text-slate-400" />}
                                  <span className="flex-shrink-0 text-[11px] text-slate-400">{formatDate(m.date)}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                });
              })()}
              {hasMore && !loading && (
                <button onClick={() => void loadList(activeFolder, search, { start: messages.length })}
                  className="w-full py-2.5 text-xs text-blue-600 hover:bg-blue-50 cursor-pointer">
                  {t("webmail.load_more")}
                </button>
              )}
              {loading && messages.length > 0 && (
                <div className="py-3 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 size={12} className="animate-spin" /> {t("common.loading")}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Leespaneel / opsteller */}
        {(!isMobile || mobilePane === "message") && (
          <div className="flex-1 min-w-0 min-h-0 overflow-hidden bg-white flex flex-col">
            {isMobile && (
              <button onClick={() => setMobilePane("list")}
                className="flex items-center gap-1 px-3 py-2 border-b border-slate-200 text-xs text-slate-500 cursor-pointer">
                <ChevronLeft size={14} /> {t("webmail.folders")}
              </button>
            )}

            {draft && !gesplitsteOpsteller ? (
              <ErpComposePane
                // Eén opsteller-instantie per concept: het openklappen van
                // Cc/Bcc en de stand van het citaat horen bij dít bericht en
                // mogen niet blijven staan als je naar een ander concept
                // springt.
                key={draft.draftKey}
                draft={draft}
                sending={sending}
                mailboxes={mailboxes}
                signature={signature}
                projecten={projects}
                huisstijl={huisstijl}
                onChange={setDraft}
                onRestoreSignature={laadOndertekening}
                onSend={() => void handleSend()}
                // Sluiten bewaart: alleen "concept verwijderen" gooit weg.
                onClose={closeDraft}
                onDiscard={() => discardDraft(draft.draftKey)}
              />
            ) : !selected ? (
              <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
                {t("webmail.select_message")}
              </div>
            ) : (
              <>
                {/* Antwoord bovenin, de mail waarop je antwoordt eronder —
                    zodat je tijdens het typen kunt blijven lezen. */}
                {draft && gesplitsteOpsteller && (
                  <>
                    <div className="flex flex-col flex-shrink-0 min-h-0"
                      style={{ height: opstelHoogte }}>
                      <ErpComposePane
                        key={draft.draftKey}
                        draft={draft}
                        sending={sending}
                        mailboxes={mailboxes}
                        signature={signature}
                        projecten={projects}
                        huisstijl={huisstijl}
                        embedded
                        onChange={setDraft}
                        onRestoreSignature={laadOndertekening}
                        onSend={() => void handleSend()}
                        onClose={closeDraft}
                        onDiscard={() => discardDraft(draft.draftKey)}
                      />
                    </div>
                    {/* De greep tussen je antwoord en het origineel. Met een
                        zichtbaar streepje erin: een kale balk van zes pixels
                        ziet niemand als iets waaraan je kunt trekken. */}
                    <div onMouseDown={startSplitSleep}
                      role="separator" aria-orientation="horizontal"
                      title={t("webmail.split_resize")}
                      className="group h-2.5 flex-shrink-0 cursor-row-resize bg-slate-100 hover:bg-blue-100 transition-colors flex items-center justify-center">
                      <span className="w-10 h-0.5 rounded-full bg-slate-300 group-hover:bg-blue-400 transition-colors" />
                    </div>
                  </>
                )}
                {/* Staat het antwoord erboven, dan is het origineel één geheel
                    dat zelf scrolt: kop, balken, tekst en bijlagen. Anders
                    duwden die samen de kolom uit het scherm en groeide de hele
                    pagina mee. Zonder antwoord doet deze laag niets. */}
                <div data-origineel-scroll={gesplitsteOpsteller ? "" : undefined}
                  className={gesplitsteOpsteller ? "flex flex-1 min-h-0 flex-col overflow-y-auto" : "contents"}>
                {/* Kop */}
                <div className="px-5 py-3 border-b border-slate-200 flex-shrink-0">
                  <div className="flex items-start gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${getAvatarColor(selected.senderName || selected.sender)}`}>
                      {getInitials(selected.senderName || selected.sender)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-base font-semibold text-slate-900 break-words flex items-start gap-1.5">
                        {/* De kop in- en uitklappen: ontvangers, kenmerk en
                            koppelingen zijn niet bij elke mail nodig. */}
                        <button type="button" onClick={wisselKop}
                          title={kopOpen ? t("y_next.mail_head_collapse") : t("y_next.mail_head_expand")}
                          aria-expanded={kopOpen}
                          className="mt-0.5 flex-shrink-0 cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                          {kopOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                        <span>{selected.subject || t("webmail.no_subject")}</span>
                        <span className="mt-1"><ReactieMerk naam={selected.name} size={14} /></span>
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 break-words">
                        {/* Klik op een adres en je schrijft die persoon een nieuwe mail. */}
                        <button type="button"
                          onClick={() => openComposeTo(adresMetNaam(selected.sender, selected.senderName))}
                          title={t("webmail.compose_to", { adres: selected.sender })}
                          className="cursor-pointer rounded text-left hover:text-blue-700 hover:underline">
                          <span className="font-medium text-slate-700">{selected.senderName || selected.sender}</span>
                          {selected.senderName ? ` <${selected.sender}>` : ""}
                        </button>
                        {` · ${formatFullDate(selected.date)}`}
                      </p>
                      {kopOpen && selected.recipients && (
                        <p className="text-[11px] text-slate-400 mt-0.5 break-words">
                          {t("webmail.to_prefix")}: <AdresKnoppen adressen={selected.recipients} onKies={openComposeTo} />
                          {selected.cc ? <> · Cc: <AdresKnoppen adressen={selected.cc} onKies={openComposeTo} /></> : null}
                        </p>
                      )}
                      {/* Het kenmerk van deze mail, om hem elders eenduidig aan te wijzen. */}
                      {kopOpen && <MailId naam={selected.name} />}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button onClick={() => wisselBelangrijk(selected.name, !selected.belangrijk)}
                        title={selected.belangrijk ? t("y_next.mail_unimportant") : t("y_next.mail_important")}
                        aria-pressed={!!selected.belangrijk}
                        className={`p-1.5 rounded cursor-pointer ${
                          selected.belangrijk
                            ? "text-amber-500 hover:bg-amber-50"
                            : "text-slate-400 hover:bg-slate-100 hover:text-amber-500"
                        }`}>
                        <AlertCircle size={14} />
                      </button>
                      <button onClick={() => applySeen(selected.name, !selected.seen)}
                        title={withKeys(selected.seen ? t("webmail.mark_unread") : t("webmail.mark_read"), MAIL_SHORTCUT_KEYS.toggleRead)}
                        className="p-1.5 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer">
                        {selected.seen ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button onClick={printMail} title={t("y_next.mail_print")}
                        className="p-1.5 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer">
                        <Printer size={14} />
                      </button>
                      <button onClick={() => popoutMessage(selected.name)} title={t("webmail.open_in_new_tab")}
                        className="p-1.5 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer">
                        <ExternalLink size={14} />
                      </button>
                      {afhandelenHier && selected.folder !== MAIL_FOLDER_SENT && (
                        <button onClick={() => void applyHandled([selected.name], !selected.handled)}
                          title={withKeys(selected.handled ? t("y_next.mail_reopen") : t("y_next.mail_mark_handled"), MAIL_SHORTCUT_KEYS.toggleHandled)}
                          className={`flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium cursor-pointer ${
                            selected.handled
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                          }`}>
                          {selected.handled ? <Undo2 size={14} /> : <CheckCheck size={14} />}
                          <span className="hidden lg:inline">
                            {selected.handled ? t("y_next.mail_reopen") : t("y_next.mail_handled")}
                          </span>
                        </button>
                      )}
                      {isTrashFolder && (
                        <button onClick={() => void handleRestore([selected.name])} title={t("y_next.mail_restore")}
                          className="p-1.5 rounded text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer">
                          <RotateCcw size={14} />
                        </button>
                      )}
                      <button onClick={() => handleDeleteAction([selected.name])}
                        title={isTrashFolder
                          ? withKeys(t("y_next.mail_delete_forever"), MAIL_SHORTCUT_KEYS.deleteForever)
                          : withKeys(t("y_next.mail_move_to_trash"), MAIL_SHORTCUT_KEYS.trash)}
                        className="p-1.5 rounded text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Alle connecties van deze mail. Niet alleen
                      `reference_*` (dat is enkelvoudig en toont dus alleen de
                      laatst gemaakte koppeling) maar de vereniging met de
                      `Communication Link`-child-tabel — zie mail-connections.ts. */}
                  <div className={`relative mt-2 flex-wrap items-center gap-2 ${kopOpen ? "flex" : "hidden"}`}>
                    <MailConnectionChips
                      connections={selectedConnections}
                      onOpen={(conn) => switchFolder(connectionFolderId({
                        category: conn.category, doctype: conn.doctype, docname: conn.name,
                      }))}
                    />
                    <button onClick={() => { setShowLinkPicker((v) => !v); setProjectSearch(""); }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 text-[11px] text-slate-500 hover:bg-slate-50 cursor-pointer">
                      <FolderKanban size={11} /> {t("webmail.link_to_project")}
                    </button>
                    {/* Projecten zijn het dagelijkse geval en houden hun eigen
                        knop; hiernaast staat de weg naar al het andere. */}
                    <button onClick={() => setKoppelDialoog(true)}
                      title={t("y_next.link_any_title")}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 text-[11px] text-slate-500 hover:bg-slate-50 cursor-pointer">
                      <Link2 size={11} /> {t("y_next.link_any_button")}
                    </button>
                    {/* Is er geen bedoeling herkend, dan is dit de actiebalk
                        van deze mail en hoort de relatie-actie hier. Staat er
                        wél een factuur- of leadbalk, dan zit hij dáár — nooit
                        op twee plekken tegelijk. */}
                    {!selectedIntent && relationSlot("slate", t("y_next.rel_add_button"))}
                    {/* Offerte maken kan óók zonder herkende bedoeling: een
                        klant die belt "stuur even een offerte" laat geen
                        aanvraagwoorden in zijn mail achter. Staat er wél een
                        bedoelingsbalk, dan zit de knop dáár — nooit dubbel. */}
                    {/* Inboeken als inkoopfactuur kan ook als de herkenning
                        hem niet zag, of als je "dit is het niet" koos en je
                        bedacht. Staat de factuurbalk er al, dan zit de knop
                        dáár; hangt de mail al aan een inkoopfactuur, dan is
                        er niets meer te boeken. */}
                    {selected && selectedIntent?.kind !== "purchase-invoice"
                      && selected.reference?.doctype !== "Purchase Invoice" && (
                      <button
                        onClick={startHandmatigeBoeking}
                        title={t("y_next.pinv_manual_title")}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-red-200 text-[11px] text-red-700 hover:bg-red-50 cursor-pointer">
                        <ReceiptText size={11} /> {t("y_next.pinv_manual")}
                      </button>
                    )}
                    {!selectedIntent && selected && (
                      <QuoteActionButton
                        decision={quoteAction}
                        onQuote={(party) => setQuoteFor({ msg: selected, party })}
                        onNeedParty={handleQuoteNeedsParty}
                      />
                    )}
                    {showLinkPicker && (
                      <div className="absolute top-full left-0 mt-1 w-80 bg-white rounded-lg shadow-lg border border-slate-200 z-50 flex flex-col max-h-72">
                        <div className="p-2 border-b border-slate-100">
                          <input type="search" autoFocus value={projectSearch}
                            onChange={(e) => setProjectSearch(e.target.value)}
                            placeholder={t("webmail.search_project")}
                            className="w-full px-2 py-1 text-xs border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-400" />
                        </div>
                        <div className="flex-1 overflow-y-auto py-1">
                          {projectMatches.length === 0 ? (
                            <p className="px-3 py-2 text-xs text-slate-400 italic">{t("webmail.no_results")}</p>
                          ) : projectMatches.map((p) => (
                            <button key={p.name} onClick={() => void linkToProject(p.name)}
                              className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer truncate">
                              {p.name}{p.project_name ? ` — ${p.project_name}` : ""}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inkoopfactuur-suggestie. Staat bóven de conversatie en de
                    body: het is een handeling, geen achtergrondinformatie. */}
                {selectedIntent?.kind === "purchase-invoice" && (() => {
                  const geboekt = geboekteFacturen.get(selected.name);
                  return geboekt ? (
                    <GeboekteFactuurBalk factuur={geboekt} className="px-5"
                      onTochInboeken={() => setBookingFor({ msg: selected, intent: selectedIntent })} />
                  ) : null;
                })()}
                {selectedIntent?.kind === "purchase-invoice" && !geboekteFacturen.has(selected.name) && (
                  <div className="flex flex-wrap items-center gap-2 border-b border-red-100 bg-red-50 px-5 py-2 flex-shrink-0">
                    <ReceiptText size={14} className="text-red-600 flex-shrink-0" />
                    <span className="text-xs font-medium text-red-900">{t("y_next.pinv_banner")}</span>
                    <span
                      title={selectedIntent.reasons
                        .map((r) => t(`y_next.pinv_reason_${r.replace(/[:-]/g, "_")}`, { defaultValue: r }))
                        .join(" · ")}
                      className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-800">
                      {t(`y_next.pinv_confidence_${selectedIntent.confidence}`)}
                    </span>
                    <div className="flex-1" />
                    <button
                      onClick={() => setBookingFor({ msg: selected, intent: selectedIntent })}
                      className="flex items-center gap-1.5 rounded bg-red-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-red-700 cursor-pointer">
                      <ReceiptText size={11} /> {t("y_next.pinv_book")}
                    </button>
                    {relationSlot("rood", t("y_next.rel_add_button"))}
                    <button
                      onClick={() => handleDismissIntent(selected.name, "purchase-invoice")}
                      className="rounded px-2 py-1 text-[11px] text-red-800 hover:bg-red-100 cursor-pointer">
                      {t("y_next.pinv_dismiss")}
                    </button>
                  </div>
                )}

                {/* Lead / offerteaanvraag — zelfde plek en vorm als de
                    factuurbalk, in een eigen kleur zodat je in één oogopslag
                    ziet dat dit het verkoopspoor is. */}
                {(selectedIntent?.kind === "lead" || selectedIntent?.kind === "quote-request") && (
                  <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-violet-100 bg-violet-50 px-5 py-2">
                    <UserPlus size={14} className="flex-shrink-0 text-violet-600" />
                    <span className="text-xs font-medium text-violet-900">
                      {t(selectedIntent.kind === "quote-request" ? "y_next.quote_banner" : "y_next.lead_banner")}
                    </span>
                    <span
                      title={selectedIntent.reasons
                        .map((r) => t(`y_next.intent_reason_${r.replace(/[:-]/g, "_")}`, { defaultValue: r }))
                        .join(" · ")}
                      className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-800">
                      {t(`y_next.lead_confidence_${selectedIntent.confidence}`)}
                    </span>
                    <div className="flex-1" />
                    {/* Bij een offerteaanvraag is "Offerte maken" de primaire
                        actie — dat is letterlijk waar de mail om vraagt — en
                        zakt de Opportunity naar een tekstknop. Bij een lead is
                        het andersom: eerst de relatie vastleggen. Twee gevulde
                        knoppen naast elkaar zou geen keuze aanbieden maar er
                        één verbergen. */}
                    {quoteAction.emphasis === "primary" && selected && (
                      <QuoteActionButton
                        decision={quoteAction}
                        onQuote={(party) => setQuoteFor({ msg: selected, party })}
                        onNeedParty={handleQuoteNeedsParty}
                      />
                    )}
                    <button
                      onClick={() => setLeadFor({ msg: selected, intent: selectedIntent })}
                      className={quoteAction.emphasis === "primary"
                        ? "inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-2 py-0.5 text-[11px] font-medium text-violet-700 hover:bg-violet-50"
                        : "flex cursor-pointer items-center gap-1.5 rounded bg-violet-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-violet-700"}>
                      <UserPlus size={11} />
                      {t(selectedIntent.kind === "quote-request" ? "y_next.lead_create_quote" : "y_next.lead_create_lead")}
                    </button>
                    {quoteAction.emphasis !== "primary" && selected && (
                      <QuoteActionButton
                        decision={quoteAction}
                        onQuote={(party) => setQuoteFor({ msg: selected, party })}
                        onNeedParty={handleQuoteNeedsParty}
                      />
                    )}
                    {/* Bundeling bij een onbekende afzender.
                        "Maak er een lead van" en "leg hem vast als relatie"
                        zijn twee antwoorden op dezelfde situatie. Ze als twee
                        even zware knoppen naast elkaar zetten dwingt de
                        gebruiker tot een keuze die hij op dat moment niet kan
                        maken — en de verkeerde keuze is duur: een Lead die
                        later een klant wordt, converteert ERPNext zélf naar
                        Customer + Contact, andersom moet je het handwerk
                        overdoen. Daarom blijft de Lead de primaire knop en
                        staat de smallere variant ernaast als secundaire
                        tekstknop: "Alleen als relatie vastleggen". Is de
                        afzender al bekend, dan vervalt de keuze en staat hier
                        alleen nog het chipje met het bestaande record. */}
                    {relationSlot("violet", t("y_next.rel_only_relation"))}
                    <button
                      onClick={() => handleDismissIntent(selected.name, selectedIntent.kind === "quote-request" ? "quote-request" : "lead")}
                      className="cursor-pointer rounded px-2 py-1 text-[11px] text-violet-800 hover:bg-violet-100">
                      {t("y_next.lead_dismiss")}
                    </button>
                  </div>
                )}

                {/* Projectsuggestie — bewust subtieler dan de twee balken
                    hierboven: dit stelt geen nieuw document voor, alleen een
                    koppeling die met één klik weer te veranderen is. */}
                {projectSuggestion && (
                  <div className="relative flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-emerald-100 bg-emerald-50/60 px-5 py-2">
                    <FolderKanban size={14} className="flex-shrink-0 text-emerald-600" />
                    <span className="text-xs text-emerald-900">
                      {t("y_next.proj_suggest_banner", {
                        project: projectHints.find((p) => p.name === projectSuggestion.project)?.projectName
                          ?? projectSuggestion.project,
                      })}
                    </span>
                    <span
                      title={projectSuggestion.reasons
                        .map((r) => t(`y_next.proj_suggest_reason_${r.replace(/[:-]/g, "_")}`, { defaultValue: r }))
                        .join(" · ")}
                      className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                      {t(`y_next.proj_suggest_confidence_${projectSuggestion.confidence}`)}
                    </span>
                    <div className="flex-1" />
                    <button
                      onClick={() => void linkToProject(projectSuggestion.project)}
                      className="flex cursor-pointer items-center gap-1.5 rounded bg-emerald-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-700">
                      <FolderKanban size={11} /> {t("y_next.proj_suggest_link")}
                    </button>
                    <button
                      onClick={() => { setProjectPickerOpen((v) => !v); setProjectSearch(""); }}
                      className="cursor-pointer rounded px-2 py-1 text-[11px] text-emerald-800 hover:bg-emerald-100">
                      {t("y_next.proj_suggest_other")}
                    </button>
                    <button
                      onClick={() => handleDismissIntent(selected.name, "project")}
                      className="cursor-pointer rounded px-2 py-1 text-[11px] text-emerald-800 hover:bg-emerald-100">
                      {t("y_next.proj_suggest_dismiss")}
                    </button>
                    {projectPickerOpen && (
                      <div className="absolute right-5 top-full z-50 mt-1 flex max-h-72 w-80 flex-col rounded-lg border border-slate-200 bg-white shadow-lg">
                        <div className="border-b border-slate-100 p-2">
                          <input type="search" autoFocus value={projectSearch}
                            onChange={(e) => setProjectSearch(e.target.value)}
                            placeholder={t("webmail.search_project")}
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400" />
                        </div>
                        <div className="flex-1 overflow-y-auto py-1">
                          {projectMatches.length === 0 ? (
                            <p className="px-3 py-2 text-xs italic text-slate-400">{t("webmail.no_results")}</p>
                          ) : projectMatches.map((p) => (
                            <button key={p.name}
                              onClick={() => { setProjectPickerOpen(false); void linkToProject(p.name); }}
                              className="w-full cursor-pointer truncate px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                              {p.name}{p.project_name ? ` — ${p.project_name}` : ""}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Uitkomst van een aangemaakte lead/offerteaanvraag. */}
                {createdNotice && (
                  <div className="flex flex-shrink-0 flex-wrap items-start gap-2 border-b border-emerald-100 bg-emerald-50 px-5 py-2 text-xs text-emerald-800">
                    <Check size={14} className="mt-0.5 flex-shrink-0 text-emerald-600" />
                    <div className="min-w-0 flex-1">
                      <span>
                        {t(createdNotice.doctype === "Opportunity" ? "y_next.lead_quote_created_ok" : "y_next.lead_created_ok")}{" "}
                      </span>
                      <a href={`${getErpNextLinkUrl()}/${createdNotice.doctype === "Lead" ? "lead" : "opportunity"}/${encodeURIComponent(createdNotice.result.name)}`}
                        target="_blank" rel="noopener noreferrer"
                        className="font-semibold underline hover:text-emerald-900">
                        {createdNotice.result.name}
                      </a>
                      {createdNotice.result.failedAttachments.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-amber-700">
                          {t("y_next.lead_attachments_failed", {
                            names: createdNotice.result.failedAttachments.join(", "),
                          })}
                        </p>
                      )}
                      {createdNotice.result.linkFailed && (
                        <p className="mt-0.5 text-[11px] text-amber-700">{t("y_next.lead_link_failed")}</p>
                      )}
                      {/* De vervolgstap waar de gebruiker om vroeg: een lead
                          is een geldige `quotation_to`, dus vanaf hier kan de
                          offerte meteen — zonder eerst een klant te maken. */}
                      {createdNotice.doctype === "Lead" && selected && (
                        <button
                          onClick={() => {
                            setQuoteFor({ msg: selected, party: { doctype: "Lead", name: createdNotice.result.name } });
                            setCreatedNotice(null);
                          }}
                          className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-2 py-0.5 text-[11px] font-medium text-violet-700 hover:bg-violet-50">
                          <FileText size={11} /> {t("y_next.quote_create_from_lead")}
                        </button>
                      )}
                    </div>
                    <button onClick={() => setCreatedNotice(null)} title={t("common.close")}
                      className="cursor-pointer rounded p-0.5 text-emerald-600 hover:bg-emerald-100">
                      <X size={12} />
                    </button>
                  </div>
                )}

                {/* Uitkomst van een aangemaakte concept-offerte. */}
                {quoteNotice && (
                  <div className="flex flex-shrink-0 flex-wrap items-start gap-2 border-b border-emerald-100 bg-emerald-50 px-5 py-2 text-xs text-emerald-800">
                    <Check size={14} className="mt-0.5 flex-shrink-0 text-emerald-600" />
                    <div className="min-w-0 flex-1">
                      <span>{t("y_next.quote_created_ok")} </span>
                      <a href={`${getErpNextLinkUrl()}/quotation/${encodeURIComponent(quoteNotice.name)}`}
                        target="_blank" rel="noopener noreferrer"
                        className="font-semibold underline hover:text-emerald-900">
                        {quoteNotice.name}
                      </a>
                      {quoteNotice.failedAttachments.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-amber-700">
                          {t("y_next.lead_attachments_failed", { names: quoteNotice.failedAttachments.join(", ") })}
                        </p>
                      )}
                      {quoteNotice.linkFailed && (
                        <p className="mt-0.5 text-[11px] text-amber-700">{t("y_next.lead_link_failed")}</p>
                      )}
                    </div>
                    <button onClick={() => setQuoteNotice(null)} title={t("common.close")}
                      className="cursor-pointer rounded p-0.5 text-emerald-600 hover:bg-emerald-100">
                      <X size={12} />
                    </button>
                  </div>
                )}

                {/* Uitkomst van de boeking. Blijft staan tot de gebruiker hem
                    wegklikt — een toast van vier seconden is te kort voor een
                    factuurnummer dat je wilt aanklikken. */}
                {bookedNotice && (
                  <div className="flex flex-wrap items-start gap-2 border-b border-emerald-100 bg-emerald-50 px-5 py-2 text-xs text-emerald-800 flex-shrink-0">
                    <Check size={14} className="mt-0.5 flex-shrink-0 text-emerald-600" />
                    <div className="min-w-0 flex-1">
                      <span>{t("y_next.pinv_booked_ok")} </span>
                      <a href={`${getErpNextLinkUrl()}/purchase-invoice/${encodeURIComponent(bookedNotice.name)}`}
                        target="_blank" rel="noopener noreferrer"
                        className="font-semibold underline hover:text-emerald-900">
                        {bookedNotice.name}
                      </a>
                      {bookedNotice.failedAttachments.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-amber-700">
                          {t("y_next.pinv_attachments_failed", {
                            names: bookedNotice.failedAttachments.join(", "),
                          })}
                        </p>
                      )}
                      {bookedNotice.linkFailed && (
                        <p className="mt-0.5 text-[11px] text-amber-700">{t("y_next.pinv_link_failed")}</p>
                      )}
                    </div>
                    <button onClick={() => setBookedNotice(null)} title={t("common.close")}
                      className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100 cursor-pointer">
                      <X size={12} />
                    </button>
                  </div>
                )}

                {/* Onafgemaakt antwoord op deze mail.
                    Bewust een knop en niet "het opstelvenster gaat vanzelf
                    open": je klikte op een mail om hem te lézen, en het
                    antwoordvenster zou die mail dan meteen weer wegduwen. De
                    balk maakt zichtbaar dat er nog iets ligt en laat de keuze
                    bij de gebruiker — één klik, en de tekst staat er weer. */}
                {/* Niet als het antwoord al boven de mail openstaat (de
                    gesplitste weergave): dan stond de balk "hervat je
                    concept" onder datzelfde concept. */}
                {selectedDraft && !gesplitsteOpsteller && (
                  <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-amber-100 bg-amber-50 px-5 py-2">
                    <PenSquare size={14} className="flex-shrink-0 text-amber-600" />
                    <span className="min-w-0 flex-1 truncate text-xs text-amber-900">
                      {t("y_next.mail_draft_banner")}
                      <span className="ml-1 text-amber-700/80">
                        {/* De body is opgemaakte HTML; in een balk van één regel
                            hoort de leesbare tekst, niet de tags. */}
                        {htmlToPlainText(selectedDraft.body).slice(0, 80) || selectedDraft.subject}
                      </span>
                    </span>
                    <button
                      onClick={() => resumeDraft(selectedDraft)}
                      className="flex cursor-pointer items-center gap-1.5 rounded bg-amber-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-amber-700">
                      <PenSquare size={11} /> {t("y_next.mail_draft_resume")}
                    </button>
                    <button
                      onClick={() => discardDraft(selectedDraft.key)}
                      className="cursor-pointer rounded px-2 py-1 text-[11px] text-amber-800 hover:bg-amber-100">
                      {t("y_next.mail_draft_discard")}
                    </button>
                  </div>
                )}

                {/* Uitnodiging: de vraag "kom ik?" hoort bovenaan het bericht,
                    waar elk mailprogramma hem ook zet. De kolom ernaast laat
                    zien of je dan kúnt. */}
                <UitnodigingBalk uitnodiging={uitnodiging} />

                {/* Conversatie — de in_reply_to-graaf van de server, verenigd
                    met de gespreksgroepering uit de lijst (zie conversationRows). */}
                {conversationRows.length > 1 && (
                  <div className="px-5 py-2 border-b border-slate-100 bg-slate-50 flex-shrink-0">
                    <div className="mb-1 flex items-center gap-2">
                      <button type="button" onClick={wisselGesprek}
                        aria-expanded={gesprekOpen}
                        title={gesprekOpen ? t("y_next.mail_thread_collapse") : t("y_next.mail_thread_expand")}
                        className="flex cursor-pointer items-center gap-1 rounded text-[10px] uppercase tracking-wide text-slate-400 hover:text-slate-600">
                        {gesprekOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        {t("webmail.thread_all_messages", { count: conversationRows.length })}
                      </button>
                      <div className="flex-1" />
                      <button type="button" onClick={() => setGesprekStapel((v) => !v)}
                        aria-pressed={gesprekStapel}
                        className={`cursor-pointer rounded px-2 py-0.5 text-[11px] transition-colors ${
                          gesprekStapel
                            ? "bg-violet-100 font-medium text-violet-700"
                            : "text-slate-500 hover:bg-slate-100"
                        }`}>
                        {t("webmail.thread_stacked")}
                      </button>
                    </div>
                    <div className={`flex flex-wrap gap-1.5 ${gesprekStapel || !gesprekOpen ? "hidden" : ""}`}>
                      {/* Een concept hoort ook hier tussen: het is een bericht
                          in dit gesprek dat alleen nog niet verstuurd is. */}
                      {gesprekServerConcepten.map((c) => (
                        <button key={`erp:${c.name}`} type="button"
                          onClick={() => openServerConcept(c)}
                          className="cursor-pointer rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800 hover:border-amber-400">
                          {t("y_next.mail_draft_badge")} · {c.aan || c.onderwerp}
                        </button>
                      ))}
                      {gesprekConcepten.map((c) => (
                        <button key={c.key} type="button"
                          onClick={() => { const d = drafts[c.key]; if (d) resumeDraft(d); }}
                          className="cursor-pointer rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800 hover:border-amber-400">
                          {t("y_next.mail_draft_badge")} · {c.to || c.subject}
                        </button>
                      ))}
                      {conversationRows.map((m) => {
                        const current = m.name === selected.name;
                        return (
                          <button key={m.name} disabled={current} onClick={() => void openMessage(m)}
                            className={`px-2 py-1 rounded text-[11px] border ${
                              current
                                ? "border-violet-400 bg-violet-50 text-violet-700 cursor-default"
                                : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700 cursor-pointer"
                            }`}>
                            {formatDate(m.date)} · {m.senderName || m.sender}
                            {current ? ` · ${t("webmail.thread_current_label")}` : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Body — met, bij een uitnodiging, je eigen agenda ernaast.
                    De vraag bij een uitnodiging is bijna altijd "kan ik dan?";
                    daarvoor hoef je de mail nu niet meer te verlaten. Het
                    paneel toont zichzelf alleen als er een .ics bij zit. */}
                <div className={`flex overflow-hidden ${gesplitsteOpsteller ? "h-[70vh] flex-shrink-0" : "flex-1 min-h-0"}`}>
                  <div className="flex flex-1 min-w-0 flex-col">
                    {bodyLoading ? (
                      <div className="p-8 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                        <Loader2 size={16} className="animate-spin" /> {t("webmail.loading_message")}
                      </div>
                    ) : gesprekStapel && conversationRows.length > 1 ? (
                      <GesprekStapel
                        berichten={conversationRows}
                        geopend={selected.name}
                        folderLabel={folderLabel}
                        formatDate={formatDate}
                        onKiesBericht={(naam) => {
                          const m = conversationRows.find((x) => x.name === naam);
                          if (m) void openMessage(m);
                        }}
                        concepten={gesprekConcepten}
                        onOpenConcept={(key) => {
                          const stored = drafts[key];
                          if (stored) resumeDraft(stored);
                        }}
                      />
                    ) : (
                      <iframe ref={bodyFrameRef} title="mail-body" srcDoc={bodySrcDoc}
                        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                        className="w-full h-full border-0" />
                    )}
                  </div>
                  {/* Eén kolom naast de mail, twee mogelijke bewoners. Een
                      bijlage die je zelf openklikt gaat vóór het
                      uitnodigingspaneel: dat laatste verschijnt vanzelf, de
                      bijlage vroeg je om. */}
                  {voorbeeld ? (
                    <aside style={{ width: voorbeeldBreedte }}
                      className="relative hidden min-w-[320px] flex-shrink-0 flex-col border-l border-slate-200 bg-slate-100 lg:flex">
                      {/* Aan de linkerrand slepen om het paneel breder of
                          smaller te maken; dubbelklikken zet hem terug. */}
                      <KolomGreep kant="links" label={t("webmail.column_resize")}
                        onStart={startVoorbeeldSleep} onReset={herstelVoorbeeld} />
                      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
                        {voorbeeld.soort === "ifc"
                          ? <Box size={13} className="flex-shrink-0 text-slate-400" />
                          : voorbeeld.soort === "office"
                            ? <FileSpreadsheet size={13} className="flex-shrink-0 text-slate-400" />
                            : voorbeeld.soort === "cad"
                              ? <PenLine size={13} className="flex-shrink-0 text-slate-400" />
                              : voorbeeld.soort === "afbeelding"
                                ? <ImageIcon size={13} className="flex-shrink-0 text-slate-400" />
                                : <FileText size={13} className="flex-shrink-0 text-slate-400" />}
                        <span className="truncate text-xs text-slate-600">{voorbeeld.naam}</span>
                        <div className="flex-1" />
                        {/* Schermvullend in een eigen tabblad: de kolom naast
                            de mail is te smal om een model of tekening echt te
                            bekijken. */}
                        <button type="button"
                          onClick={() => {
                            const vraag = new URLSearchParams({
                              soort: voorbeeld.soort, url: voorbeeld.url, naam: voorbeeld.naam,
                            });
                            window.open(
                              `${window.location.pathname}${window.location.search}#/voorbeeld?${vraag.toString()}`,
                              "_blank", "noopener",
                            );
                          }}
                          title={t("y_next.preview_fullscreen")}
                          className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                          <Maximize2 size={13} />
                        </button>
                        <a href={voorbeeld.url} target="_blank" rel="noopener noreferrer"
                          title={t("y_next.pinv_open_attachment")}
                          className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                          <ExternalLink size={13} />
                        </a>
                        <button onClick={() => setVoorbeeld(null)} title={t("common.close")}
                          className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                          <X size={13} />
                        </button>
                      </div>
                      {voorbeeld.soort === "ifc" ? (
                        <Suspense fallback={<div className="flex-1" />}>
                          <IfcVoorbeeld url={voorbeeld.url} naam={voorbeeld.naam} />
                        </Suspense>
                      ) : voorbeeld.soort === "office" ? (
                        <Suspense fallback={<div className="flex-1" />}>
                          <OfficeVoorbeeld url={voorbeeld.url} naam={voorbeeld.naam} />
                        </Suspense>
                      ) : voorbeeld.soort === "cad" ? (
                        <Suspense fallback={<div className="flex-1" />}>
                          <CadVoorbeeld url={voorbeeld.url} naam={voorbeeld.naam} />
                        </Suspense>
                      ) : voorbeeld.soort === "afbeelding" ? (() => {
                        // Bladeren gaat over de afbeeldingen die als bijlage in
                        // beeld staan; de logo's uit een handtekening doen
                        // alleen mee als je er zelf een van opende. Die keuze
                        // ligt vast bij het openen, zodat de teller onderweg
                        // niet verspringt.
                        const alle = body?.attachments ?? [];
                        const lijst = voorbeeld.metOpmaak ? alle : echteBijlagen(alle, body?.html ?? "");
                        const buren = buurAfbeeldingen(lijst, voorbeeld.url);
                        const toon = (a: { file_url: string; file_name: string }) =>
                          setVoorbeeld({ url: a.file_url, naam: a.file_name, soort: "afbeelding", metOpmaak: voorbeeld.metOpmaak });
                        const { vorige, volgende } = buren;
                        return (
                          <AfbeeldingVoorbeeld url={voorbeeld.url} naam={voorbeeld.naam}
                            positie={buren.positie} totaal={buren.totaal}
                            onVorige={vorige ? () => toon(vorige) : undefined}
                            onVolgende={volgende ? () => toon(volgende) : undefined} />
                        );
                      })() : (
                        <iframe src={`${voorbeeld.url}#view=FitH`} title={voorbeeld.naam}
                          className="flex-1 w-full border-0" />
                      )}
                    </aside>
                  ) : body && !bodyLoading && (
                    <UitnodigingAgenda uitnodiging={uitnodiging} className="hidden lg:block" />
                  )}
                </div>

                {/* Bijlagen */}
                {body && body.attachments.length > 0 && (
                  <ErpAttachmentList attachments={body.attachments} onError={setToast}
                    subject={selected?.subject}
                    project={selectedConnections.find((c) => c.category === "project")?.name}
                    berichtHtml={body.html}
                    voorbeeldVan={voorbeeld?.url}
                    onVoorbeeld={(att) => {
                      const soort = voorbeeldSoort(att.file_name) ?? "pdf";
                      // De kolom naast de mail bestaat pas vanaf een breed
                      // scherm (`lg`, bij Tailwind 64rem). Op een telefoon gaat
                      // een foto daarom over het hele scherm.
                      if (soort === "afbeelding" && !window.matchMedia("(min-width: 64rem)").matches) {
                        setLichtbak({ url: getFileUrl(att.file_url), naam: att.file_name });
                        return;
                      }
                      // Opende je een plaatje uit de mailtekst (een logo uit
                      // de handtekening), dan blader je langs alle plaatjes.
                      const metOpmaak = soort === "afbeelding"
                        && !echteBijlagen(body.attachments, body.html).some((a) => a.file_url === att.file_url);
                      setVoorbeeld((huidig) =>
                        huidig?.url === att.file_url
                          ? null
                          : { url: att.file_url, naam: att.file_name, soort, metOpmaak });
                    }} />
                )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {toonAfwezigheid && (
        <AfwezigheidInstelling onSluit={() => setToonAfwezigheid(false)} onOpgeslagen={setAfwezigheid} />
      )}

      {lichtbak && (
        <ImageLightbox imageUrl={lichtbak.url} filename={lichtbak.naam} onClose={() => setLichtbak(null)} />
      )}

      {koppelDialoog && selected && (
        <LinkAnythingDialog
          subject={selected.subject}
          onPick={(doctype, docname) => void koppelAanDocument(doctype, docname)}
          onClose={() => setKoppelDialoog(false)}
        />
      )}

      {bookingFor && (
        <BookPurchaseInvoiceDialog
          message={{
            name: bookingFor.msg.name,
            subject: bookingFor.msg.subject,
            sender: bookingFor.msg.sender,
            ...(bookingFor.msg.senderName ? { senderName: bookingFor.msg.senderName } : {}),
            date: bookingFor.msg.date,
            // Een Communication kan maar aan één document hangen; boeken
            // vervangt de projectkoppeling. Het project gaat daarom mee naar
            // het `project`-veld van de factuur in plaats van te verdwijnen.
            ...(bookingFor.msg.reference?.doctype === "Project"
              ? { project: bookingFor.msg.reference.name }
              : {}),
          }}
          guess={bookingFor.intent.invoice!}
          suppliers={intentCtx.suppliers as SupplierHint[]}
          onClose={() => setBookingFor(null)}
          onBooked={(result) => handleInvoiceBooked(bookingFor.msg.name, result)}
        />
      )}

      {leadFor && (leadFor.intent.kind === "lead" || leadFor.intent.kind === "quote-request") && (
        <CreateLeadDialog
          message={{
            name: leadFor.msg.name,
            subject: leadFor.msg.subject,
            sender: leadFor.msg.sender,
            date: leadFor.msg.date,
          }}
          intent={leadFor.intent}
          customers={intentCtx.customers}
          onClose={() => setLeadFor(null)}
          onCreated={(doctype, result) => handleLeadCreated(leadFor.msg.name, doctype, result)}
        />
      )}

      {quoteFor && (
        <CreateQuotationDialog
          message={{
            name: quoteFor.msg.name,
            subject: quoteFor.msg.subject,
            sender: quoteFor.msg.sender,
            date: quoteFor.msg.date,
            ...(body && selected?.name === quoteFor.msg.name && body.html
              ? { bodyText: plainTextFromHtml(body.html) }
              : {}),
          }}
          party={quoteFor.party}
          customers={intentCtx.customers}
          onClose={() => setQuoteFor(null)}
          onCreated={(result) => handleQuoteCreated(quoteFor.msg.name, result)}
        />
      )}

      {/* De dialoog sluit zichzelf niet na succes — hij toont eerst waar het
          terechtkwam. De chip in de balk staat op dat moment al goed. */}
      {relationFor && (
        <AddRelationDialog
          sender={{
            email: relationFor.sender,
            ...(relationFor.senderName ? { displayName: relationFor.senderName } : {}),
            ...(body && selected?.name === relationFor.name ? { bodyText: body.html } : {}),
          }}
          onClose={() => setRelationFor(null)}
          onCreated={(result) => handleRelationCreated(relationFor.sender, result)}
          standaardSoort={selectedIntent?.kind === "purchase-invoice" ? "leverancier" : "klant"}
        />
      )}

      {/* Contextmenu op een eigen map */}
      {folderMenu && selectedMenuFolder && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setFolderMenu(null)} onContextMenu={(e) => { e.preventDefault(); setFolderMenu(null); }} />
          <div className="fixed z-50 bg-white rounded-lg shadow-lg border border-slate-200 py-1 min-w-[160px]"
            style={{ left: folderMenu.x, top: folderMenu.y }}>
            <button onClick={() => void removeCustomFolder(selectedMenuFolder)}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 cursor-pointer">
              <Trash2 size={12} /> {t("webmail.delete_folder")}
            </button>
          </div>
        </>
      )}

      {/* Contextmenu op de Prullenbak */}
      {prullenbakMenu && (
        <PrullenbakMenu
          x={prullenbakMenu.x}
          y={prullenbakMenu.y}
          stand={prullenbakMenu.stand}
          onLeegmaken={() => void handleLeegPrullenbak()}
          onAllesGelezen={() => void handlePrullenbakGelezen()}
          onHerstellen={() => setHerstelVoor(mailboxRef.current)}
          onSluit={() => setPrullenbakMenu(null)}
        />
      )}

      {herstelVoor !== null && (
        <PrullenbakHerstel
          mailbox={herstelVoor}
          onTerugzetten={(names) => handleRestore(names)}
          onSluit={() => setHerstelVoor(null)}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60]">
          <div className={`flex items-center gap-2.5 px-5 py-3 rounded-xl shadow-lg ${TOAST_ERROR_RE.test(toast) ? "bg-red-700 text-white" : "bg-slate-800 text-white"}`}>
            {TOAST_LOADING_RE.test(toast) ? <Loader2 size={16} className="text-blue-300 animate-spin" />
              : TOAST_ERROR_RE.test(toast) ? <X size={16} className="text-red-300" />
              : <Check size={16} className="text-green-400" />}
            <span className="text-sm font-medium">{toast}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Opsteller voor de Communication-variant.
 *
 * Bewust een eigen, kleine component in plaats van `ComposeWindow`: die laatste
 * hangt aan de Express-server (NextCloud-bestandenkiezer, handtekening-endpoint,
 * base64-`SendPayload`) en zou hier zichtbare knoppen opleveren die niets doen.
 *
 * ── Het toetsenbord blijft binnen het venster ────────────────────────────
 *
 * Het venster staat in het leespaneel, mét de berichtenlijst en de zijbalk
 * ernaast. Tab liep daardoor het venster uit: vanuit het laatste veld stond je
 * opeens op een mailrij erachter. Daarom een focus-val — Tab op het laatste
 * element gaat terug naar het eerste, Shift+Tab op het eerste naar het laatste
 * (beslisregel in `lib/focus-trap.ts`).
 *
 * **Escape is de ontsnappingsroute** en dat is geen detail: een focus-val
 * zonder uitweg sluit iemand die alleen het toetsenbord gebruikt op. Escape
 * sluit dit venster; het concept blijft daarbij bewaard (alleen "concept
 * verwijderen" gooit weg). Haal die tak nooit weg zonder een andere uitweg
 * terug te zetten.
 *
 * Twee handelingen gaan vóór de val, en allebei melden ze dat met
 * `preventDefault()` — waarop `focusTrapAction` zich terugtrekt:
 *
 * - **Tab in het tekstvak** springt in; binnen een lijst zet dat het item een
 *   niveau dieper. Shift+Tab springt weer uit — maar alléén als er iets uit te
 *   springen valt, anders zou het tekstvak doodlopend zijn en zouden de
 *   knoppen onderin met het toetsenbord onbereikbaar worden. Zie
 *   `tabCommand` in `lib/rich-text-commands.ts` voor die afweging.
 * - **Tab in Aan/Cc/Bcc met een open suggestielijst** kiest die suggestie.
 *   Zie `RecipientField`. Pas als de lijst dicht is, doet Tab het gewone
 *   veld-naar-veld-werk binnen de val.
 */
/** Eén opmaak voor Aan/Cc/Bcc — ze horen er identiek uit te zien. */
// Het adresveld is een rij blokjes met een invoerveld erachter; de rand hoort
// daarom bij het geheel en licht op zodra ergens daarbinnen de focus staat.
const RECIPIENT_INPUT_CLASS =
  "w-full min-h-[26px] px-2 py-0.5 text-xs border-0 border-b border-slate-200 focus-within:border-blue-400";

/**
 * Een geplakte afbeelding als publiek bestand wegzetten. Publiek omdat de
 * ontvanger hem anders niet kan openen - zo staan de logo's in de
 * handtekeningen er ook in - en daarom met een naam die niet te raden is.
 */
async function plakAfbeelding(bestand: File): Promise<string> {
  // globalThis: in dit bestand is `File` het icoon uit lucide-react.
  const hernoemd = new globalThis.File([bestand], plakBestandsnaam(bestand.type), { type: bestand.type });
  const info = await uploadFile(hernoemd, "", "", false);
  if (!info?.file_url) throw new Error("geen bestandsadres teruggekregen");
  return info.file_url;
}

/** Browservoorkeur: projectnummer + naam meteen als onderwerp bij het kiezen van een project. */
const PROJECT_ALS_ONDERWERP_KEY = "ynext_project_als_onderwerp";

function ErpComposePane({ draft, sending, signature, mailboxes, projecten, onChange, onSend, onClose, onDiscard, embedded, huisstijl }: {
  draft: ErpDraft;
  sending: boolean;
  /** Postbussen waaruit verstuurd kan worden; bij één valt de keuze weg. */
  mailboxes: ErpMailbox[];
  /** Volledige handtekening-HTML; "" = de gebruiker heeft er geen. */
  signature: string;
  onChange: (next: ErpDraft) => void;
  onRestoreSignature: () => void;
  onSend: () => void;
  /** Wegklikken — de tekst blijft als concept bewaard. */
  onClose: () => void;
  /** Weggooien — de enige manier waarop een concept verdwijnt zonder verzenden. */
  onDiscard: () => void;
  /**
   * Staat de opsteller in de gesplitste weergave, met de oorspronkelijke mail
   * eronder? Dan is hij geen dialoog meer maar een deel van het scherm: geen
   * `aria-modal` (de mail eronder is juist bedoeld om te lezen) en geen
   * focus-val (anders kom je er met Tab niet uit).
   */
  embedded?: boolean;
  /** Projecten om de mail aan te hangen; leeg = geen kiezer tonen. */
  projecten?: { name: string; project_name?: string }[];
  /** Huisstijl als inline CSS; het tekstvak schrijft erin. */
  huisstijl?: string;
}) {
  const { t } = useTranslation();
  const paneRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  /* ─── Project kiezen ─── */
  const [projectOpen, setProjectOpen] = useState(false);
  const [projectZoek, setProjectZoek] = useState("");
  const gekozenProject = draft.reference?.doctype === "Project" ? draft.reference.name : "";
  const projectTreffers = useMemo(() => {
    const q = projectZoek.trim().toLowerCase();
    const alles = projecten ?? [];
    const gefilterd = q
      ? alles.filter((p) => p.name.toLowerCase().includes(q)
          || String(p.project_name || "").toLowerCase().includes(q))
      : alles;
    return gefilterd.slice(0, 40);
  }, [projecten, projectZoek]);

  /**
   * Projectnummer + naam meteen als onderwerp bij het kiezen van een project.
   * Een voorkeur per gebruiker, dus onthouden in de browser.
   */
  const [projectAlsOnderwerp, setProjectAlsOnderwerp] = useState(() => {
    try { return localStorage.getItem(PROJECT_ALS_ONDERWERP_KEY) === "1"; } catch { return false; }
  });
  function wisselProjectAlsOnderwerp(aan: boolean) {
    setProjectAlsOnderwerp(aan);
    try { localStorage.setItem(PROJECT_ALS_ONDERWERP_KEY, aan ? "1" : "0"); } catch { /* alleen gemak */ }
  }
  const projectOnderwerp = (naam: string) =>
    projectLabel(projecten?.find((p) => p.name === naam) ?? { name: naam });

  // Het concept zoals het nú is, voor wat pas na een servervraag terugkomt.
  const draftRef = useRef(draft);
  useEffect(() => { draftRef.current = draft; }, [draft]);

  function kiesProject(naam: string) {
    setProjectOpen(false);
    setProjectZoek("");
    // Leegmaken haalt de koppeling weg; `sendMail` stuurt dan geen verwijzing
    // mee en de mail komt los in ERPNext binnen, zoals voorheen.
    const volgende: ErpDraft = naam
      ? {
          ...draft,
          reference: { doctype: "Project", name: naam },
          ...(projectAlsOnderwerp ? { subject: projectOnderwerp(naam) } : {}),
        }
      : { ...draft, reference: undefined };
    draftRef.current = volgende;
    onChange(volgende);
    if (!naam) return;
    // De opdrachtgever meteen in "Aan". Alleen als dat veld nog leeg is: bij
    // een antwoord of een al ingevulde ontvanger blijft staan wat er staat.
    void opdrachtgeverAdres(naam).then((adres) => {
      const nu = draftRef.current;
      if (!adres || nu.to.trim() || nu.reference?.name !== naam) return;
      const bijgewerkt = { ...nu, to: adres };
      draftRef.current = bijgewerkt;
      onChange(bijgewerkt);
    });
  }
  // Cc/Bcc staan standaard dicht, maar een concept dat er al inhoud in heeft
  // (allen beantwoorden) mag ze niet verbergen.
  const [showCcBcc, setShowCcBcc] = useState(Boolean(draft.cc || draft.bcc));
  /**
   * Staat het geciteerde origineel open?
   *
   * De regel (zie `lib/mail-quote`): korter dan zestien regels → gewoon open,
   * want dát is de context die je bij het antwoorden meteen wilt zien. Langer
   * → afgeknot achter de uitklapper, anders duwt een draad van veertig regels
   * het typvak uit beeld. Eén keer beslist, bij het openen van dít concept —
   * daarna is het de knop die bepaalt (de opsteller wordt per concept opnieuw
   * gemonteerd, zie de `key` op `ErpComposePane`).
   */
  /*
   * In welke vorm je dit bericht schrijft.
   *
   * "opmaak" is het gewone tekstvak. In "markdown" en "html" typ je de bron in
   * een kaal vak; wat je typt wordt bij elke aanslag omgezet naar de HTML van
   * het bericht, zodat versturen, het bewaren van het concept en de
   * handtekening ongewijzigd blijven werken — die kijken allemaal naar
   * `draft.body`.
   *
   * Het citaat blijft er buiten. Dat is de HTML van de oorspronkelijke mail;
   * die door een Markdown-omzetting halen zou hem verminken. Hij wordt
   * afgesplitst, apart gehouden en er bij elke wijziging weer achter gezet.
   */
  const [modus, setModus] = useState<"opmaak" | "markdown" | "html">("opmaak");
  const [bron, setBron] = useState("");

  const wisselModus = (naar: "opmaak" | "markdown" | "html") => {
    if (naar === modus) return;
    const { typed } = splitQuoteFromBody(draft.body);
    if (naar === "markdown") setBron(htmlNaarMarkdown(typed));
    else if (naar === "html") setBron(typed.trim());
    setModus(naar);
  };

  const zetBron = (tekst: string) => {
    setBron(tekst);
    const { quote } = splitQuoteFromBody(draft.body);
    const html = modus === "markdown" ? markdownNaarHtml(tekst) : tekst;
    set("body", quote ? `${html}${buildComposeBodyWithQuote(quote)}` : html);
  };

  const [showQuote, setShowQuote] = useState(() => !shouldCollapseQuote(draft.body));
  /** Alleen tonen wat er is: geen uitklapper bij een nieuw bericht. */
  const quoteInBody = hasQuote(draft.body);
  // De frequentie-ranking van de adressuggesties hangt aan de instance; één
  // keer uitlezen volstaat, hij wisselt niet terwijl je een mail opstelt.
  const instanceId = useMemo(() => getActiveInstanceId(), []);
  const set = <K extends keyof ErpDraft>(key: K, value: ErpDraft[K]) => onChange({ ...draft, [key]: value });
  /*
   * De ondertekening één keer als gewone tekst in het vak: onder je tekst, boven
   * het citaat. Daarna is het jouw tekst — aanpassen of weghalen kan gewoon, en
   * er komt geen tweede bij. Stond hij er in een bewaard concept al in, dan
   * blijft dat zoals het is.
   */
  useEffect(() => {
    if (draft.signatureInBody || !draft.includeSignature || !(signature || "").trim()) return;
    onChange({ ...draft, body: voegOndertekeningIn(draft.body, signature), signatureInBody: true });
    // Alleen bij een ander concept of een later geladen ondertekening: `draft`
    // en `onChange` zelf veranderen bij elke toetsaanslag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, draft.draftKey, draft.signatureInBody]);

  /**
   * Waar de cursor staat zodra het venster opengaat: in het tekstvak als er
   * al een geadresseerde is, anders in het adresveld.
   *
   * Niet op de soort bericht, zoals het eerst deed. Bij beantwoorden klopte
   * dat — het adres staat er al in — maar bij dóórsturen is het Aan-veld leeg,
   * en dan begon je te typen in de tekst terwijl het eerste wat je moet doen
   * de ontvanger kiezen is. Hetzelfde geldt voor een hervat concept dat nog
   * geen geadresseerde had.
   *
   * Eén keer, bij het monteren: dit hoort de cursor niet te verspringen
   * zodra je het adresveld leegmaakt.
   */
  // Echt één keer: als gewone berekening werd dit bij je eerste letter in "Aan"
  // waar, en pakte het tekstvak daarop de focus — je typte het adres in de mail.
  // Elk concept krijgt een eigen opsteller (`key={draft.draftKey}`), dus per
  // bericht klopt het nog steeds.
  const [startInBody] = useState(() => draft.to.trim() !== "");
  /** Tab in het Aan-veld: verhogen zet de cursor in de tekst van de mail. */
  const [bodyFocus, setBodyFocus] = useState(0);
  const bronRef = useRef<HTMLTextAreaElement>(null);
  const naarTekst = () => {
    if (modus === "opmaak") setBodyFocus((n) => n + 1);
    else bronRef.current?.focus();
  };

  /**
   * De focus-val. Escape eerst (de uitweg), daarna de omloop.
   *
   * De val stuurt alleen de *randen* bij; alles daartussen doet de browser
   * zelf, in DOM-volgorde. `focusTrapAction` laat een Tab die een kind al
   * heeft afgehandeld (inspringen in de tekst, suggestie kiezen) met rust.
   */
  const handlePaneKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && !e.defaultPrevented) {
      // Sluiten bewaart het concept — daarom mag Escape dit gewoon doen.
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    // Alleen Tab kan de val in werking zetten; de rest van de beslissing ligt
    // bij `focusTrapAction`. Deze ene vergelijking staat hier zodat er niet bij
    // élke getikte letter door de DOM gelopen wordt.
    if (e.key !== "Tab") return;
    // Ingebed is er niets om in vast te houden: de mail eronder hoort bij
    // hetzelfde scherm en moet met Tab bereikbaar blijven.
    if (embedded) return;
    const root = paneRef.current;
    if (!root) return;
    const items = focusableWithin(root);
    const action = focusTrapAction(e, {
      index: items.indexOf(document.activeElement as HTMLElement),
      count: items.length,
    });
    if (!action) return;
    e.preventDefault();
    (action === "first" ? items[0] : items[items.length - 1]).focus();
  };

  /**
   * Bestanden vanuit Verkenner of de Finder toevoegen als bijlage.
   *
   * Zonder deze afhandeling doet de browser wat hij standaard doet met een
   * losgelaten bestand: hij navigeert ernaartoe en opent het. Je opstelvenster
   * is dan weg en je bestand staat in een nieuw tabblad. `preventDefault` op
   * zowel `dragover` als `drop` is daarvoor allebei nodig — alleen op `drop`
   * is niet genoeg.
   *
   * Alleen echte bestanden tellen. Binnen de app worden ook mails gesleept
   * (naar een map of een projectkoppeling); die dragen geen `files` en mogen
   * hier niets doen.
   */
  const [sleepActief, setSleepActief] = useState(false);

  function heeftBestanden(e: ReactDragEvent): boolean {
    return Array.from(e.dataTransfer.types || []).includes("Files");
  }

  function bestandenSlepen(e: ReactDragEvent) {
    if (!heeftBestanden(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setSleepActief(true);
  }

  function sleepVerlaat(e: ReactDragEvent) {
    // Alleen loslaten wanneer de cursor het venster écht verlaat, niet bij elk
    // kind waar hij overheen glijdt.
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setSleepActief(false);
  }

  function bestandenLoslaten(e: ReactDragEvent) {
    if (!heeftBestanden(e)) return;
    e.preventDefault();
    setSleepActief(false);
    const gekozen = Array.from(e.dataTransfer.files);
    if (gekozen.length > 0) onChange({ ...draft, files: [...draft.files, ...gekozen] });
  }

  return (
    <div ref={paneRef} onKeyDown={handlePaneKeyDown}
      role={embedded ? "region" : "dialog"}
      {...(embedded ? {} : { "aria-modal": true as const })}
      aria-labelledby={titleId}
      onDragOver={bestandenSlepen}
      onDragLeave={sleepVerlaat}
      onDrop={bestandenLoslaten}
      className="relative flex flex-col flex-1 min-h-0">
      {sleepActief && (
        <div className="absolute inset-2 z-30 pointer-events-none rounded-lg border-2 border-dashed border-blue-400 bg-blue-50/80 flex items-center justify-center">
          <span className="flex items-center gap-2 text-sm font-medium text-blue-700">
            <Paperclip size={16} /> {t("y_next.mail_drop_here")}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 bg-slate-50 flex-shrink-0">
        <span id={titleId} className="text-sm font-semibold text-slate-700">
          {draft.mode === "forward" ? t("webmail.forward")
            : draft.mode === "replyAll" ? t("webmail.reply_all")
            : draft.mode === "new" ? t("webmail.new_message")
            : t("webmail.reply")}
        </span>
        <div className="flex items-center gap-1">
          {/* "Bewaard op dit apparaat" staat er letterlijk: het concept reist
              niet mee naar een andere computer (zie lib/mail-drafts). */}
          <span className="hidden text-[10px] text-slate-400 md:inline">
            {t("y_next.mail_draft_autosave_hint")}
          </span>
          <button onClick={onDiscard} title={t("y_next.mail_draft_discard")}
            className="p-1 rounded text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer">
            <Trash2 size={14} />
          </button>
          <button onClick={onClose} title={t("y_next.mail_draft_close_keeps")}
            className="p-1 rounded text-slate-400 hover:bg-slate-200 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="px-4 py-2 space-y-1.5 border-b border-slate-200 flex-shrink-0">
        {mailboxes.length > 1 && (
          <label className="flex items-center gap-2">
            <span className="w-16 text-[11px] text-slate-400">{t("y_next.mail_from_label")}</span>
            <select value={draft.from || mailboxes[0]?.name || ""}
              onChange={(e) => set("from", e.target.value)}
              className="flex-1 px-2 py-1 text-xs bg-transparent border-0 border-b border-slate-200 focus:outline-none focus:border-blue-400 cursor-pointer">
              {mailboxes.map((m) => (
                <option key={m.name} value={m.name}>{m.emailId}</option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <RecipientField
              label={t("webmail.to_label")}
              value={draft.to}
              onChange={(next) => set("to", next)}
              instanceId={instanceId}
              placeholder={t("webmail.recipient_placeholder")}
              inputClassName={RECIPIENT_INPUT_CLASS}
              autoFocus={!startInBody}
              onTab={naarTekst}
            />
          </div>
          <button onClick={() => setShowCcBcc((v) => !v)}
            className={`px-1.5 py-0.5 rounded text-[11px] cursor-pointer ${showCcBcc ? "bg-slate-200 text-slate-700" : "text-slate-400 hover:bg-slate-100"}`}>
            {t("y_next.mail_show_cc")}
          </button>
        </div>
        {showCcBcc && (
          <>
            <RecipientField
              label="Cc"
              value={draft.cc}
              onChange={(next) => set("cc", next)}
              instanceId={instanceId}
              inputClassName={RECIPIENT_INPUT_CLASS}
            />
            <RecipientField
              label={t("y_next.mail_bcc_label")}
              value={draft.bcc}
              onChange={(next) => set("bcc", next)}
              instanceId={instanceId}
              inputClassName={RECIPIENT_INPUT_CLASS}
            />
          </>
        )}
        <label className="flex items-center gap-2">
          <span className="w-16 text-[11px] text-slate-400">{t("webmail.subject_label")}</span>
          <input value={draft.subject} onChange={(e) => set("subject", e.target.value)}
            className="flex-1 px-2 py-1 text-xs border-0 border-b border-slate-200 focus:outline-none focus:border-blue-400" />
        </label>

        {/* Project kiezen vóór het versturen. De verwijzing gaat mee naar
            ERPNext, dus de verzonden mail hangt meteen aan het project — je
            hoeft hem achteraf niet in Verzonden op te zoeken om te koppelen. */}
        {(projecten?.length ?? 0) > 0 && (
          <div className="relative flex items-center gap-2">
            <span className="w-16 text-[11px] text-slate-400">{t("y_next.mail_project_label")}</span>
            {gekozenProject ? (
              <span className="flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">
                <FolderKanban size={11} />
                {gekozenProject}
                <button type="button" onClick={() => kiesProject("")}
                  title={t("y_next.mail_project_clear")}
                  aria-label={t("y_next.mail_project_clear")}
                  className="ml-0.5 rounded p-0.5 hover:bg-emerald-100 cursor-pointer">
                  <X size={10} />
                </button>
              </span>
            ) : null}
            {gekozenProject && draft.subject.trim() !== projectOnderwerp(gekozenProject) && (
              <button type="button" onClick={() => set("subject", projectOnderwerp(gekozenProject))}
                title={t("y_next.mail_project_set_subject_title", { subject: projectOnderwerp(gekozenProject) })}
                className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-blue-600 hover:bg-blue-50 cursor-pointer">
                <Type size={11} /> {t("y_next.mail_project_set_subject")}
              </button>
            )}
            {!gekozenProject && (
              <button type="button"
                onClick={() => { setProjectOpen((v) => !v); setProjectZoek(""); }}
                aria-expanded={projectOpen}
                className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 cursor-pointer">
                <FolderKanban size={11} /> {t("y_next.mail_project_pick")}
              </button>
            )}
            {projectOpen && (
              <div className="absolute left-16 top-full z-50 mt-1 flex max-h-72 w-80 flex-col rounded-lg border border-slate-200 bg-white shadow-lg">
                <div className="space-y-1.5 border-b border-slate-100 p-2">
                  <input type="search" autoFocus value={projectZoek}
                    onChange={(e) => setProjectZoek(e.target.value)}
                    placeholder={t("webmail.search_project")}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400" />
                  <label className="flex items-center gap-1.5 px-0.5 text-[11px] text-slate-600 cursor-pointer">
                    <input type="checkbox" checked={projectAlsOnderwerp}
                      onChange={(e) => wisselProjectAlsOnderwerp(e.target.checked)}
                      className="h-3 w-3 cursor-pointer accent-blue-600" />
                    {t("y_next.mail_project_as_subject")}
                  </label>
                </div>
                <div className="flex-1 overflow-y-auto py-1">
                  {projectTreffers.length === 0 ? (
                    <p className="px-3 py-2 text-xs italic text-slate-400">{t("webmail.no_results")}</p>
                  ) : projectTreffers.map((p) => (
                    <button key={p.name} type="button"
                      onClick={() => kiesProject(p.name)}
                      className="w-full cursor-pointer truncate px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                      {projectLabel(p)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Opmaak-editor in plaats van een kaal tekstvak: vet/cursief, lijsten,
          koppen, kleur, links en citaten — zie `components/mail/RichTextEditor`.
          De inhoud is HTML; `toEmailHtml` maakt hem bij verzenden mailveilig.
          Bij beantwoorden staat het geciteerde origineel er onderin ín: te
          lezen, te scrollen en te bewerken zoals de rest van de tekst. */}
      {/* Schrijfvorm. Markdown is er voor wie liever met sterretjes en
          streepjes werkt dan met knoppen; HTML voor wie precies weet wat er
          moet staan. Beide schrijven naar dezelfde `draft.body`, dus alles
          eromheen — verzenden, concept bewaren, handtekening — merkt er
          niets van. */}
      <div className="mx-4 mb-1 flex items-center gap-1 flex-shrink-0">
        {(["opmaak", "markdown", "html"] as const).map((m) => (
          <button key={m} type="button" onClick={() => wisselModus(m)}
            aria-pressed={modus === m}
            className={`rounded px-2 py-0.5 text-[11px] cursor-pointer transition-colors ${
              modus === m
                ? "bg-slate-200 text-slate-800 font-medium"
                : "text-slate-500 hover:bg-slate-100"
            }`}>
            {t(`webmail.mode_${m}`)}
          </button>
        ))}
        {modus !== "opmaak" && (
          <span className="ml-1 text-[10px] text-slate-400">{t(`webmail.mode_${modus}_hint`)}</span>
        )}
      </div>

      {modus === "opmaak" ? (
        <RichTextEditor
          value={draft.body}
          onChange={(html) => set("body", html)}
          placeholder={t("webmail.editor_placeholder")}
          ariaLabel={t("webmail.editor_placeholder")}
          className="flex-1 min-h-0"
          autoFocus={startInBody}
          focusSignaal={bodyFocus}
          collapseQuote={quoteInBody && !showQuote}
          basisStijl={huisstijl}
          onAfbeelding={plakAfbeelding}
          plakKnoppen
        />
      ) : (
        <textarea
          ref={bronRef}
          value={bron}
          onChange={(e) => zetBron(e.target.value)}
          spellCheck={modus === "markdown"}
          aria-label={t(`webmail.mode_${modus}`)}
          className="flex-1 min-h-0 w-full resize-none px-4 py-3 font-mono text-xs text-slate-800 focus:outline-none"
        />
      )}

      {/* Uitklapper voor het citaat. Staat los van het tekstvak (een knop ín
          een `contentEditable` is geen betrouwbaar bedieningselement), maar
          bedient inhoud die er wél in staat. */}
      {quoteInBody && (
        <button type="button" onClick={() => setShowQuote((v) => !v)}
          aria-expanded={showQuote}
          className="mx-4 mb-1 flex items-center gap-1.5 self-start rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-100 hover:text-slate-600 flex-shrink-0 cursor-pointer">
          <Reply size={11} className="flex-shrink-0" />
          {showQuote ? t("y_next.mail_quote_hide_original") : t("y_next.mail_quote_show_original")}
        </button>
      )}

      <div className="flex items-center flex-wrap gap-2 px-4 py-2.5 border-t border-slate-200 flex-shrink-0">
        <button onClick={onSend} disabled={sending}
          className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
          {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
          {sending ? t("webmail.sending") : t("webmail.send")}
        </button>
        {/* `sr-only` in plaats van `hidden`: een `display:none`-invoerveld is
            geen tab-stop, en dan zou "Bijlage" het enige onbereikbare
            bedieningselement in de toetsenbordcyclus zijn. Zo staat het veld
            er wél in (en opent Enter/spatie de bestandskiezer), zonder dat het
            zichtbaar wordt; `focus-within` tekent de rand om het label. */}
        <label className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-600 rounded text-xs hover:bg-slate-100 cursor-pointer focus-within:ring-2 focus-within:ring-blue-400">
          <Paperclip size={13} /> {t("webmail.attachment_btn")}
          <input type="file" multiple className="sr-only"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              if (picked.length > 0) onChange({ ...draft, files: [...draft.files, ...picked] });
              e.target.value = "";
            }} />
        </label>
        {/* Bijlagen van het doorgestuurde bericht. Ze staan er apart in — ze
            hoeven niet geüpload te worden — maar wel zichtbaar en weg te
            halen: anders stuur je ongemerkt een bijlage van 20 MB door. */}
        {(draft.bestaandeBijlagen ?? []).map((b) => (
          <span key={b.name} title={t("y_next.mail_forward_attachment_hint")}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-[11px] text-blue-700">
            <Paperclip size={10} /> {b.fileName}
            <button onClick={() => onChange({
              ...draft,
              bestaandeBijlagen: (draft.bestaandeBijlagen ?? []).filter((x) => x.name !== b.name),
            })}
              title={t("common.delete_tooltip")} className="text-blue-400 hover:text-red-600 cursor-pointer">
              <X size={10} />
            </button>
          </span>
        ))}
        {draft.files.map((f, i) => (
          <span key={`${f.name}:${i}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-[11px] text-slate-600">
            {f.name}
            <button onClick={() => onChange({ ...draft, files: draft.files.filter((_, j) => j !== i) })}
              title={t("common.delete_tooltip")} className="text-slate-400 hover:text-red-600 cursor-pointer">
              <X size={10} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Welke Webmail rendert, hangt af van de actieve databron:
 *
 * - `erpnext-mail` aan → de Communication-variant (Y-next, geen eigen server);
 * - anders             → de IMAP-brug (Y-app mét Express-server).
 *
 * De route `/webmail` zelf wordt daarnaast door `isPageEnabled` bewaakt: staat
 * hij in de blocklist, dan komt geen van beide varianten in beeld.
 */
export default function Webmail() {
  if (isFeatureEnabled(ERPNEXT_MAIL)) return <ErpNextWebmail />;
  return <ImapWebmail />;
}
