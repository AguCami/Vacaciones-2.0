import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Car, Footprints, LocateFixed, MapPinPlus, Navigation, Plus, RefreshCw } from "lucide-react";
import LeafletMap, { type Line, type Pin } from "../components/LeafletMap";
import { PlanSheet } from "../components/PlanForm";
import { Choice } from "../components/ui";
import { shortDay, today } from "../lib/dates";
import { distance, farFlights, formatDistance, formatLeg, hasPlace, roadSections, route, wazeLink, type Leg, type Mode, type Path, type Point, type Stop } from "../lib/geo";
import { dayNumber, kinds } from "../lib/plan";
import { toast } from "../lib/toast";
import { useTripData } from "./TripLayout";

const ROUTE_CREDIT = 'Rutas: <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">OSRM · FOSSGIS</a>';

export default function MapPage() {
  const { trip, plan } = useTripData();
  const stops = useMemo(() => plan.filter(hasPlace), [plan]);
  const days = [...new Set(stops.map((s) => s.date))];
  const [chosen, setChosen] = useState(() => (days.includes(today()) ? today() : (days[0] ?? "todo")));
  const day = days.includes(chosen) ? chosen : "todo";
  const [mode, setMode] = useState<Mode>("auto");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [me, setMe] = useState<Point | null>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());

  const shown = useMemo(() => (day === "todo" ? stops : stops.filter((s) => s.date === day)), [stops, day]);
  const missing = plan.filter((i) => !hasPlace(i) && (day === "todo" || i.date === day)).length;
  const pins = useMemo<Pin[]>(() => {
    const far = day === "todo" ? new Set<string>() : farFlights(shown);
    return shown.map((s, i) => ({ id: s.id, lat: s.lat, lon: s.lon, label: String(i + 1), title: s.title, away: far.has(s.id) }));
  }, [shown, day]);
  const { lines, legs, status, retry } = useRoutes(shown, mode);
  const total = [...legs.values()].reduce((sum, l) => ({ meters: sum.meters + l.meters, seconds: sum.seconds + l.seconds }), { meters: 0, seconds: 0 });

  useEffect(() => {
    if (!selected) return;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    cards.current.get(selected)?.scrollIntoView({ inline: "center", block: "nearest", behavior: smooth ? "smooth" : "auto" });
  }, [selected]);

  function locate() {
    if (!navigator.geolocation) return toast("Este navegador no permite ver tu ubicación.");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setMe({ lat: coords.latitude, lon: coords.longitude }),
      (e) => toast(e.code === e.PERMISSION_DENIED
        ? "Para ver dónde estás, permití la ubicación en los ajustes del navegador."
        : "No pudimos encontrar tu ubicación. Probá de nuevo en un lugar abierto."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }

  return (
    <main className="map-page">
      <h2 className="sr-only">Mapa del viaje</h2>
      {days.length > 0 && (
        <div className="map-bar">
          <Choice
            label="Día" value={day} onChange={(d) => { setChosen(d); setSelected(null); }}
            options={[...days.map((d) => ({ value: d, label: dayNumber(trip, d) ?? shortDay(d) })), ...(days.length > 1 ? [{ value: "todo", label: "Todo el viaje" }] : [])]}
          />
        </div>
      )}

      <div className="map-area">
        <LeafletMap
          pins={pins} lines={lines} selected={selected} onSelect={setSelected} me={me} credit={shown.length > 1 ? ROUTE_CREDIT : undefined}
          center={trip.place.lat != null && trip.place.lon != null ? { lat: trip.place.lat, lon: trip.place.lon } : null}
        />
        <div className="map-tools">
          <button type="button" className="map-btn" onClick={locate} aria-label="Ver dónde estoy"><LocateFixed size={22} /></button>
          {stops.length > 0 && <button type="button" className="map-btn" onClick={() => setAdding(true)} aria-label="Agregar parada"><Plus size={24} /></button>}
        </div>
      </div>

      {stops.length === 0 ? (
        <div className="map-empty">
          <p><strong>Todavía no hay paradas en el mapa.</strong> Agregá lugares al plan con su ubicación y acá ves el recorrido de cada día.</p>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><MapPinPlus size={20} aria-hidden /> Agregar parada</button>
        </div>
      ) : (
        <section className="map-panel" aria-label="Paradas">
          <div className="map-summary">
            <p role="status">
              {shown.length < 2
                ? "Con otra parada se arma la ruta."
                : status === "busy" ? "Calculando la ruta…"
                : status === "error" ? "No pudimos calcular la ruta por calles. La línea punteada es directa."
                : legs.size === 0 ? `${shown.length} paradas`
                : <><strong>{formatLeg(total)}</strong> en total</>}
              {missing > 0 && <> · <Link to={`/viaje/${trip.id}/plan`}>{missing} sin ubicación</Link></>}
            </p>
            {status === "error" && <button type="button" className="icon-btn" onClick={retry} aria-label="Volver a calcular la ruta"><RefreshCw size={20} /></button>}
            {shown.length > 1 && (
              <Choice
                label="Cómo se mueven" value={mode} onChange={setMode}
                options={[{ value: "auto", label: "Auto", icon: <Car size={16} aria-hidden /> }, { value: "pie", label: "A pie", icon: <Footprints size={16} aria-hidden /> }]}
              />
            )}
          </div>
          <ol className="stops">
            {shown.map((s, i) => {
              const { Icon, label } = kinds[s.kind];
              const leg = legs.get(s.id);
              const flown = shown[i - 1]?.kind === "vuelo";
              return (
                <li key={s.id} ref={(el) => { if (el) cards.current.set(s.id, el); else cards.current.delete(s.id); }} className={`stop-card${s.id === selected ? " stop-card-on" : ""}`}>
                  <button type="button" onClick={() => setSelected(s.id)} aria-pressed={s.id === selected}>
                    <span className="stop-n">{i + 1}</span>
                    <span className="stop-text">
                      <strong>{s.title}</strong>
                      <small>
                        <Icon size={14} aria-label={label} /> {day === "todo" ? `${shortDay(s.date)}${s.time && `, ${s.time}`}` : s.time || "Sin hora"}
                      </small>
                      {i > 0 && (
                        <small className="leg">
                          {flown ? `En avión, ${formatDistance(distance(shown[i - 1], s))}` : leg ? (leg.meters < 20 ? "En el mismo lugar" : `A ${formatLeg(leg)}`) : "\u00a0"}
                        </small>
                      )}
                    </span>
                  </button>
                  <a className="mini" href={wazeLink(s)} target="_blank" rel="noreferrer" aria-label={`Ir con Waze a ${s.title}`}><Navigation size={14} aria-hidden /> Ir con Waze</a>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {adding && <PlanSheet date={day === "todo" ? undefined : day} onClose={() => setAdding(false)} />}
    </main>
  );
}

const pair = (a: Point, b: Point): [number, number][] => [[a.lat, a.lon], [b.lat, b.lon]];

/** Líneas para dibujar y, por parada, cómo se llega desde la anterior. */
function useRoutes(stops: Stop[], mode: Mode) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; paths: (Path | null)[]; done: boolean }>({ key: "", paths: [], done: false });
  const sections = useMemo(() => roadSections(stops), [stops]);
  const key = `${attempt}:${mode}:${sections.map((s) => s.map((p) => `${p.lat},${p.lon}`).join(";")).join("|")}`;

  useEffect(() => {
    const control = new AbortController();
    (async () => {
      const paths: (Path | null)[] = [];
      for (const s of sections) {
        try {
          paths.push(s.length > 1 ? await route(s, mode, control.signal) : null);
        } catch (error) {
          if (control.signal.aborted) return;
          console.warn("Ruta no disponible", error);
          paths.push(null);
        }
        if (control.signal.aborted) return;
        setState({ key, paths: [...paths], done: paths.length === sections.length });
      }
    })();
    return () => control.abort();
    // `key` resume las paradas y el modo.
  }, [key]);

  return useMemo(() => {
    const current = state.key === key;
    const paths = current ? state.paths : [];
    const lines: Line[] = [];
    const legs = new Map<string, Leg>();
    sections.forEach((s, n) => {
      const path = paths[n];
      if (path) {
        lines.push({ points: path.line });
        path.legs.forEach((leg, i) => legs.set(s[i + 1].id, leg));
      } else if (n < paths.length) {
        s.slice(1).forEach((p, i) => lines.push({ points: pair(s[i], p), dashed: true }));
      }
      const from = sections[n - 1]?.at(-1);
      if (from) lines.push({ points: pair(from, s[0]), dashed: true });
    });
    const failed = sections.some((s, n) => s.length > 1 && n < paths.length && !paths[n]);
    const status: "busy" | "ready" | "error" = sections.length && !(current && state.done) ? "busy" : failed ? "error" : "ready";
    return { lines, legs, status, retry: () => setAttempt((a) => a + 1) };
  }, [state, key, sections]);
}
