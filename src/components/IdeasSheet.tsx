import { useRef, useState } from "react";
import { collection, doc, setDoc, updateDoc } from "firebase/firestore";
import { MapPin, Sparkles } from "lucide-react";
import { db } from "../firebase";
import type { PlanItem, Trip } from "../lib/data";
import { longDay } from "../lib/dates";
import { distance, searchPlaces } from "../lib/geo";
import { explain } from "../lib/gemini";
import { ideasPrompt, openDays, suggest, type Idea } from "../lib/ideas";
import { dayNumber, kinds } from "../lib/plan";
import { save, toast } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { Choice, Field, Sheet, useCloseSheet } from "./ui";
import { t } from "../lib/i18n";

export function IdeasSheet({ onClose }: { onClose: () => void }) {
  return <Sheet title={t("Ideas con Gemini")} onClose={onClose}><Ideas /></Sheet>;
}

function Ideas() {
  const { trip, plan, me } = useTripData();
  const close = useCloseSheet();
  const days = openDays(trip);
  const [day, setDay] = useState("todos");
  const [wish, setWish] = useState("");
  const [state, setState] = useState<"pedir" | "pensando" | "elegir">("pedir");
  const [error, setError] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [chosen, setChosen] = useState(new Set<number>());
  const top = useRef<HTMLDivElement>(null);

  async function ask() {
    const wanted = day === "todos" ? days : [day];
    setError(null);
    setState("pensando");
    try {
      const found = await suggest(ideasPrompt(trip, wanted, wish, plan), wanted);
      if (!found.length) throw new Error("Respuesta vacía");
      setIdeas(found);
      setChosen(new Set(found.keys()));
      setState("elegir");
      top.current?.scrollTo(0, 0);
    } catch (e) {
      console.warn("Gemini", e);
      setError(explain(e));
      setState("pedir");
    }
  }
  function add() {
    const picked = ideas.filter((_, i) => chosen.has(i));
    const path = `trips/${trip.id}/plan`;
    const saved = picked.map(({ search, ...idea }) => {
      const ref = doc(collection(db, path));
      const data: Omit<PlanItem, "id"> = { ...idea, lat: null, lon: null, code: "", link: "", createdBy: me.uid };
      save(setDoc(ref, data));
      return { ref, search };
    });
    void locate(saved.filter((s) => s.search), trip);
    toast(t("{0}. En el mapa van apareciendo de a poco.", picked.length === 1 ? t("Agregamos 1 idea") : t("Agregamos {0} ideas", picked.length)));
    close();
  }
  const toggle = (i: number) => setChosen((s) => { const next = new Set(s); if (!next.delete(i)) next.add(i); return next; });

  if (state === "elegir") {
    const dates = [...new Set(ideas.map((i) => i.date))];
    return (
      <>
        <div className="sheet-body" ref={top}>
          <p className="muted">{t("Sacá lo que no les guste. Gemini puede equivocarse: confirmen lugares y horarios antes de ir.")}</p>
          {dates.map((date) => (
            <fieldset key={date} className="ideas">
              <legend className="day-head">{dayNumber(trip, date) && <span className="day-tag">{dayNumber(trip, date)}</span>}{longDay(date)}</legend>
              {ideas.map((idea, i) => {
                if (idea.date !== date) return null;
                const { Icon, label } = kinds[idea.kind];
                return (
                  <label key={i} className="idea">
                    <input type="checkbox" checked={chosen.has(i)} onChange={() => toggle(i)} />
                    <span className="stop-text">
                      <strong><Icon size={16} aria-label={label} /> {idea.title}</strong>
                      <small>{idea.time && <b className="time">{idea.time}</b>}{idea.place && <><MapPin size={14} aria-hidden /> {idea.place}</>}</small>
                      {idea.notes && <small className="notes">{idea.notes}</small>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          ))}
        </div>
        <div className="sheet-foot actions">
          <button type="button" className="btn" onClick={() => setState("pedir")}>{t("Cambiar pedido")}</button>
          <button type="button" className="btn btn-primary" onClick={add} disabled={!chosen.size}>{t("Agregar {0}", chosen.size || "")}</button>
        </div>
      </>
    );
  }
  const busy = state === "pensando";
  return (
    <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
      <div className="sheet-body form">
        <Choice
          label={t("Para qué días")} value={day} onChange={setDay}
          options={[
            ...(days.length > 1 ? [{ value: "todos", label: days[days.length - 1] === trip.endDate ? t("Todo el viaje") : t("Próximos {0} días", days.length) }] : []),
            ...days.map((d) => ({ value: d, label: dayNumber(trip, d) ?? longDay(d) })),
          ]}
        />
        <Field label={t("Qué tienen ganas de hacer (opcional)")}>
          <textarea value={wish} onChange={(e) => setWish(e.target.value)} rows={3} maxLength={300} placeholder={t("Playas tranquilas, con chicos, y una excursión en barco")} />
        </Field>
        <p className="muted ideas-note">{t("Google recibe el destino, las fechas, los horarios ocupados y lo que escribas acá, y puede usarlo para mejorar sus productos. No pongas datos personales.")}</p>
        {busy && <p role="status">{t("Puede tardar hasta un minuto. No cierres esta ventana.")}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary btn-wide" disabled={busy}><Sparkles size={20} aria-hidden /> {busy ? t("Pensando ideas…") : t("Pedir ideas")}</button>
      </div>
    </form>
  );
}

/** Busca las ubicaciones de a una por segundo, como pide el servidor de mapas. */
async function locate(items: { ref: ReturnType<typeof doc>; search: string }[], trip: Trip) {
  const near = trip.place.lat != null && trip.place.lon != null ? { lat: trip.place.lat, lon: trip.place.lon } : null;
  for (const { ref, search } of items) {
    try {
      const [found] = await searchPlaces(search, near, new AbortController().signal);
      // Lejos del destino es otro lugar con el mismo nombre: mejor sin ubicar que mal ubicado.
      if (found && (!near || distance(found, near) < 200e3)) await updateDoc(ref, { lat: found.lat, lon: found.lon });
    } catch (error) {
      console.warn("Idea sin ubicar", error);
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
}
