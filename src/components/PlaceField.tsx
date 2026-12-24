import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, MapPin, MapPinPlus, Search as SearchIcon } from "lucide-react";
import type { Place } from "../lib/data";
import type { Found, Point, Search } from "../lib/geo";
import { t } from "../lib/i18n";

const MapPicker = lazy(() => import("./MapPicker"));

interface Props {
  label: string;
  placeholder: string;
  value: Place;
  onChange: (p: Place) => void;
  search: Search;
  /** Busca mientras se escribe. Solo para servicios que lo permiten. */
  live?: boolean;
  /** Habilita marcar el punto a mano, partiendo de esta zona si no hay uno elegido. */
  pickFrom?: Point | null;
  required?: boolean;
}

/** Texto con búsqueda de ubicación. Las coordenadas son opcionales: sin ellas, no aparece en el mapa. */
export function PlaceField({ label, placeholder, value, onChange, search, live, pickFrom, required }: Props) {
  const [results, setResults] = useState<Found[] | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [picking, setPicking] = useState(false);
  const markedByHand = useRef(false);
  const request = useRef<AbortController>(null);
  const timer = useRef(0);
  const located = value.lat != null;
  const inputId = useId();

  useEffect(() => () => { request.current?.abort(); clearTimeout(timer.current); }, []);

  async function run(q: string) {
    clearTimeout(timer.current);
    request.current?.abort();
    if (q.trim().length < 2) {
      setResults(null);
      setState("idle");
      return;
    }
    const control = (request.current = new AbortController());
    setState("busy");
    try {
      const found = await search(q.trim(), pickFrom ?? null, control.signal);
      if (control.signal.aborted) return;
      setResults(found);
      setState("idle");
    } catch {
      if (control.signal.aborted) return;
      setResults(null);
      setState("error");
    }
  }

  function type(name: string) {
    // Si cambia el texto, la ubicación buscada antes ya no corresponde.
    onChange(markedByHand.current ? { ...value, name } : { name, lat: null, lon: null });
    setResults(null);
    setState("idle");
    if (live) {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => run(name), 350);
    }
  }
  function choose(f: Found) {
    markedByHand.current = false;
    onChange({ name: f.name, lat: f.lat, lon: f.lon });
    setResults(null);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Enter") return;
    // Enter busca; no envía el formulario.
    e.preventDefault();
    run(value.name);
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor={inputId}>{label}</label>
      <div className="search-row">
        <input
          id={inputId} value={value.name} placeholder={placeholder} required={required} maxLength={120} autoComplete="off" enterKeyHint="search"
          onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown}
        />
        {!live && (
          <button type="button" className="btn" onClick={() => run(value.name)} disabled={value.name.trim().length < 2 || state === "busy"}>
            <SearchIcon size={18} aria-hidden />{t(" Buscar")}
          </button>
        )}
      </div>

      <div aria-live="polite">
        {state === "busy" && <p className="field-hint">{t("Buscando…")}</p>}
        {state === "error" && <p className="field-hint">{t("El buscador no respondió. Podés guardar igual{0}.", pickFrom !== undefined ? t(" o marcar el punto en el mapa") : "")}</p>}
        {results?.length === 0 && <p className="field-hint">{t("No encontramos ese lugar. Probá con otro nombre{0}.", pickFrom !== undefined ? t(" o marcalo en el mapa") : "")}</p>}
      </div>
      {results && results.length > 0 && (
        <ul className="results">
          {results.map((f, i) => (
            <li key={i}>
              <button type="button" onClick={() => choose(f)}>
                <MapPin size={18} aria-hidden />
                <span><strong>{f.name}</strong>{f.detail && <small>{f.detail}</small>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!results && state === "idle" && (
        <div className="place-state">
          {located && <span className="located"><Check size={16} aria-hidden />{t(" Ubicado en el mapa")}</span>}
          {pickFrom !== undefined && (
            <button type="button" className="link-btn" onClick={() => setPicking(true)}>
              <MapPinPlus size={16} aria-hidden /> {located ? t("Ajustar en el mapa") : t("Marcar en el mapa")}
            </button>
          )}
        </div>
      )}

      {picking && (
        <Suspense>
          <MapPicker
            start={located ? { lat: value.lat!, lon: value.lon! } : pickFrom ?? null}
            onClose={() => setPicking(false)}
            onPick={(p) => {
              markedByHand.current = true;
              onChange({ name: value.name, ...p });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
