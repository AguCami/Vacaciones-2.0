import { useState, type FormEvent } from "react";
import { addDoc, collection, deleteDoc, doc, setDoc } from "firebase/firestore";
import { Sparkles } from "lucide-react";
import { db } from "../firebase";
import { searchPlaces } from "../lib/geo";
import type { PlanItem } from "../lib/data";
import { defaultDate, kindOrder, kinds, normalizeLink } from "../lib/plan";
import { save } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { PlaceField } from "./PlaceField";
import { Choice, DeleteButton, Field, Sheet, useCloseSheet } from "./ui";
import { t } from "../lib/i18n";

/** `item` es la parada a editar; sin ella se agrega una nueva, en `date` si se indica. */
export function PlanSheet({ item, date, onClose, onImport }: { item?: PlanItem; date?: string; onClose: () => void; onImport?: () => void }) {
  return (
    <Sheet title={item ? t("Editar") : t("Agregar al plan")} onClose={onClose}>
      <PlanForm item={item} date={date} onImport={onImport} />
    </Sheet>
  );
}

function PlanForm({ item, date, onImport }: { item?: PlanItem; date?: string; onImport?: () => void }) {
  const { trip, me } = useTripData();
  const close = useCloseSheet();
  const [form, setForm] = useState<Omit<PlanItem, "id">>(() => {
    if (item) {
      const { id: _, ...rest } = item;
      return rest;
    }
    return {
      kind: "actividad", title: "", date: date ?? defaultDate(trip), time: "", place: "", lat: null, lon: null, code: "", link: "", notes: "", createdBy: me.uid,
    };
  });
  const [linkError, setLinkError] = useState(false);
  const set = (part: Partial<PlanItem>) => setForm((f) => ({ ...f, ...part }));
  const kind = kinds[form.kind];
  const path = `trips/${trip.id}/plan`;

  function submit(e: FormEvent) {
    e.preventDefault();
    const link = normalizeLink(form.link);
    if (link === null) return setLinkError(true);
    const data = { ...form, link, title: form.title.trim(), place: form.place.trim(), code: form.code.trim(), notes: form.notes.trim() };
    save(item ? setDoc(doc(db, path, item.id), data) : addDoc(collection(db, path), data));
    close();
  }

  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        {onImport && <button type="button" className="btn" onClick={onImport}><Sparkles size={20} aria-hidden />{t(" Completar desde una reserva")}</button>}
        <Choice
          label={t("Tipo")} value={form.kind} onChange={(k) => set({ kind: k })}
          options={kindOrder.map((k) => { const { label, Icon } = kinds[k]; return { value: k, label, icon: <Icon size={18} aria-hidden /> }; })}
        />
        <Field label={t("Qué es")}>
          <input value={form.title} onChange={(e) => set({ title: e.target.value })} required maxLength={100} pattern=".*\S.*" placeholder={kind.example} />
        </Field>
        <div className="row-2">
          <Field label={t("Fecha")}><input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required /></Field>
          <Field label={t("Hora (opcional)")}><input type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} /></Field>
        </div>
        <PlaceField
          label={kind.placeLabel} placeholder={t("Nombre o dirección")} search={searchPlaces}
          value={{ name: form.place, lat: form.lat, lon: form.lon }}
          onChange={(p) => set({ place: p.name, lat: p.lat, lon: p.lon })}
          pickFrom={trip.place.lat != null && trip.place.lon != null ? { lat: trip.place.lat, lon: trip.place.lon } : null}
        />
        <Field label={t("Código de reserva (opcional)")}>
          <input value={form.code} onChange={(e) => set({ code: e.target.value })} maxLength={60} autoCapitalize="characters" autoCorrect="off" autoComplete="off" />
        </Field>
        <Field label={t("Link (opcional)")}>
          <input
            value={form.link} onChange={(e) => { set({ link: e.target.value }); setLinkError(false); }}
            inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" maxLength={480} aria-invalid={linkError}
          />
        </Field>
        {linkError && <p className="error" role="alert">{t("Ese link no parece una página web. Copialo completo desde el navegador.")}</p>}
        <Field label={t("Notas (opcional)")}>
          <textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={1000} />
        </Field>
        {item && (
          <DeleteButton onDelete={() => { save(deleteDoc(doc(db, path, item.id)), t("No se pudo borrar. Probá de nuevo.")); close(); }}>
            {t("Borrar del plan")}
          </DeleteButton>
        )}
      </div>
      <div className="sheet-foot"><button className="btn btn-primary btn-wide">{item ? t("Guardar cambios") : t("Agregar")}</button></div>
    </form>
  );
}
