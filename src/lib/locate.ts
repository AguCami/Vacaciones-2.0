import { updateDoc, type DocumentReference } from "firebase/firestore";
import type { PlanKind, Trip } from "./data";
import { distance, searchPlaces, type Point } from "./geo";

/** Busca las ubicaciones de a una por segundo, como pide el servidor de mapas. */
export async function locate(items: { ref: DocumentReference; search: string; kind?: PlanKind; /** Es el aeropuerto de llegada. */ to?: boolean }[], trip: Trip) {
  const { route, place } = trip;
  const [near = null, ...others] = [place, route?.from, ...(route?.via ?? []), route?.to].filter((p) => p?.lat != null && p.lon != null) as Point[];
  for (const { ref, search, kind, to } of items) {
    try {
      const [found] = await searchPlaces(search, near, new AbortController().signal);
      // Lejos del destino y del camino es otro lugar con el mismo nombre: mejor sin ubicar que mal ubicado. Los vuelos salen de cualquier lado.
      if (found && (!near || kind === "vuelo" || [near, ...others].some((p) => distance(found, p) < 200e3))) await updateDoc(ref, to ? { "flight.lat": found.lat, "flight.lon": found.lon } : { lat: found.lat, lon: found.lon });
    } catch (error) {
      console.warn("Sin ubicar", error);
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
}
