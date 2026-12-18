/**
 * De keuze van de werkgever waar Berichten doorheen lopen: het eigen platform
 * van Y of Raven. Geldt voor de hele omgeving (Instelling `berichten-platform`,
 * zie `frappe-app/y_next/api/raven.py`); alleen een System Manager kan hem
 * wijzigen. Na het kiezen laadt de pagina opnieuw, zodat de mogelijkheden van
 * de site (en dus het platform) vers binnenkomen.
 */
import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { useTranslation } from "react-i18next";
import { callMethod } from "../lib/erpnext";
import { leesMogelijkheden } from "../lib/mogelijkheden";

export default function BerichtenPlatformKeuze() {
  const { t } = useTranslation();
  const mogelijkheden = leesMogelijkheden();
  const [keuze, setKeuze] = useState<"y" | "raven">(mogelijkheden?.berichten_platform === "raven" ? "raven" : "y");
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState("");
  if (!mogelijkheden) return null;
  const ravenAanwezig = mogelijkheden.raven === true;

  async function kies(nieuw: "y" | "raven") {
    if (nieuw === keuze) return;
    setBezig(true);
    setFout("");
    try {
      await callMethod("berichten_platform_kiezen", { platform: nieuw });
      setKeuze(nieuw);
      window.location.reload();
    } catch (e) {
      setFout(e instanceof Error ? e.message : t("settings.messages_platform_error"));
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-4">
      <div className="flex items-center gap-3">
        <MessageSquare size={20} className="text-violet-500" />
        <div>
          <h3 className="text-base font-semibold text-slate-700">{t("settings.messages_platform_title")}</h3>
          <p className="text-xs text-slate-400">{t("settings.messages_platform_desc")}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {(["y", "raven"] as const).map((optie) => (
          <label key={optie} className={`flex items-start gap-2 text-sm ${optie === "raven" && !ravenAanwezig ? "opacity-50" : "cursor-pointer"}`}>
            <input
              id={`berichten-platform-${optie}`}
              type="radio"
              name="berichten-platform"
              checked={keuze === optie}
              disabled={bezig || (optie === "raven" && !ravenAanwezig)}
              onChange={() => void kies(optie)}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium text-slate-700">{t(optie === "y" ? "settings.messages_platform_y" : "settings.messages_platform_raven")}</span>
              <span className="block text-xs text-slate-400">
                {t(optie === "y" ? "settings.messages_platform_y_desc" : ravenAanwezig ? "settings.messages_platform_raven_desc" : "settings.messages_platform_raven_missing")}
              </span>
            </span>
          </label>
        ))}
      </div>
      {fout && <p className="text-xs text-red-600">{fout}</p>}
    </div>
  );
}
