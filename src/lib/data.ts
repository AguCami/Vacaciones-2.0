import { useEffect, useState } from "react";
import {
  arrayRemove, arrayUnion, collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, where, writeBatch,
  type DocumentReference, updateDoc,
} from "firebase/firestore";
import { db } from "../firebase";
import type { Car } from "./car";
import type { Session } from "./auth";
import type { Flight } from "./flights";
import type { Expense } from "./money";
import { t } from "./i18n";

export interface Coords { lat: number | null; lon: number | null }
export interface Place extends Coords { name: string }

export interface Trip {
  id: string;
  name: string;
  place: Place;
  startDate: string;
  endDate: string;
  currency: string;
  ownerId: string;
  memberIds: string[];
  /** Incluye a quienes ya se fueron, para que las cuentas sigan mostrando su nombre. */
  members: Record<string, { name: string }>;
  inviteCode: string;
  /** Cómo llegar. Lo define quien creó el viaje. */
  route?: Route | null;
  car?: Car | null;
}
/** `via`: paradas del camino, en orden. */
export interface Route { from: Place; to: Place; via?: Place[] }
export const MAX_VIA = 8;
export type TripInput = Pick<Trip, "name" | "place" | "startDate" | "endDate" | "currency">;

export type PlanKind = "vuelo" | "alojamiento" | "traslado" | "comida" | "actividad";
export interface PlanItem extends Coords {
  id: string;
  kind: PlanKind;
  title: string;
  date: string;
  time: string;
  place: string;
  code: string;
  link: string;
  notes: string;
  createdBy: string;
  /** Solo en los vuelos. */
  flight?: Flight;
}
export interface PackItem { id: string; title: string; done: boolean; who: string; createdAt: number }

export const nameOf = (trip: Trip, uid: string) => trip.members[uid]?.name ?? t("Alguien");
export const byDate = (a: PlanItem, b: PlanItem) =>
  // Sin hora va al final del día.
  a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || a.title.localeCompare(b.title);

/* Lectura en tiempo real */

export interface Live<T> { data: T; status: "loading" | "ready" | "error" }

function useLive<T>(key: string, empty: T, subscribe: (ok: (data: T) => void, fail: (e: Error) => void) => () => void): Live<T> {
  const [state, setState] = useState<Live<T> & { key: string }>({ key: "", data: empty, status: "loading" });
  useEffect(
    () =>
      subscribe(
        (data) => setState({ key, data, status: "ready" }),
        (error) => {
          console.error(error);
          setState({ key, data: empty, status: "error" });
        },
      ),
    // `key` identifica por completo a la suscripción.
    [key],
  );
  return state.key === key ? state : { data: empty, status: "loading" };
}

const NONE: never[] = [];

export function useTrips(uid: string): Live<Trip[]> {
  return useLive<Trip[]>(`trips:${uid}`, NONE, (ok, fail) =>
    onSnapshot(
      query(collection(db, "trips"), where("memberIds", "array-contains", uid)),
      (snap) => ok(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Trip).sort((a, b) => a.startDate.localeCompare(b.startDate))),
      fail,
    ),
  );
}
export function useTrip(id: string): Live<Trip | null> {
  return useLive<Trip | null>(`trip:${id}`, null, (ok, fail) =>
    onSnapshot(doc(db, "trips", id), (d) => ok(d.exists() ? ({ ...d.data(), id: d.id } as Trip) : null), fail),
  );
}
export function useItems<T>(path: string): Live<T[]> {
  return useLive<T[]>(path, NONE, (ok, fail) =>
    onSnapshot(collection(db, path), (snap) => ok(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T)), fail),
  );
}

/* Viajes e invitaciones: necesitan conexión, por eso se esperan */

/** 12 caracteres al azar (60 bits), sin letras que se confunden con números. */
export function newCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => alphabet[n & 31]).join("");
}
export const cleanCode = (raw: string) => (raw.split("/").pop() ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
export const inviteLink = (trip: Trip) => `${location.origin}/unirse/${trip.inviteCode}`;

export async function createTrip(me: Session, input: TripInput): Promise<string> {
  const ref = doc(collection(db, "trips"));
  const inviteCode = newCode();
  const batch = writeBatch(db);
  batch.set(ref, {
    ...input, inviteCode, ownerId: me.uid, memberIds: [me.uid], members: { [me.uid]: { name: me.name } }, createdAt: serverTimestamp(),
  });
  batch.set(doc(db, "invites", inviteCode), { tripId: ref.id, tripName: input.name });
  await batch.commit();
  return ref.id;
}

export async function updateTrip(trip: Trip, input: TripInput, expenses: Expense[]) {
  if (input.currency !== trip.currency) {
    // Los gastos viejos usan la moneda del viaje: antes de cambiarla, se les anota la que tenían.
    const old = expenses.filter((e) => !e.currency);
    for (let i = 0; i < old.length; i += 400) {
      const stamp = writeBatch(db);
      old.slice(i, i + 400).forEach((e) => stamp.update(doc(db, `trips/${trip.id}/expenses`, e.id), { currency: trip.currency }));
      await stamp.commit();
    }
  }
  const batch = writeBatch(db);
  const { name, place, startDate, endDate, currency } = input;
  batch.update(doc(db, "trips", trip.id), { name, place, startDate, endDate, currency });
  batch.update(doc(db, "invites", trip.inviteCode), { tripName: input.name });
  return batch.commit();
}

export const setRoute = (trip: Trip, route: Route | null) => updateDoc(doc(db, "trips", trip.id), { route });

export const setCar = (trip: Trip, car: Car) => updateDoc(doc(db, "trips", trip.id), { car });

/** Anula el link anterior. Si se indica una persona, además la saca del viaje. */
export function renewInvite(trip: Trip, remove?: string) {
  const inviteCode = newCode();
  const batch = writeBatch(db);
  batch.update(doc(db, "trips", trip.id), { inviteCode, ...(remove && { memberIds: arrayRemove(remove) }) });
  batch.delete(doc(db, "invites", trip.inviteCode));
  batch.set(doc(db, "invites", inviteCode), { tripId: trip.id, tripName: trip.name });
  return batch.commit();
}

export async function findInvite(code: string): Promise<{ tripId: string; tripName: string } | null> {
  if (!code) return null;
  const snap = await getDoc(doc(db, "invites", code));
  return snap.exists() ? (snap.data() as { tripId: string; tripName: string }) : null;
}

export function joinTrip(me: Session, tripId: string, code: string) {
  const batch = writeBatch(db);
  batch.set(doc(db, "trips", tripId, "joins", me.uid), { code });
  batch.update(doc(db, "trips", tripId), { memberIds: arrayUnion(me.uid), [`members.${me.uid}`]: { name: me.name } });
  return batch.commit();
}

export function leaveTrip(trip: Trip, uid: string) {
  const batch = writeBatch(db);
  batch.update(doc(db, "trips", trip.id), { memberIds: arrayRemove(uid) });
  return batch.commit();
}

export function renameInTrips(trips: Trip[], me: Session, name: string) {
  const batch = writeBatch(db);
  for (const t of trips) batch.update(doc(db, "trips", t.id), { [`members.${me.uid}`]: { name } });
  return batch.commit();
}

/** Primer paso para borrar un viaje: su contenido, que después ya no se podría leer. */
export async function clearTrip(trip: Trip, uid: string) {
  const paths = ["plan", "expenses", "packing", `personal/${uid}/items`];
  const found = await Promise.all(paths.map((p) => getDocs(collection(db, `trips/${trip.id}/${p}`))));
  const refs: DocumentReference[] = found.flatMap((s) => s.docs.map((d) => d.ref));
  // Firestore acepta hasta 500 operaciones por lote.
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}
export function deleteTrip(trip: Trip) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "invites", trip.inviteCode));
  batch.delete(doc(db, "trips", trip.id));
  return batch.commit();
}
