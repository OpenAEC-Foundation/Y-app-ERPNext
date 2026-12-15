import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, RotateCcw, X } from "lucide-react";
import { MAIL_FOLDER_TRASH, listMailboxMessages, type ErpMailMessage } from "../../lib/mail-erpnext";
import { formatDate } from "../../lib/mail-format";

const PAGINA = 100;

interface Props {
  /** De postbus waarvan de Prullenbak is aangeklikt. */
  mailbox: string;
  /**
   * Zet de gekozen berichten terug. Meldt zelf of het lukte; dit venster leest
   * daarna de Prullenbak opnieuw, zodat het toont wat er werkelijk nog staat.
   */
  onTerugzetten: (names: string[]) => Promise<void>;
  onSluit: () => void;
}

/**
 * Overzicht van wat er te herstellen valt: de berichten in de Prullenbak, om
 * te kiezen en terug te zetten in de map waar ze stonden.
 *
 * Wat hier NIET kan, staat er met zoveel woorden bij: een bericht dat al uit
 * de Prullenbak is verwijderd (definitief verwijderd, of weg bij het
 * leegmaken) is ook op de mailserver gewist. Daar bestaat geen herstel voor.
 */
export default function PrullenbakHerstel({ mailbox, onTerugzetten, onSluit }: Props) {
  const { t } = useTranslation();
  const [berichten, setBerichten] = useState<ErpMailMessage[]>([]);
  const [meer, setMeer] = useState(false);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState("");
  const [gekozen, setGekozen] = useState<Set<string>>(new Set());
  const [bezig, setBezig] = useState(false);
  const sluitRef = useRef<HTMLButtonElement | null>(null);

  const laad = useCallback(async (start: number) => {
    setLaden(true);
    setFout("");
    try {
      const rijen = await listMailboxMessages(MAIL_FOLDER_TRASH, { limit: PAGINA, start, mailbox });
      setBerichten((vorige) => (start === 0 ? rijen : [...vorige, ...rijen.filter((r) => !vorige.some((v) => v.name === r.name))]));
      setMeer(rijen.length === PAGINA);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setLaden(false);
    }
  }, [mailbox]);

  useEffect(() => { void laad(0); }, [laad]);
  useEffect(() => { sluitRef.current?.focus(); }, []);

  const allesGekozen = berichten.length > 0 && berichten.every((b) => gekozen.has(b.name));

  function wissel(name: string) {
    setGekozen((vorige) => {
      const volgende = new Set(vorige);
      if (volgende.has(name)) volgende.delete(name); else volgende.add(name);
      return volgende;
    });
  }

  async function zetTerug() {
    const names = berichten.filter((b) => gekozen.has(b.name)).map((b) => b.name);
    if (names.length === 0 || bezig) return;
    setBezig(true);
    try {
      await onTerugzetten(names);
    } finally {
      setGekozen(new Set());
      setBezig(false);
      // Opnieuw lezen: bij een deelfout staat hier wat er echt nog in zit.
      await laad(0);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={onSluit}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onSluit(); } }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="prullenbak-herstel-titel"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="prullenbak-herstel-titel" className="text-sm font-semibold text-slate-800">{t("y_next.mail_trash_restore_title")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{t("y_next.mail_trash_restore_explain")}</p>
          </div>
          <button ref={sluitRef} type="button" onClick={onSluit} aria-label={t("common.close")} title={t("common.close")}
            className="flex-shrink-0 cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {fout && (
            <div role="alert" className="m-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {t("y_next.mail_trash_restore_load_failed")}: {fout}
            </div>
          )}
          {!fout && !laden && berichten.length === 0 && (
            <p className="px-5 py-8 text-center text-xs text-slate-500">{t("y_next.mail_trash_hint_no_restore")}</p>
          )}
          {berichten.length > 0 && (
            <>
              <label className="flex cursor-pointer items-center gap-3 border-b border-slate-100 bg-slate-50 px-5 py-2 text-xs font-medium text-slate-600">
                <input type="checkbox" checked={allesGekozen}
                  onChange={() => setGekozen(allesGekozen ? new Set() : new Set(berichten.map((b) => b.name)))} />
                {t("y_next.mail_trash_restore_select_all", { count: berichten.length })}
              </label>
              <ul>
                {berichten.map((b) => (
                  <li key={b.name} className="border-b border-slate-100 last:border-b-0">
                    <label className="flex cursor-pointer items-center gap-3 px-5 py-2 hover:bg-slate-50">
                      <input type="checkbox" checked={gekozen.has(b.name)} onChange={() => wissel(b.name)} />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-xs ${b.seen ? "text-slate-700" : "font-semibold text-slate-900"}`}>
                          {b.subject || t("brieven.no_subject")}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">{b.senderName || b.sender}</span>
                      </span>
                      <span className="flex-shrink-0 text-[11px] text-slate-400">{formatDate(b.date)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
          {laden && (
            <div className="flex items-center justify-center gap-2 px-5 py-6 text-xs text-slate-500">
              <Loader2 size={14} className="animate-spin" /> {t("common.loading")}
            </div>
          )}
          {!laden && meer && (
            <div className="px-5 py-3 text-center">
              <button type="button" onClick={() => void laad(berichten.length)}
                className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
                {t("y_next.mail_trash_restore_load_more")}
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button type="button" onClick={onSluit}
            className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
            {t("common.close")}
          </button>
          <button type="button" onClick={() => void zetTerug()} disabled={gekozen.size === 0 || bezig}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-default disabled:opacity-40">
            {bezig ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
            {t("y_next.mail_trash_restore_selected", { count: gekozen.size })}
          </button>
        </div>
      </div>
    </div>
  );
}
