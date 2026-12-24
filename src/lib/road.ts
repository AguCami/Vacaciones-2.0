import type { Place } from "./data";
import { distance, getJson, polite, type Point } from "./geo";

/** Un camino con los kilómetros acumulados en cada punto. */
export interface Road { line: [number, number][]; km: number[] }

export function measure(line: [number, number][]): Road {
  const km = [0];
  for (let i = 1; i < line.length; i++) km.push(km[i - 1] + distance(at(line[i - 1]), at(line[i])) / 1000);
  return { line, km };
}
const at = ([lat, lon]: [number, number]): Point => ({ lat, lon });
export const roadLength = ({ km }: Road) => km[km.length - 1] ?? 0;

/** El punto del camino más cercano: a cuántos metros está y en qué kilómetro. */
export function along({ line, km }: Road, p: Point, from = 0, to = Infinity): { off: number; km: number } {
  const kx = Math.cos((p.lat * Math.PI) / 180);
  let best = { off: Infinity, km: 0 };
  for (let i = 1; i < line.length; i++) {
    if (km[i] < from || km[i - 1] > to) continue;
    const [aLat, aLon] = line[i - 1], [bLat, bLon] = line[i];
    const bx = (bLon - aLon) * kx, by = bLat - aLat, px = (p.lon - aLon) * kx, py = p.lat - aLat;
    const size = bx * bx + by * by;
    const t = size ? Math.max(0, Math.min(1, (px * bx + py * by) / size)) : 0;
    const off = Math.hypot(px - t * bx, py - t * by) * 111195;
    if (off < best.off) best = { off, km: km[i - 1] + t * (km[i] - km[i - 1]) };
  }
  return best;
}

/** Dónde está el kilómetro pedido. */
export function pointAt({ line, km }: Road, want: number): Point {
  let lo = 0, hi = line.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (km[mid] <= want) lo = mid; else hi = mid;
  }
  const t = km[hi] > km[lo] ? Math.max(0, Math.min(1, (want - km[lo]) / (km[hi] - km[lo]))) : 0;
  const [aLat, aLon] = line[lo], [bLat, bLon] = line[hi];
  return { lat: aLat + t * (bLat - aLat), lon: aLon + t * (bLon - aLon) };
}
/** Hacia dónde mira el auto: según el rumbo general, no la curva de esa cuadra. */
export function headsWest(road: Road, now: number): boolean {
  const ahead = Math.max(5, roadLength(road) * 0.03);
  const from = Math.min(now, roadLength(road) - ahead);
  return pointAt(road, from + ahead).lon < pointAt(road, from).lon;
}

/* Estaciones y lugares para comer sobre el camino */

export type Need = "fuel" | "restaurant";
export interface Service { place: Place; km: number; /** Kilómetros desde la carga anterior. */ gap: number }
const STEP = 40;
const ON_ROAD = 400;
const NEAR_STOP = 10;
const known = new Map<string, Service[]>();

/**
 * Una parada cada `every` km como mucho. Desde ese límite se retrocede por el camino hasta
 * encontrar una, y si ya hay una parada elegida a mano en esa zona, se busca ahí. Son pocas consultas y solo al tocar el botón: el servidor es comunitario.
 */
export async function servicesAlong(road: Road, need: Need, every: number, stops: Place[], signal: AbortSignal, onStep: (done: number) => void): Promise<Service[]> {
  const total = roadLength(road);
  const planned = stops.map((p) => along(road, p as Point).km);
  const id = `${need}:${every}:${total.toFixed(1)}:${road.line[0]}:${planned.map(Math.round)}`;
  const hit = known.get(id);
  if (hit) return hit;
  const out: Service[] = [];
  let last = 0, limit = every;
  while (limit < total) {
    onStep(limit / total);
    let found: Omit<Service, "gap"> | null = null;
    const stop = Math.max(...planned.filter((k) => k > last + every * 0.5 && k <= limit));
    if (stop > 0) found = await farthest(road, need, Math.max(last, stop - NEAR_STOP), Math.min(limit, stop + NEAR_STOP), signal);
    for (let hi = limit; !found && hi > last + every * 0.35; hi -= STEP) found = await farthest(road, need, Math.max(last, hi - STEP), hi, signal);
    if (found) {
      out.push({ ...found, gap: found.km - last });
      last = found.km;
      limit = last + every;
    } else {
      // Nada cargado en el mapa por ahí: se sigue, y el tramo largo queda a la vista en `gap`.
      limit += STEP * 2;
    }
  }
  known.set(id, out);
  return out;
}

async function farthest(road: Road, need: Need, lo: number, hi: number, signal: AbortSignal) {
  const part = road.line.filter((_, i) => road.km[i] >= lo && road.km[i] <= hi);
  const ends = [pointAt(road, lo), pointAt(road, hi)];
  const lats = [...part.map((p) => p[0]), ...ends.map((p) => p.lat)], lons = [...part.map((p) => p[1]), ...ends.map((p) => p.lon)];
  const edge = 0.005;
  const params = new URLSearchParams({
    amenity: need, format: "jsonv2", addressdetails: "1", limit: "40", bounded: "1", "accept-language": "es",
    viewbox: [Math.min(...lons) - edge, Math.max(...lats) + edge, Math.max(...lons) + edge, Math.min(...lats) - edge].map((n) => n.toFixed(4)).join(","),
  });
  const url = `https://nominatim.openstreetmap.org/search?${params}`;
  const ask = () => polite<any[]>(() => getJson(url, signal), signal);
  const list = await ask().catch((e) => { if (signal.aborted) throw e; return ask(); });
  const near = list
    .map((r) => {
      const a = r.address ?? {};
      const town = (a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? "").replace(/^Munic[ií]pio de(l)? /i, "");
      const name = [r.name || (need === "fuel" ? "Estación de servicio" : "Restaurante"), town].filter(Boolean).join(", ").slice(0, 120);
      const place = { name, lat: Number(r.lat), lon: Number(r.lon) };
      return { place, named: !!r.name, ...along(road, place, lo, hi) };
    })
    .filter((s) => s.off <= ON_ROAD)
    .sort((a, b) => Number(b.named) - Number(a.named) || b.km - a.km);
  return near[0] ? { place: near[0].place, km: near[0].km } : null;
}

/** Suma paradas nuevas entre las que ya había, según el kilómetro de cada una. */
export function mergeStops(road: Road, via: Place[], added: Service[]): Place[] {
  const all = via.map((place) => ({ place, km: along(road, place as Point).km }));
  for (const s of added) {
    const i = all.findIndex((x) => x.km > s.km);
    all.splice(i < 0 ? all.length : i, 0, s);
  }
  return all.map((x) => x.place);
}
