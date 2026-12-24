import { useEffect, useRef, useState } from "react";
import { Fuel, UtensilsCrossed } from "lucide-react";
import { MAX_VIA, setRoute, type Route } from "../lib/data";
import { mergeStops, roadLength, servicesAlong, type Need, type Road, type Service } from "../lib/road";
import { save } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { Choice, Sheet, useCloseSheet } from "./ui";

const km = (n: number) => `${Math.round(n).toLocaleString("es-AR")} km`;

/** Sugiere estaciones de servicio o lugares para comer sobre el camino. */
export function ServicesSheet({ road, onClose }: { road: Road; onClose: () => void }) {
  return <Sheet title="Paradas sobre la ruta" onClose={onClose} tall><Services road={road} /></Sheet>;
}

function Services({ road }: { road: Road }) {
  const { trip } = useTripData();
  const close = useCloseSheet();
  const route = trip.route as Route;
  const via = route.via ?? [];
  const room = MAX_VIA - via.length;
  const [need, setNeed] = useState<Need>("fuel");
  const [every, setEvery] = useState("350");
  const [found, setFound] = useState<Service[] | null>(null);
  const [chosen, setChosen] = useState(new Set<number>());
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  function change(set: () => void) {
    request.current?.abort();
    set();
    setFound(null);
    setProgress(null);
    setError(false);
  }
  async function search() {
    const control = (request.current = new AbortController());
    setError(false);
    setProgress(0);
    try {
      const list = await servicesAlong(road, need, Number(every), via, control.signal, setProgress);
      if (control.signal.aborted) return;
      const isNew = (s: Service) => !via.some((v) => v.lat === s.place.lat && v.lon === s.place.lon);
      setFound(list);
      setChosen(new Set(list.map((_, i) => i).filter((i) => isNew(list[i])).slice(0, room)));
    } catch (e) {
      if (control.signal.aborted) return;
      console.warn("Paradas sobre la ruta", e);
      setError(true);
    }
    setProgress(null);
  }
  function add() {
    save(setRoute(trip, { ...route, via: mergeStops(road, via, found!.filter((_, i) => chosen.has(i))) }));
    close();
  }
  const toggle = (i: number) => setChosen((s) => { const next = new Set(s); if (!next.delete(i)) next.add(i); return next; });
  const busy = progress != null;
  const fuel = need === "fuel";
  const tail = found?.length ? roadLength(road) - found[found.length - 1].km : 0;

  return (
    <>
      <div className="sheet-body form">
        <Choice label="Qué buscan" value={need} onChange={(n) => change(() => setNeed(n))} options={[
          { value: "fuel", label: "Nafta", icon: <Fuel size={18} aria-hidden /> },
          { value: "restaurant", label: "Comer", icon: <UtensilsCrossed size={18} aria-hidden /> },
        ]} />
        <div className="field">
          <span className="field-label" aria-hidden>{fuel ? "Cargar cada" : "Parar cada"}</span>
          <Choice label={fuel ? "Cargar cada" : "Parar cada"} value={every} onChange={(e) => change(() => setEvery(e))} options={["200", "250", "300", "350", "400"].map((n) => ({ value: n, label: `${n} km` }))} />
        </div>
        {!found && <p className="muted">{fuel ? "Es la distancia máxima entre cargas. Elegí menos de lo que rinde el tanque, para no llegar justo." : "Es la distancia máxima entre una parada y la otra."}</p>}
        {busy && <p role="status">Buscando sobre la ruta… {Math.round(progress! * 100)}%</p>}
        {error && <p className="error" role="alert">El buscador no respondió. Probá de nuevo en un rato.</p>}
        {found?.length === 0 && <p role="status">No encontramos {fuel ? "estaciones" : "lugares"} cargados en el mapa sobre esta ruta.</p>}
        {!!found?.length && (
          <>
            <div>
              {found.map((s, i) => (
                <label key={i} className="idea">
                  <input type="checkbox" checked={chosen.has(i)} disabled={!chosen.has(i) && chosen.size >= room} onChange={() => toggle(i)} />
                  <span className="stop-text">
                    <strong>{s.place.name}</strong>
                    <small>Kilómetro {Math.round(s.km).toLocaleString("es-AR")}, a {km(s.gap)} de la anterior</small>
                    {s.gap > Number(every) + 1 && <small className="notes">Tramo largo: no encontramos otra antes.</small>}
                  </span>
                </label>
              ))}
            </div>
            <p className="muted">De la última hasta la llegada quedan {km(tail)}. Los datos son de OpenStreetMap: confirmen que esté abierta{fuel ? " y si tiene baño" : ""}.</p>
            {room < found.length && <p className="muted">Entran hasta {MAX_VIA} paradas en total.</p>}
          </>
        )}
      </div>
      <div className="sheet-foot">
        {found?.length
          ? <button type="button" className="btn btn-primary btn-wide" onClick={add} disabled={!chosen.size}>Agregar {chosen.size === 1 ? "1 parada" : `${chosen.size} paradas`}</button>
          : <button type="button" className="btn btn-primary btn-wide" onClick={search} disabled={busy}>{busy ? "Buscando…" : fuel ? "Buscar estaciones" : "Buscar lugares"}</button>}
      </div>
    </>
  );
}
