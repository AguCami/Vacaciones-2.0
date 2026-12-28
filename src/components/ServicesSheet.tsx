import { useEffect, useRef, useState } from "react";
import { Fuel, PlugZap, UtensilsCrossed } from "lucide-react";
import { MAX_VIA, setRoute, type Route } from "../lib/data";
import { countriesOn, mergeStops, moreSpots, roadLength, servicesAlong, swapService, type Need, type Road, type Search, type Service, type Spot } from "../lib/road";
import { brandsIn } from "../lib/brands";
import { carOf } from "../lib/car";
import { save } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { Choice, Sheet, useCloseSheet } from "./ui";
import { locale, t } from "../lib/i18n";

const key = (s: Spot) => `${s.place.lat},${s.place.lon}`;
const km = (n: number) => t("{0} km", Math.round(n).toLocaleString(locale));

/** Sugiere estaciones de servicio o lugares para comer sobre el camino. */
export function ServicesSheet({ road, onClose }: { road: Road; onClose: () => void }) {
  return <Sheet title={t("Paradas sobre la ruta")} onClose={onClose} tall><Services road={road} /></Sheet>;
}

function Services({ road }: { road: Road }) {
  const { trip } = useTripData();
  const close = useCloseSheet();
  const route = trip.route as Route;
  const via = route.via ?? [];
  const room = MAX_VIA - via.length;
  const car = carOf(trip);
  const electric = car.fuel === "electrico";
  const [what, setWhat] = useState<"carga" | "comer">("carga");
  const need: Need = what === "comer" ? "restaurant" : electric ? "charging_station" : car.fuel === "gnc" ? "gnc" : "fuel";
  const [every, setEvery] = useState(String(car.every));
  const steps = [...new Set([...(car.every < 250 ? [100, 150, 200, 250, 300] : [200, 300, 400, 500, 600]), car.every])].sort((a, b) => a - b).map(String);
  const [offered, setOffered] = useState<string[]>([]);
  const [found, setFound] = useState<Service[] | null>(null);
  const [brands, setBrands] = useState<string[]>([]);
  // Las que destildaron, por ubicación: la lista cambia al reemplazar una.
  const [skipped, setSkipped] = useState(new Set<string>());
  const [open, setOpen] = useState<number | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);
  // Las marcas cambian según los países de la ruta. Si no se pueden averiguar, van las internacionales.
  useEffect(() => {
    if (need !== "fuel") return;
    const control = new AbortController();
    countriesOn(road, control.signal).catch(() => []).then((c) => { if (!control.signal.aborted) setOffered(brandsIn(c)); });
    return () => control.abort();
  }, [need, road]);

  const search: Search = { road, need, every: Number(every), brands: need === "fuel" ? brands : [], stops: via };
  function change(set: () => void) {
    request.current?.abort();
    set();
    setFound(null);
    setSkipped(new Set());
    setOpen(null);
    setProgress(null);
    setError(false);
  }
  async function run(job: (signal: AbortSignal) => Promise<Service[]>) {
    request.current?.abort();
    const control = (request.current = new AbortController());
    setError(false);
    setProgress(0);
    try {
      const list = await job(control.signal);
      if (control.signal.aborted) return;
      setFound(list);
    } catch (e) {
      if (control.signal.aborted) return;
      console.warn("Paradas sobre la ruta", e);
      setError(true);
    }
    setProgress(null);
  }
  const find = () => run((signal) => servicesAlong(search, [], signal, setProgress));
  const more = (i: number) => run(async (signal) => {
    const next = await moreSpots(search, found!, i, signal);
    return found!.map((s, k) => (k === i ? next : s));
  });
  function swap(i: number, spot: Spot) {
    setOpen(null);
    setSkipped((s) => { const next = new Set(s); next.delete(key(spot)); return next; });
    run((signal) => swapService(search, found!, i, spot, signal, setProgress));
  }

  const isNew = (s: Spot) => !via.some((v) => v.lat === s.place.lat && v.lon === s.place.lon);
  const chosen = (found ?? []).filter((s) => isNew(s) && !skipped.has(key(s))).slice(0, room);
  function toggle(s: Spot) {
    // Las que no entraban por el tope quedan destildadas, para que sacar una no tilde otra sola.
    const on = new Set(chosen.map(key));
    if (!on.delete(key(s))) on.add(key(s));
    setSkipped(new Set(found!.map(key).filter((k) => !on.has(k))));
  }
  function add() {
    save(setRoute(trip, { ...route, via: mergeStops(road, via, chosen) }));
    close();
  }
  const busy = progress != null;
  const fuel = need === "fuel" || need === "gnc";
  const power = what === "carga";
  const sells = car.fuel === "diesel" ? t("diésel") : car.fuel === "gnc" ? t("GNC") : t("nafta");
  const tail = found?.length ? roadLength(road) - found[found.length - 1].km : 0;

  return (
    <>
      <div className="sheet-body form">
        <Choice label={t("Qué buscan")} value={what} onChange={(n) => change(() => setWhat(n))} options={[
          { value: "carga", label: electric ? t("Cargadores") : t("Combustible"), icon: electric ? <PlugZap size={18} aria-hidden /> : <Fuel size={18} aria-hidden /> },
          { value: "comer", label: t("Comer"), icon: <UtensilsCrossed size={18} aria-hidden /> },
        ]} />
        <div className="field">
          <span className="field-label" aria-hidden>{power ? t("Cargar cada") : t("Parar cada")}</span>
          <Choice label={power ? t("Cargar cada") : t("Parar cada")} value={every} onChange={(e) => change(() => setEvery(e))} options={steps.map((n) => ({ value: n, label: t("{0} km", n) }))} />
        </div>
        {need === "fuel" && offered.length > 0 && (
          <div className="field">
            <span className="field-label" aria-hidden>{t("Marcas preferidas")}</span>
            <fieldset className="chips">
              <legend className="sr-only">{t("Marcas preferidas")}</legend>
              {offered.map((b) => (
                <label key={b} className="chip">
                  <input type="checkbox" checked={brands.includes(b)} onChange={() => change(() => setBrands(brands.includes(b) ? brands.filter((x) => x !== b) : [...brands, b]))} />
                  <span>{b}</span>
                </label>
              ))}
            </fieldset>
            {!found && <span className="field-hint">{t("Podés marcar varias. Si no marcás ninguna, buscamos cualquiera conocida.")}</span>}
          </div>
        )}
        {!found && <p className="muted">{power ? t("Es la distancia máxima entre cargas. Elegí menos de lo que rinde el vehículo, para no llegar justo.") : t("Es la distancia máxima entre una parada y la otra.")}</p>}
        {busy && !found && <p role="status">{t("Buscando sobre la ruta… {0}%", Math.round(progress! * 100))}</p>}
        {error && <p className="error" role="alert">{t("El buscador no respondió. Probá de nuevo en un rato.")}</p>}
        {found?.length === 0 && <p role="status">{electric && power ? t("No encontramos cargadores en el mapa sobre esta ruta.") : fuel ? t("No encontramos estaciones cargadas en el mapa sobre esta ruta.") : t("No encontramos lugares cargados en el mapa sobre esta ruta.")}</p>}
        {!!found?.length && (
          <>
            <div>
              {found.map((s, i) => {
                const on = chosen.includes(s);
                return (
                  <div key={key(s)} className="service">
                    <div className="service-row">
                      <label className="idea">
                        <input type="checkbox" checked={on} disabled={!on && (chosen.length >= room || !isNew(s))} onChange={() => toggle(s)} />
                        <span className="stop-text">
                          <strong>{s.place.name}</strong>
                          <small>{t("Km {0} · tramo de {1}", Math.round(s.km).toLocaleString(locale), km(s.gap))}</small>
                          {!isNew(s) && <small className="notes">{t("Ya está en la ruta.")}</small>}
                          {fuel && !s.brand && <small className="notes">{t("Sin marca conocida: confirmen que venda {0}.", sells)}</small>}
                          {need === "gnc" && s.brand && !s.gnc && <small className="notes">{t("El mapa no dice si vende GNC: confírmenlo.")}</small>}
                          {need === "charging_station" && <small className="notes">{t("Confirmen el conector y que funcione.")}</small>}
                          {need === "fuel" && s.brand && brands.length > 0 && !s.options.some((o) => brands.includes(o.brand)) && <small className="notes">{t("No apareció {0} en este tramo.", brands.join(t(" ni ")))}</small>}
                          {s.gap > Number(every) + 1 && <small className="notes">{t("Tramo largo: no encontramos otra antes.")}</small>}
                        </span>
                      </label>
                      {isNew(s) && <button type="button" className="mini" aria-expanded={open === i} aria-label={`${open === i ? t("Cerrar") : t("Cambiar")} ${s.place.name}`} disabled={busy} onClick={() => setOpen(open === i ? null : i)}>{open === i ? t("Cerrar") : t("Cambiar")}</button>}
                    </div>
                    {open === i && (
                      <div className="service-options">
                        {s.options.filter((o) => key(o) !== key(s)).map((o) => (
                          <button key={key(o)} type="button" disabled={busy} onClick={() => swap(i, o)}>
                            <strong>{o.place.name}</strong>
                            <small>{t("Km {0}", Math.round(o.km).toLocaleString(locale))}{fuel && !o.brand && t(" · sin marca conocida")}</small>
                          </button>
                        ))}
                        {s.options.length < 2 && <p className="muted">{t("No hay otra cerca.")}</p>}
                        {s.from > (found[i - 1]?.km ?? 0) + 1
                          ? <button type="button" className="service-more" disabled={busy} onClick={() => more(i)}>{busy ? t("Buscando…") : t("Buscar más atrás en la ruta")}</button>
                          : <p className="muted">{t("Son todas las que hay hasta la anterior.")}</p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="muted">{t("De la última hasta la llegada quedan {0}. Los datos son de OpenStreetMap: confirmen que esté abierta{1}.", km(tail), fuel ? t(" y si tiene baño") : "")}</p>
            {room < found.length && <p className="muted">{t("Entran hasta {0} paradas en total.", MAX_VIA)}</p>}
          </>
        )}
      </div>
      <div className="sheet-foot">
        {found?.length
          ? <button type="button" className="btn btn-primary btn-wide" onClick={add} disabled={!chosen.length || busy}>{busy ? t("Buscando…") : t("Agregar {0}", chosen.length === 1 ? t("1 parada") : t("{0} paradas", chosen.length))}</button>
          : <button type="button" className="btn btn-primary btn-wide" onClick={find} disabled={busy}>{busy ? t("Buscando…") : electric && power ? t("Buscar cargadores") : fuel ? t("Buscar estaciones") : t("Buscar lugares")}</button>}
      </div>
    </>
  );
}
