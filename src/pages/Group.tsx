import { useState } from "react";
import { useNavigate } from "react-router";
import { Car, ChevronRight, LogOut, Pencil, RefreshCw, Share2, Trash2, UserMinus } from "lucide-react";
import { CarSheet } from "../components/CarSheet";
import { SettingsSheet } from "../components/Settings";
import { TripForm } from "../components/TripForm";
import { Avatar, ConfirmSheet, Sheet, useCloseSheet } from "../components/ui";
import { clearTrip, deleteTrip, inviteLink, leaveTrip, nameOf, renewInvite, updateTrip, type TripInput } from "../lib/data";
import { carImage, carOf, fuels, kinds } from "../lib/car";
import { share } from "../lib/share";
import { save, toast } from "../lib/toast";
import { useTripData } from "./TripLayout";
import { t } from "../lib/i18n";

type Open = "editar" | "renovar" | "borrar" | "salir" | "cuenta" | "vehiculo" | { member: string } | { remove: string } | null;

export default function Group() {
  const { trip, me } = useTripData();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>(null);
  const member = open !== null && typeof open === "object" && "member" in open ? open.member : null;
  const car = carOf(trip);
  const owner = trip.ownerId === me.uid;
  const link = inviteLink(trip);
  const close = () => setOpen(null);
  // Se vuelve antes del último paso: esta pantalla ya no va a tener qué mostrar.
  const goHome = () => navigate("/", { replace: true });

  /** Acciones que necesitan conexión: se espera el resultado y recién ahí se cierra. */
  const attempt = async (action: () => Promise<unknown>, ok?: string) => {
    try {
      await action();
      close();
      if (ok) toast(ok);
    } catch (e) {
      console.error(e);
      toast(t("No se pudo completar. Revisá la conexión y probá de nuevo."));
    }
  };

  return (
    <main className="page">
      <section>
        <h2 className="section">{t("Participantes")}</h2>
        <ul className="list">
          {trip.memberIds.map((id) => (
            <li key={id}>
              <button type="button" className="member" onClick={() => setOpen(id === me.uid ? "cuenta" : { member: id })}>
                <Avatar uid={id} name={nameOf(trip, id)} />
                <span><strong>{nameOf(trip, id)}{id === me.uid && t(" (vos)")}</strong>{id === trip.ownerId && <small>{t("Organiza")}</small>}</span>
                <ChevronRight size={20} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card invite">
        <h2 className="card-title">{t("Invitar al viaje")}</h2>
        <div className="actions">
          {owner && <button type="button" className="btn" onClick={() => setOpen("renovar")}><RefreshCw size={18} aria-hidden />{t(" Cambiar link")}</button>}
          <button type="button" className="btn btn-primary" onClick={() => share(trip.name, t("Sumate a {0}", trip.name), link)}><Share2 size={18} aria-hidden />{t(" Compartir")}</button>
        </div>
      </section>

      <section>
        <h2 className="section">{t("Configuración del viaje")}</h2>
        <div className="card settings-list">
          {owner ? (
            <>
              <button type="button" onClick={() => setOpen("editar")}><Pencil size={20} aria-hidden />{t(" Nombre, destino, fechas y moneda")}</button>
              <button type="button" className="car-row" onClick={() => setOpen("vehiculo")}>
                <Car size={20} aria-hidden /><span>{t("Vehículo")}<small>{[car.name || kinds.find((k) => k.value === car.kind)?.label, fuels.find((f) => f.value === car.fuel)?.label].filter(Boolean).join(" · ")}</small></span>
                <img src={carImage(car)} alt="" />
              </button>
              <button type="button" className="minus" onClick={() => setOpen("borrar")}><Trash2 size={20} aria-hidden />{t(" Borrar viaje")}</button>
            </>
          ) : (
            <button type="button" className="minus" onClick={() => setOpen("salir")}><LogOut size={20} aria-hidden />{t(" Salir del viaje")}</button>
          )}
        </div>
        {!owner && <p className="muted settings-end">{t("Los datos del viaje los cambia {0}, que lo organiza.", nameOf(trip, trip.ownerId))}</p>}
      </section>

      {open === "vehiculo" && <CarSheet onClose={close} />}
      {open === "cuenta" && <SettingsSheet onClose={close} />}
      {member && (
        <Sheet title={nameOf(trip, member)} onClose={close}>
          <div className="sheet-body">
            <div className="profile">
              <Avatar uid={member} name={nameOf(trip, member)} size="l" />
              <p>{member === trip.ownerId ? t("Organiza el viaje.") : t("Puede ver y editar el plan, el mapa y los gastos.")}</p>
            </div>
            <p className="muted">{t("Su nombre y su foto los cambia desde su propia cuenta.")}</p>
            {owner && <div className="actions"><button type="button" className="btn btn-quiet-danger btn-wide" onClick={() => setOpen({ remove: member })}><UserMinus size={20} aria-hidden />{t(" Sacar del viaje")}</button></div>}
          </div>
        </Sheet>
      )}
      {open === "editar" && (
        <Sheet title={t("Editar viaje")} onClose={close}>
          <EditTrip />
        </Sheet>
      )}
      {open === "renovar" && (
        <ConfirmSheet
          title={t("Cambiar link")} text={t("El link anterior deja de funcionar. Quienes ya están en el viaje no se ven afectados.")} action={t("Cambiar link")}
          onClose={close} onConfirm={() => attempt(() => renewInvite(trip), t("Listo, hay un link nuevo"))}
        />
      )}
      {open !== null && typeof open === "object" && "remove" in open && (
        <ConfirmSheet
          title={t("Sacar a {0}", nameOf(trip, open.remove))} action={t("Sacar del viaje")}
          text={t("Deja de ver el viaje y el link de invitación cambia. Sus gastos siguen contando en las cuentas.")}
          onClose={close} onConfirm={() => attempt(() => renewInvite(trip, open.remove), t("Listo, ya no es parte del viaje"))}
        />
      )}
      {open === "salir" && (
        <ConfirmSheet
          title={t("Salir del viaje")} action={t("Salir")} text={t("Dejás de ver el plan y las cuentas. Tus gastos siguen contando para el grupo. Para volver necesitás el link.")}
          onClose={close} onConfirm={() => { goHome(); save(leaveTrip(trip, me.uid)); }}
        />
      )}
      {open === "borrar" && (
        <ConfirmSheet
          title={t("Borrar viaje")} action={t("Borrar para todos")} text={t("Se borran el plan, los gastos y las listas de {0} para todo el grupo. No se puede deshacer.", trip.name)}
          onClose={close} onConfirm={() => attempt(async () => { await clearTrip(trip, me.uid); goHome(); save(deleteTrip(trip)); })}
        />
      )}
    </main>
  );
}

function EditTrip() {
  const { trip, expenses } = useTripData();
  const close = useCloseSheet();
  const { name, place, startDate, endDate, currency } = trip;
  const initial: TripInput = { name, place, startDate, endDate, currency };
  return (
    <TripForm
      initial={initial} action={t("Guardar cambios")}
      onSave={async (input) => {
        try {
          await updateTrip(trip, input, expenses);
          close();
        } catch (e) {
          console.error(e);
          toast(t("No se pudo guardar. Revisá la conexión y probá de nuevo."));
        }
      }}
    />
  );
}
