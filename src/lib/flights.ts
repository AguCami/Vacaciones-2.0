import type { PlanItem } from "./data";
import { shortDay, today } from "./dates";
import { distance, formatTime, hasPlace, type Point } from "./geo";
import { t } from "./i18n";

/** Lo propio de un vuelo; la salida está en el ítem del plan. Las horas son las locales de cada aeropuerto, como en el pasaje. */
export interface Flight { number: string; terminal: string; to: string; lat: number | null; lon: number | null; date: string; time: string }
export const NO_FLIGHT: Flight = { number: "", terminal: "", to: "", lat: null, lon: null, date: "", time: "" };

export const cleanNumber = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
const NUMBER = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])[ -]?(\d{2,4})\b/;
/** El número cargado o, en vuelos viejos, el que figura en el título. */
export function numberOf(i: PlanItem): string {
  const found = i.title.toUpperCase().match(NUMBER);
  return i.flight?.number || (found ? found[1] + found[2] : "");
}
/** Google muestra demoras, terminal y puerta al buscar un número de vuelo. */
export const statusLink = (number: string) => `https://www.google.com/search?${new URLSearchParams({ q: `${number} ${t("estado del vuelo")}` })}`;

export const arrival = (i: PlanItem): Point | null => (i.flight?.lat != null && i.flight.lon != null ? { lat: i.flight.lat, lon: i.flight.lon } : null);
const stamp = (date: string, time: string) => (date && time ? Date.parse(`${date}T${time}:00Z`) / 60000 : NaN);
/** Minutos entre que llega uno y sale el otro. Es el mismo aeropuerto, así que el huso no importa. */
export const layover = (a: PlanItem, b: PlanItem) => stamp(b.date, b.time) - stamp(a.flight?.date ?? "", a.flight?.time ?? "");

/** Agrupa los vuelos con sus escalas: la ida, la vuelta y los que haya en el medio. */
export function journeys(plan: PlanItem[]): PlanItem[][] {
  const out: PlanItem[][] = [];
  for (const f of plan.filter((i) => i.kind === "vuelo")) {
    const trip = out.at(-1);
    const prev = trip?.at(-1);
    const wait = prev ? layover(prev, f) : NaN;
    const to = arrival(f);
    const back = trip && to && hasPlace(trip[0]) && distance(to, trip[0]) < 50e3;
    if (prev && !back && (Number.isNaN(wait) ? prev.date === f.date : wait >= 0 && wait < 24 * 60)) trip!.push(f);
    else out.push([f]);
  }
  return out;
}
const lastDay = (trip: PlanItem[]) => trip.at(-1)!.flight?.date || trip.at(-1)!.date;
/** El próximo que falta hacer o, si ya pasaron todos, el último. */
export const currentJourney = (all: PlanItem[][], now = today()) => all.find((j) => lastDay(j) >= now) ?? all.at(-1);

export interface AirPoint extends Point { id: string; kind: "vuelo" | "traslado"; name: string }
const SAME_AIRPORT = 3e3;
const REACH = 400e3;
/** Los puntos del recorrido: aeropuertos y, al final, el alojamiento o el destino si quedan cerca. */
export function airWay(trip: PlanItem[], plan: PlanItem[], place: { name: string; lat: number | null; lon: number | null }): AirPoint[] {
  const out: AirPoint[] = [];
  trip.forEach((f, n) => {
    if (hasPlace(f)) out.push({ id: f.id, kind: "vuelo", lat: f.lat, lon: f.lon, name: f.place || f.title });
    const to = arrival(f);
    const next = trip[n + 1];
    // En una escala, la llegada y la próxima salida son el mismo punto.
    if (to && !(next && hasPlace(next) && distance(to, next) < SAME_AIRPORT)) out.push({ id: `${f.id}-llegada`, kind: "traslado", ...to, name: f.flight!.to });
  });
  const end = arrival(trip.at(-1)!);
  if (!end) return out;
  const stay = plan.find((i) => i.kind === "alojamiento" && i.date >= lastDay(trip) && hasPlace(i) && distance(i, end) < REACH);
  const goal = stay ? { name: stay.title, lat: stay.lat, lon: stay.lon } : place;
  if (goal.lat == null || goal.lon == null) return out;
  const point = { lat: goal.lat, lon: goal.lon };
  const far = distance(point, end);
  if (far > 1e3 && far < REACH) out.push({ id: "destino", kind: "traslado", ...point, name: goal.name });
  return out;
}

/** Cuánto falta para que salga, con el reloj del teléfono. */
export function departure(f: PlanItem, now = new Date()): { text: string; soon: boolean } | null {
  if (!f.time) return null;
  const minutes = Math.round((+new Date(`${f.date}T${f.time}:00`) - +now) / 60000);
  if (minutes <= 0) return null;
  if (minutes >= 48 * 60) return { text: t("Faltan {0} días", Math.floor(minutes / 1440)), soon: false };
  return { text: t("Sale en {0}", formatTime(minutes * 60)), soon: true };
}
/** Hora para estar en el aeropuerto, `hours` antes. Con el día, si es el anterior. */
export function beThere(f: PlanItem, hours: number): string {
  const at = new Date((stamp(f.date, f.time) - hours * 60) * 60000).toISOString();
  return `${at.slice(0, 10) === f.date ? "" : `${shortDay(at.slice(0, 10))}, `}${at.slice(11, 16)}`;
}
