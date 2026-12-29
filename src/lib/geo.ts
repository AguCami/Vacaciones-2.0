import type { PlanItem } from "./data";
import { lang, locale, region, t } from "./i18n";

export interface Point { lat: number; lon: number }
export interface Found extends Point { name: string; detail: string }
export type Search = (q: string, near: Point | null, signal: AbortSignal) => Promise<Found[]>;

export async function getJson(url: string, signal?: AbortSignal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const join = (...parts: (string | undefined)[]) => [...new Set(parts.filter(Boolean))].join(", ");

/* Ciudades, para el destino del viaje */

interface City extends Point { name: string; region: string; country: string; score: number }

const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const cone = ["AR", "BR", "UY", "CL", "PY", "BO"];
const nearby = new Set(cone.includes(region) ? cone : [region]);

async function cities(q: string, signal: AbortSignal): Promise<City[]> {
  const params = new URLSearchParams({ name: q, count: "10", language: lang });
  const { results = [] } = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${params}`, signal);
  return results
    .map((r: Record<string, any>): City => ({
      name: r.name, region: r.admin1 ?? "", country: r.country ?? "", lat: r.latitude, lon: r.longitude,
      // Primero las que se llaman igual, y las ciudades grandes; entre pueblos del mismo nombre, el de un país cercano.
      score: Math.log10((r.population ?? 0) + 1) + (nearby.has(r.country_code) ? 1.5 : 0) + (plain(r.name) === plain(q) ? 3 : 0),
    }))
    .sort((a: City, b: City) => b.score - a.score)
    // Dos pueblos con el mismo nombre en la misma provincia no se distinguen en la lista.
    .filter((c: City, i: number, all: City[]) => all.findIndex((o) => o.name === c.name && o.region === c.region && o.country === c.country) === i);
}
const toFound = (c: City): Found => ({ name: join(c.name, c.country), detail: join(c.region, c.country), lat: c.lat, lon: c.lon });

/** Entiende "Bombinhas", "Bombinhas, Brasil", "Bombinhas Brasil" y "Bombas y Bombinhas". */
export const searchCities: Search = async (q, near, signal) => {
  const found = await findCities(q, signal);
  // "Bombiñas": en portugués ese sonido se escribe con "nh". Si nada se llama justo así, se prueba también de esa forma.
  if (!/ñ/i.test(q) || found.some((f) => plain(f.name.split(",")[0]) === plain(q))) return found;
  return [...await searchCities(q.replace(/ñ/gi, "nh"), near, signal), ...found].slice(0, 6);
};
async function findCities(q: string, signal: AbortSignal): Promise<Found[]> {
  const whole = await cities(q, signal);
  if (whole.length) return whole.slice(0, 6).map(toFound);

  const parts = q.split(/\s*[,/&+]\s*|\s+(?:-|y|e)\s+/i).map((p) => p.trim()).filter((p) => p.length > 1).slice(0, 3);
  if (parts.length < 2) {
    // Sin coma, las últimas palabras pueden ser la provincia o el país.
    const words = q.split(/\s+/);
    for (let n = words.length - 1; n > 0 && n >= words.length - 2; n--) {
      const found = within(await cities(words.slice(0, n).join(" "), signal), words.slice(n).join(" "));
      if (found.length) return found.slice(0, 6).map(toFound);
    }
    return [];
  }

  const lists = await Promise.all(parts.map((p) => cities(p, signal)));
  const inRegion = within(lists[0], parts.slice(1).join(" "));
  if (inRegion.length) return inRegion.slice(0, 6).map(toFound);

  // Varios lugares: si hay uno de cada nombre en la misma zona, se ofrecen juntos.
  const [first, ...rest] = lists;
  for (const a of first) {
    const group = [a, ...rest.map((l) => l.find((b) => distance(a, b) < 150e3))];
    if (group.length < 2 || !group.every((c) => c !== undefined)) continue;
    const names = group.map((c) => c.name);
    const name = names.slice(0, -1).join(", ") + t(" y ") + names[names.length - 1];
    return [{ ...toFound(a), name: join(name, a.country) }, ...group.map(toFound)];
  }
  return lists.flatMap((l) => l.slice(0, 3)).slice(0, 6).map(toFound);
}
/** Las que quedan en la provincia o el país que se escribió. */
function within(list: City[], place: string): City[] {
  const words = plain(place).split(/\s+/);
  return list.filter((c) => { const area = plain(`${c.region} ${c.country}`).split(/\s+/); return words.every((w) => area.some((x) => x.startsWith(w))); });
}

/**
 * Lugares y direcciones, para las paradas. Son servidores comunitarios que piden pocas
 * consultas, y Nominatim prohíbe buscar con cada letra: se llama solo al tocar "Buscar".
 */
export const searchPlaces: Search = async (q, near, signal) => {
  let answered = false;
  try {
    const found = await nominatim(q, near, signal);
    if (found.length) return found;
    answered = true;
  } catch (error) {
    if (signal.aborted) throw error;
  }
  try {
    return await photon(q, near, signal);
  } catch (error) {
    // Alcanza con que uno haya contestado que no existe.
    if (answered && !signal.aborted) return [];
    throw error;
  }
};

async function photon(q: string, near: Point | null, signal: AbortSignal): Promise<Found[]> {
  const params = new URLSearchParams({ q, limit: "6" });
  if (near) {
    params.set("lat", String(near.lat));
    params.set("lon", String(near.lon));
  }
  const { features } = await getJson(`https://photon.komoot.io/api/?${params}`, signal);
  return features.map((f: any) => {
    const p = f.properties;
    const street = [p.street, p.housenumber].filter(Boolean).join(" ");
    const [lon, lat] = f.geometry.coordinates;
    return { name: p.name || street || p.city || q, detail: join(p.name ? street : "", p.city, p.state, p.country), lat, lon };
  });
}

async function nominatim(q: string, near: Point | null, signal: AbortSignal): Promise<Found[]> {
  const params = new URLSearchParams({ q, format: "jsonv2", addressdetails: "1", limit: "10", "accept-language": lang });
  if (near) params.set("viewbox", [near.lon - 1, near.lat + 1, near.lon + 1, near.lat - 1].join(","));
  const list: any[] = await getJson(`https://nominatim.openstreetmap.org/search?${params}`, signal);
  const found = list.map((r) => {
    const a = r.address ?? {};
    const street = [a.road, a.house_number].filter(Boolean).join(" ");
    const name = r.name || street || r.display_name.split(", ")[0];
    const detail = join(name === street ? "" : street, a.city ?? a.town ?? a.village ?? a.municipality, a.state, a.country);
    return { name, detail, lat: Number(r.lat), lon: Number(r.lon) };
  });
  // Un mismo lugar suele venir varias veces: la entrada, el edificio, la parada.
  return found.filter((f, i) => found.findIndex((g) => g.name === f.name && g.detail === f.detail) === i).slice(0, 6);
}

/* Rutas */

export type Mode = "auto" | "pie";
export type Stop = PlanItem & Point;
export interface Leg { meters: number; seconds: number }
export interface Path { line: [number, number][]; legs: Leg[] }

export const hasPlace = (i: PlanItem): i is Stop => i.lat != null && i.lon != null;

/**
 * Corta el recorrido después de cada vuelo: del aeropuerto de salida al próximo punto se va
 * volando, no tiene sentido pedir una ruta por calles.
 */
export function roadSections<T extends Pick<PlanItem, "kind">>(stops: T[]): T[][] {
  const out: T[][] = [[]];
  for (const s of stops) {
    out[out.length - 1].push(s);
    if (s.kind === "vuelo") out.push([]);
  }
  return out.filter((s) => s.length > 0);
}

export function distance(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371e3 * Math.asin(Math.sqrt(h));
}

/** Vuelos que salen lejos de las demás paradas: si entran en el encuadre, el resto se encima. */
export function farFlights(stops: Stop[]): Set<string> {
  const ground = stops.filter((s) => s.kind !== "vuelo");
  return new Set(
    stops.filter((s) => s.kind === "vuelo" && ground.length > 0 && ground.every((g) => distance(s, g) > 150e3)).map((s) => s.id),
  );
}

const servers: Record<Mode, string[]> = {
  auto: ["https://routing.openstreetmap.de/routed-car", "https://router.project-osrm.org"],
  pie: ["https://routing.openstreetmap.de/routed-foot"],
};

const STORE = "rutas-2";
const MAX_STORED = 40;
/** El trazo se guarda codificado: así un viaje de 2000 km ocupa unos 70 KB. */
type Stored = [key: string, path: { shape: string; legs: Leg[] }][];
function stored(): Stored {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "[]");
  } catch {
    return [];
  }
}
function remember(key: string, path: Stored[number][1]) {
  try {
    localStorage.removeItem("rutas");
    localStorage.setItem(STORE, JSON.stringify([[key, path], ...stored().filter(([k]) => k !== key)].slice(0, MAX_STORED)));
  } catch {
    // Sin espacio: la ruta se vuelve a pedir la próxima vez.
  }
}
export const clearRoutes = () => localStorage.removeItem(STORE);

/** Abre Google Maps con el recorrido completo. */
export function googleLink(points: Point[]): string {
  const at = points.map((p) => `${p.lat},${p.lon}`);
  const params = new URLSearchParams({ api: "1", origin: at[0], destination: at[at.length - 1], travelmode: "driving" });
  if (at.length > 2) params.set("waypoints", at.slice(1, -1).join("|"));
  return `https://www.google.com/maps/dir/?${params}`;
}
/** En qué lugar de la lista de paradas va una nueva para desviarse lo menos posible. */
export function bestSlot(points: Point[], p: Point): number {
  const detour = points.slice(1).map((b, i) => distance(points[i], p) + distance(p, b) - distance(points[i], b));
  return detour.indexOf(Math.min(...detour));
}

// Los servidores son comunitarios y piden no pasar de una consulta por segundo.
let queue: Promise<unknown> = Promise.resolve();
let last = 0;
export function polite<T>(task: () => Promise<T>, signal: AbortSignal): Promise<T> {
  const run = queue.then(async () => {
    signal.throwIfAborted();
    await new Promise((r) => setTimeout(r, Math.max(0, last + 1100 - Date.now())));
    signal.throwIfAborted();
    last = Date.now();
    return task();
  });
  queue = run.catch(() => {});
  return run;
}

/** Trazo en el formato "polyline" de Google, con 5 decimales. */
export function decode(shape: string): [number, number][] {
  const out: [number, number][] = [];
  const now = [0, 0];
  for (let i = 0; i < shape.length;) {
    for (const axis of [0, 1]) {
      let value = 0, shift = 0, c;
      do {
        c = shape.charCodeAt(i++) - 63;
        value |= (c & 31) << shift;
        shift += 5;
      } while (c >= 32);
      now[axis] += value & 1 ? ~(value >> 1) : value >> 1;
    }
    out.push([now[0] / 1e5, now[1] / 1e5]);
  }
  return out;
}

/** Ruta por calles que pasa por todos los puntos en orden. Queda guardada para verla sin señal. */
export async function route(points: Point[], mode: Mode, signal: AbortSignal): Promise<Path> {
  const coords = points.map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(";");
  const key = `${mode}:${coords}`;
  const hit = stored().find(([k]) => k === key);
  if (hit) return { line: decode(hit[1].shape), legs: hit[1].legs };

  const params = "overview=full&geometries=polyline&steps=false";
  let failure: unknown;
  for (const server of servers[mode]) {
    try {
      const data = await polite(() => getJson(`${server}/route/v1/driving/${coords}?${params}`, signal), signal);
      // Si no hay camino por tierra, el servidor lleva la llegada a la calle más cercana, aunque esté en otro continente.
      if (data.waypoints?.some((w: { distance: number }) => w.distance > 50e3)) throw new Error("Sin camino por tierra");
      const best = data.routes[0];
      const path = {
        shape: best.geometry as string,
        legs: best.legs.map((l: { distance: number; duration: number }) => ({ meters: l.distance, seconds: l.duration })),
      };
      remember(key, path);
      return { line: decode(path.shape), legs: path.legs };
    } catch (error) {
      if (signal.aborted) throw error;
      failure = error;
    }
  }
  throw failure;
}

export const formatLeg = ({ meters, seconds }: Leg) => `${formatTime(seconds)} · ${formatDistance(meters)}`;
export function formatTime(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}
export function formatDistance(meters: number): string {
  if (meters < 950) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return `${km.toLocaleString(locale, { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

/** Abre Waze (o su web) con la navegación lista hacia el punto. */
export const wazeLink = ({ lat, lon }: Point) => `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
