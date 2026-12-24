import { useEffect, useState, type FormEvent } from "react";
import { setRoute, type Place } from "../lib/data";
import { searchCities, searchPlaces } from "../lib/geo";
import { save } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { PlaceField } from "./PlaceField";
import { Sheet, useCloseSheet } from "./ui";

/** Cómo llegar: lo define quien creó el viaje y lo ve todo el grupo. */
export function TrekSheet({ onClose }: { onClose: () => void }) {
  return <Sheet title="Cómo llegar" onClose={onClose}><TrekForm /></Sheet>;
}

function TrekForm() {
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
    const clean = (p: Place) => ({ name: p.name.trim(), lat: p.lat, lon: p.lon });
    save(setRoute(trip, { from: clean(from), to: clean(end) }));
    close();
  }

  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        <PlaceField label="Salen de" placeholder="Jesús María, Argentina" value={from} onChange={(p) => { setFrom(p); setError(false); }} search={searchCities} live required />
        <PlaceField label="Llegan a" placeholder="Ciudad o dirección" value={to} onChange={(p) => { setTo(p); setError(false); }} search={searchPlaces} pickFrom={near} required />
        {trip.route && <button type="button" className="link-btn" onClick={() => { save(setRoute(trip, null)); close(); }}>Quitar la ruta</button>}
        <p className="muted">La ve todo el grupo. Solo vos, que creaste el viaje, podés cambiarla.</p>
        {error && <p className="error" role="alert">Falta ubicar un lugar: buscalo y elegilo de la lista.</p>}
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary btn-wide" disabled={busy}>{busy ? "Buscando…" : "Guardar ruta"}</button>
      </div>
    </form>
  );
}
