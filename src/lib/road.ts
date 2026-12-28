import { brandOf } from "./brands";
import type { Place } from "./data";
import { distance, getJson, polite, type Point } from "./geo";
import { lang, t } from "./i18n";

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

const seen = new Map<string, string>();
/** Por qué países pasa la ruta: se pregunta en cinco puntos. */
export async function countriesOn(road: Road, signal: AbortSignal): Promise<string[]> {
  const out: string[] = [];
  for (const part of [0, 0.25, 0.5, 0.75, 1]) {
    const p = pointAt(road, roadLength(road) * part);
    const at = `lat=${p.lat.toFixed(2)}&lon=${p.lon.toFixed(2)}`;
    if (!seen.has(at)) {
      const r = await polite(() => getJson(`https://nominatim.openstreetmap.org/reverse?${at}&zoom=3&format=jsonv2`, signal), signal);
      seen.set(at, r.address?.country_code ?? "");
    }
    out.push(seen.get(at)!);
  }
  return [...new Set(out.filter(Boolean))];
}

/* Estaciones, cargadores y lugares para comer sobre el camino */

export type Need = "fuel" | "gnc" | "charging_station" | "restaurant";
export interface Spot { place: Place; km: number; brand: string; named: boolean; /** El mapa dice que vende GNC. */ gnc?: boolean }
export interface Service extends Spot {
  /** Kilómetros desde la carga anterior. */
  gap: number;
  /** Todas las que aparecieron en el tramo, de la más lejana a la más cercana. */
  options: Spot[];
  /** Hasta qué kilómetro hacia atrás se buscó. */
  from: number;
}
const STEP = 40;
const ON_ROAD = 400;
const NEAR_STOP = 10;
const FULL = 40;

const same = (a: Spot, b: Spot) => a.place.lat === b.place.lat && a.place.lon === b.place.lon;
export function joinSpots(a: Spot[], b: Spot[]): Spot[] {
  return [...a, ...b.filter((x) => !a.some((y) => same(x, y)))].sort((x, y) => y.km - x.km);
}
/** 2: la marca pedida (o cualquiera conocida, si no pidieron). 1: conocida o con nombre. 0: el resto. Con GNC, primero las que lo venden. */
function rank(s: Spot, need: Need, brands: string[]): number {
  if (need === "gnc") return s.gnc ? 2 : s.brand ? 1 : 0;
  if (need !== "fuel") return s.named ? 2 : 0;
  if (!s.brand) return 0;
  return !brands.length || brands.includes(s.brand) ? 2 : 1;
}
const best = (list: Spot[], need: Need, brands: string[]) =>
  [...list].sort((a, b) => rank(b, need, brands) - rank(a, need, brands) || Number(b.named) - Number(a.named) || b.km - a.km)[0];

export interface Search { road: Road; need: Need; every: number; brands: string[]; stops: Place[] }

/**
 * Una parada cada `every` km como mucho, a partir de las ya elegidas (`start`). Desde ese límite se
 * retrocede por el camino hasta dar con una de la marca pedida; si no aparece, queda la mejor de las otras.
 * Si hay una parada elegida a mano en esa zona, se busca ahí. Son pocas consultas y solo al tocar el botón: el servidor es comunitario.
 */
export async function servicesAlong({ road, need, every, brands, stops }: Search, start: Service[], signal: AbortSignal, onStep: (done: number) => void): Promise<Service[]> {
  const total = roadLength(road);
  const planned = stops.map((p) => along(road, p as Point).km);
  const out = [...start];
  let last = out[out.length - 1]?.km ?? 0, limit = last + every;
  while (limit < total) {
    onStep(limit / total);
    let options: Spot[] = [], from = limit;
    const stop = Math.max(...planned.filter((k) => k > last + every * 0.5 && k <= limit));
    if (stop > 0) {
      from = Math.max(last, stop - NEAR_STOP);
      options = await spots(road, need, from, Math.min(limit, stop + NEAR_STOP), signal);
    }
    if (!options.length) {
      for (let hi = limit; hi > last + every * (options.length ? 0.5 : 0.35); hi -= STEP) {
        from = Math.max(last, hi - STEP);
        options = joinSpots(options, await spots(road, need, from, hi, signal));
        if (options.some((s) => rank(s, need, brands) === 2)) break;
      }
    }
    if (options.length) {
      const found = best(options, need, brands);
      out.push({ ...found, gap: found.km - last, options, from });
      last = found.km;
      limit = last + every;
    } else {
      // Nada cargado en el mapa por ahí: se sigue, y el tramo largo queda a la vista en `gap`.
      limit += STEP * 2;
    }
  }
  return out;
}

/** Cambia una parada por otra del mismo tramo. Las siguientes se recalculan solo si ya no alcanzan. */
export async function swapService(search: Search, list: Service[], i: number, spot: Spot, signal: AbortSignal, onStep: (done: number) => void): Promise<Service[]> {
  const kept = [...list.slice(0, i), { ...list[i], ...spot, gap: spot.km - (list[i - 1]?.km ?? 0) }];
  const next = list[i + 1];
  const end = next?.km ?? roadLength(search.road);
  if (end - spot.km <= search.every) return next ? [...kept, { ...next, gap: next.km - spot.km }, ...list.slice(i + 2)] : kept;
  return servicesAlong(search, kept, signal, onStep);
}

/** Más opciones para una parada, retrocediendo hasta que aparezca alguna o se llegue a la anterior. */
export async function moreSpots({ road, need }: Search, list: Service[], i: number, signal: AbortSignal): Promise<Service> {
  const floor = list[i - 1]?.km ?? 0;
  let { options, from } = list[i];
  const before = options.length;
  while (from > floor + 1 && options.length === before) {
    const hi = from;
    from = Math.max(floor, hi - STEP);
    options = joinSpots(options, await spots(road, need, from, hi, signal));
  }
  // La anterior no es una opción: ya paran ahí.
  return { ...list[i], options: options.filter((s) => s.km > floor + 0.1), from };
}

const known = new Map<string, any[]>();
async function spots(road: Road, need: Need, lo: number, hi: number, signal: AbortSignal): Promise<Spot[]> {
  const part = road.line.filter((_, i) => road.km[i] >= lo && road.km[i] <= hi);
  const ends = [pointAt(road, lo), pointAt(road, hi)];
  const lats = [...part.map((p) => p[0]), ...ends.map((p) => p.lat)], lons = [...part.map((p) => p[1]), ...ends.map((p) => p.lon)];
  const edge = 0.005;
  const params = new URLSearchParams({
    amenity: need === "gnc" ? "fuel" : need, format: "jsonv2", addressdetails: "1", extratags: "1", limit: String(FULL), bounded: "1", "accept-language": lang,
    viewbox: [Math.min(...lons) - edge, Math.max(...lats) + edge, Math.max(...lons) + edge, Math.min(...lats) - edge].map((n) => n.toFixed(4)).join(","),
  });
  const url = `https://nominatim.openstreetmap.org/search?${params}`;
  let list = known.get(url);
  if (!list) {
    const ask = () => polite<any[]>(() => getJson(url, signal), signal);
    list = await ask().catch((e) => { if (signal.aborted) throw e; return ask(); });
    known.set(url, list);
  }
  // En una ciudad grande la respuesta viene cortada: se mira por mitades.
  if (list.length >= FULL && hi - lo > STEP / 4) {
    const mid = (lo + hi) / 2;
    return joinSpots(await spots(road, need, mid, hi, signal), await spots(road, need, lo, mid, signal));
  }
  return list
    .map((r) => {
      const a = r.address ?? {};
      const town = (a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? "").replace(/^Munic[ií]pio de(l)? /i, "");
      const station = need === "fuel" || need === "gnc";
      const brand = station ? brandOf(r.name, r.extratags?.brand) : "";
      const own = r.name || (station ? t("Estación de servicio") : need === "charging_station" ? t("Cargador") : t("Restaurante"));
      const title = brand && !brandOf(r.name) && r.name !== brand ? (r.name ? `${brand} (${r.name})` : brand) : own;
      const place = { name: [title, town].filter(Boolean).join(", ").slice(0, 120), lat: Number(r.lat), lon: Number(r.lon) };
      return { place, brand, named: !!(r.name || brand), gnc: r.extratags?.["fuel:cng"] === "yes", ...along(road, place, lo, hi) };
    })
    .filter((s) => s.off <= ON_ROAD)
    .map(({ off: _, ...s }) => s)
    .sort((a, b) => b.km - a.km);
}

/** Suma paradas nuevas entre las que ya había, según el kilómetro de cada una. */
export function mergeStops(road: Road, via: Place[], added: { place: Place; km: number }[]): Place[] {
  const all = via.map((place) => ({ place, km: along(road, place as Point).km }));
  for (const s of added) {
    const i = all.findIndex((x) => x.km > s.km);
    all.splice(i < 0 ? all.length : i, 0, s);
  }
  return all.map((x) => x.place);
}
