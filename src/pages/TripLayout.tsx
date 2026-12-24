import { Link, NavLink, Outlet, useOutletContext, useParams } from "react-router";
import { CalendarDays, ChevronLeft, House, Luggage, Map as MapIcon, MapPinOff, Wallet, Settings } from "lucide-react";
import { Empty, Loading, People } from "../components/ui";
import { useMe, type Session } from "../lib/auth";
import { byDate, useItems, useTrip, type Live, type PackItem, type PlanItem, type Trip } from "../lib/data";
import { range } from "../lib/dates";
import type { Expense } from "../lib/money";
import { t } from "../lib/i18n";

export interface TripData {
  me: Session;
  trip: Trip;
  plan: PlanItem[];
  expenses: Expense[];
  packing: PackItem[];
  personal: PackItem[];
}
export const useTripData = () => useOutletContext<TripData>();

const tabs = [
  { to: "", label: t("Inicio"), Icon: House },
  { to: "plan", label: t("Plan"), Icon: CalendarDays },
  { to: "mapa", label: t("Mapa"), Icon: MapIcon },
  { to: "gastos", label: t("Gastos"), Icon: Wallet },
  { to: "equipaje", label: t("Equipaje"), Icon: Luggage },
];

export default function TripLayout() {
  const { id = "" } = useParams();
  const me = useMe();
  const trip = useTrip(id);

  if (trip.status === "error" || (trip.status === "ready" && !trip.data)) {
    return (
      <main className="page page-center">
        <Empty page icon={<MapPinOff size={32} />} title={t("No encontramos este viaje")} text={t("Puede que lo hayan borrado o que ya no seas parte del grupo.")}>
          <Link to="/" className="btn">{t("Ir a mis viajes")}</Link>
        </Empty>
      </main>
    );
  }
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-in">
          <Link to="/" className="icon-btn" aria-label={t("Volver a mis viajes")}><ChevronLeft size={26} /></Link>
          <div className="topbar-title">
            <h1>{trip.data?.name ?? "\u00a0"}</h1>
            {trip.data && <p>{range(trip.data.startDate, trip.data.endDate)}</p>}
          </div>
          {trip.data && (
            <Link to={`/viaje/${id}/grupo`} className="people-btn">
              <Settings size={18} aria-hidden />
              <span className="sr-only">{t("Grupo: {0}", trip.data.memberIds.length === 1 ? t("1 persona") : t("{0} personas", trip.data.memberIds.length))}</span>
              <People ids={trip.data.memberIds} names={trip.data.members} max={3} />
            </Link>
          )}
        </div>
      </header>
      {trip.data ? <Contents key={id} trip={trip.data} me={me} /> : <main className="page"><Loading /></main>}
      <nav className="tabbar" aria-label={t("Secciones del viaje")}>
        <div className="tabbar-in">
          {tabs.map(({ to, label, Icon }) => (
            <NavLink key={to} to={`/viaje/${id}${to && `/${to}`}`} end className="tab">
              <span className="tab-icon"><Icon size={22} aria-hidden /></span>{label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

/** Se suscribe recién con el viaje cargado: antes, las reglas todavía no dejan leer su contenido. */
function Contents({ trip, me }: { trip: Trip; me: Session }) {
  const base = `trips/${trip.id}`;
  const plan = useItems<PlanItem>(`${base}/plan`);
  const expenses = useItems<Expense>(`${base}/expenses`);
  const packing = useItems<PackItem>(`${base}/packing`);
  const personal = useItems<PackItem>(`${base}/personal/${me.uid}/items`);
  const all: Live<unknown>[] = [plan, expenses, packing, personal];

  if (all.some((l) => l.status === "loading")) return <main className="page"><Loading /></main>;
  const byAge = (a: PackItem, b: PackItem) => a.createdAt - b.createdAt;
  const context: TripData = {
    me, trip,
    plan: [...plan.data].sort(byDate),
    expenses: expenses.data,
    packing: [...packing.data].sort(byAge),
    personal: [...personal.data].sort(byAge),
  };
  return (
    <>
      {all.some((l) => l.status === "error") && <p className="offline" role="alert">{t("Una parte del viaje no cargó. Volvé a abrir la app.")}</p>}
      <Outlet context={context} />
    </>
  );
}
