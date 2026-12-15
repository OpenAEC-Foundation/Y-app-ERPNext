import { useState, useEffect, useRef } from "react";
import {
  FileText, ShoppingCart, FolderKanban, Mail, CheckSquare,
  FileBarChart, ClipboardCheck, Users, CalendarDays, Map as MapIcon, Search,
  TrendingUp, Clock, PieChart, BookOpen, Receipt, Truck, Timer,
  FileSpreadsheet, Wallet, CalendarCheck, Settings, BarChart3,
  ListTodo, Lightbulb, Armchair, Boxes, LayoutDashboard, UserCheck, Cloud, ListTree,
  Calendar, CalendarRange, ChevronDown, ChevronRight, Landmark, BookMarked, Shield, MessageSquare, ClipboardList, Contact,
  Target, Banknote, PenLine, X, PanelLeftClose, PanelLeftOpen, Puzzle, NotebookPen, ShieldCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getActiveCompany } from "../lib/instances";
import { getModuleConfig, isItemEnabled, isSectionEnabled, ALWAYS_VISIBLE } from "../lib/modules";
import { DISABLED_PAGE_MODE, isFeatureEnabled, isPageEnabled, isPageHidden, type ServerFeature } from "../lib/capabilities";
import { getModuleAccess, type ModuleAccess } from "../lib/module-access";
import { unseenCount } from "../lib/mail-erpnext";
import { useRemoteExtensions } from "../extensions/remote";
import { useLeaves } from "../lib/DataContext";
import { getAllBadgeCounts, setBadgeCount } from "../lib/badges";
import AccountEmail from "./AccountEmail";
import { APP_VERSION, APP_NAME } from "../lib/version";
import { YLogo } from "./YLogo";
import { useTranslation } from "react-i18next";
import InlineSearch from "./InlineSearch";

/** Webmail op ERPNext `Communication` (Y-next, geen eigen server). */
const ERPNEXT_MAIL: ServerFeature = "erpnext-mail";

export type Page =
  | "dashboard" | "management-dashboard"
  | "sales" | "purchase" | "quotations" | "salesorders"
  | "projects" | "tasks" | "planning" | "roadmap" | "employees"
  | "financieel-dashboard" | "revenue" | "outstanding" | "cost-insight" | "jaarrekening"
  | "btw" | "loonaangifte" | "expenses" | "deliverynotes" | "timesheets"
  | "leave" | "todo" | "settings" | "profitability"
  | "nextcloud-files" | "nextcloud-talk" | "webmail" | "subtasks"
  | "calendar" | "weekplanning" | "ledgers" | "bank-transactions" | "booking-program"
  | "wiki" | "passwords" | "messenger" | "erpnext-overview" | "contacts"
  | "meeting-notes" | "notities" | "leads" | "liquidity-planning" | "letters"
  | "release-notes" | "office" | "brainstorm" | "werkplekken" | "ecosysteem"
  | "to-invoice" | "borging";

export type ViewMode = "employer" | "employee";

/** Visibility type for nav items and sections */
type Visibility = "all" | "employer" | "employee";

interface SidebarProps {
  activePage: Page;
  onNavigate: (page: Page) => void;
  viewMode: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  sidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  userRoles?: string[];
  /** Het e-mailadres van het ingelogde account; onderin de balk getoond. */
  userEmail?: string;
}

/** Map ERPNext roles to pages they can access */
const ROLE_PAGE_MAP: Record<string, Set<Page>> = {
  "HR User": new Set(["employees", "leave", "expenses", "loonaangifte", "management-dashboard"]),
  "HR Manager": new Set(["employees", "leave", "expenses", "loonaangifte", "management-dashboard"]),
  "Projects User": new Set(["projects", "tasks", "subtasks", "planning", "roadmap", "timesheets", "borging"]),
  "Projects Manager": new Set(["projects", "tasks", "subtasks", "planning", "roadmap", "timesheets", "borging"]),
  "Accounts User": new Set(["sales", "purchase", "quotations", "salesorders", "deliverynotes", "financieel-dashboard", "revenue", "outstanding", "cost-insight", "jaarrekening", "btw", "profitability", "ledgers", "bank-transactions", "booking-program", "liquidity-planning", "to-invoice", "management-dashboard"]),
  "Accounts Manager": new Set(["sales", "purchase", "quotations", "salesorders", "deliverynotes", "financieel-dashboard", "revenue", "outstanding", "cost-insight", "jaarrekening", "btw", "profitability", "ledgers", "bank-transactions", "booking-program", "liquidity-planning", "to-invoice", "management-dashboard"]),
  "Sales User": new Set(["sales", "quotations", "salesorders", "deliverynotes", "leads"]),
  "Sales Manager": new Set(["sales", "quotations", "salesorders", "deliverynotes", "leads"]),
  "System Manager": new Set(), // empty = access to all
  "Administrator": new Set(),
};

/** Pages everyone can see regardless of roles */
const UNIVERSAL_PAGES: Set<Page> = new Set([
  "dashboard", "settings", "contacts", "calendar", "weekplanning", "todo", "wiki", "brainstorm", "werkplekken", "ecosysteem",
  "webmail", "messenger", "meeting-notes", "notities", "letters", "release-notes",
  "nextcloud-files", "nextcloud-talk", "passwords", "erpnext-overview", "office",
]);

/** Routepad van een nav-item — de router-tegenhanger van `Page`. */
function pagePathFor(id: Page): string {
  return id === "dashboard" ? "/" : `/${id}`;
}

function getAccessiblePages(roles: string[]): Set<Page> | "all" {
  if (roles.includes("System Manager") || roles.includes("Administrator")) return "all";
  const pages = new Set<Page>(UNIVERSAL_PAGES);
  for (const role of roles) {
    const rolePages = ROLE_PAGE_MAP[role];
    if (rolePages) for (const p of rolePages) pages.add(p);
  }
  return pages;
}

/**
 * Does this user hold a manager-tier ERPNext role ("System Manager",
 * "Administrator", or any of the "<Module> Manager" roles already used by
 * `ROLE_PAGE_MAP` above)? These are standard roles created by ERPNext's own
 * module fixtures (System / HR / Projects / Accounts / Sales) — present on
 * every ERPNext instance and version, not a site-specific role. Used to
 * decide whether a user is allowed to switch into the employer view (see
 * App.tsx `isEmployeeOnly`) — single source of truth so that logic isn't
 * duplicated with a separate role list.
 *
 * A user with no matching role (including no roles at all, e.g. a role
 * fetch that came back empty) is treated as NOT a manager — the safe
 * default is the employee view, never a crash or an accidental employer
 * unlock.
 */
export function isEmployerRole(roles: string[] | undefined): boolean {
  if (!roles || roles.length === 0) return false;
  return roles.some((r) => r === "System Manager" || r === "Administrator" || r.endsWith(" Manager"));
}

interface NavItem {
  id: Page;
  labelKey: string;
  icon: typeof LayoutDashboard;
  visibility?: Visibility;
}

interface NavSection {
  title: string;
  titleKey: string;
  collapsible: boolean;
  items: NavItem[];
  visibility?: Visibility;
}

function getSections(): NavSection[] {
  return [
    {
      title: "",
      titleKey: "",
      collapsible: false,
      items: [
        { id: "dashboard", labelKey: "nav.dashboard", icon: LayoutDashboard },
        { id: "management-dashboard", labelKey: "nav.management_dashboard", icon: ClipboardCheck, visibility: "employer" },
        { id: "webmail", labelKey: "nav.email", icon: Mail },
        { id: "contacts", labelKey: "nav.contacts", icon: Contact },
        { id: "messenger", labelKey: "nav.messenger", icon: MessageSquare },
        { id: "calendar", labelKey: "nav.calendar", icon: Calendar },
        { id: "weekplanning", labelKey: "nav.weekplanning", icon: CalendarRange },
        // De kennisbank staat hier en niet onder "Taken & Planning": hij wordt
        // dagelijks gebruikt en hoort dus bij wat altijd in beeld staat.
        { id: "wiki", labelKey: "nav.wiki", icon: BookOpen },
        { id: "nextcloud-files", labelKey: "nav.documents", icon: Cloud, visibility: "employer" },
        { id: "office", labelKey: "office.title", icon: FileSpreadsheet },
        { id: "financieel-dashboard", labelKey: "nav.statistics", icon: BarChart3, visibility: "employer" },
      ],
    },
    {
      title: "Projecten",
      titleKey: "nav.section.projects",
      collapsible: true,
      items: [
        { id: "projects", labelKey: "nav.projects", icon: FolderKanban },
        { id: "ecosysteem", labelKey: "nav.ecosysteem", icon: Boxes },
        { id: "quotations", labelKey: "nav.quotations", icon: FileBarChart, visibility: "employer" },
        { id: "salesorders", labelKey: "nav.salesorders", icon: ClipboardCheck, visibility: "employer" },
        { id: "leads", labelKey: "nav.leads", icon: Target, visibility: "employer" },
        { id: "notities", labelKey: "nav.notes", icon: NotebookPen },
        { id: "meeting-notes", labelKey: "nav.meeting_notes", icon: FileText, visibility: "employer" },
        { id: "borging", labelKey: "nav.borging", icon: ShieldCheck },
        { id: "deliverynotes", labelKey: "nav.deliverynotes", icon: Truck, visibility: "employer" },
      ],
    },
    {
      title: "Taken & Planning",
      titleKey: "nav.section.tasks_planning",
      collapsible: true,
      items: [
        { id: "tasks", labelKey: "nav.tasks", icon: CheckSquare },
        { id: "subtasks", labelKey: "nav.subtasks", icon: ListTree },
        { id: "planning", labelKey: "nav.planning", icon: CalendarDays },
        { id: "werkplekken", labelKey: "nav.werkplekken", icon: Armchair },
        { id: "roadmap", labelKey: "nav.roadmap", icon: MapIcon },
        { id: "timesheets", labelKey: "nav.timesheets", icon: Timer },
        { id: "todo", labelKey: "nav.todo", icon: ListTodo },
        { id: "brainstorm", labelKey: "nav.brainstorm", icon: Lightbulb },
      ],
    },
    {
      title: "Boekhouding",
      titleKey: "nav.section.accounting",
      collapsible: true,
      visibility: "employer",
      items: [
        { id: "ledgers", labelKey: "nav.ledgers", icon: BookOpen },
        { id: "bank-transactions", labelKey: "nav.bank_transactions", icon: Landmark },
        { id: "sales", labelKey: "nav.sales_invoices", icon: FileText },
        { id: "purchase", labelKey: "nav.purchase_invoices", icon: ShoppingCart },
        { id: "booking-program", labelKey: "nav.booking_program", icon: BookMarked },
        { id: "btw", labelKey: "nav.vat", icon: FileSpreadsheet },
        { id: "jaarrekening", labelKey: "nav.annual_accounts", icon: BookOpen },
      ],
    },
    {
      title: "Financieel",
      titleKey: "nav.section.financial",
      collapsible: true,
      visibility: "employer",
      items: [
        { id: "revenue", labelKey: "nav.revenue", icon: TrendingUp },
        { id: "outstanding", labelKey: "nav.outstanding", icon: Clock },
        { id: "cost-insight", labelKey: "nav.cost_insight", icon: PieChart },
        { id: "profitability", labelKey: "nav.profitability", icon: UserCheck },
        { id: "liquidity-planning", labelKey: "nav.liquidity", icon: Banknote },
        { id: "loonaangifte", labelKey: "nav.payroll", icon: Wallet },
      ],
    },
    {
      title: "HR & Personeel",
      titleKey: "nav.section.hr",
      collapsible: true,
      items: [
        { id: "employees", labelKey: "nav.employees", icon: Users, visibility: "employer" },
        { id: "leave", labelKey: "nav.leave_overtime", icon: CalendarCheck },
        { id: "expenses", labelKey: "nav.expenses", icon: Receipt },
      ],
    },
    {
      title: "",
      titleKey: "",
      collapsible: false,
      items: [
        { id: "letters", labelKey: "nav.letters", icon: PenLine, visibility: "employer" },
        { id: "erpnext-overview", labelKey: "nav.implementation", icon: ClipboardList, visibility: "employer" },
        { id: "passwords", labelKey: "nav.passwords", icon: Shield, visibility: "employer" },
        { id: "settings", labelKey: "nav.settings", icon: Settings },
      ],
    },
  ];
}

export default function Sidebar({ activePage, onNavigate, viewMode, onViewModeChange, sidebarCollapsed, onToggleCollapse, mobileOpen, onCloseMobile, userRoles = [], userEmail = "" }: SidebarProps) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem("y-sidebar-collapsed");
      if (stored) return new Set(JSON.parse(stored) as string[]);
    } catch { /* ignore */ }
    return new Set(["Boekhouding"]);
  });
  const [moduleConfig, setModuleConfig] = useState(getModuleConfig);
  const [badges, setBadges] = useState<Record<string, number>>({});
  const leaves = useLeaves();
  const [moduleFilter, setModuleFilter] = useState("");
  const [moduleAccess, setModuleAccess] = useState<Record<string, ModuleAccess> | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const sections = getSections();
  const navigate = useNavigate();
  const remoteExtensions = useRemoteExtensions();

  // On mobile, always show expanded content regardless of desktop collapsed state
  const isMobile = !!mobileOpen;
  const isExpanded = isMobile || !sidebarCollapsed;

  // Swipe-to-close (mobile only). The drawer follows the finger 1:1 while
  // dragging, then either closes (>80 px swipe-left) or snaps back. We
  // disable the CSS transition during the drag so the follow is exact.
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartX = useRef<number | null>(null);

  function handleTouchStart(e: React.TouchEvent) {
    if (!mobileOpen) return;
    dragStartX.current = e.touches[0].clientX;
    setIsDragging(true);
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (dragStartX.current == null) return;
    const delta = e.touches[0].clientX - dragStartX.current;
    // Only swipe-LEFT closes; right gets light resistance so the drawer
    // can't be yanked off-screen in the wrong direction.
    setDragX(delta < 0 ? delta : delta * 0.2);
  }

  function handleTouchEnd() {
    if (dragX < -80 && onCloseMobile) onCloseMobile();
    setDragX(0);
    setIsDragging(false);
    dragStartX.current = null;
  }

  useEffect(() => {
    const handler = () => setModuleConfig(getModuleConfig());
    window.addEventListener("modules-changed", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("modules-changed", handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  // Modulezichtbaarheid komt rechtstreeks uit ERPNext (block_modules +
  // doctype-rechten + configuratie, zie lib/module-access.ts). Er is bewust
  // geen Y-next-instellingenlaag meer die dit kan overrulen. Zolang de
  // proberonde loopt is `moduleAccess` null en tonen we alles — beter even
  // te veel dan een sidebar die bij elke start knippert.
  useEffect(() => {
    let cancelled = false;
    getModuleAccess()
      .then((access) => { if (!cancelled) setModuleAccess(access); })
      .catch(() => { /* alles zichtbaar laten; volgende mount probeert opnieuw */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const handler = () => setBadges(getAllBadgeCounts());
    window.addEventListener("badge-counts-changed", handler);
    return () => window.removeEventListener("badge-counts-changed", handler);
  }, []);

  // E-mailbadge op de Communication-mail: één `get_count` per minuut. Er is
  // geen websocket/IMAP-IDLE in Y-next, dus pollen is het enige kanaal — en
  // 1×/min is goedkoop genoeg om altijd te draaien zolang de mailpagina
  // daadwerkelijk actief is. Staat de feature uit (of draait de IMAP-brug),
  // dan gebeurt hier niets: die zet zijn eigen badge vanuit Webmail.
  useEffect(() => {
    if (!isFeatureEnabled(ERPNEXT_MAIL)) return;
    let cancelled = false;
    const tick = () => {
      unseenCount()
        .then((n) => { if (!cancelled) setBadgeCount("webmail", n); })
        .catch(() => { /* teller mist een ronde; volgende tick probeert opnieuw */ });
    };
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, []);

  // Werkgever-badge op "Verlof & Overuren": aantal openstaande verlofaanvragen.
  // Zelfde telling als de "open aanvragen"-teller boven op de Verlof-pagina:
  // status "Open" (incl. concepten — via Y-app aangemaakte aanvragen zijn concept),
  // gescoped op het huidige kalenderjaar + de actieve company. Alleen werkgever.
  useEffect(() => {
    const compute = () => {
      if (viewMode !== "employer") { setBadgeCount("leave", 0); return; }
      const activeCompany = getActiveCompany();
      const yr = new Date().getFullYear();
      const yearFrom = `${yr}-01-01`;
      const yearTo = `${yr}-12-31`;
      const openCount = leaves.filter((l) =>
        l.status === "Open" &&
        (!activeCompany || l.company === activeCompany) &&
        l.to_date >= yearFrom && l.from_date <= yearTo,
      ).length;
      setBadgeCount("leave", openCount);
    };
    compute();
    window.addEventListener("y-app:company-changed", compute);
    return () => window.removeEventListener("y-app:company-changed", compute);
  }, [leaves, viewMode]);

  const filterLower = moduleFilter.toLowerCase().trim();
  const accessiblePages = getAccessiblePages(userRoles);

  /** Check if an item/section is visible for the current viewMode */
  const isVisible = (v?: Visibility) => !v || v === "all" || v === viewMode;

  /** Laat ERPNext dit scherm toe? Onbekende id of nog-niet-geladen ⇒ ja. */
  const isAllowedByErpNext = (itemId: Page) => moduleAccess?.[itemId]?.visible !== false;

  const filteredSections = sections
    // Visibility-based filtering — hide items/sections not for this viewMode
    .filter((section) => isVisible(section.visibility))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => isVisible(item.visibility)),
    }))
    .filter((section) => section.items.length > 0)
    // ERPNext-rechten — block_modules, doctype-permissies en ontbrekende
    // doctypes. Dit is per gebruiker, dus items verdwijnen hier écht (geen
    // "volgt later"-badge): voor déze gebruiker bestaat het scherm niet.
    .map((section) => !moduleAccess ? section : ({
      ...section,
      items: section.items.filter((item) => ALWAYS_VISIBLE.has(item.id) || isAllowedByErpNext(item.id)),
    }))
    .filter((section) => section.items.length > 0)
    // Role-based filtering — only applied in employer view. In employee view,
    // the explicit `visibility` flags + the ERPNext module-access round above
    // already handle access, and the role-map is too strict (an "Employee"-only
    // role would otherwise hide timesheets/leave/expenses/projects).
    .map((section) => (accessiblePages === "all" || viewMode === "employee") ? section : ({
      ...section,
      items: section.items.filter((item) => accessiblePages.has(item.id)),
    }))
    .filter((section) => section.items.length > 0)
    // Pagina's die de beheerder op deze site niet heeft aangezet.
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !isPageHidden(pagePathFor(item.id))),
    }))
    .filter((section) => section.items.length > 0)
    // Y-next fase 1: pagina's die nog niet geactiveerd zijn (zie
    // lib/capabilities.ts). Bij DISABLED_PAGE_MODE "hidden" verdwijnen ze uit
    // de sidebar; bij "visible" blijven ze staan — gedimd, met een
    // "volgt later"-badge — en leiden ze naar de ComingSoon-route.
    .map((section) => DISABLED_PAGE_MODE !== "hidden" ? section : ({
      ...section,
      items: section.items.filter((item) => isPageEnabled(pagePathFor(item.id))),
    }))
    .filter((section) => section.items.length > 0)
    .filter((section) => !section.title || isSectionEnabled(moduleConfig, section.title) || section.items.some((i) => ALWAYS_VISIBLE.has(i.id)))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        isItemEnabled(moduleConfig, section.title, item.id)
      ),
    }))
    .map((section) => filterLower ? ({
      ...section,
      items: section.items.filter((item) =>
        t(item.labelKey).toLowerCase().includes(filterLower) ||
        item.id.toLowerCase().includes(filterLower) ||
        (section.titleKey && t(section.titleKey).toLowerCase().includes(filterLower))
      ),
    }) : section)
    .filter((section) => section.items.length > 0);

  function toggleSection(title: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title); else next.add(title);
      try { localStorage.setItem("y-sidebar-collapsed", JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
  }

  useEffect(() => {
    const sec = filteredSections.find((s) => s.items.some((i) => i.id === activePage));
    if (sec?.title && collapsed.has(sec.title)) {
      setCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(sec.title);
        try { localStorage.setItem("y-sidebar-collapsed", JSON.stringify([...next])); } catch { /* ignore */ }
        return next;
      });
    }
  // Intentionally omits filteredSections/collapsed to prevent infinite loop.
  // Only re-expands the active section when the page changes.
  }, [activePage]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleNavClick(page: Page) {
    onNavigate(page);
    if (onCloseMobile) onCloseMobile();
  }

  return (
    <aside
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={
        mobileOpen
          ? {
              transform: `translateX(${dragX}px)`,
              transition: isDragging ? "none" : "transform 200ms ease-out",
            }
          : undefined
      }
      className={[
        "y-sidebar bg-white text-slate-700 flex flex-col flex-shrink-0",
        // Desktop: relative, width based on collapsed state. The
        // transition-all here is desktop-only because mobile gets its
        // own per-frame transform via the inline style above.
        sidebarCollapsed ? "md:w-16" : "md:w-56",
        "md:relative md:flex md:h-full md:transition-all md:duration-200",
        // Mobile: fixed overlay or hidden
        mobileOpen
          ? "fixed inset-y-0 left-0 z-50 w-72 h-full shadow-2xl"
          : "hidden",
      ].join(" ")}
    >
      {/* Header */}
      <div className={`y-sidebar-brand ${isExpanded ? "p-4" : "p-3"} bg-white text-slate-800 border-b border-slate-200`}>
        <div className="flex items-center gap-3">
          <button
            onClick={() => handleNavClick("dashboard")}
            className="w-10 h-10 flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
            title="Home"
            aria-label="Home"
          >
            <YLogo size={40} variant="mark" className="w-full h-full" />
          </button>
          {isExpanded && (
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-1.5">
                <button
                  onClick={() => handleNavClick("dashboard")}
                  className="text-xl font-bold tracking-tight text-slate-900 hover:text-y-teal cursor-pointer transition-colors text-left"
                  title="Home"
                >
                  {APP_NAME}
                </button>
                <button onClick={() => handleNavClick("release-notes" as Page)} className="text-[10px] text-slate-400 font-medium hover:text-y-teal cursor-pointer transition-colors" title="Release notes">v{APP_VERSION}</button>
              </div>
              <span className="block text-[10px] leading-tight text-slate-500">{t("y_next.direct_mode")}</span>
            </div>
          )}
          {/* Mobile close button */}
          {isMobile && (
            <button
              onClick={onCloseMobile}
              className="ml-auto p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          )}
        </div>

        {/* View mode dropdown — employer vs employee */}
        {isExpanded && onViewModeChange && (
          <div className="mt-3 relative">
            <select
              value={viewMode}
              onChange={(e) => onViewModeChange(e.target.value as ViewMode)}
              className="w-full appearance-none bg-slate-50 text-slate-700 text-xs font-medium px-3 py-2 pr-8 rounded-lg border border-slate-200 hover:border-y-teal/50 focus:outline-none focus:ring-2 focus:ring-y-teal/50 cursor-pointer"
            >
              <option value="employer">{t("instance_bar.employer_mode", { defaultValue: "Employer" })}</option>
              <option value="employee">{t("instance_bar.employee_mode", { defaultValue: "Employee" })}</option>
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
        )}
      </div>

      {/* Inline global search — shown when expanded */}
      {isExpanded && (
        <div className="px-3 pt-3">
          <InlineSearch onNavigate={onNavigate} onCloseMobile={onCloseMobile} />
        </div>
      )}

      {/* Collapsed search icon — desktop only */}
      {!isExpanded && (
        <div className="px-1 pt-3">
          <button
            onClick={() => window.dispatchEvent(new Event("y-app:focus-search"))}
            className="w-full flex items-center justify-center py-2 rounded-lg text-slate-500 hover:text-y-teal hover:bg-slate-100 transition-colors cursor-pointer"
            title={t("sidebar.global_search_tooltip")}
          >
            <Search size={16} />
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav className={`flex-1 ${isExpanded ? "p-3" : "px-1 py-2"} space-y-1 overflow-y-auto`}>
        {filteredSections.map((section, idx) => {
          const key = section.title || `section-${idx}`;
          // There are two empty-title sections (top-level + utility bar near
          // Settings). Anchor an extension to the FIRST surviving section
          // whose title matches so it doesn't render twice.
          const isFirstWithTitle = filteredSections.findIndex((s) => s.title === section.title) === idx;
          const sectionExtensions = isFirstWithTitle
            ? remoteExtensions.filter(
                (r) =>
                  r.sidebarSection === section.title &&
                  (!r.visibility || r.visibility === "all" || r.visibility === viewMode)
              )
            : [];
          const isCollapsedSection = !filterLower && section.collapsible && collapsed.has(section.title);

          return (
            <div key={key}>
              {/* Section title — expanded mode */}
              {section.title && isExpanded && (
                <button
                  onClick={() => section.collapsible && toggleSection(section.title)}
                  className={`w-full flex items-center gap-1 px-3 py-2 mt-3 text-xs font-semibold text-slate-500 border-t border-slate-200 ${
                    section.collapsible ? "hover:text-y-teal cursor-pointer" : ""
                  }`}
                >
                  {section.collapsible && (
                    isCollapsedSection
                      ? <ChevronRight size={12} className="flex-shrink-0" />
                      : <ChevronDown size={12} className="flex-shrink-0" />
                  )}
                  {section.titleKey ? t(section.titleKey) : section.title}
                </button>
              )}
              {/* Section divider — collapsed desktop mode */}
              {section.title && !isExpanded && (
                <div className="border-t border-slate-200 mt-2 mb-1" />
              )}
              {/* Items */}
              {!isCollapsedSection && (
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    // Fase 1: nog niet geactiveerde pagina's blijven zichtbaar
                    // maar gedimd; klikken leidt naar de ComingSoon-route.
                    const pageEnabled = isPageEnabled(pagePathFor(item.id));
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleNavClick(item.id)}
                        onDoubleClick={(e) => {
                          // Dubbelklik op een sidebar-item opent dezelfde
                          // pagina in een nieuw browser-tabblad zonder de
                          // ERP-shell (sidebar). Werkt voor élke geactiveerde
                          // module — handig voor multi-monitor workflow.
                          // Tweede klik tegen tekstselectie onderdrukken.
                          e.preventDefault();
                          e.stopPropagation();
                          if (!pageEnabled) return;
                          // HashRouter: het routepad hoort achter het hekje,
                          // `?standalone=1` blijft op de document-URL staan
                          // zodat window.location.search hem ziet.
                          const path = pagePathFor(item.id);
                          window.open(`${window.location.pathname}?standalone=1#${path}`, "_blank", "noopener");
                        }}
                        title={!isExpanded ? t(item.labelKey) : t("nav.dblclick_to_popout", "Dubbelklik = nieuw tabblad")}
                        aria-current={active ? "page" : undefined}
                        className={`relative w-full flex items-center ${isExpanded ? "gap-3 px-3" : "justify-center px-2"} py-2 rounded-lg text-left transition-colors cursor-pointer ${
                          active
                            ? "bg-y-teal/10 text-y-teal-dark"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        } ${pageEnabled ? "" : "opacity-50"}`}
                      >
                        <Icon size={18} className="flex-shrink-0" />
                        {isExpanded && <span className="font-medium text-sm flex-1">{t(item.labelKey)}</span>}
                        {isExpanded && !pageEnabled && (
                          <span className="ml-auto text-[9px] font-medium text-slate-500 border border-slate-200 rounded px-1 py-px whitespace-nowrap">
                            {t("y_next.badge_later")}
                          </span>
                        )}
                        {isExpanded && badges[item.id] > 0 && (
                          <span className="ml-auto text-[10px] font-bold bg-red-500 text-white rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                            {badges[item.id]}
                          </span>
                        )}
                        {!isExpanded && badges[item.id] > 0 && (
                          <span className="absolute -top-1 -right-1 text-[8px] font-bold bg-red-500 text-white rounded-full min-w-[14px] h-[14px] flex items-center justify-center px-0.5">
                            {badges[item.id]}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {/* Remote extensions installed on this instance, placed
                      in the first section whose title matches their
                      sidebarSection. viewMode filter is already applied. */}
                  {sectionExtensions.map((ext) => {
                    const url = `/x/${ext.id}`;
                    const active = typeof window !== "undefined" && window.location.pathname.startsWith(url);
                    const extLabel = t("settings.extensions.badge", { defaultValue: "ext" });
                    return (
                      <button
                        key={ext.id}
                        onClick={() => { navigate(url); onCloseMobile?.(); }}
                        title={!isExpanded ? `${ext.name} (${extLabel})` : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`w-full flex items-center ${isExpanded ? "gap-3 px-3" : "justify-center px-2"} py-2 rounded-lg text-left transition-colors cursor-pointer ${
                          active
                            ? "bg-y-teal/10 text-y-teal-dark"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        }`}
                      >
                        <Puzzle size={18} className="flex-shrink-0" />
                        {isExpanded && (
                          <span className="font-medium text-sm flex-1">
                            {ext.name}
                            <span className="ml-1.5 text-[10px] text-red-400">({extLabel})</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Module filter — below nav, near Settings */}
      {isExpanded && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              ref={filterRef}
              type="text"
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              placeholder={t("sidebar.filter_modules_placeholder")}
              className="w-full pl-9 pr-8 py-2 rounded-lg bg-slate-50 text-slate-700 text-xs placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-y-teal/30 border border-slate-200"
            />
            {moduleFilter && (
              <button
                onClick={() => { setModuleFilter(""); filterRef.current?.focus(); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-y-teal cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Onder welk account je werkt, met een kopieerknop. */}
      <AccountEmail email={userEmail} compact={!isExpanded} />

      {/* In- en uitklappen. Een knop met een rand eromheen in plaats van een
          kale balk over de volle breedte: zo is het een bedienbaar ding en
          niet een streep die toevallig klikbaar is. */}
      {!isMobile && (
        <div className="hidden md:block border-t border-slate-200 px-2 py-2">
          <button
            onClick={onToggleCollapse}
            title={sidebarCollapsed ? t("sidebar.expand") : t("sidebar.collapse")}
            aria-label={sidebarCollapsed ? t("sidebar.expand") : t("sidebar.collapse")}
            aria-expanded={!sidebarCollapsed}
            className={`group flex w-full cursor-pointer items-center gap-2 rounded-lg py-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-y-teal ${
              sidebarCollapsed ? "justify-center px-0" : "px-3"
            }`}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            {isExpanded && <span className="truncate text-xs font-medium">{t("sidebar.collapse")}</span>}
          </button>
        </div>
      )}

      {/* Waar dit op draait: Frappe, het platform onder de administratie.
          Alleen als de balk openstaat — ingeklapt is er geen ruimte voor. */}
      {isExpanded && (
        <div className="pointer-events-none flex items-center justify-center gap-2 border-t border-slate-200 px-3 py-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1">
            <span className="flex h-4 w-4 items-center justify-center rounded-[5px] bg-[#2490EF] text-[10px] font-extrabold leading-none text-white">F</span>
            <span className="text-[11px] font-semibold tracking-tight text-slate-600">Frappe</span>
          </span>
          <span className="text-[10px] text-slate-400">&times;</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1">
            <span className="flex h-4 w-4 items-center justify-center rounded-[5px] bg-emerald-500 text-[10px] font-extrabold leading-none text-white">&#x2B21;</span>
            <span className="text-[11px] font-medium tracking-tight text-slate-600">OpenAEC</span>
          </span>
        </div>
      )}
    </aside>
  );
}
