import { useState } from "react";
import { deleteDoc, doc } from "firebase/firestore";
import { CalendarDays, Copy, ExternalLink, FileText, MapPin, Navigation, Plus, Sparkles, Trash2 } from "lucide-react";
import { db } from "../firebase";
import { save } from "../lib/toast";
import { BookingSheet } from "../components/BookingSheet";
import { flightTimes, StatusLink } from "../components/Flights";
import { IdeasSheet } from "../components/IdeasSheet";
import { PlanSheet } from "../components/PlanForm";
import { Choice, Empty } from "../components/ui";
import type { PlanItem } from "../lib/data";
import { longDay } from "../lib/dates";
import { numberOf } from "../lib/flights";
import { hasPlace, wazeLink } from "../lib/geo";
import { dayNumber, isBooking, kinds, repeatedStays } from "../lib/plan";
import { openDays } from "../lib/ideas";
import { copy } from "../lib/share";
import { useTripData } from "./TripLayout";
import { t } from "../lib/i18n";

export default function Plan() {
  const { trip, plan } = useTripData();
  const [view, setView] = useState<"todo" | "reservas">("todo");
  const [editing, setEditing] = useState<PlanItem | "nuevo" | null>(null);
  const [ideas, setIdeas] = useState(false);
  const [booking, setBooking] = useState(false);
  const helpers = (
    <div className="actions actions-stack">
      <button type="button" className="btn" onClick={() => setBooking(true)}><FileText size={20} aria-hidden />{t(" Cargar una reserva")}</button>
      {openDays(trip).length > 0 && <button type="button" className="btn" onClick={() => setIdeas(true)}><Sparkles size={20} aria-hidden />{t(" Pedir ideas a Gemini")}</button>}
    </div>
  );
  const shown = view === "todo" ? plan : plan.filter(isBooking);
  const days = groupByDate(shown);
  const again = repeatedStays(plan);

  return (
    <main className="page page-fab">
      {plan.length > 0 && (
        <Choice label={t("Qué mostrar")} value={view} onChange={setView} options={[{ value: "todo", label: t("Todo") }, { value: "reservas", label: t("Reservas") }]} />
      )}
      {plan.length === 0 && (
        <Empty icon={<CalendarDays size={32} />} title={t("Armen el plan")} text={t("Vuelos, alojamientos, comidas y paseos, ordenados por día. Lo que tenga ubicación aparece también en el mapa.")}>{helpers}</Empty>
      )}
      {plan.length > 0 && shown.length === 0 && <p className="muted">{t("Todavía no hay reservas cargadas.")}</p>}

      {days.map(([date, items]) => (
        <section key={date} className="day">
          <h2 className="day-head">{dayNumber(trip, date) && <span className="day-tag">{dayNumber(trip, date)}</span>}{longDay(date)}</h2>
          <ul className="timeline">
            {items.map((i) => <Row key={i.id} item={i} repeats={again.get(i.id)} onDelete={() => save(deleteDoc(doc(db, `trips/${trip.id}/plan`, i.id)), t("No se pudo borrar. Probá de nuevo."))} onEdit={() => setEditing(i)} />)}
          </ul>
        </section>
      ))}

      {plan.length > 0 && helpers}

      <button type="button" className="fab" onClick={() => setEditing("nuevo")}><Plus size={22} aria-hidden />{t(" Agregar")}</button>
      {editing && <PlanSheet item={editing === "nuevo" ? undefined : editing} onClose={() => setEditing(null)} onImport={editing === "nuevo" ? () => { setEditing(null); setBooking(true); } : undefined} />}
      {booking && <BookingSheet onClose={() => setBooking(false)} />}
      {ideas && <IdeasSheet onClose={() => setIdeas(false)} />}
    </main>
  );
}

function groupByDate(items: PlanItem[]): [string, PlanItem[]][] {
  const out = new Map<string, PlanItem[]>();
  for (const i of items) out.set(i.date, [...(out.get(i.date) ?? []), i]);
  return [...out];
}

function Row({ item, repeats, onEdit, onDelete }: { item: PlanItem; repeats?: PlanItem; onEdit: () => void; onDelete: () => void }) {
  const { Icon, label } = kinds[item.kind];
  return (
    <li className="stop">
      <button type="button" className="stop-main" onClick={onEdit}>
        <span className="kind"><Icon size={20} aria-label={label} /></span>
        <span className="stop-text">
          <strong>{item.title}</strong>
          {(item.time || item.place) && (
            <small>{item.time && <b className="time">{item.kind === "vuelo" ? flightTimes(item) : item.time}</b>}{item.place && <><MapPin size={14} aria-hidden /> {item.place}</>}</small>
          )}
          {item.flight?.to && <small>{[t("Llega a {0}", item.flight.to), item.flight.terminal && t("Terminal {0}", item.flight.terminal)].filter(Boolean).join(" · ")}</small>}
          {item.notes && <small className="notes">{item.notes}</small>}
        </span>
      </button>
      {repeats && (
        <div className="stop-actions">
          <small className="repeated">{t("Repite el alojamiento «{0}».", repeats.title)}</small>
          <button type="button" className="mini" onClick={onDelete} aria-label={t("Borrar repetido: {0}", item.title)}><Trash2 size={14} aria-hidden />{t(" Borrar repetido")}</button>
        </div>
      )}
      {!repeats && (item.code || item.link || hasPlace(item) || (item.kind === "vuelo" && numberOf(item))) && (
        <div className="stop-actions">
          {item.kind === "vuelo" && <StatusLink item={item} />}
          {item.code && (
            <button type="button" className="mini" onClick={() => copy(item.code, t("Código copiado"))} aria-label={t("Copiar código {0}", item.code)}>
              <code>{item.code}</code><Copy size={14} aria-hidden />
            </button>
          )}
          {item.link && <a className="mini" href={item.link} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden />{t(" Abrir link")}</a>}
          {hasPlace(item) && <a className="mini" href={wazeLink(item)} target="_blank" rel="noreferrer"><Navigation size={14} aria-hidden />{t(" Ir con Waze")}</a>}
        </div>
      )}
    </li>
  );
}
