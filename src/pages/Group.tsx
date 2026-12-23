import { useState } from "react";
import { useNavigate } from "react-router";
import { LogOut, Pencil, RefreshCw, Share2, Trash2, UserMinus } from "lucide-react";
import { TripForm } from "../components/TripForm";
import { Avatar, ConfirmSheet, Sheet, useCloseSheet } from "../components/ui";
import { clearTrip, deleteTrip, inviteLink, leaveTrip, nameOf, renewInvite, updateTrip, type TripInput } from "../lib/data";
import { copy, share } from "../lib/share";
import { save, toast } from "../lib/toast";
import { useTripData } from "./TripLayout";

type Open = "editar" | "renovar" | "borrar" | "salir" | { remove: string } | null;

export default function Group() {
  const { trip, me } = useTripData();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>(null);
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
      toast("No se pudo completar. Revisá la conexión y probá de nuevo.");
    }
  };

  return (
    <main className="page">
      <section className="card">
        <h2 className="card-title">Invitar</h2>
        <p>Quien abra este link puede sumarse, ver y editar el viaje.</p>
        <button type="button" className="invite-link" onClick={() => copy(link, "Link copiado")}><span className="sr-only">Copiar link de invitación: </span>{link.replace(/^https?:\/\//, "")}</button>
        <div className="actions">
          {owner && <button type="button" className="btn" onClick={() => setOpen("renovar")}><RefreshCw size={18} aria-hidden /> Cambiar link</button>}
          <button type="button" className="btn btn-primary" onClick={() => share(trip.name, `Sumate a ${trip.name}`, link)}><Share2 size={18} aria-hidden /> Compartir</button>
        </div>
      </section>

      <section>
        <h2 className="section">Grupo</h2>
        <ul className="list">
          {trip.memberIds.map((id) => (
            <li key={id} className="member">
              <Avatar uid={id} name={nameOf(trip, id)} />
              <span><strong>{nameOf(trip, id)}{id === me.uid && " (vos)"}</strong>{id === trip.ownerId && <small>Organiza</small>}</span>
              {owner && id !== me.uid && (
                <button type="button" className="icon-btn" onClick={() => setOpen({ remove: id })} aria-label={`Sacar a ${nameOf(trip, id)}`}><UserMinus size={20} /></button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="stack">
        <h2 className="section">Este viaje</h2>
        {owner ? (
          <>
            <button type="button" className="btn btn-wide" onClick={() => setOpen("editar")}><Pencil size={18} aria-hidden /> Editar nombre, destino y fechas</button>
            <button type="button" className="btn btn-quiet-danger" onClick={() => setOpen("borrar")}><Trash2 size={18} aria-hidden /> Borrar viaje</button>
          </>
        ) : (
          <button type="button" className="btn btn-quiet-danger" onClick={() => setOpen("salir")}><LogOut size={18} aria-hidden /> Salir del viaje</button>
        )}
      </section>

      {open === "editar" && (
        <Sheet title="Editar viaje" onClose={close}>
          <EditTrip />
        </Sheet>
      )}
      {open === "renovar" && (
        <ConfirmSheet
          title="Cambiar link" text="El link anterior deja de funcionar. Quienes ya están en el viaje no se ven afectados." action="Cambiar link"
          onClose={close} onConfirm={() => attempt(() => renewInvite(trip), "Listo, hay un link nuevo")}
        />
      )}
      {open !== null && typeof open === "object" && (
        <ConfirmSheet
          title={`Sacar a ${nameOf(trip, open.remove)}`} action="Sacar del viaje"
          text="Deja de ver el viaje y el link de invitación cambia. Sus gastos siguen contando en las cuentas."
          onClose={close} onConfirm={() => attempt(() => renewInvite(trip, open.remove), "Listo, ya no es parte del viaje")}
        />
      )}
      {open === "salir" && (
        <ConfirmSheet
          title="Salir del viaje" action="Salir" text="Dejás de ver el plan y las cuentas. Tus gastos siguen contando para el grupo. Para volver necesitás el link."
          onClose={close} onConfirm={() => { goHome(); save(leaveTrip(trip, me.uid)); }}
        />
      )}
      {open === "borrar" && (
        <ConfirmSheet
          title="Borrar viaje" action="Borrar para todos" text={`Se borran el plan, los gastos y las listas de ${trip.name} para todo el grupo. No se puede deshacer.`}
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
      initial={initial} action="Guardar cambios"
      onSave={async (input) => {
        try {
          await updateTrip(trip, input, expenses);
          close();
        } catch (e) {
          console.error(e);
          toast("No se pudo guardar. Revisá la conexión y probá de nuevo.");
        }
      }}
    />
  );
}
