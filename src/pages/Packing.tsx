import { useEffect, useState, type FormEvent } from "react";
import { addDoc, collection, deleteDoc, doc, updateDoc, writeBatch } from "firebase/firestore";
import { Lock, Plus, X } from "lucide-react";
import { Choice } from "../components/ui";
import { db } from "../firebase";
import { nameOf, type PackItem } from "../lib/data";
import { save } from "../lib/toast";
import { useTripData } from "./TripLayout";

const basics = ["Documento o pasaporte", "Tarjetas y efectivo", "Cargador del teléfono", "Remedios", "Cepillo de dientes", "Ropa interior", "Abrigo", "Calzado cómodo", "Protector solar"];

export default function Packing() {
  const { trip, packing, personal, me } = useTripData();
  const [list, setList] = useState<"grupo" | "mia">("grupo");
  const [title, setTitle] = useState("");
  const shared = list === "grupo";
  const items = shared ? packing : personal;
  const path = shared ? `trips/${trip.id}/packing` : `trips/${trip.id}/personal/${me.uid}/items`;
  const done = items.filter((i) => i.done).length;
  const fresh = (t: string, n = 0): Omit<PackItem, "id"> => ({ title: t, done: false, who: "", createdAt: Date.now() + n });

  function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    save(addDoc(collection(db, path), fresh(title.trim())));
    setTitle("");
  }
  function addBasics() {
    const batch = writeBatch(db);
    basics.forEach((b, n) => batch.set(doc(collection(db, path)), fresh(b, n)));
    save(batch.commit());
  }

  return (
    <main className="page">
      <Choice label="Lista" value={list} onChange={setList} options={[{ value: "grupo", label: "Del grupo" }, { value: "mia", label: "Solo mía", icon: <Lock size={14} aria-hidden /> }]} />
      <p className="muted">{shared ? "Cosas para compartir, así no las llevan dos veces." : "Tu valija. Nadie más ve esta lista."}</p>

      <form className="search-row" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={shared ? "Parlante, botiquín, cartas…" : "Traje de baño…"} aria-label="Agregar a la lista" enterKeyHint="done" autoComplete="off" />
        <button className="btn btn-primary" aria-label="Agregar" disabled={!title.trim()}><Plus size={22} /></button>
      </form>

      {items.length > 0 && (
        <div className="progress">
          <progress value={done} max={items.length} aria-label="Cosas listas" />
          <span>{done} de {items.length}</span>
        </div>
      )}
      {items.length === 0 && !shared && (
        <button type="button" className="btn" onClick={addBasics}>Empezar con lo básico</button>
      )}

      <ul className="list">
        {items.map((i) => <Row key={i.id} item={i} path={path} shared={shared} />)}
      </ul>
    </main>
  );
}

function Row({ item, path, shared }: { item: PackItem; path: string; shared: boolean }) {
  const { trip, me } = useTripData();
  // Copia local: responde al toque sin esperar a que Firestore devuelva el cambio.
  const [local, setLocal] = useState(item);
  useEffect(() => setLocal(item), [item]);
  const { title, done, who } = local;
  const ref = doc(db, path, item.id);
  const change = (part: Partial<PackItem>) => {
    setLocal({ ...local, ...part });
    save(updateDoc(ref, part));
  };

  return (
    <li className="pack">
      <label className={done ? "pack-done" : undefined}>
        <input type="checkbox" checked={done} onChange={(e) => change({ done: e.target.checked })} />
        <span>{title}</span>
      </label>
      {shared && (
        <select value={who} onChange={(e) => change({ who: e.target.value })} aria-label={`Quién lleva ${title}`}>
          <option value="">¿Quién?</option>
          {[...new Set([...trip.memberIds, ...(who ? [who] : [])])].map((p) => <option key={p} value={p}>{p === me.uid ? "Yo" : nameOf(trip, p)}</option>)}
        </select>
      )}
      <button type="button" className="icon-btn" onClick={() => save(deleteDoc(ref))} aria-label={`Quitar ${title}`}><X size={18} /></button>
    </li>
  );
}
