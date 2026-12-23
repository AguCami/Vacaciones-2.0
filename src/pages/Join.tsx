import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Ticket, TicketX } from "lucide-react";
import { Empty, Loading } from "../components/ui";
import { useMe } from "../lib/auth";
import { cleanCode, findInvite, joinTrip, useTrips } from "../lib/data";
import { toast } from "../lib/toast";

type Invite = { tripId: string; tripName: string };

export default function Join() {
  const me = useMe();
  const navigate = useNavigate();
  const code = cleanCode(useParams().code ?? "");
  const trips = useTrips(me.uid);
  const [invite, setInvite] = useState<Invite | null | "loading" | "error">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    findInvite(code).then((i) => current && setInvite(i), () => current && setInvite("error"));
    return () => { current = false; };
  }, [code]);

  const found = invite !== null && typeof invite === "object" ? invite : null;
  const already = found && trips.data.some((t) => t.id === found.tripId);
  useEffect(() => {
    if (already) navigate(`/viaje/${found.tripId}`, { replace: true });
  }, [already, found, navigate]);

  async function join() {
    if (!found) return;
    setBusy(true);
    try {
      await joinTrip(me, found.tripId, code);
      navigate(`/viaje/${found.tripId}`, { replace: true });
    } catch (e) {
      console.error(e);
      toast("No pudimos sumarte. Pedí un link nuevo o probá de nuevo en un momento.");
      setBusy(false);
    }
  }

  return (
    <main className="page page-center">
      {(invite === "loading" || already) && <Loading rows={1} />}
      {found && !already && (
        <Empty page icon={<Ticket size={32} />} title={found.tripName} text="Te invitaron a este viaje. Vas a poder ver y editar el plan, el mapa y los gastos del grupo.">
          <button type="button" className="btn btn-primary" onClick={join} disabled={busy}>{busy ? "Sumándote…" : "Sumarme al viaje"}</button>
          <Link to="/" className="link-btn">Ahora no</Link>
        </Empty>
      )}
      {(invite === null || invite === "error") && (
        <Empty
          page
          icon={<TicketX size={32} />}
          title={invite ? "No pudimos leer la invitación" : "Esta invitación ya no sirve"}
          text={invite ? "Revisá la conexión y volvé a abrir el link." : "Puede que la hayan renovado. Pedile a alguien del grupo el link actual."}
        >
          <Link to="/" className="btn">Ir a mis viajes</Link>
        </Empty>
      )}
    </main>
  );
}
