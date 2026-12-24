import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Car, ExternalLink, Footprints, Fuel, LocateFixed, MapPinPlus, Navigation, Pencil, Play, Plus, Square, RefreshCw } from "lucide-react";
import LeafletMap, { type Line, type Pin } from "../components/LeafletMap";
import { PlanSheet } from "../components/PlanForm";
import { ServicesSheet } from "../components/ServicesSheet";
import { TrekSheet, ViaSheet } from "../components/TrekSheet";
import { Choice } from "../components/ui";
import { shortDay, today } from "../lib/dates";
import { distance, farFlights, formatDistance, formatLeg, googleLink, hasPlace, roadSections, route, wazeLink, type Leg, type Mode, type Path, type Point } from "../lib/geo";
import { MAX_VIA, type Place, type PlanItem } from "../lib/data";
import { dayNumber, kinds } from "../lib/plan";
import { along, headsWest, measure, pointAt, roadLength, type Road } from "../lib/road";
import { toast } from "../lib/toast";
import { useTripData } from "./TripLayout";

const ROUTE_CREDIT = 'Rutas: <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">OSRM · FOSSGIS</a>';

export default function MapPage() {
  const { me: user, trip, plan } = useTripData();
  const owner = trip.ownerId === user.uid;
  const stops = useMemo(() => plan.filter(hasPlace), [plan]);
  const days = [...new Set(stops.map((s) => s.date))];
  const [chosen, setChosen] = useState(() => (trip.route && today() <= trip.startDate ? "ida" : days.includes(today()) ? today() : (days[0] ?? "todo")));
  const canGo = owner || !!trip.route;
  const day = (chosen === "ida" && canGo) || days.includes(chosen) ? chosen : "todo";
  const going = day === "ida";
  const [via, setVia] = useState<number | "nueva" | null>(null);
  // La ruta queda fija mientras la ventana está abierta: al agregar paradas se recalcula.
  const [services, setServices] = useState<Road | null>(null);
  const [editingTrek, setEditingTrek] = useState(false);
  const [mode, setMode] = useState<Mode>("auto");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [me, setMe] = useState<Point | null>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());

  const shown = useMemo(() => (day === "todo" ? stops : stops.filter((s) => s.date === day)), [stops, day]);
  const missing = plan.filter((i) => !hasPlace(i) && (day === "todo" || i.date === day)).length;
  // La salida, las paradas del camino y la llegada.
  const way = useMemo<WayPoint[]>(() => {
    const r = going ? trip.route : null;
    if (!r) return [];
    return [r.from, ...(r.via ?? []), r.to].filter(isPlaced).map((p, i, all) => ({
      id: `camino-${i}`, kind: "traslado", lat: p.lat, lon: p.lon, name: p.name, label: i === 0 ? "A" : i === all.length - 1 ? "B" : String(i),
    }));
  }, [going, trip.route]);
  const pins = useMemo<Pin[]>(() => {
    if (going) return way.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, label: p.label, title: p.name }));
    const far = day === "todo" ? new Set<string>() : farFlights(shown);
    return shown.map((s, i) => ({ id: s.id, lat: s.lat, lon: s.lon, label: String(i + 1), title: s.title, away: far.has(s.id) }));
  }, [shown, day, going, way]);
  const { lines, legs, status, retry } = useRoutes(going ? way : shown, going ? "auto" : mode);
  const total = [...legs.values()].reduce((sum, l) => ({ meters: sum.meters + l.meters, seconds: sum.seconds + l.seconds }), { meters: 0, seconds: 0 });

  // Solo con la ruta real: sobre la línea directa, el auto iría por el mar.
  const road = useMemo(() => (going && status === "ready" && way.length > 1 && lines[0] ? measure(lines[0].points) : null), [going, status, way, lines]);
  const drive = useDrive(road);
  const left = drive.live && road ? Math.max(0, 1 - drive.km / roadLength(road)) : null;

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
      {(canGo || days.length > 0) && <div className="map-bar">
          <Choice
            label="Día" value={day} onChange={(d) => { setChosen(d); setSelected(null); }}
            options={[...(canGo ? [{ value: "ida", label: "Cómo llegar" }] : []), ...days.map((d) => ({ value: d, label: dayNumber(trip, d) ?? shortDay(d) })), ...(days.length !== 1 ? [{ value: "todo", label: days.length ? "Todo el viaje" : "En destino" }] : [])]}
          />
      </div>}

      <div className="map-area">
        <LeafletMap
          pins={pins} lines={lines} selected={selected} onSelect={setSelected} me={me} car={drive.car} credit={pins.length > 1 ? ROUTE_CREDIT : undefined}
          center={trip.place.lat != null && trip.place.lon != null ? { lat: trip.place.lat, lon: trip.place.lon } : null}
        />
        <div className="map-tools">
          {road
            ? (
              <>
                <button type="button" className="map-btn" onClick={drive.play} aria-label={drive.playing ? "Detener el recorrido" : "Ver el recorrido"}>{drive.playing ? <Square size={20} /> : <Play size={22} />}</button>
                <button type="button" className="map-btn" onClick={drive.follow} aria-label="Seguir mi viaje" aria-pressed={drive.live}><LocateFixed size={22} /></button>
              </>
            )
            : <button type="button" className="map-btn" onClick={locate} aria-label="Ver dónde estoy"><LocateFixed size={22} /></button>}
          {stops.length > 0 && !going && <button type="button" className="map-btn" onClick={() => setAdding(true)} aria-label="Agregar parada"><Plus size={24} /></button>}
        </div>
      </div>

      {going ? (
        way.length > 1 ? (
          <section className="map-panel trek" aria-label="Cómo llegar">
            <div className="map-summary">
              <p role="status">
                {status === "busy" ? "Calculando la ruta…"
                  : status === "error" ? "No pudimos calcular la ruta. La línea punteada es directa."
                  : left != null && drive.car ? <>Faltan <strong>{formatLeg({ meters: total.meters * left, seconds: total.seconds * left })}</strong></>
                  : <><strong>{formatLeg(total)}</strong><span className="in-car"> manejando</span></>}
              </p>
              {status === "error" && <button type="button" className="icon-btn" onClick={retry} aria-label="Volver a calcular la ruta"><RefreshCw size={20} /></button>}
              {owner && <button type="button" className="link-btn" onClick={() => setEditingTrek(true)}>Cambiar ruta</button>}
            </div>
            <ol className="stops">
              {way.map((p, i) => {
                const leg = legs.get(p.id);
                const via = i > 0 && i < way.length - 1;
                return (
                  <li key={p.id} ref={(el) => { if (el) cards.current.set(p.id, el); else cards.current.delete(p.id); }} className={`stop-card${p.id === selected ? " stop-card-on" : ""}`}>
                    <button type="button" onClick={() => setSelected(p.id)} aria-pressed={p.id === selected}>
                      <span className="stop-n">{p.label}</span>
                      <span className="stop-text">
                        <strong>{p.name}</strong>
                        <small className="leg">{i === 0 ? "Salida" : leg ? `A ${formatLeg(leg)}` : "\u00a0"}</small>
                      </span>
                    </button>
                    <span className="stop-links">
                      <a className="mini" href={wazeLink(p)} target="_blank" rel="noreferrer" aria-label={`Ir con Waze a ${p.name}`}><Navigation size={14} aria-hidden /> Waze</a>
                      {owner && via && <button type="button" className="mini" onClick={() => setVia(i - 1)} aria-label={`Editar la parada ${p.name}`}><Pencil size={14} aria-hidden /> Editar</button>}
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="actions">
              {owner && way.length < MAX_VIA + 2 && (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => setServices(road)} disabled={!road}><Fuel size={18} aria-hidden /> Estaciones</button>
                  <button type="button" className="btn" onClick={() => setVia("nueva")} aria-label="Agregar parada"><MapPinPlus size={18} aria-hidden /> Parada</button>
                </>
              )}
              <a className="btn" href={googleLink(way)} target="_blank" rel="noreferrer" aria-label="Abrir en Google Maps"><ExternalLink size={18} aria-hidden /> Maps</a>
            </div>
          </section>
        ) : (
          <div className="map-empty">
            <p><strong>¿Desde dónde salen?</strong> Marcá la ruta hasta {trip.place.name} y la ve todo el grupo.</p>
            <button type="button" className="btn btn-primary" onClick={() => setEditingTrek(true)}><Car size={20} aria-hidden /> Marcar la ruta</button>
          </div>
        )
      ) : stops.length === 0 ? (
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
      {services && <ServicesSheet road={services} onClose={() => setServices(null)} />}
      {via != null && <ViaSheet index={via === "nueva" ? undefined : via} onClose={() => setVia(null)} />}
      {editingTrek && <TrekSheet onClose={() => setEditingTrek(false)} />}
      {adding && <PlanSheet date={day === "todo" ? undefined : day} onClose={() => setAdding(false)} />}
    </main>
  );
}

const isPlaced = (p: Place | null): p is Place & Point => p?.lat != null && p.lon != null;
type RoutePoint = Point & Pick<PlanItem, "id" | "kind">;
type WayPoint = RoutePoint & { name: string; label: string };
const PLAY_MS = 14000;
/** El auto sobre la ruta: quieto en la salida, recorriéndola, o siguiendo la ubicación del teléfono. */
function useDrive(road: Road | null) {
  const [km, setKm] = useState(0);
  const [mode, setMode] = useState<"quieto" | "recorre" | "sigue">("quieto");
  const [off, setOff] = useState<Point | null>(null);
  const [fixed, setFixed] = useState(false);

  useEffect(() => { setMode("quieto"); setKm(0); setOff(null); }, [road]);

  useEffect(() => {
    if (!road || mode !== "recorre") return;
    const total = roadLength(road);
    let frame = 0;
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const t = Math.min(1, (now - start) / PLAY_MS);
      setKm(t * total);
      if (t < 1) frame = requestAnimationFrame(step);
      else setMode("quieto");
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [mode, road]);

  useEffect(() => {
    if (!road || mode !== "sigue") return;
    setFixed(false);
    let lock: WakeLockSentinel | null = null;
    let over = false;
    // Con la pantalla apagada el navegador deja de informar la ubicación.
    navigator.wakeLock?.request("screen").then((l) => { if (over) void l.release(); else lock = l; }).catch(() => {});
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const me = { lat: coords.latitude, lon: coords.longitude };
        const near = along(road, me);
        setKm(near.km);
        setOff(near.off > 500 ? me : null);
        setFixed(true);
      },
      (e) => {
        if (e.code !== e.PERMISSION_DENIED) return;
        toast("Para seguir el viaje, permití la ubicación en los ajustes del navegador.");
        setMode("quieto");
      },
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => { over = true; navigator.geolocation.clearWatch(watch); void lock?.release(); };
  }, [mode, road]);

  const live = mode === "sigue" && fixed;
  const car = useMemo(() => {
    if (!road) return null;
    const p = pointAt(road, km);
    return { ...p, ...(live && off), west: headsWest(road, km), follow: live };
  }, [road, km, off, live]);
  return {
    car, km, live: mode === "sigue", playing: mode === "recorre",
    play: () => { setOff(null); setMode(mode === "recorre" ? "quieto" : "recorre"); },
    follow: () => {
      if (mode === "sigue") return setMode("quieto");
      if (!navigator.geolocation) return toast("Este navegador no permite ver tu ubicación.");
      toast("El auto sigue tu ubicación. Dejá la app abierta; solo se ve en este teléfono.");
      setMode("sigue");
    },
  };
}

const pair = (a: Point, b: Point): [number, number][] => [[a.lat, a.lon], [b.lat, b.lon]];

/** Líneas para dibujar y, por parada, cómo se llega desde la anterior. */
function useRoutes(stops: RoutePoint[], mode: Mode) {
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
