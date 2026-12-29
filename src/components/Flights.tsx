import { useEffect, useState, type ReactNode } from "react";
import { ExternalLink, Navigation, Pencil, Plane, Plus } from "lucide-react";
import type { PlanItem } from "../lib/data";
import { daysBetween, shortDay, today } from "../lib/dates";
import { beThere, departure, layover, numberOf, statusLink } from "../lib/flights";
import { formatLeg, formatTime, wazeLink, type Leg, type Point } from "../lib/geo";
import { t } from "../lib/i18n";
import { toast } from "../lib/toast";

/** La hora, al día mientras la pantalla está abierta. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function StatusLink({ item }: { item: PlanItem }) {
  const number = numberOf(item);
  const warn = () => { if (daysBetween(today(), item.date) > 1) toast(t("Todavía faltan días: Google puede mostrar el vuelo de hoy con el mismo número.")); };
  return number ? <a className="mini" href={statusLink(number)} target="_blank" rel="noreferrer" onClick={warn} aria-label={t("Ver estado en vivo de {0}", number)}><ExternalLink size={14} aria-hidden />{t(" Estado en vivo")}</a> : null;
}

/** "08:15 → 10:40", con el día de llegada si es otro. */
export function flightTimes(f: PlanItem): string {
  const to = f.flight?.time;
  return [f.time, to && `${f.flight!.date !== f.date ? `${shortDay(f.flight!.date)}, ` : ""}${to}`].filter(Boolean).join(" → ");
}

/** Los vuelos de una ida o una vuelta, con sus escalas y el camino final por tierra. */
export function FlightPanel({ trip, way, legs, routing, selected, onSelect, cardRef, onAdd, onEdit, children }: {
  trip: PlanItem[]; way: (Point & { id: string; name: string })[]; legs: Map<string, Leg>; routing: boolean; selected: string | null; onSelect: (id: string) => void;
  cardRef: (ids: string[]) => (el: HTMLLIElement | null) => void; onAdd: () => void; onEdit: (f: PlanItem) => void; children?: ReactNode;
}) {
  const now = useNow();
  const next = trip.find((f) => departure(f, now));
  const left = next && departure(next, now);
  const goal = way.find((p) => p.id === "destino");
  const leg = legs.get("destino");
  const missing = trip.some((f) => f.lat == null || f.flight?.lat == null);

  return (
    <section className="map-panel trek flights" aria-label={t("Vuelos")}>
      <div className="flight-bar">
        {children}
        <button type="button" className="icon-btn" onClick={onAdd} aria-label={t("Agregar vuelo")}><Plus size={22} /></button>
      </div>
      <div className="map-summary">
        <p>
          {next && left ? (
            <><strong>{left.text}</strong>{next === trip[0] && <span className="airport-time">{t("En el aeropuerto {0} · internacional {1}", beThere(next, 2), beThere(next, 3))}</span>}</>
          ) : trip[0].time ? t("Ya salió, según el horario cargado.") : t("Cargá la hora de salida para ver cuánto falta.")}
        </p>
      </div>
      <ol className="stops">
        {trip.map((f, i) => {
          const ids = [f.id, `${f.id}-llegada`];
          const on = selected != null && ids.includes(selected);
          const wait = i > 0 ? layover(trip[i - 1], f) : NaN;
          return (
            <li key={f.id} ref={cardRef(ids)} className={`stop-card${on ? " stop-card-on" : ""}`}>
              <button type="button" onClick={() => onSelect(f.id)} aria-pressed={on}>
                <span className="stop-n"><Plane size={18} aria-hidden /></span>
                <span className="stop-text">
                  <strong>{f.title}</strong>
                  <small>{[shortDay(f.date), flightTimes(f)].filter(Boolean).join(" · ")}</small>
                  {f.place && <small className="one-line">{[f.flight?.terminal && t("Terminal {0}", f.flight.terminal), f.place].filter(Boolean).join(" · ")}</small>}
                  {wait > 0 && <small className="leg">{t("Escala de {0}", formatTime(wait * 60))}</small>}
                </span>
              </button>
              <span className="stop-links">
                <StatusLink item={f} />
                <button type="button" className="mini" onClick={() => onEdit(f)} aria-label={t("Editar el vuelo {0}", f.title)}><Pencil size={14} aria-hidden />{t(" Editar")}</button>
              </span>
            </li>
          );
        })}
        {goal && (
          <li ref={cardRef(["destino"])} className={`stop-card${selected === "destino" ? " stop-card-on" : ""}`}>
            <button type="button" onClick={() => onSelect("destino")} aria-pressed={selected === "destino"}>
              <span className="stop-n">B</span>
              <span className="stop-text">
                <strong>{goal.name}</strong>
                <small className="leg">{leg ? t("Desde el aeropuerto: {0}", formatLeg(leg)) : routing ? t("Calculando la ruta…") : t("Desde el aeropuerto")}</small>
              </span>
            </button>
            <span className="stop-links">
              <a className="mini" href={wazeLink(goal)} target="_blank" rel="noreferrer" aria-label={t("Ir con Waze a {0}", goal.name)}><Navigation size={14} aria-hidden />{t(" Waze")}</a>
            </span>
          </li>
        )}
      </ol>
      {missing && <p className="muted flight-note">{t("Para verlo completo en el mapa, tocá Editar y buscá los dos aeropuertos.")}</p>}
    </section>
  );
}
