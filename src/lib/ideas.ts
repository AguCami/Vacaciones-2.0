import { app } from "../firebase";
import type { PlanItem, Trip } from "./data";
import { addDays, daysBetween, longDay, today } from "./dates";

export interface Idea { kind: "actividad" | "comida"; title: string; date: string; time: string; place: string; search: string; notes: string }

/** Si el primero no está, tarda demasiado o agotó su cupo gratis, se prueba con el siguiente. */
const models = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
const MAX_DAYS = 10;

/** Días que todavía se pueden planear, hasta diez por pedido. */
export function openDays(trip: Pick<Trip, "startDate" | "endDate">, now = today()): string[] {
  const from = now > trip.startDate ? now : trip.startDate;
  const count = Math.min(daysBetween(from, trip.endDate) + 1, MAX_DAYS);
  return Array.from({ length: Math.max(count, 0) }, (_, i) => addDays(from, i));
}

/** Lo que recibe Google: destino, fechas, horarios ocupados y el gusto que se escribió. Nada de nombres, reservas ni gastos. */
export function ideasPrompt(trip: Pick<Trip, "place">, days: string[], wish: string, plan: Pick<PlanItem, "kind" | "date" | "time">[]): string {
  const busy = plan.filter((i) => days.includes(i.date)).map((i) => `${i.date} ${i.time || "sin hora"}: ${i.kind}`);
  return [
    `Proponé un plan de viaje en ${trip.place.name}.`,
    `Días: ${days.map((d) => `${d} (${longDay(d)})`).join(", ")}.`,
    busy.length ? `Ya hay cosas en estos horarios, no los pises: ${busy.join("; ")}.` : "",
    `Preferencias del grupo, entre comillas: ${JSON.stringify(wish.trim() || "variado y sin apuro")}.`,
    `${days.length === 1 ? "Entre 3 y 5" : "2 o 3"} propuestas por día, entre actividades y comidas, cercanas entre sí y en un orden cómodo.`,
    "Usá solo lugares reales de los que estés seguro. Si no estás seguro de un local, proponé la zona o la playa.",
    "Escribí en español rioplatense, corto y claro. En notes, una sola frase útil, sin precios ni horarios de apertura.",
    "En search, el nombre del lugar como figura en el mapa, con su ciudad y país.",
  ].filter(Boolean).join("\n");
}

/** La respuesta es de afuera: se queda solo lo que la app puede guardar. */
export function cleanIdeas(raw: unknown, days: string[]): Idea[] {
  const list = Array.isArray(raw) ? raw : [];
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  return list
    .map((r): Idea => ({
      kind: r?.kind === "comida" ? "comida" : "actividad", title: text(r?.title, 100), date: text(r?.date, 10),
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r?.time) ? r.time : "", place: text(r?.place, 160), search: text(r?.search, 200), notes: text(r?.notes, 300),
    }))
    .filter((i) => i.title && days.includes(i.date))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99"))
    .slice(0, 40);
}

export async function suggest(prompt: string, days: string[]): Promise<Idea[]> {
  // Se descarga recién al pedir ideas, para que la app siga abriendo rápido.
  const { getAI, getGenerativeModel, GoogleAIBackend, Schema } = await import("firebase/ai");
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  const responseSchema = Schema.array({
    items: Schema.object({
      properties: {
        kind: Schema.enumString({ enum: ["actividad", "comida"] }), title: Schema.string(), date: Schema.string({ description: "AAAA-MM-DD" }),
        time: Schema.string({ description: "HH:MM" }), place: Schema.string(), search: Schema.string(), notes: Schema.string(),
      },
    }),
  });
  let failure: unknown;
  for (const model of models) {
    try {
      const m = getGenerativeModel(ai, { model, generationConfig: { responseMimeType: "application/json", responseSchema } }, { timeout: 30_000 });
      const { response } = await m.generateContent(prompt);
      return cleanIdeas(JSON.parse(response.text()), days);
    } catch (error) {
      failure = error;
      // Pedido mal armado o servicio sin activar: con el otro modelo pasaría lo mismo.
      if ([400, 401, 403].includes(statusOf(error) ?? 0)) break;
    }
  }
  throw failure;
}

const statusOf = (error: unknown) => (error as { customErrorData?: { status?: number } })?.customErrorData?.status;
export function explain(error: unknown): string {
  const status = statusOf(error);
  if (status === 429) return "Se agotaron las consultas gratis por ahora. Probá más tarde.";
  if (status === 403 || (error as { code?: string })?.code === "api-not-enabled") return "Las ideas con Gemini todavía no están activadas en esta app.";
  return "Gemini no respondió. Revisá la conexión y probá de nuevo.";
}
