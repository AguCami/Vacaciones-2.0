import { useSyncExternalStore } from "react";
import { deleteDoc, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "../firebase";

/** Lado de la foto guardada: alcanza para verla grande y pesa unos pocos KB, así entra en la base gratuita. */
const SIZE = 192;

interface Entry { photo: string | null; listeners: Set<() => void>; stop: () => void }
const people = new Map<string, Entry>();

/** Una sola suscripción por persona, aunque aparezca muchas veces en la pantalla. */
function watch(uid: string, notify: () => void) {
  let entry = people.get(uid);
  if (!entry) {
    const fresh: Entry = { photo: null, listeners: new Set(), stop: () => {} };
    people.set(uid, (entry = fresh));
    fresh.stop = onSnapshot(doc(db, "people", uid), (d) => {
      const photo = d.data()?.photo;
      fresh.photo = typeof photo === "string" && photo.startsWith("data:image/jpeg;base64,") ? photo : null;
      fresh.listeners.forEach((l) => l());
    // Sin permiso o sin conexión quedan las iniciales. Se olvida, para volver a intentar la próxima vez.
    }, () => { people.delete(uid); });
  }
  const mine = entry;
  mine.listeners.add(notify);
  return () => {
    mine.listeners.delete(notify);
    // Al cambiar de pantalla se vuelve a pedir enseguida: se espera antes de cortar.
    setTimeout(() => {
      if (mine.listeners.size || people.get(uid) !== mine) return;
      mine.stop();
      people.delete(uid);
    }, 30_000);
  };
}
const watchers = new Map<string, (notify: () => void) => () => void>();
export function usePhoto(uid: string): string | null {
  let subscribe = watchers.get(uid);
  if (!subscribe) watchers.set(uid, (subscribe = (notify) => watch(uid, notify)));
  return useSyncExternalStore(subscribe, () => people.get(uid)?.photo ?? null);
}

/** Recorta el centro. Al volver a dibujarla también se pierden sus datos ocultos, como el lugar donde se sacó. */
export async function squarePhoto(file: Blob): Promise<string> {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const pen = canvas.getContext("2d")!;
  // Los PNG con transparencia quedarían con fondo negro.
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, SIZE, SIZE);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}
export const savePhoto = (uid: string, photo: string | null) =>
  photo ? setDoc(doc(db, "people", uid), { photo }) : deleteDoc(doc(db, "people", uid));
