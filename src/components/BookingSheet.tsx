import { useState } from "react";
import { collection, doc, setDoc } from "firebase/firestore";
import { FileText, MapPin, Paperclip, Sparkles, X } from "lucide-react";
import { db } from "../firebase";
import { isPdf, MAX_PDF, readBooking, readPdf, type Booking } from "../lib/booking";
import type { PlanItem } from "../lib/data";
import { longDay, shortDay } from "../lib/dates";
import { explain } from "../lib/gemini";
import { t } from "../lib/i18n";
import { locate } from "../lib/locate";
import { kinds } from "../lib/plan";
import { shrinkPhoto } from "../lib/ticket";
import { save, toast } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { Field, Sheet, useCloseSheet } from "./ui";

/** Pasa una confirmación, pegada o en foto, a ítems del plan. */
export function BookingSheet({ onClose }: { onClose: () => void }) {
  return <Sheet title={t("Cargar una reserva")} onClose={onClose}><Import /></Sheet>;
}

function Import() {
  const { trip, plan, me } = useTripData();
  const close = useCloseSheet();
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ data: string; pdf?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Booking[] | null>(null);
  const [chosen, setChosen] = useState(new Set<number>());

  async function pick(picked: File | undefined) {
    if (!picked) return;
    const pdf = isPdf(picked);
    if (pdf && picked.size > MAX_PDF) return toast(t("Ese PDF pesa más de 10 MB. Probá con una captura de la reserva."));
    try {
      const data = pdf ? await readPdf(picked) : await shrinkPhoto(picked);
      if (!data) throw new Error("No es un PDF");
      setFile({ data, pdf: pdf ? picked.name : undefined });
      setError(null);
    } catch (e) {
      console.warn("Archivo", e);
      toast(pdf ? t("No pudimos abrir ese PDF. Probá con otro.") : t("No pudimos abrir esa foto. Probá con otra."));
    }
  }
  async function read() {
    setBusy(true);
    setError(null);
    try {
      const list = await readBooking(file ? "" : text.trim(), file?.data ?? null, trip);
      if (list.length) {
        setFound(list);
        // Si ya está en el plan, queda sin tildar.
        setChosen(new Set(list.flatMap((b, i) => (repeated(b, plan) ? [] : [i]))));
      } else setError(t("No encontramos una reserva con fecha. Probá pegando el texto completo, o con una captura más clara."));
    } catch (e) {
      console.warn("Gemini", e);
      setError(explain(e));
    }
    setBusy(false);
  }
  function add() {
    const path = `trips/${trip.id}/plan`;
    const saved = found!.filter((_, i) => chosen.has(i)).flatMap(({ search, searchTo, ...b }) => {
      const ref = doc(collection(db, path));
      const data: Omit<PlanItem, "id"> = { ...b, lat: null, lon: null, createdBy: me.uid };
      save(setDoc(ref, data));
      return [{ ref, search, kind: b.kind }, { ref, search: searchTo ?? "", kind: b.kind, to: true }];
    });
    void locate(saved.filter((s) => s.search), trip);
    toast(t("Listo, ya está en el plan. Tocala para corregir algo."));
    close();
  }
  const toggle = (i: number) => setChosen((s) => { const next = new Set(s); if (!next.delete(i)) next.add(i); return next; });

  if (found) {
    return (
      <>
        <div className="sheet-body">
          <p className="muted">{t("Revisá fechas, horas y código: Gemini puede leer mal.")}</p>
          {found.map((b, i) => {
            const { Icon, label } = kinds[b.kind];
            return (
              <label key={i} className="idea">
                <input type="checkbox" checked={chosen.has(i)} onChange={() => toggle(i)} />
                <span className="stop-text">
                  <strong><Icon size={16} aria-label={label} /> {b.title}</strong>
                  <small><b className="time">{longDay(b.date)}{b.time && ` · ${b.time}`}{b.flight?.time && ` → ${b.flight.date !== b.date ? `${shortDay(b.flight.date)}, ` : ""}${b.flight.time}`}</b></small>
                  {b.place && <small><MapPin size={14} aria-hidden /> {b.place}</small>}
                  {b.flight?.to && <small>{[t("Llega a {0}", b.flight.to), b.flight.terminal && t("Terminal {0}", b.flight.terminal)].filter(Boolean).join(" · ")}</small>}
                  {b.code && <small>{t("Código: {0}", b.code)}</small>}
                  {b.notes && <small className="notes">{b.notes}</small>}
                  {repeated(b, plan) && <small className="notes">{t("Parece que ya está en el plan.")}</small>}
                  {(b.date < trip.startDate || b.date > trip.endDate) && <small className="minus">{t("Está fuera de las fechas del viaje.")}</small>}
                </span>
              </label>
            );
          })}
        </div>
        <div className="sheet-foot actions">
          <button type="button" className="btn" onClick={() => setFound(null)}>{t("Volver")}</button>
          <button type="button" className="btn btn-primary" onClick={add} disabled={!chosen.size}>{t("Agregar {0}", chosen.size > 1 ? chosen.size : "")}</button>
        </div>
      </>
    );
  }
  return (
    <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); void read(); }}>
      <div className="sheet-body form">
        {file ? (
          <>
            {file.pdf ? <p className="pdf"><FileText size={24} aria-hidden /><strong>{file.pdf}</strong></p> : <img className="ticket-photo" src={file.data} alt={t("Foto elegida")} />}
            <button type="button" className="btn" onClick={() => setFile(null)} disabled={busy}><X size={18} aria-hidden />{file.pdf ? t(" Quitar PDF") : t(" Quitar foto")}</button>
          </>
        ) : (
          <>
            <Field label={t("Pegá la confirmación")}>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder={t("El texto del mail o mensaje de Airbnb, Booking, la aerolínea…")} />
            </Field>
            <label className="btn">
              <Paperclip size={18} aria-hidden />{t(" Usar un PDF, foto o captura")}
              <input type="file" accept="image/*,application/pdf,.pdf" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </>
        )}
        <p className="muted">{file?.pdf ? t("El PDF se manda completo a Google, con los nombres y datos que tenga, y puede usarlo para mejorar sus productos. No queda guardado en Rumbo.") : t("Se manda a Google, que puede usarlo para mejorar sus productos. En una foto, tapá nombres, documentos y tarjetas. La foto no queda guardada en Rumbo.")}</p>
        {busy && <p role="status">{t("Puede tardar hasta un minuto. No cierres esta ventana.")}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary btn-wide" disabled={busy || (!file && text.trim().length < 10)}><Sparkles size={20} aria-hidden /> {busy ? t("Leyendo la reserva…") : error ? t("Probar de nuevo") : t("Leer reserva")}</button>
      </div>
    </form>
  );
}

const repeated = (b: Booking, plan: PlanItem[]) =>
  plan.some((p) => p.kind === b.kind && p.date === b.date && (b.code ? p.code === b.code && p.time === b.time : p.title.toLowerCase() === b.title.toLowerCase()));
