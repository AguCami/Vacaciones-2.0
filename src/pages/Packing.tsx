import { useEffect, useState, type FormEvent } from "react";
import { addDoc, collection, deleteDoc, doc, updateDoc, writeBatch } from "firebase/firestore";
import { Lock, Plus, X } from "lucide-react";
import { Choice } from "../components/ui";
import { db } from "../firebase";
import { nameOf, type PackItem } from "../lib/data";
import { save } from "../lib/toast";
import { useTripData } from "./TripLayout";
import { t } from "../lib/i18n";

const basics = [t("Documento o pasaporte"), t("Tarjetas y efectivo"), t("Cargador del teléfono"), t("Remedios"), t("Cepillo de dientes"), t("Ropa interior"), t("Abrigo"), t("Calzado cómodo"), t("Protector solar")];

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
      <Choice label={t("Lista")} value={list} onChange={setList} options={[{ value: "grupo", label: t("Del grupo") }, { value: "mia", label: t("Solo mía"), icon: <Lock size={14} aria-hidden /> }]} />
      <p className="muted">{shared ? t("Cosas para compartir, así no las llevan dos veces.") : t("Tu valija. Nadie más ve esta lista.")}</p>

      <form className="search-row" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={shared ? t("Parlante, botiquín, cartas…") : t("Traje de baño…")} aria-label={t("Agregar a la lista")} enterKeyHint="done" autoComplete="off" />
        <button className="btn btn-primary" aria-label={t("Agregar")} disabled={!title.trim()}><Plus size={22} /></button>
      </form>

      {items.length > 0 && (
        <div className="progress">
          <progress value={done} max={items.length} aria-label={t("Cosas listas")} />
          <span>{t("{0} de {1}", done, items.length)}</span>
        </div>
      )}
      {items.length === 0 && !shared && (
        <button type="button" className="btn" onClick={addBasics}>{t("Empezar con lo básico")}</button>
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
        <select value={who} onChange={(e) => change({ who: e.target.value })} aria-label={t("Quién lleva {0}", title)}>
          <option value="">{t("¿Quién?")}</option>
          {[...new Set([...trip.memberIds, ...(who ? [who] : [])])].map((p) => <option key={p} value={p}>{p === me.uid ? t("Yo") : nameOf(trip, p)}</option>)}
        </select>
      )}
      <button type="button" className="icon-btn" onClick={() => save(deleteDoc(ref))} aria-label={t("Quitar {0}", title)}><X size={18} /></button>
    </li>
  );
}
