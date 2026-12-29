import { useState, type FormEvent } from "react";
import { addDoc, collection, deleteDoc, doc, setDoc } from "firebase/firestore";
import { Sparkles } from "lucide-react";
import { db } from "../firebase";
import { searchPlaces } from "../lib/geo";
import type { PlanItem, PlanKind } from "../lib/data";
import { cleanNumber, NO_FLIGHT, type Flight } from "../lib/flights";
import { addDays, daysBetween } from "../lib/dates";
import { defaultDate, kindOrder, kinds, normalizeLink } from "../lib/plan";
import { save } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { PlaceField } from "./PlaceField";
import { Choice, DeleteButton, Field, Sheet, useCloseSheet } from "./ui";
import { t } from "../lib/i18n";

/** `item` es la parada a editar; sin ella se agrega una nueva, en `date` si se indica. */
export function PlanSheet({ item, date, kind, onClose, onImport }: { item?: PlanItem; date?: string; kind?: PlanKind; onClose: () => void; onImport?: () => void }) {
  return (
    <Sheet title={item ? t("Editar") : t("Agregar al plan")} onClose={onClose}>
      <PlanForm item={item} date={date} startKind={kind} onImport={onImport} />
    </Sheet>
  );
}

function PlanForm({ item, date, startKind = "actividad", onImport }: { item?: PlanItem; date?: string; startKind?: PlanKind; onImport?: () => void }) {
  const { trip, me } = useTripData();
  const close = useCloseSheet();
  const [form, setForm] = useState<Omit<PlanItem, "id">>(() => {
    if (item) {
      const { id: _, ...rest } = item;
      return rest;
    }
    return {
      kind: startKind, title: "", date: date ?? defaultDate(trip), time: "", place: "", lat: null, lon: null, code: "", link: "", notes: "", createdBy: me.uid,
    };
  });
  const [linkError, setLinkError] = useState(false);
  const set = (part: Partial<PlanItem>) => setForm((f) => ({ ...f, ...part }));
  const kind = kinds[form.kind];
  const flying = form.kind === "vuelo";
  const flight = form.flight ?? NO_FLIGHT;
  const setFlight = (part: Partial<Flight>) => set({ flight: { ...flight, ...part } });
  // Al correr la salida, la llegada se corre los mismos días.
  const setDate = (d: string) => set({ date: d, ...(d && form.date && flight.date && { flight: { ...flight, date: addDays(flight.date, daysBetween(form.date, d)) } }) });
  const path = `trips/${trip.id}/plan`;

  function submit(e: FormEvent) {
    e.preventDefault();
    const link = normalizeLink(form.link);
    if (link === null) return setLinkError(true);
    const { flight: _, ...rest } = form;
    const number = cleanNumber(flight.number);
    const to = flight.to.trim();
    const full: Flight = { ...flight, number, to, terminal: flight.terminal.trim(), date: flight.date || form.date };
    const title = form.title.trim() || (to ? t("{0} a {1}", number, to).slice(0, 100) : number);
    const hasFlight = flying && [number, to, full.terminal, full.time].some(Boolean);
    const data = { ...rest, ...(hasFlight && { flight: full }), link, title, place: form.place.trim(), code: form.code.trim(), notes: form.notes.trim() };
    save(item ? setDoc(doc(db, path, item.id), data) : addDoc(collection(db, path), data));
    close();
  }

  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        {onImport && <button type="button" className="btn" onClick={onImport}><Sparkles size={20} aria-hidden />{t(" Completar desde una reserva")}</button>}
        <Choice
          label={t("Tipo")} value={form.kind} onChange={(k) => set({ kind: k })}
          options={[...new Set([startKind, ...kindOrder])].map((k) => { const { label, Icon } = kinds[k]; return { value: k, label, icon: <Icon size={18} aria-hidden /> }; })}
        />
        {flying && (
          <div className="row-2">
            <Field label={t("Número de vuelo")}>
              <input value={flight.number} onChange={(e) => setFlight({ number: e.target.value })} required={!form.title.trim()} maxLength={10} pattern=".*[A-Za-z0-9].*" placeholder="AR1670" autoCapitalize="characters" autoCorrect="off" autoComplete="off" />
            </Field>
            <Field label={t("Terminal (opcional)")}><input value={flight.terminal} onChange={(e) => setFlight({ terminal: e.target.value })} maxLength={20} autoComplete="off" /></Field>
          </div>
        )}
        <Field label={flying ? t("Nombre (opcional)") : t("Qué es")}>
          <input value={form.title} onChange={(e) => set({ title: e.target.value })} required={!flying} maxLength={100} pattern=".*\S.*" placeholder={kind.example} />
        </Field>
        <div className="row-2">
          <Field label={flying ? t("Día de salida") : t("Fecha")}><input type="date" value={form.date} onChange={(e) => setDate(e.target.value)} required /></Field>
          <Field label={flying ? t("Hora de salida") : t("Hora (opcional)")}><input type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} /></Field>
        </div>
        <PlaceField
          label={kind.placeLabel} placeholder={t("Nombre o dirección")} search={searchPlaces}
          value={{ name: form.place, lat: form.lat, lon: form.lon }}
          onChange={(p) => set({ place: p.name, lat: p.lat, lon: p.lon })}
          pickFrom={trip.place.lat != null && trip.place.lon != null ? { lat: trip.place.lat, lon: trip.place.lon } : null}
        />
        {flying && (
          <>
            <PlaceField
              label={t("Aeropuerto de llegada")} placeholder={t("Nombre o dirección")} search={searchPlaces}
              value={{ name: flight.to, lat: flight.lat, lon: flight.lon }}
              onChange={(p) => setFlight({ to: p.name, lat: p.lat, lon: p.lon })}
              pickFrom={trip.place.lat != null && trip.place.lon != null ? { lat: trip.place.lat, lon: trip.place.lon } : null}
            />
            <div className="row-2">
              <Field label={t("Día de llegada")}><input type="date" value={flight.date || form.date} onChange={(e) => setFlight({ date: e.target.value })} /></Field>
              <Field label={t("Hora de llegada")}><input type="time" value={flight.time} onChange={(e) => setFlight({ time: e.target.value })} /></Field>
            </div>
            <p className="muted">{t("Las horas son las del pasaje: la local de cada aeropuerto. Si hay escala, cargá cada tramo por separado.")}</p>
          </>
        )}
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
