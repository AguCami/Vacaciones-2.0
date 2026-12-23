const parse = (d: string) => new Date(`${d}T00:00:00Z`);
const fmt = (d: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-AR", { ...o, timeZone: "UTC" }).format(parse(d));

/** Fecha local de hoy en formato AAAA-MM-DD. */
export function today(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
export const daysBetween = (a: string, b: string) => Math.round((+parse(b) - +parse(a)) / 864e5);
export const addDays = (d: string, n: number) => new Date(+parse(d) + n * 864e5).toISOString().slice(0, 10);
export const longDay = (d: string) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
export const shortDay = (d: string) => fmt(d, { day: "numeric", month: "short" });
export const weekday = (d: string) => fmt(d, { weekday: "short" });
export const range = (a: string, b: string) =>
  `${a === b ? "" : `${shortDay(a)} – `}${shortDay(b)} ${b.slice(0, 4)}`;

export function countdown(start: string, end: string, now = today()): { big: string; small: string } {
  const toStart = daysBetween(now, start);
  if (toStart > 1) return { big: String(toStart), small: "días para salir" };
  if (toStart === 1) return { big: "Mañana", small: "empieza el viaje" };
  if (now > end) return { big: "Listo", small: "el viaje terminó" };
  return { big: `Día ${1 - toStart}`, small: `de ${daysBetween(start, end) + 1}` };
}
