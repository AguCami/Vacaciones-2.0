import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Download, Plane, Plus, Share2, Ticket } from "lucide-react";
import { SettingsSheet } from "../components/Settings";
import { TripForm } from "../components/TripForm";
import { Avatar, Empty, Field, Loading, People, Sheet } from "../components/ui";
import { useMe } from "../lib/auth";
import { cleanCode, createTrip, useTrips, type Trip } from "../lib/data";
import { countdown, range, today } from "../lib/dates";
import { useInstall } from "../lib/install";
import { toast } from "../lib/toast";
import { t } from "../lib/i18n";

export default function Trips() {
  const me = useMe();
  const { data: trips, status } = useTrips(me.uid);
  const navigate = useNavigate();
  const [open, setOpen] = useState<"nuevo" | "codigo" | "perfil" | null>(null);
  const close = () => setOpen(null);
  const now = today();
  const next = trips.filter((t) => t.endDate >= now);
  const past = trips.filter((t) => t.endDate < now).reverse();

  const actions = (
    <div className="actions actions-stack">
      <button type="button" className="btn btn-primary" onClick={() => setOpen("nuevo")}><Plus size={20} aria-hidden />{t(" Crear viaje")}</button>
      <button type="button" className="btn" onClick={() => setOpen("codigo")}><Ticket size={20} aria-hidden />{t(" Tengo una invitación")}</button>
    </div>
  );

  return (
    <>
      <header className="home-bar">
        <img src="/logo.webp" alt="" width={96} height={96} />
        <h1>{t("Rumbo")}</h1>
        <button type="button" className="avatar-btn" onClick={() => setOpen("perfil")}><span className="sr-only">{t("Tu cuenta")}</span><Avatar uid={me.uid} name={me.name} /></button>
      </header>

      <main className="page">
        {status === "loading" && <Loading />}
        {status === "error" && <p className="card error" role="alert">{t("No pudimos cargar tus viajes. Revisá la conexión y volvé a abrir la app.")}</p>}
        {status === "ready" && trips.length === 0 && (
          <section className="glass">
            <Empty icon={<Plane size={32} />} title={t("Tu primer viaje")} text={t("Creá uno e invitá al grupo con un link, o sumate a uno que ya exista.")} />
            {actions}
          </section>
        )}
        {next.length > 0 && (
          <section className="stack">
            <h2 className="section">{t("Tus viajes")}</h2>
            {next.map((t) => <TripTicket key={t.id} trip={t} />)}
          </section>
        )}
        {status === "ready" && trips.length > 0 && actions}
        {past.length > 0 && (
          <section className="stack">
            <h2 className="section">{t("Anteriores")}</h2>
            {past.map((t) => <TripTicket key={t.id} trip={t} />)}
          </section>
        )}
        <InstallHint />
        <p className="version"><span>{t("Versión {0}", __VERSION__)}</span></p>
      </main>

      {open === "nuevo" && (
        <Sheet title={t("Crear viaje")} onClose={close}>
          <TripForm
            action={t("Crear viaje")}
            onSave={async (input) => {
              try {
                navigate(`/viaje/${await createTrip(me, input)}`);
              } catch (e) {
                console.error(e);
                toast(t("No se pudo crear el viaje. Revisá la conexión y probá de nuevo."));
              }
            }}
          />
        </Sheet>
      )}
      {open === "codigo" && <Sheet title={t("Sumarme a un viaje")} onClose={close}><CodeForm /></Sheet>}
      {open === "perfil" && <SettingsSheet onClose={close} />}
    </>
  );
}

function TripTicket({ trip }: { trip: Trip }) {
  const { big, small } = countdown(trip.startDate, trip.endDate);
  const past = trip.endDate < today();
  return (
    <Link to={`/viaje/${trip.id}`} className={`ticket${past ? " ticket-past" : ""}`}>
      <span className="ticket-main">
        <strong className="ticket-name">{trip.name}</strong>
        <span className="ticket-place">{trip.place.name}</span>
        <span className="ticket-foot">
          <span>{range(trip.startDate, trip.endDate)}</span>
          <People ids={trip.memberIds} names={trip.members} />
        </span>
      </span>
      <span className="ticket-stub">
        <strong className={big.length > 3 ? "ticket-word" : undefined}>{big}</strong>
        <small>{small}</small>
      </span>
    </Link>
  );
}

function CodeForm() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/unirse/${cleanCode(text)}`);
  };
  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        <Field label={t("Link o código de invitación")} hint={t("Te lo pasa cualquiera del grupo.")}>
          <input value={text} onChange={(e) => setText(e.target.value)} required autoCapitalize="characters" autoCorrect="off" autoComplete="off" enterKeyHint="go" />
        </Field>
      </div>
      <div className="sheet-foot"><button className="btn btn-primary btn-wide" disabled={!cleanCode(text)}>{t("Continuar")}</button></div>
    </form>
  );
}

function InstallHint() {
  const { kind, install } = useInstall();
  if (!kind) return null;
  return (
    <aside className="hint">
      <Download size={22} aria-hidden />
      {kind === "boton" ? (
        <>
          <p><strong>{t("Tenela en tu teléfono")}</strong><br />{t("Se abre como cualquier app, con su ícono.")}</p>
          <button type="button" className="btn" onClick={install}>{t("Instalar")}</button>
        </>
      ) : (
        <p><strong>{t("Tenela en tu teléfono")}</strong><br />{t("Tocá ")}<Share2 size={16} aria-label={t("Compartir")} />{t(" y después \"Agregar a inicio\".")}</p>
      )}
    </aside>
  );
}
