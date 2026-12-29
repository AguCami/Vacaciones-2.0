import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";

let env: RulesTestEnvironment;
const CODE = "ABCDEFGH2345";
const db = (u: string) => env.authenticatedContext(u).firestore() as any;
const trip = (o = {}) => ({
  name: "Bariloche", place: { name: "Bariloche", lat: -41.1, lon: -71.3 }, startDate: "2027-01-10", endDate: "2027-01-20",
  currency: "ARS", ownerId: "ana", memberIds: ["ana"], members: { ana: { name: "Ana" } }, inviteCode: CODE, createdAt: serverTimestamp(), ...o,
});
const expense = (o = {}) => ({ kind: "gasto", title: "Cena", cents: 1000, paidBy: "ana", splitBetween: ["ana"], date: "2027-01-10", createdBy: "ana", ...o });
const stop = (o = {}) => ({ kind: "actividad", title: "Cerro Otto", date: "2027-01-10", time: "", place: "", lat: null, lon: null, code: "", link: "", notes: "", createdBy: "ana", ...o });
const join = (u: string, code: string) => {
  const d = db(u), b = writeBatch(d);
  b.set(doc(d, "trips/t/joins", u), { code });
  b.update(doc(d, "trips/t"), { memberIds: arrayUnion(u), [`members.${u}`]: { name: u } });
  return b.commit();
};

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-vacaciones", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  const d = db("ana"), b = writeBatch(d);
  b.set(doc(d, "trips/t"), trip());
  b.set(doc(d, "invites", CODE), { tripId: "t", tripName: "Bariloche" });
  await assertSucceeds(b.commit());
});

describe("acceso", () => {
  it("un extraño no lee el viaje ni sus datos", async () => {
    await assertFails(getDoc(doc(db("eva"), "trips/t")));
    await assertFails(getDocs(collection(db("eva"), "trips/t/expenses")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as any, "trips/t")));
  });
  it("solo se listan los viajes propios", async () => {
    await assertSucceeds(getDocs(query(collection(db("ana"), "trips"), where("memberIds", "array-contains", "ana"))));
    await assertFails(getDocs(collection(db("eva"), "trips")));
  });
  it("las invitaciones se consultan pero no se listan", async () => {
    await assertSucceeds(getDoc(doc(db("eva"), "invites", CODE)));
    await assertFails(getDocs(collection(db("eva"), "invites")));
  });
  it("no se crea un viaje a nombre de otro", () => assertFails(setDoc(doc(db("eva"), "trips/x"), trip())));
});

describe("moneda del viaje", () => {
  it("la cambia el dueño, no el resto", async () => {
    await assertSucceeds(join("beto", CODE));
    await assertFails(updateDoc(doc(db("beto"), "trips/t"), { currency: "BRL" }));
    await assertFails(updateDoc(doc(db("ana"), "trips/t"), { currency: "reales" }));
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { currency: "BRL" }));
  });
});

describe("cómo llegar", () => {
  const from = { name: "Jesús María", lat: -30.98, lon: -64.09 }, to = { name: "Bombinhas", lat: -27.15, lon: -48.49 };
  it("lo define el dueño y lo ve el grupo", async () => {
    await assertSucceeds(join("beto", CODE));
    await assertFails(updateDoc(doc(db("beto"), "trips/t"), { route: { from, to } }));
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { route: { from, to } }));
    await assertSucceeds(getDoc(doc(db("beto"), "trips/t")));
    await assertFails(updateDoc(doc(db("beto"), "trips/t"), { route: null }));
    await assertSucceeds(join("caro", CODE));
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { route: null }));
  });
  it("con hasta 8 paradas ubicadas", async () => {
    const save = (u: string, via: unknown) => updateDoc(doc(db(u), "trips/t"), { route: { from, to, via } });
    await assertSucceeds(join("beto", CODE));
    await assertSucceeds(save("ana", [from]));
    await assertSucceeds(save("ana", Array(8).fill(from)));
    await assertSucceeds(join("caro", CODE));
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { name: "Bombinhas" }));
    await assertSucceeds(updateDoc(doc(db("beto"), "trips/t"), { "members.beto": { name: "Beto G" } }));
    await assertFails(save("beto", [to]));
    await assertFails(save("ana", Array(9).fill(from)));
    await assertFails(save("ana", [...Array(7).fill(from), { name: "x", lat: null, lon: null }]));
    await assertFails(save("ana", "x"));
  });
  it.each([{ from }, { from, to: { name: "Bombinhas", lat: null, lon: null } }, { from, to, via: to }, { from: { ...from, lat: 200 }, to }, "x"])("rechaza datos inválidos %#", (route) =>
    assertFails(updateDoc(doc(db("ana"), "trips/t"), { route })));
});

describe("unirse", () => {
  it("con el código correcto", async () => {
    await assertSucceeds(join("beto", CODE));
    await assertSucceeds(getDoc(doc(db("beto"), "trips/t")));
  });
  it("con código incorrecto o sin código falla", async () => {
    await assertFails(join("eva", "WRONGWRONG22"));
    await assertFails(updateDoc(doc(db("eva"), "trips/t"), { memberIds: arrayUnion("eva"), "members.eva": { name: "Eva" } }));
  });
  it("quien fue sacado no vuelve con el código viejo", async () => {
    await join("beto", CODE);
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { memberIds: ["ana"], inviteCode: "NEWCODE23456" }));
    await assertFails(getDoc(doc(db("beto"), "trips/t")));
    await assertFails(updateDoc(doc(db("beto"), "trips/t"), { memberIds: arrayUnion("beto") }));
    await assertFails(join("beto", CODE));
  });
  it("un miembro no edita el viaje, no saca a otros ni toca otros nombres", async () => {
    await join("beto", CODE);
    const t = doc(db("beto"), "trips/t");
    await assertFails(updateDoc(t, { name: "Hackeado" }));
    await assertFails(updateDoc(t, { memberIds: ["beto"] }));
    await assertFails(updateDoc(t, { "members.ana": { name: "X" } }));
    await assertFails(updateDoc(t, { ownerId: "beto" }));
    await assertFails(deleteDoc(t));
    await assertSucceeds(updateDoc(t, { "members.beto": { name: "Beto P." } }));
    await assertSucceeds(updateDoc(t, { memberIds: ["ana"] }));
  });
  it("el dueño no agrega gente a la fuerza", () =>
    assertFails(updateDoc(doc(db("ana"), "trips/t"), { memberIds: ["ana", "eva"] })));
});

describe("contenido", () => {
  it("valida gastos", async () => {
    const e = doc(db("ana"), "trips/t/expenses/1");
    await assertSucceeds(setDoc(e, expense()));
    await assertSucceeds(setDoc(e, expense({ currency: "USD" })));
    await assertFails(setDoc(e, expense({ currency: "dólares" })));
    await assertFails(setDoc(e, expense({ currency: 5 })));
    await assertFails(setDoc(e, expense({ cents: -5 })));
    await assertFails(setDoc(e, expense({ cents: 10.5 })));
    await assertFails(setDoc(e, expense({ splitBetween: ["eva"] })));
    await assertFails(setDoc(e, expense({ paidBy: "eva" })));
    await assertFails(setDoc(doc(db("ana"), "trips/t/expenses/2"), expense({ createdBy: "eva" })));
  });
  it("rechaza links peligrosos", async () => {
    const p = (link: string) => setDoc(doc(db("ana"), "trips/t/plan/1"), stop({ link }));
    await assertSucceeds(p("https://example.com"));
    await assertSucceeds(p(""));
    await assertFails(p("javascript:alert(1)"));
  });
  it("valida las coordenadas de las paradas", async () => {
    const p = (o: object) => setDoc(doc(db("ana"), "trips/t/plan/1"), stop(o));
    await assertSucceeds(p({ lat: -41.14, lon: -71.35 }));
    await assertFails(p({ lat: -41.14, lon: null }));
    await assertFails(p({ lat: 120, lon: 0 }));
    await assertFails(p({ lat: "x", lon: "y" }));
  });
  it("guarda la llegada de un vuelo, y solo en un vuelo", async () => {
    const flight = { number: "AR1670", terminal: "A", to: "Florianópolis", lat: -27.67, lon: -48.55, date: "2027-01-10", time: "10:40" };
    const p = (o: object) => setDoc(doc(db("ana"), "trips/t/plan/1"), stop(o));
    await assertSucceeds(p({ kind: "vuelo" }));
    await assertSucceeds(p({ kind: "vuelo", flight }));
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t/plan/1"), { "flight.lat": -27.6, "flight.lon": -48.5 }));
    await assertSucceeds(p({ kind: "vuelo", flight: { ...flight, lat: null, lon: null, time: "" } }));
    await assertFails(p({ flight }));
    await assertFails(p({ kind: "vuelo", flight: { ...flight, number: "<b>" } }));
    await assertFails(p({ kind: "vuelo", flight: { ...flight, lon: null } }));
    await assertFails(p({ kind: "vuelo", flight: { ...flight, otro: 1 } }));
    await assertFails(p({ kind: "vuelo", flight: "AR1670" }));
  });
  it("la lista personal es privada incluso para otros miembros", async () => {
    await join("beto", CODE);
    const item = { title: "Pasaporte", done: false, who: "", createdAt: 1 };
    await assertSucceeds(setDoc(doc(db("ana"), "trips/t/personal/ana/items/1"), item));
    await assertFails(getDoc(doc(db("beto"), "trips/t/personal/ana/items/1")));
    await assertSucceeds(setDoc(doc(db("beto"), "trips/t/packing/1"), item));
  });
});

describe("vehículo", () => {
  const car = { kind: "4x4", color: "azul", name: "Jeep Renegade", fuel: "nafta", every: 350 };
  const save = (u: string, data: unknown) => updateDoc(doc(db(u), "trips/t"), { car: data });
  it("lo elige el dueño, también con la ruta completa", async () => {
    await assertSucceeds(join("beto", CODE));
    await assertFails(save("beto", car));
    await assertSucceeds(save("ana", car));
    const p = { name: "Jesús María", lat: -30.98, lon: -64.09 };
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { route: { from: p, to: p, via: Array(8).fill(p) } }));
    await assertSucceeds(save("ana", { ...car, fuel: "electrico" }));
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { car, route: { from: p, to: p, via: Array(8).fill({ ...p, name: "Otra" }) } }));
    await assertSucceeds(updateDoc(doc(db("ana"), "trips/t"), { name: "Otro" }));
    await assertSucceeds(join("caro", CODE));
  });
  it.each([{ kind: "<b>" }, { color: "#fff" }, { fuel: "agua" }, { every: 10 }, { every: "350" }, { name: "x".repeat(41) }, { extra: 1 }])("rechaza datos inválidos %#", (o) =>
    assertFails(save("ana", { ...car, ...o })));
});

describe("fotos de perfil", () => {
  const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  const put = (as: string, uid: string, data: object) => setDoc(doc(db(as), "people", uid), data);
  it("cada uno pone y saca solo la suya", async () => {
    await assertSucceeds(put("ana", "ana", { photo }));
    await assertFails(put("eva", "ana", { photo }));
    await assertFails(deleteDoc(doc(db("eva"), "people/ana")));
    await assertSucceeds(deleteDoc(doc(db("ana"), "people/ana")));
  });
  it("se ve con cuenta, y no se pueden listar", async () => {
    await assertSucceeds(put("ana", "ana", { photo }));
    await assertSucceeds(getDoc(doc(db("beto"), "people/ana")));
    await assertSucceeds(getDoc(doc(db("beto"), "people/nadie")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as any, "people/ana")));
    await assertFails(getDocs(collection(db("beto"), "people")));
  });
  it("solo acepta una foto chica, no links ni otros datos", async () => {
    const start = "data:image/jpeg;base64,";
    await assertSucceeds(put("ana", "ana", { photo: start + "A".repeat(40000 - start.length) }));
    await assertFails(put("ana", "ana", { photo: start + "A".repeat(40001 - start.length) }));
    await assertFails(put("ana", "ana", { photo: "https://example.com/foto.jpg" }));
    await assertFails(put("ana", "ana", { photo: "data:image/svg+xml;base64,AAAA" }));
    await assertFails(put("ana", "ana", { photo, email: "ana@example.com" }));
    await assertFails(put("ana", "ana", { photo: 5 }));
  });
});
