import { BedDouble, Car, Plane, Ticket, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { PlanItem, PlanKind, Trip } from "./data";
import { addDays, daysBetween, today } from "./dates";
import { t } from "./i18n";

export const kinds: Record<PlanKind, { label: string; Icon: LucideIcon; placeLabel: string; example: string }> = {
  actividad: { label: t("Actividad"), Icon: Ticket, placeLabel: t("Lugar"), example: t("Excursión al cerro") },
  comida: { label: t("Comida"), Icon: UtensilsCrossed, placeLabel: t("Lugar"), example: t("Cena de bienvenida") },
  alojamiento: { label: t("Alojamiento"), Icon: BedDouble, placeLabel: t("Dirección"), example: t("Hotel, check-in") },
  vuelo: { label: t("Vuelo"), Icon: Plane, placeLabel: t("Aeropuerto de salida"), example: t("AR1670 a Bariloche") },
  traslado: { label: t("Traslado"), Icon: Car, placeLabel: t("Punto de salida"), example: t("Retirar el auto") },
};
export const kindOrder: PlanKind[] = ["actividad", "comida", "alojamiento", "vuelo", "traslado"];

/** Lo que hay que tener a mano: vuelos, alojamientos y todo lo que tenga código. */
export const isBooking = (i: PlanItem) => i.kind === "vuelo" || i.kind === "alojamiento" || i.code !== "";

export function dayNumber(trip: Trip, date: string): string | null {
  return date >= trip.startDate && date <= trip.endDate ? t("Día {0}", daysBetween(trip.startDate, date) + 1) : null;
}
/** Fecha sugerida para algo nuevo: hoy si estamos de viaje, o el primer día. */
export function defaultDate(trip: Trip): string {
  const now = today();
  return now >= trip.startDate && now <= trip.endDate ? now : trip.startDate;
}
export function nextItem(plan: PlanItem[], now = new Date()): PlanItem | undefined {
  const day = today(now);
  const time = now.toTimeString().slice(0, 5);
  return plan.find((i) => i.date > day || (i.date === day && (!i.time || i.time >= time)));
}
export function relativeDay(date: string, now = today()): string | null {
  return date === now ? t("Hoy") : date === addDays(now, 1) ? t("Mañana") : null;
}

/** Acepta "www.sitio.com" y devuelve una dirección completa, o null si no es una web. */
export function normalizeLink(raw: string): string | null {
  const text = raw.trim();
  if (!text) return "";
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/]+:\d/.test(text) ? text : `https://${text}`);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}
