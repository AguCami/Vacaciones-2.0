import { useEffect, useState } from "react";
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplet, Sun, type LucideIcon } from "lucide-react";
import type { Trip } from "../lib/data";
import { shortDay, today, weekday } from "../lib/dates";
import { forecast, forecastFrom, sky, type Day, type Sky } from "../lib/weather";
import { t } from "../lib/i18n";

const icons: Record<Sky, LucideIcon> = {
  sol: Sun, algo: CloudSun, nublado: Cloud, niebla: CloudFog, llovizna: CloudDrizzle, lluvia: CloudRain, nieve: CloudSnow, tormenta: CloudLightning,
};

export function Weather({ trip, owner }: { trip: Trip; owner: boolean }) {
  const { lat, lon } = trip.place;
  const now = today();
  const from = forecastFrom(trip.startDate);
  const active = lat != null && lon != null && now >= from && now <= trip.endDate;
  const [days, setDays] = useState<Day[] | "error" | null>(null);

  useEffect(() => {
    if (!active) return;
    let current = true;
    forecast(lat, lon).then((d) => current && setDays(d), () => current && setDays("error"));
    return () => { current = false; };
  }, [active, lat, lon]);

  if (now > trip.endDate || (lat == null && !owner)) return null;
  const shown = Array.isArray(days) ? days.filter((d) => d.date >= trip.startDate && d.date >= now && d.date <= trip.endDate) : [];

  return (
    <section className="card">
      <h2 className="card-title">{t("Clima en {0}", trip.place.name.split(",")[0])}</h2>
      {lat == null ? (
        <p className="muted">{t("Para verlo, editá el viaje y elegí el destino de la lista de ciudades.")}</p>
      ) : now < from ? (
        <p className="muted">{t("El pronóstico aparece a partir del {0}, 15 días antes de salir.", shortDay(from))}</p>
      ) : days === "error" ? (
        <p className="muted">{t("El pronóstico no está disponible en este momento.")}</p>
      ) : days === null ? (
        <div className="weather weather-wait" role="status" aria-label={t("Cargando el pronóstico")} />
      ) : (
        <>
          <ol className="weather" tabIndex={0} aria-label={t("Pronóstico por día")}>
            {shown.map((d) => {
              const { sky: s, label } = sky(d.code);
              const Icon = icons[s];
              return (
                <li key={d.date}>
                  <span className="weather-day">{weekday(d.date)} {Number(d.date.slice(8))}</span>
                  <Icon size={26} aria-label={label} className={`sky sky-${s}`} />
                  <span><strong>{Math.round(d.max)}°</strong> <span className="muted">{Math.round(d.min)}°</span></span>
                  <span className="weather-rain">{d.rain != null && d.rain >= 20 ? <><Droplet size={12} aria-label={t("Probabilidad de lluvia")} />{d.rain}%</> : "\u00a0"}</span>
                </li>
              );
            })}
          </ol>
          <p className="credit">{t("Datos de ")}<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">{t("Open-Meteo")}</a></p>
        </>
      )}
    </section>
  );
}
