import { useEffect, useState, type FormEvent } from "react";
import { Plane } from "lucide-react";
import { MAX_VIA, setRoute, type Place, type Route } from "../lib/data";
import { bestSlot, searchCities, searchPlaces, type Point } from "../lib/geo";
import { save } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { PlaceField } from "./PlaceField";
import { Sheet, useCloseSheet } from "./ui";
import { t } from "../lib/i18n";

const clean = (p: Place): Place => ({ name: p.name.trim(), lat: p.lat, lon: p.lon });

/** Cómo llegar: lo define quien creó el viaje y lo ve todo el grupo. */
export function TrekSheet({ onClose, onFlight }: { onClose: () => void; onFlight: () => void }) {
  return <Sheet title={t("Cómo llegar")} onClose={onClose}><TrekForm onFlight={onFlight} /></Sheet>;
}

function TrekForm({ onFlight }: { onFlight: () => void }) {
  const { trip } = useTripData();
  const close = useCloseSheet();
  const [from, setFrom] = useState<Place>(trip.route?.from ?? { name: "", lat: null, lon: null });
  const [to, setTo] = useState<Place>(trip.route?.to ?? trip.place);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const near = trip.place.lat != null && trip.place.lon != null ? { lat: trip.place.lat, lon: trip.place.lon } : null;

  // El destino del viaje pudo quedar escrito sin ubicar: se propone el primero que aparece, y se puede cambiar.
  useEffect(() => {
    if (to.lat != null) return;
    const control = new AbortController();
    searchCities(to.name, null, control.signal).then(([f]) => {
      if (f && !control.signal.aborted) setTo((now) => (now === to ? { name: f.name, lat: f.lat, lon: f.lon } : now));
    }).catch(() => {});
    return () => control.abort();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (from.lat == null) return setError(true);
    let end = to;
    if (end.lat == null && end.name === trip.place.name) {
      // La búsqueda del comienzo pudo haber fallado: se intenta una vez más.
      setBusy(true);
      const [f] = await searchCities(end.name, null, AbortSignal.timeout(10000)).catch(() => []);
      setBusy(false);
      if (f) end = { name: f.name, lat: f.lat, lon: f.lon };
    }
    if (end.lat == null) return setError(true);
    save(setRoute(trip, { ...trip.route, from: clean(from), to: clean(end) }));
    close();
  }

  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        <button type="button" className="link-btn" onClick={onFlight}><Plane size={16} aria-hidden />{t(" ¿Van en avión? Cargá el vuelo")}</button>
        <PlaceField label={t("Salen de")} placeholder={t("Ciudad o dirección")} value={from} onChange={(p) => { setFrom(p); setError(false); }} search={searchCities} live required />
        <PlaceField label={t("Llegan a")} placeholder={t("Ciudad o dirección")} value={to} onChange={(p) => { setTo(p); setError(false); }} search={searchPlaces} pickFrom={near} required />
        {trip.route && <button type="button" className="link-btn" onClick={() => { save(setRoute(trip, null)); close(); }}>{t("Quitar la ruta")}</button>}
        <p className="muted">{t("La ve todo el grupo. Solo vos, que creaste el viaje, podés cambiarla.")}</p>
        {error && <p className="error" role="alert">{t("Falta ubicar un lugar: buscalo y elegilo de la lista.")}</p>}
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary btn-wide" disabled={busy}>{busy ? t("Buscando…") : t("Guardar ruta")}</button>
      </div>
    </form>
  );
}

/** Una parada del camino. Sin `index`, agrega una nueva. */
export function ViaSheet({ index, onClose }: { index?: number; onClose: () => void }) {
  return <Sheet title={index == null ? t("Parada en el camino") : t("Editar parada")} onClose={onClose}><ViaForm index={index} /></Sheet>;
}

function ViaForm({ index }: { index?: number }) {
  const { trip } = useTripData();
  const close = useCloseSheet();
  const route = trip.route as Route;
  const via = route.via ?? [];
  const [stop, setStop] = useState<Place>(index == null ? { name: "", lat: null, lon: null } : via[index]);
  const [error, setError] = useState(false);
  // Al marcar en el mapa se parte de la mitad del camino.
  const middle = { lat: (route.from.lat! + route.to.lat!) / 2, lon: (route.from.lon! + route.to.lon!) / 2 };

  function store(next: Place[]) {
    save(setRoute(trip, { ...route, via: next }));
    close();
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (stop.lat == null) return setError(true);
    const next = clean(stop);
    if (index != null) return store(via.with(index, next));
    store(via.toSpliced(bestSlot([route.from, ...via, route.to] as Point[], next as Point), 0, next));
  }
  const move = (to: number) => store(via.toSpliced(index!, 1).toSpliced(to, 0, via[index!]));

  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        <PlaceField label={t("Dónde paran")} placeholder={t("Ciudad o dirección")} value={stop} onChange={(p) => { setStop(p); setError(false); }} search={searchPlaces} pickFrom={middle} required />
        {index == null
          ? <p className="muted">{t("La ubicamos en el orden que menos desvía, y después podés moverla. Hasta {0} paradas.", MAX_VIA)}</p>
          : (
            <div className="via-actions">
              {index > 0 && <button type="button" className="btn" onClick={() => move(index - 1)}>{t("Pasar antes")}</button>}
              {index < via.length - 1 && <button type="button" className="btn" onClick={() => move(index + 1)}>{t("Pasar después")}</button>}
              <button type="button" className="btn" onClick={() => store(via.toSpliced(index, 1))}>{t("Quitar parada")}</button>
            </div>
          )}
        {error && <p className="error" role="alert">{t("Falta ubicarla: tocá Buscar y elegila de la lista, o marcala en el mapa.")}</p>}
      </div>
      <div className="sheet-foot"><button className="btn btn-primary btn-wide">{index == null ? t("Agregar parada") : t("Guardar")}</button></div>
    </form>
  );
}
