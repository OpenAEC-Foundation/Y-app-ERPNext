import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Camera, CheckCircle2, ChevronLeft, MapPin, Ruler, ShieldCheck, StickyNote } from "lucide-react";
import { alsDataUrl, legVast, nogNodig, plek, teLaat, veldMomenten, type Borgingsmoment, type Waarneming } from "../lib/borging";

/**
 * Borging in het veld: de borgingsmomenten (Wkb) die op de uitvoerder wachten,
 * en per moment het bewijs vastleggen met de telefoon: een foto met de camera,
 * een meting of een opmerking, steeds met de plek. Is het bewijs compleet, dan
 * zet "Klaar" het moment op uitgevoerd. De gegevens staan in het model van XYZ.
 */
export default function Borging() {
  const { t } = useTranslation();
  const [momenten, setMomenten] = useState<Borgingsmoment[] | null>(null);
  const [alles, setAlles] = useState(false);
  const [open, setOpen] = useState<Borgingsmoment | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<string | null>(null);
  const [meting, setMeting] = useState({ waarde: "", eenheid: "", voldoet: "Ja" as "Ja" | "Nee" });
  const [opmerking, setOpmerking] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const vandaag = new Date().toISOString().slice(0, 10);

  const laad = useCallback(async () => {
    try {
      setMomenten(await veldMomenten(alles));
      setFout(null);
    } catch (e) {
      setFout(e instanceof Error ? e.message : String(e));
      setMomenten([]);
    }
  }, [alles]);
  useEffect(() => { laad(); }, [laad]);

  const bewaar = async (w: Waarneming, klaar = false) => {
    if (!open) return;
    setBezig(true);
    setMelding(null);
    try {
      const waar = await plek();
      const uit = await legVast(open.name, { ...w, breedte: waar?.breedte ?? null, lengte: waar?.lengte ?? null }, klaar);
      const nieuw = { ...open, aantal: uit.aantal, status: uit.status };
      setOpen(klaar ? null : nieuw);
      setMelding(klaar ? t("borging.klaar_gemeld") : t("borging.vastgelegd"));
      setMeting({ waarde: "", eenheid: "", voldoet: "Ja" });
      setOpmerking("");
      await laad();
    } catch (e) {
      setMelding(e instanceof Error ? e.message : String(e));
    } finally {
      setBezig(false);
    }
  };

  const foto = async (bestanden: FileList | null) => {
    const bestand = bestanden?.[0];
    if (!bestand) return;
    if (bestand.size > 8 * 1024 * 1024) return setMelding(t("borging.te_groot"));
    await bewaar({ soort: "Foto", omschrijving: opmerking || open?.omschrijving, bestandsnaam: bestand.name || "foto.jpg", inhoud: await alsDataUrl(bestand) });
  };

  if (open) {
    const nodig = nogNodig(open);
    return (
      <div className="p-4 max-w-xl mx-auto space-y-4">
        <button className="flex items-center gap-1 text-sm text-slate-500" onClick={() => setOpen(null)}>
          <ChevronLeft size={16} /> {t("borging.terug")}
        </button>
        <div>
          <h1 className="text-lg font-semibold text-slate-800">{open.omschrijving}</h1>
          <p className="text-sm text-slate-500">
            {[open.project_naam || open.project, open.bouwdeel, open.bouwnummer && t("borging.woning", { nr: open.bouwnummer })].filter(Boolean).join(" · ")}
          </p>
          {open.eis && <p className="mt-2 text-sm text-slate-700"><b>{t("borging.eis")}:</b> {open.eis}</p>}
          {!!open.stoppunt && <p className="mt-2 text-sm text-amber-700">{t("borging.stoppunt")}</p>}
          <p className="mt-2 text-sm">{nodig > 0 ? t("borging.nog_nodig", { n: nodig, soort: open.bewijs }) : t("borging.compleet")}</p>
        </div>

        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => foto(e.target.files)} />
        <button disabled={bezig} onClick={() => camera.current?.click()}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-teal-600 text-white py-4 text-base font-medium disabled:opacity-50">
          <Camera size={20} /> {t("borging.foto")}
        </button>

        <div className="rounded-xl border border-slate-200 p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700"><Ruler size={16} /> {t("borging.meting")}</div>
          <div className="flex gap-2">
            <input inputMode="decimal" className="flex-1 rounded-lg border px-3 py-2" placeholder={t("borging.waarde")}
              value={meting.waarde} onChange={(e) => setMeting({ ...meting, waarde: e.target.value })} />
            <input className="w-24 rounded-lg border px-3 py-2" placeholder={t("borging.eenheid")}
              value={meting.eenheid} onChange={(e) => setMeting({ ...meting, eenheid: e.target.value })} />
          </div>
          <div className="flex gap-2">
            {(["Ja", "Nee"] as const).map((v) => (
              <button key={v} onClick={() => setMeting({ ...meting, voldoet: v })}
                className={`flex-1 rounded-lg border py-2 text-sm ${meting.voldoet === v ? (v === "Ja" ? "bg-emerald-50 border-emerald-400" : "bg-red-50 border-red-400") : ""}`}>
                {v === "Ja" ? t("borging.voldoet") : t("borging.voldoet_niet")}
              </button>
            ))}
          </div>
          <button disabled={bezig || !meting.waarde} className="w-full rounded-lg bg-slate-800 text-white py-2 text-sm disabled:opacity-40"
            onClick={() => bewaar({ soort: "Meting", omschrijving: opmerking || open.omschrijving, meetwaarde: Number(meting.waarde.replace(",", ".")), eenheid: meting.eenheid, voldoet: meting.voldoet })}>
            {t("borging.meting_opslaan")}
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700"><StickyNote size={16} /> {t("borging.opmerking")}</div>
          <textarea className="w-full rounded-lg border px-3 py-2 text-sm" rows={2} value={opmerking} onChange={(e) => setOpmerking(e.target.value)}
            placeholder={t("borging.opmerking_hint")} />
          <button disabled={bezig || !opmerking} className="w-full rounded-lg border py-2 text-sm disabled:opacity-40"
            onClick={() => bewaar({ soort: "Opmerking", omschrijving: opmerking })}>{t("borging.opmerking_opslaan")}</button>
        </div>

        <button disabled={bezig || nodig > 0} onClick={() => bewaar({ soort: "Opmerking", omschrijving: t("borging.afgerond") }, true)}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white py-3 font-medium disabled:opacity-40">
          <CheckCircle2 size={18} /> {t("borging.klaar")}
        </button>
        <p className="flex items-center gap-1 text-xs text-slate-400"><MapPin size={12} /> {t("borging.plek_uitleg")}</p>
        {melding && <p className="text-sm text-slate-700">{melding}</p>}
      </div>
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-3">
        <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-800"><ShieldCheck size={20} /> {t("borging.titel")}</h1>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={alles} onChange={(e) => setAlles(e.target.checked)} /> {t("borging.alles")}
        </label>
      </div>
      {melding && <p className="mb-3 text-sm text-emerald-700">{melding}</p>}
      {fout && <p className="text-sm text-red-600">{fout}</p>}
      {momenten === null && <p className="text-sm text-slate-400">{t("borging.laden")}</p>}
      {momenten?.length === 0 && !fout && <p className="text-sm text-slate-500">{t("borging.niets")}</p>}
      <ul className="space-y-2">
        {momenten?.map((m) => (
          <li key={m.name}>
            <button onClick={() => { setOpen(m); setMelding(null); }}
              className="w-full text-left rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-teal-400">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-slate-800">{m.omschrijving}</span>
                <span className={`shrink-0 text-xs rounded-full px-2 py-0.5 ${m.status === "Afgekeurd" ? "bg-red-100 text-red-700" : teLaat(m, vandaag) ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                  {m.status === "Afgekeurd" ? t("borging.afgekeurd") : teLaat(m, vandaag) ? t("borging.te_laat") : m.gepland}
                </span>
              </div>
              <div className="text-sm text-slate-500">
                {[m.project_naam || m.project, m.bouwdeel, m.bouwnummer && t("borging.woning", { nr: m.bouwnummer })].filter(Boolean).join(" · ")}
                {" · "}{t("borging.bewijs_stand", { n: m.aantal, nodig: m.aantal_bewijs || 1 })}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
