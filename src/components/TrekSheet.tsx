import { useEffect, useState, type FormEvent } from "react";
import type { Place } from "../lib/data";
import { saveTrek, searchCities, type Trek } from "../lib/geo";
import { useTripData } from "../pages/TripLayout";
import { PlaceField } from "./PlaceField";
import { Sheet, useCloseSheet } from "./ui";

const NOWHERE: Place = { name: "", lat: null, lon: null };

export function TrekSheet({ trek, onSave, onClose }: { trek: Trek | null; onSave: (t: Trek) => void; onClose: () => void }) {
  return <Sheet title="Cómo llegar" onClose={onClose}><TrekForm trek={trek} onSave={onSave} /></Sheet>;
}

function TrekForm({ trek, onSave }: { trek: Trek | null; onSave: (t: Trek) => void }) {
  const { trip } = useTripData();
  const close = useCloseSheet();
  const [from, setFrom] = useState(trek?.from ?? NOWHERE);
  const [to, setTo] = useState(trek?.to ?? { ...NOWHERE, name: trip.place.name });
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const askTo = trip.place.lat == null;

  // El destino se escribió sin ubicarlo: se propone el primero que aparece, y se puede cambiar.
  useEffect(() => {
    if (!askTo || trek?.to) return;
    const control = new AbortController();
    searchCities(trip.place.name, null, control.signal).then(([f]) => {
      if (f && !control.signal.aborted) setTo((now) => (now.lat == null && now.name === trip.place.name ? { name: f.name, lat: f.lat, lon: f.lon } : now));
    }).catch(() => {});
    return () => control.abort();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (from.lat == null) return setError(true);
    let end = to;
    if (askTo && end.lat == null) {
      // La búsqueda del comienzo pudo haber fallado: se intenta una vez más.
      setBusy(true);
      const [f] = await searchCities(end.name, null, AbortSignal.timeout(10000)).catch(() => []);
      setBusy(false);
      if (!f) return setError(true);
      end = { name: f.name, lat: f.lat, lon: f.lon };
    }
    const next: Trek = askTo ? { from, to: end } : { from };
    saveTrek(trip.id, next);
    onSave(next);
    close();
  }
  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        <PlaceField label="Salimos de" placeholder="Jesús María, Argentina" value={from} onChange={(p) => { setFrom(p); setError(false); }} search={searchCities} live required />
        {askTo && <PlaceField label="Vamos a" placeholder="Ciudad" value={to} onChange={(p) => { setTo(p); setError(false); }} search={searchCities} live required />}
        <p className="muted">Queda guardado solo en este teléfono: cada uno puede salir de un lugar distinto.</p>
        {error && <p className="error" role="alert">Escribí la ciudad y elegila de la lista para ubicarla en el mapa.</p>}
      </div>
      <div className="sheet-foot"><button className="btn btn-primary btn-wide" disabled={busy}>{busy ? "Buscando…" : "Ver el camino"}</button></div>
    </form>
  );
}
