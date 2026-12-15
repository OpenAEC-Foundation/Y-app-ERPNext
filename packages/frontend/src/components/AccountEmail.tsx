import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";

/**
 * Het e-mailadres van het ingelogde account, onderin de zijbalk, met een
 * kopieerknop.
 *
 * Onderin de zijbalk omdat die plek op elk scherm in beeld is: wie in E-mail
 * of in een project zit, ziet nog steeds onder welk account hij werkt. Een
 * lang adres wordt ingekort; het volledige adres staat in de tooltip en is
 * wat er gekopieerd wordt.
 */
export default function AccountEmail({ email, compact }: { email: string; compact: boolean }) {
  const { t } = useTranslation();
  const [gekopieerd, setGekopieerd] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  if (!email) return null;

  async function kopieer() {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      // Zonder klembordrecht (bijvoorbeeld over http) de oude weg.
      const veld = document.createElement("textarea");
      veld.value = email;
      veld.setAttribute("readonly", "");
      veld.style.position = "fixed";
      veld.style.opacity = "0";
      document.body.appendChild(veld);
      veld.select();
      let gelukt = false;
      try { gelukt = document.execCommand("copy"); } catch { /* gelukt blijft false */ }
      veld.remove();
      if (!gelukt) return;
    }
    setGekopieerd(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setGekopieerd(false), 2000);
  }

  const knop = (
    <button
      type="button"
      onClick={() => void kopieer()}
      title={compact ? `${email} · ${t("sidebar.account_email_copy")}` : t("sidebar.account_email_copy")}
      aria-label={`${t("sidebar.account_email_copy")}: ${email}`}
      className="flex-shrink-0 cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-y-teal"
    >
      {gekopieerd ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
    </button>
  );

  return (
    <div className={`border-t border-slate-200 py-2 ${compact ? "flex justify-center px-0" : "px-3"}`}>
      {compact ? knop : (
        <>
          <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{t("sidebar.account_email_label")}</div>
          <div className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-xs text-slate-600 select-all" title={email}>{email}</span>
            {knop}
          </div>
        </>
      )}
      {/* Altijd aanwezig, zodat een schermlezer de melding voorleest. */}
      <div role="status" aria-live="polite" className={`text-[11px] text-emerald-700 ${gekopieerd && !compact ? "" : "sr-only"}`}>
        {gekopieerd ? t("sidebar.account_email_copied") : ""}
      </div>
    </div>
  );
}
