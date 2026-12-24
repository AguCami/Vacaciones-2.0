import { addDays, today } from "./dates";
import { t } from "./i18n";

export interface Day { date: string; code: number; max: number; min: number; rain: number | null }

/** Open-Meteo pronostica hoy y los 15 días siguientes. */
export const FORECAST_DAYS = 16;
export const forecastFrom = (start: string) => addDays(start, 1 - FORECAST_DAYS);

const cache = new Map<string, { at: number; days: Promise<Day[]> }>();

export function forecast(lat: number, lon: number): Promise<Day[]> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${today()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60e3) return hit.days;
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(lat), longitude: String(lon), timezone: "auto", forecast_days: String(FORECAST_DAYS),
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
  }).toString();
  const days = fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`Clima: HTTP ${r.status}`);
    const { daily } = await r.json();
    return (daily.time as string[])
      .map((date, i) => ({
        date, code: daily.weather_code[i], max: daily.temperature_2m_max[i], min: daily.temperature_2m_min[i],
        rain: daily.precipitation_probability_max?.[i] ?? null,
      }))
      .filter((d) => d.max != null && d.min != null);
  });
  cache.set(key, { at: Date.now(), days });
  days.catch(() => cache.delete(key));
  return days;
}

export type Sky = "sol" | "algo" | "nublado" | "niebla" | "llovizna" | "lluvia" | "nieve" | "tormenta";
/** Agrupa los códigos WMO en lo que importa para salir. */
export function sky(code: number): { sky: Sky; label: string } {
  if (code === 0) return { sky: "sol", label: t("Despejado") };
  if (code <= 2) return { sky: "algo", label: t("Algo nublado") };
  if (code === 3) return { sky: "nublado", label: t("Nublado") };
  if (code <= 48) return { sky: "niebla", label: t("Niebla") };
  if (code <= 57) return { sky: "llovizna", label: t("Llovizna") };
  if (code <= 67 || (code >= 80 && code <= 82)) return { sky: "lluvia", label: t("Lluvia") };
  if (code <= 77 || code === 85 || code === 86) return { sky: "nieve", label: t("Nieve") };
  return { sky: "tormenta", label: t("Tormenta") };
}
