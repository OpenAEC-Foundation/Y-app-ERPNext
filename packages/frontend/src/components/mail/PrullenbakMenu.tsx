import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck, RotateCcw, Trash2 } from "lucide-react";
import { plaatsMenu, randKeuze, volgendeKeuze } from "../../lib/contextmenu";
import type { PrullenbakStand } from "../../lib/mail-erpnext";

interface Props {
  /** Waar de muisaanwijzer stond bij het rechtsklikken. */
  x: number;
  y: number;
  /**
   * De stand van déze Prullenbak. `null` zolang die nog geteld wordt of als
   * tellen mislukte: dan staan de acties aan en melden ze zelf wat er is.
   */
  stand: PrullenbakStand | null;
  onLeegmaken: () => void;
  onAllesGelezen: () => void;
  onHerstellen: () => void;
  onSluit: () => void;
}

/**
 * Het contextmenu van de Prullenbak: leegmaken, alles als gelezen markeren en
 * verwijderde items herstellen.
 *
 * Een actie die niets kan doen staat uit, met de reden eronder — een grijze
 * regel zonder uitleg laat de gebruiker raden. Het menu blijft binnen het
 * venster, is met de pijltjes, Home/End, Enter en Escape te bedienen en sluit
 * bij een klik erbuiten.
 */
export default function PrullenbakMenu({ x, y, stand, onLeegmaken, onAllesGelezen, onHerstellen, onSluit }: Props) {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const knoppen = useRef<(HTMLButtonElement | null)[]>([]);
  const [plek, setPlek] = useState<{ left: number; top: number } | null>(null);

  const leeg = stand !== null && stand.totaal === 0;
  const geenOngelezen = stand !== null && stand.ongelezen === 0;
  const keuzes = [
    {
      icon: Trash2, label: t("y_next.mail_trash_menu_empty"), rood: true,
      uit: leeg, uitleg: t("y_next.mail_trash_hint_empty"), actie: onLeegmaken,
    },
    {
      icon: CheckCheck, label: t("y_next.mail_trash_menu_mark_read"), rood: false,
      uit: geenOngelezen, uitleg: leeg ? t("y_next.mail_trash_hint_empty") : t("y_next.mail_trash_hint_no_unread"),
      actie: onAllesGelezen,
    },
    {
      icon: RotateCcw, label: t("y_next.mail_trash_menu_restore"), rood: false,
      uit: leeg, uitleg: t("y_next.mail_trash_hint_no_restore"), actie: onHerstellen,
    },
  ];
  const uit = keuzes.map((k) => k.uit);

  // Na het meten binnen het venster zetten; opnieuw als de uitleg erbij komt.
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPlek(plaatsMenu(x, y, r.width, r.height, window.innerWidth, window.innerHeight));
  }, [x, y, leeg, geenOngelezen]);

  // De focus naar de eerste kiesbare keuze, of naar het menu zelf.
  const eerste = randKeuze(uit, "eerste");
  useEffect(() => {
    if (eerste >= 0) knoppen.current[eerste]?.focus();
    else menuRef.current?.focus();
  }, [eerste]);

  function opToets(e: React.KeyboardEvent) {
    const huidig = knoppen.current.findIndex((k) => k === document.activeElement);
    let naar = -2;
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); onSluit(); return; }
    if (e.key === "ArrowDown") naar = volgendeKeuze(uit, huidig, 1);
    else if (e.key === "ArrowUp") naar = volgendeKeuze(uit, huidig < 0 ? 0 : huidig, -1);
    else if (e.key === "Home") naar = randKeuze(uit, "eerste");
    else if (e.key === "End") naar = randKeuze(uit, "laatste");
    if (naar === -2) return;
    e.preventDefault();
    e.stopPropagation();
    if (naar >= 0) knoppen.current[naar]?.focus();
  }

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onSluit} onContextMenu={(e) => { e.preventDefault(); onSluit(); }} />
      <div
        ref={menuRef}
        role="menu"
        tabIndex={-1}
        aria-label={t("y_next.mail_trash_menu_label")}
        onKeyDown={opToets}
        className="fixed z-50 w-72 max-w-[calc(100vw-16px)] rounded-lg border border-slate-200 bg-white py-1 shadow-lg focus:outline-none"
        style={{ left: plek?.left ?? x, top: plek?.top ?? y, visibility: plek ? "visible" : "hidden" }}
      >
        {keuzes.map((k, i) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              ref={(el) => { knoppen.current[i] = el; }}
              type="button"
              role="menuitem"
              disabled={k.uit}
              aria-disabled={k.uit}
              onClick={() => { onSluit(); k.actie(); }}
              className={`flex w-full items-start gap-2 px-3 py-1.5 text-left text-xs focus:outline-none ${
                k.uit
                  ? "cursor-default text-slate-400"
                  : k.rood
                    ? "cursor-pointer text-red-600 hover:bg-red-50 focus:bg-red-50"
                    : "cursor-pointer text-slate-700 hover:bg-slate-100 focus:bg-slate-100"
              }`}
            >
              <Icon size={13} className="mt-0.5 flex-shrink-0" />
              <span className="min-w-0">
                <span className="block">{k.label}</span>
                {k.uit && <span className="block text-[11px] leading-snug text-slate-400">{k.uitleg}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
