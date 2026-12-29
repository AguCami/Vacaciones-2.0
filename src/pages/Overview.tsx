import { Link } from "react-router";
import { ChevronRight, Share2 } from "lucide-react";
import { useNow } from "../components/Flights";
import { Weather } from "../components/Weather";
import { inviteLink } from "../lib/data";
import { countdown, longDay } from "../lib/dates";
import { beThere, departure } from "../lib/flights";
import { balances, byCurrency, formatMoney } from "../lib/money";
import { kinds, nextItem, relativeDay } from "../lib/plan";
import { share } from "../lib/share";
import { useTripData } from "./TripLayout";
import { t } from "../lib/i18n";

export default function Overview() {
  const { trip, me, plan, expenses, packing, personal } = useTripData();
  const base = `/viaje/${trip.id}`;
  const { big, small } = countdown(trip.startDate, trip.endDate);
  const now = useNow();
  const next = nextItem(plan, now);
  const out = next?.kind === "vuelo" ? departure(next, now) : null;
  const NextIcon = next && kinds[next.kind].Icon;
  const mine = byCurrency(expenses, trip.currency)
    .map((g) => ({ currency: g.currency, cents: balances(g.expenses)[me.uid] ?? 0 }))
    .filter((m) => m.cents !== 0);
  const bags = [...packing, ...personal];
  const packed = bags.filter((i) => i.done).length;

  return (
    <main>
      <section className="board">
        <div className="board-beach">
          <div className="glass">
            <p className="board-place">{trip.place.name}</p>
            <p className="flaps" aria-hidden>
              {[...big].map((c, i) => (c === " " ? <span key={i} className="flap-gap" /> : <span key={i} className="flap">{c}</span>))}
            </p>
            <p className="board-label"><span className="sr-only">{big} </span>{small}</p>
          </div>
        </div>
      </section>

      <div className="page">
        {trip.memberIds.length === 1 && (
          <section className="card card-invite">
            <div>
              <h2 className="card-title">{t("Invitá al grupo")}</h2>
              <p>{t("Con el link, cada uno entra desde su teléfono.")}</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => share(trip.name, t("Sumate a {0}", trip.name), inviteLink(trip))}>
              <Share2 size={18} aria-hidden />{t(" Compartir")}
            </button>
          </section>
        )}

        <Link to={`${base}/plan`} className="card card-link">
          <span className="card-title">{t("Lo que sigue")}</span>
          {next && NextIcon ? (
            <span className="next">
              <span className="kind"><NextIcon size={22} aria-hidden /></span>
              <span>
                <strong>{next.title}</strong>
                <small>{relativeDay(next.date) ?? longDay(next.date)}{next.time && `, ${next.time}`}{next.place && ` · ${next.place}`}</small>
                {out && <small><b>{out.text}</b>{out.soon && ` · ${t("En el aeropuerto {0} · internacional {1}", beThere(next, 2), beThere(next, 3))}`}</small>}
              </span>
            </span>
          ) : (
            <span className="muted">{plan.length ? t("No queda nada pendiente en el plan.") : t("El plan está vacío. Empezá por el vuelo o el alojamiento.")}</span>
          )}
          <ChevronRight className="card-arrow" size={20} aria-hidden />
        </Link>

        <Weather trip={trip} owner={trip.ownerId === me.uid} />

        <div className="row-2">
          <Link to={`${base}/gastos`} className="card card-link">
            <span className="card-title">{t("Tus cuentas")}</span>
            {mine.map(({ currency, cents }) => (
              <span key={currency} className="figure-line">
                <strong className={`figure ${cents > 0 ? "plus" : "minus"}`}>{formatMoney(Math.abs(cents), currency)}</strong>
                <span className="muted">{cents > 0 ? t("te deben") : t("debés")}</span>
              </span>
            ))}
            {mine.length === 0 && <><strong className="figure">{t("Al día")}</strong><span className="muted">{t("sin deudas")}</span></>}
          </Link>
          <Link to={`${base}/equipaje`} className="card card-link">
            <span className="card-title">{t("Equipaje")}</span>
            <strong className="figure">{bags.length ? t("{0} de {1}", packed, bags.length) : t("Sin lista")}</strong>
            <span className="muted">{bags.length ? t("cosas listas") : t("armala ahora")}</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
