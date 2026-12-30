import { airWay, beThere, currentJourney, departure, journeys, layover, numberOf, statusLink } from "../../src/lib/flights";
import { bookingPrompt, cleanBookings, hidePrivate } from "../../src/lib/booking";
import { brandOf, brandsIn } from "../../src/lib/brands";
import { carImage } from "../../src/lib/car";
import { along, headsWest, measure, mergeStops, moreSpots, pointAt, servicesAlong, swapService } from "../../src/lib/road";
import pt from "../../src/lang/pt";
import en from "../../src/lang/en";
import type { Place } from "../../src/lib/data";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { balances, byCurrency, formatMoney, parseAmount, settle, splitEvenly } from "../../src/lib/money";
import { bySent, messageId, readMessage } from "../../src/lib/chat";
import { countdown, daysBetween, range } from "../../src/lib/dates";
import { bestSlot, decode, googleLink, distance, farFlights, formatLeg, roadSections, searchCities, wazeLink, type Stop } from "../../src/lib/geo";
import { explain } from "../../src/lib/gemini";
import { cleanIdeas, ideasPrompt, openDays } from "../../src/lib/ideas";
import { nextItem, normalizeLink, repeatedStays } from "../../src/lib/plan";
import { cleanTicket } from "../../src/lib/ticket";
import { sky } from "../../src/lib/weather";
import type { PlanItem } from "../../src/lib/data";

describe("idiomas", () => {
  const files = import.meta.glob("../../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const used = new Set(Object.entries(files).filter(([f]) => !f.includes("/lang/") && !f.endsWith("i18n.ts"))
    .flatMap(([, code]) => [...code.matchAll(/\bt\(("(?:[^"\\]|\\.)*")/g)].map((m) => (JSON.parse(m[1]) as string).trim())));
  const holes = (s: string) => [...s.matchAll(/\{\d\}/g)].map(String).sort().join();
  it.each([["pt", pt], ["en", en]])("%s tiene todos los textos, con los mismos huecos", (_, words) => {
    expect(used.size).toBeGreaterThan(400);
    expect([...used].filter((k) => !words[k] || holes(k) !== holes(words[k]))).toEqual([]);
    expect(Object.keys(words).filter((k) => !used.has(k) && k !== "moneda" && k !== "fecha")).toEqual([]);
  });
});

describe("parseAmount", () => {
  it.each([
    ["12.500,50", 1250050], ["12,500.50", 1250050], ["12500", 1250000], ["12.500", 1250000],
    ["12,5", 1250], ["1.250.000", 125000000], ["$ 300", 30000], ["0,99", 99],
  ])("%s", (s, c) => expect(parseAmount(s)).toBe(c));
  it.each(["", "abc", "0", "-5", "1,2345"])("rechaza %s", (s) => expect(parseAmount(s)).toBeNull());
});

describe("gastos", () => {
  it("no pierde centavos", () => {
    expect(splitEvenly(1000, ["a", "b", "c"])).toEqual({ a: 334, b: 333, c: 333 });
  });
  it("calcula saldos y los salda por completo", () => {
    const list = [
      { cents: 9000, paidBy: "a", splitBetween: ["a", "b", "c"] },
      { cents: 1001, paidBy: "b", splitBetween: ["b", "c"] },
    ];
    const b = balances(list);
    expect(Object.values(b).reduce((x, y) => x + y, 0)).toBe(0);
    const pays = settle(b).map((t) => ({ cents: t.cents, paidBy: t.from, splitBetween: [t.to] }));
    expect(Object.values(balances([...list, ...pays])).every((c) => c === 0)).toBe(true);
  });
  it("separa las cuentas por moneda; los gastos viejos van en la principal", () => {
    const list = [{ id: 1, currency: "USD" }, { id: 2 }, { id: 3, currency: "BRL" }, { id: 4, currency: "ARS" }];
    expect(byCurrency(list, "ARS").map((g) => [g.currency, g.expenses.map((e) => e.id)])).toEqual([["ARS", [2, 4]], ["BRL", [3]], ["USD", [1]]]);
  });
  it("cada moneda se distingue por su símbolo", () => {
    const shown = ["ARS", "USD", "BRL", "UYU", "CLP"].map((c) => formatMoney(100000, c));
    expect(new Set(shown).size).toBe(5);
  });
  it("sin deudas no propone pagos", () => expect(settle({ a: 0 })).toEqual([]));
});

describe("chat de gastos", () => {
  const trip = {
    currency: "ARS", startDate: "2027-01-10", endDate: "2027-01-25", memberIds: ["a", "b", "c"],
    members: { a: { name: "Ana Pérez" }, b: { name: "Beto Gómez" }, c: { name: "José" }, d: { name: "Se fue" } },
  };
  const read = (text: string, t = trip) => {
    const d = readMessage(text, t, "a", "2026-12-23");
    return "missing" in d ? d.missing : [d.cents / 100, d.currency, d.title, d.date, d.paidBy, d.splitBetween.join("")].join(" | ");
  };
  it.each([
    ["20 usd comida en la playa 17/01", "20 | USD | Comida en la playa | 2027-01-17 | a | abc"],
    ["Comida en la playa US$20 17/1", "20 | USD | Comida en la playa | 2027-01-17 | a | abc"],
    ["gasté 3000 en nafta", "3000 | ARS | Nafta | 2026-12-23 | a | abc"],
    ["15 mil pesos súper ayer", "15000 | ARS | Súper | 2026-12-22 | a | abc"],
    ["15k peaje", "15000 | ARS | Peaje | 2026-12-23 | a | abc"],
    ["1,5 lucas helado", "1500 | ARS | Helado | 2026-12-23 | a | abc"],
    ["2 cervezas 3000", "3000 | ARS | 2 cervezas | 2026-12-23 | a | abc"],
    ["hotel 300 noches 40 dólares", "40 | USD | Hotel 300 noches | 2026-12-23 | a | abc"],
    ["150,50 reales farmacia el 18 de enero", "150.5 | BRL | Farmacia | 2027-01-18 | a | abc"],
    ["R$ 1.250,90 alquiler de sombrilla", "1250.9 | BRL | Alquiler de sombrilla | 2026-12-23 | a | abc"],
    ["$ 4500 taxi pagó Beto", "4500 | ARS | Taxi | 2026-12-23 | b | abc"],
    ["José pagó 60 usd excursión entre Ana y José 12-01-2027", "60 | USD | Excursión | 2027-01-12 | c | ac"],
    ["cena 80 usd entre yo, beto", "80 | USD | Cena | 2026-12-23 | a | ab"],
    ["pago estacionamiento 500", "500 | ARS | Pago estacionamiento | 2026-12-23 | a | abc"],
    ["taxi 900 pagó Carlos", "900 | ARS | Taxi pagó Carlos | 2026-12-23 | a | abc"],
    ["regalo entre amigos 700", "700 | ARS | Regalo entre amigos | 2026-12-23 | a | abc"],
    ["1/2 kilo de helado 9000", "9000 | ARS | 1/2 kilo de helado | 2026-12-23 | a | abc"],
    ["agua 800 31/02", "800 | ARS | Agua 31/02 | 2026-12-23 | a | abc"],
    ["500 nafta 28/12", "500 | ARS | Nafta | 2026-12-28 | a | abc"],
    ["realmente rico 700", "700 | ARS | Realmente rico | 2026-12-23 | a | abc"],
  ])("%s", (text, out) => expect(read(text)).toBe(out));
  it("un pago entre dos salda la deuda, no se divide", () => {
    expect(readMessage("le pagué 50 usd a Beto", trip, "a", "2026-12-23")).toMatchObject({ kind: "pago", cents: 5000, currency: "USD", paidBy: "a", splitBetween: ["b"] });
    expect(readMessage("Beto me pagó 3000", trip, "a", "2026-12-23")).toMatchObject({ kind: "pago", paidBy: "b", splitBetween: ["a"] });
  });
  it("pregunta lo que falta en vez de inventarlo", () => {
    expect(read("comida en la playa")).toBe("monto");
    expect(read("comida 17/01")).toBe("monto");
    expect(read("20 usd")).toBe("titulo");
    expect(read("20 usd 17/01 pagó Beto")).toBe("titulo");
  });
  it("no adivina entre dos personas con el mismo nombre", () => {
    const twins = { ...trip, members: { ...trip.members, c: { name: "Beto Ruiz" } } };
    expect(read("taxi 900 pagó Beto", twins)).toContain("Taxi pagó Beto | 2026-12-23 | a");
    expect(read("taxi 900 pagó Beto Ruiz", twins)).toContain("Taxi | 2026-12-23 | c");
  });
  it("pesos son los del viaje, o argentinos si el viaje va en otra moneda", () => {
    expect(read("taxi 900 pesos", { ...trip, currency: "UYU" })).toContain("UYU");
    expect(read("taxi 900 pesos", { ...trip, currency: "BRL" })).toContain("ARS");
    expect(read("taxi 900", { ...trip, currency: "BRL" })).toContain("BRL");
  });
  it("ordena por día y por envío; los viejos van antes", () => {
    const e = (id: string, date: string) => ({ id, date }) as Parameters<typeof bySent>[0];
    const one = messageId(1000), two = messageId(2000);
    expect([e(two, "2027-01-02"), e("zViejo", "2027-01-02"), e(one, "2027-01-02"), e(two, "2027-01-01")].sort(bySent).map((x) => x.id)).toEqual([two, "zViejo", one, two]);
  });
});

describe("avisos de Gemini", () => {
  const fail = (status: number | undefined, message = "x") => Object.assign(new Error(message), { customErrorData: { status } });
  beforeEach(() => vi.stubGlobal("navigator", { onLine: true }));
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    [fail(429), "consultas gratis"], [fail(429, "Gemini Developer API is overloaded"), "saturado"], [fail(503), "saturado"], [fail(401), "no aceptó la verificación"],
    [fail(403), "no está activado"], [fail(undefined, "AppCheck: ReCAPTCHA error"), "verificar la app"], [fail(undefined, "Timeout has expired."), "tardó"],
    [new TypeError("Failed to fetch dynamically imported module"), "versión nueva"], [fail(400), "Detalle: 400"], [new SyntaxError("JSON"), "Detalle: SyntaxError"],
  ])("%s", (e, text) => expect(explain(e)).toContain(text));
  it("sin conexión", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(explain(fail(undefined))).toContain("No hay conexión");
  });
});

describe("ticket", () => {
  const read = (raw: unknown) => cleanTicket(raw, "ARS", "2027-01-17");
  const ok = { total: 187.45, currency: "BRL", title: " Supermercado  Angeloni ", date: "2027-01-16" };
  it("toma lo que se leyó", () => expect(read(ok)).toEqual({ cents: 18745, currency: "BRL", title: "Supermercado Angeloni", date: "2027-01-16", guessed: [] }));
  it("avisa lo que completó", () => {
    expect(read({ ...ok, currency: "", date: "" })).toMatchObject({ currency: "ARS", date: "2027-01-17", guessed: ["moneda", "fecha"] });
    expect(read({ ...ok, currency: "XXX" })).toMatchObject({ currency: "ARS", guessed: ["moneda"] });
    for (const date of ["2027-02-31", "2027-06-01", "2017-01-16", "16/01/2027"]) expect(read({ ...ok, date })).toMatchObject({ date: "2027-01-17", guessed: ["fecha"] });
  });
  it("sin total no inventa un gasto", () => {
    for (const total of [0, -5, "20", null, 1e15, NaN]) expect(read({ ...ok, total })).toBeNull();
    expect(read(null)).toBeNull();
  });
});

describe("fechas", () => {
  it("describe el período", () => {
    expect(range("2027-01-01", "2027-01-10")).toBe("1 ene – 10 ene 2027");
    expect(range("2027-01-01", "2027-01-01")).toBe("1 ene 2027");
  });
  it("cuenta días", () => expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3));
  it("cuenta regresiva", () => {
    expect(countdown("2027-01-10", "2027-01-20", "2027-01-01").big).toBe("9");
    expect(countdown("2027-01-10", "2027-01-20", "2027-01-09").big).toBe("Mañana");
    expect(countdown("2027-01-10", "2027-01-20", "2027-01-10")).toEqual({ big: "Día 1", small: "de 11" });
    expect(countdown("2027-01-10", "2027-01-20", "2027-01-21").big).toBe("Listo");
  });
});

describe("mapa", () => {
  const stop = (kind: PlanItem["kind"]) => ({ kind });
  it("no pide ruta por calles después de un vuelo", () => {
    const [a, v, h, c] = [stop("traslado"), stop("vuelo"), stop("alojamiento"), stop("comida")];
    expect(roadSections([a, v, h, c])).toEqual([[a, v], [h, c]]);
    expect(roadSections([v])).toEqual([[v]]);
    expect(roadSections([])).toEqual([]);
  });
  it("encuadra sin el aeropuerto de otra ciudad, pero con el local", () => {
    const at = (id: string, kind: PlanItem["kind"], lat: number, lon: number) => ({ id, kind, lat, lon }) as Stop;
    const [ezeiza, local, hotel] = [at("lejos", "vuelo", -34.8, -58.5), at("cerca", "vuelo", -41.15, -71.16), at("hotel", "alojamiento", -41.13, -71.31)];
    expect([...farFlights([ezeiza, hotel])]).toEqual(["lejos"]);
    expect([...farFlights([hotel, local])]).toEqual([]);
    expect([...farFlights([ezeiza])]).toEqual([]);
  });
  it("mide y describe tramos", () => {
    expect(distance({ lat: -34.6, lon: -58.4 }, { lat: -41.13, lon: -71.31 }) / 1000).toBeCloseTo(1350, -2);
    expect(formatLeg({ meters: 640, seconds: 95 })).toBe("2 min · 640 m");
    expect(formatLeg({ meters: 4250, seconds: 720 })).toBe("12 min · 4,3 km");
    expect(formatLeg({ meters: 158400, seconds: 7500 })).toBe("2 h 5 min · 158 km");
  });
  it("arma el link de Waze", () =>
    expect(wazeLink({ lat: -41.1, lon: -71.3 })).toBe("https://waze.com/ul?ll=-41.1,-71.3&navigate=yes"));
});

describe("plan", () => {
  it.each([
    ["", ""], ["www.hotel.com/reserva", "https://www.hotel.com/reserva"], ["https://a.com/x?y=1", "https://a.com/x?y=1"], ["hotel.com:8080", "https://hotel.com:8080/"],
  ])("completa el link %s", (raw, ok) => expect(normalizeLink(raw)).toBe(ok));
  it.each(["javascript:alert(1)", "data:text/html,x", "hola", "mailto:a@b.com"])("rechaza %s", (raw) => expect(normalizeLink(raw)).toBeNull());
  it("encuentra lo próximo", () => {
    const item = (id: string, date: string, time: string) => ({ id, date, time }) as PlanItem;
    const plan = [item("a", "2027-01-10", "09:00"), item("b", "2027-01-10", "21:00"), item("c", "2027-01-11", "")];
    expect(nextItem(plan, new Date(2027, 0, 10, 12))?.id).toBe("b");
    expect(nextItem(plan, new Date(2027, 0, 11, 23))?.id).toBe("c");
    expect(nextItem(plan, new Date(2027, 0, 12))).toBeUndefined();
  });
});

describe("clima", () => {
  it.each([[0, "sol"], [2, "algo"], [3, "nublado"], [45, "niebla"], [53, "llovizna"], [63, "lluvia"], [75, "nieve"], [81, "lluvia"], [86, "nieve"], [95, "tormenta"]])(
    "código %i", (code, s) => expect(sky(code).sky).toBe(s));
});

describe("ideas", () => {
  const trip = { startDate: "2027-01-10", endDate: "2027-01-30", place: { name: "Bombinhas, Brasil", lat: null, lon: null } };
  it("ofrece hasta diez días, desde hoy", () => {
    expect(openDays(trip, "2026-12-01")).toHaveLength(10);
    expect(openDays(trip, "2027-01-29")).toEqual(["2027-01-29", "2027-01-30"]);
    expect(openDays(trip, "2027-02-01")).toEqual([]);
  });
  it("no manda datos de las reservas", () => {
    const item = { kind: "alojamiento", date: "2027-01-10", time: "14:00", title: "Hotel secreto", code: "XK4T9Q", notes: "de Ana" } as PlanItem;
    const text = ideasPrompt(trip, ["2027-01-10"], "playa", [item]);
    expect(text).toContain("2027-01-10 14:00: alojamiento");
    expect(text).not.toMatch(/secreto|XK4T9Q|Ana/);
  });
  it("descarta lo que la app no puede guardar", () => {
    const ok = { kind: "comida", title: "Cena", date: "2027-01-10", time: "21:00", place: "Centro", search: "Centro", notes: "" };
    const out = cleanIdeas([ok, { ...ok, date: "2028-01-01" }, { ...ok, title: " " }, null, { ...ok, kind: "otro", time: "25:99", title: "x".repeat(300) }], ["2027-01-10"]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual(ok);
    expect(out[1]).toMatchObject({ kind: "actividad", time: "" });
    expect(out[1].title).toHaveLength(100);
    expect(cleanIdeas({ error: 1 }, ["2027-01-10"])).toEqual([]);
  });
});

describe("paradas del camino", () => {
  const jm = { lat: -30.98, lon: -64.09 }, sf = { lat: -31.63, lon: -60.7 }, uru = { lat: -29.76, lon: -57.09 }, poa = { lat: -30.03, lon: -51.23 }, bom = { lat: -27.15, lon: -48.49 };
  it("cada una va donde menos desvía", () => {
    expect(bestSlot([jm, bom], uru)).toBe(0);
    expect(bestSlot([jm, uru, bom], poa)).toBe(1);
    expect(bestSlot([jm, uru, poa, bom], sf)).toBe(0);
  });
  it("pasan a Google Maps en orden", () => {
    const q = new URL(googleLink([jm, uru, poa, bom])).searchParams;
    expect([q.get("origin"), q.get("waypoints"), q.get("destination")]).toEqual(["-30.98,-64.09", "-29.76,-57.09|-30.03,-51.23", "-27.15,-48.49"]);
    expect(new URL(googleLink([jm, bom])).searchParams.has("waypoints")).toBe(false);
  });
});

describe("sobre el camino", () => {
  // 10 tramos de un grado hacia el este por el ecuador: unos 1112 km.
  const road = measure(Array.from({ length: 11 }, (_, i): [number, number] => [0, i]));
  it("decodifica el trazo", () => expect(decode("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]));
  it("ubica un punto y vuelve", () => {
    const { off, km } = along(road, { lat: 0.01, lon: 2.5 });
    expect(Math.round(off)).toBe(1112);
    expect(pointAt(road, km).lon).toBeCloseTo(2.5, 3);
    expect(pointAt(road, 0)).toEqual({ lat: 0, lon: 0 });
    expect(headsWest(road, 0)).toBe(false);
    expect(headsWest(measure([[0, 5], [0, 4]]), 111)).toBe(true);
    expect(pointAt(road, 1e9).lon).toBeCloseTo(10);
  });
  const lookup = (lons: number[], fail = 0) => {
    let calls = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (calls++ < fail) return new Response("", { status: 500 });
      const [w, , e] = new URL(url).searchParams.get("viewbox")!.split(",").map(Number);
      return Response.json(lons.filter((l) => l >= w && l <= e).map((l) => ({ name: `E${l}`, lat: "0.001", lon: String(l), address: { town: "Pueblo" } })));
    });
  };
  const signal = new AbortController().signal;
  const search = (every: number, stops: Place[] = [], brands: string[] = []) => ({ road, need: "fuel" as const, every, stops, brands });
  const plan = async (every: number, stops: Place[] = [], brands: string[] = []) => {
    const list = servicesAlong(search(every, stops, brands), [], signal, () => {});
    // Las consultas van de a una por segundo.
    await vi.advanceTimersByTimeAsync(1e6);
    return list;
  };
  const run = async (every: number, stops?: Place[]) => (await plan(every, stops)).map((s) => s.place.lon);
  // El reloj nunca retrocede entre pruebas: la espera entre consultas se acuerda de la última.
  let clock = Date.now();
  beforeEach(() => { vi.useFakeTimers({ now: (clock += 1e8) }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("elige la más lejana sin pasarse, y reintenta una vez", async () => {
    lookup([1, 2.6, 3.5, 5.1, 7.4, 9], 1);
    expect(await run(300)).toEqual([2.6, 5.1, 7.4]);
  });
  it("se acomoda a una parada ya elegida", async () => {
    lookup([2, 2.6, 4.6, 7, 9.5]);
    expect((await run(301, [{ name: "Noche", lat: 0, lon: 2.02 }]))[0]).toBe(2);
  });
  it("si falta una, el tramo largo queda a la vista", async () => {
    lookup([5]);
    const [s] = await plan(302);
    expect(s.gap).toBeGreaterThan(500);
  });
  const branded = (all: Record<string, number>) => {
    vi.stubGlobal("fetch", async (url: string) => {
      const [w, , e] = new URL(url).searchParams.get("viewbox")!.split(",").map(Number);
      return Response.json(Object.entries(all).filter(([, l]) => l >= w && l <= e).map(([name, l]) => ({ name, lat: "0.001", lon: String(l) })));
    });
  };
  it("reconoce la marca por el nombre o por el dato del mapa", () => {
    expect(brandOf("Posto de Gasolina Shell Conesul")).toBe("Shell");
    expect(brandOf("Posto Trevo", "Ipiranga")).toBe("Ipiranga");
    expect(brandOf("Posto SIM")).toBe("SIM");
    expect(brandOf("CAGSA")).toBe("");
    expect(brandOf("Simón Valentín", undefined)).toBe("");
  });
  it("prefiere una conocida, y la marca pedida antes que otra", async () => {
    branded({ CAGSA: 2.6, Shell: 2.5, YPF: 2 });
    expect((await plan(303))[0].place.name).toBe("Shell");
    expect((await plan(303, [], ["YPF"]))[0].place.name).toBe("YPF");
    expect((await plan(303, [], ["Axion"]))[0].place.name).toBe("Shell");
  });
  it("al cambiar una, recalcula las siguientes solo si no alcanzan", async () => {
    branded({ "Shell a": 2.6, "YPF a": 2.4, "Shell b": 5.2, "YPF b": 4.6, "Shell c": 7.8 });
    const list = await plan(304);
    expect(list.map((s) => s.place.name)).toEqual(["Shell a", "Shell b", "Shell c"]);
    const ypf = list[0].options.find((o) => o.brand === "YPF")!;
    const job = swapService(search(304), list, 0, ypf, signal, () => {});
    await vi.advanceTimersByTimeAsync(1e6);
    expect((await job).map((s) => s.place.name).slice(0, 2)).toEqual(["YPF a", "YPF b"]);
    // Con margen de sobra, las demás quedan como estaban.
    const same = await swapService(search(400), list, 0, ypf, signal, () => {});
    expect(same.slice(2)).toEqual(list.slice(2));
    expect(same[1].gap).toBeCloseTo(list[1].km - ypf.km);
  });
  it("busca más atrás hasta encontrar otra", async () => {
    branded({ "Shell a": 2.6, "Axion a": 0.8 });
    const list = await plan(305);
    expect(list[0].options).toHaveLength(1);
    const job = moreSpots(search(305), list, 0, signal);
    await vi.advanceTimersByTimeAsync(1e6);
    expect((await job).options.map((o) => o.brand)).toEqual(["Shell", "Axion"]);
  });
  it("suma las nuevas en orden", () => {
    const p = (name: string, lon: number) => ({ name, lat: 0, lon });
    expect(mergeStops(road, [p("b", 5)], [{ place: p("a", 2), km: 222, gap: 222 }, { place: p("c", 8), km: 890, gap: 600 }]).map((x) => x.name)).toEqual(["a", "b", "c"]);
  });
});

describe("destino", () => {
  const city = (name: string, admin1: string, country: string, country_code: string, latitude: number, longitude: number, population?: number) =>
    ({ name, admin1, country, country_code, latitude, longitude, population });
  const known: Record<string, unknown[]> = {
    bombas: [city("Bombas", "Oromía", "Etiopía", "ET", 9.3, 42), city("Bombas", "Estado de Santa Catarina", "Brasil", "BR", -27.13, -48.51)],
    bombinhas: [city("Bombinhas", "Estado de Santa Catarina", "Brasil", "BR", -27.14, -48.48, 20335)],
    madrid: [city("Madrid", "Cundinamarca", "Colombia", "CO", 4.7, -74.2, 50000), city("Madrid", "Madrid", "España", "ES", 40.4, -3.7, 3200000)],
    "bombiñas": [city("Bombinasco", "Tesino", "Suiza", "CH", 46.01, 8.83)],
    "cañuelas": [city("Cañuelas", "Buenos Aires", "Argentina", "AR", -35.05, -58.76, 24380)],
    roma: [city("Roma", "Lacio", "Italia", "IT", 41.9, 12.5, 2300000)],
  };
  const search = async (q: string) => {
    vi.stubGlobal("fetch", async (url: string) => Response.json({ results: known[new URL(url).searchParams.get("name")!.toLowerCase()] }));
    return (await searchCities(q, null, new AbortController().signal)).map((f) => f.name);
  };
  afterEach(() => vi.unstubAllGlobals());
  it("junta dos lugares vecinos", async () =>
    expect(await search("bombas y bombinhas")).toEqual(["Bombas y Bombinhas, Brasil", "Bombas, Brasil", "Bombinhas, Brasil"]));
  it("prefiere el pueblo cercano y la ciudad grande", async () => {
    expect((await search("bombas"))[0]).toBe("Bombas, Brasil");
    expect((await search("madrid"))[0]).toBe("Madrid, España");
  });
  it.each(["Bombinhas, Brasil", "bombinhas brasil", "bombinhas santa catarina"])("%s", async (q) => expect(await search(q)).toEqual(["Bombinhas, Brasil"]));
  it("lugares lejanos se ofrecen por separado", async () => expect(await search("Roma y Bombinhas")).toEqual(["Roma, Italia", "Bombinhas, Brasil"]));
  it("entiende la ñ del portugués sin romper la nuestra", async () => {
    expect(await search("bombiñas")).toEqual(["Bombinhas, Brasil", "Bombinasco, Suiza"]);
    expect((await search("Bombiñas, Brasil"))[0]).toBe("Bombinhas, Brasil");
    expect(await search("bombas y bombiñas")).toContain("Bombas y Bombinhas, Brasil");
    expect(await search("Cañuelas")).toEqual(["Cañuelas, Argentina"]);
  });
  it("sin resultados", async () => expect(await search("zzzz")).toEqual([]));
});

describe("cualquier auto y destino", () => {
  it("ofrece las marcas de los países de la ruta", () => {
    expect(brandsIn(["ar", "br"])).toEqual(expect.arrayContaining(["YPF", "Ipiranga"]));
    expect(brandsIn(["es", "fr"])).toEqual(expect.arrayContaining(["Repsol", "TotalEnergies"]));
    expect(brandsIn(["ar"])).not.toContain("Petrobras");
    expect(brandsIn(["is"])).toContain("Shell");
  });
  it("reconoce marcas de otros países, y las que el mapa trae anotadas", () => {
    expect(brandOf("Estación Repsol Lugo")).toBe("Repsol");
    expect(brandOf("YPFB El Alto")).toBe("YPFB");
    expect(brandOf("Hraunbær", "Orkan")).toBe("Orkan");
  });
  it("el dibujo no usa nada escrito por la gente", () => {
    const odd = carImage({ kind: '"><img src=x>', color: '"onload=' });
    expect(odd).toBe(carImage({ kind: "auto", color: "azul" }));
    expect(carImage({ kind: "moto", color: "rojo" })).not.toBe(carImage({ kind: "moto", color: "verde" }));
  });
  it("entiende monedas de cualquier destino", () => {
    const at = (currency: string) => ({ currency, startDate: "2027-01-10", endDate: "2027-01-20", memberIds: ["ana"], members: { ana: { name: "Ana" } } });
    const read = (text: string, main: string) => readMessage(text, at(main), "ana", "2027-01-12");
    expect(read("3000 yenes ramen", "ARS")).toMatchObject({ currency: "JPY", cents: 300000, title: "Ramen" });
    expect(read("40 chf tren", "EUR")).toMatchObject({ currency: "CHF", title: "Tren" });
    expect(read("$20 food", "USD")).toMatchObject({ currency: "USD", cents: 2000 });
    expect(read("$20 comida", "BRL")).toMatchObject({ currency: "ARS" });
    expect(read("2 cup cakes 15", "USD")).toMatchObject({ currency: "USD", cents: 1500 });
  });
});

describe("reservas", () => {
  it("tapa mails y tarjetas, no códigos ni fechas", () => {
    const out = hidePrivate("ana@mail.com pagó con 4111 1111 1111 1111. Código HMABCD1234, 16/01/2027 al 31/01/2027, reserva 3849201847");
    expect(out).not.toMatch(/ana@|4111/);
    expect(out).toContain("HMABCD1234");
    expect(out).toContain("16/01/2027 al 31/01/2027");
    expect(out).toContain("3849201847");
    expect(bookingPrompt("ana@mail.com", { startDate: "2027-01-16", endDate: "2027-01-31" }, false)).not.toContain("ana@");
  });
  it("se queda solo con lo que se puede guardar", () => {
    const source = "Reserva https://www.airbnb.com/trips/1";
    const base = { kind: "alojamiento", title: "Casa", date: "2027-01-16", time: "15:00", place: "Rua A", search: "Rua A, Brasil", code: "HM1", link: "https://www.airbnb.com/trips/1", notes: "x" };
    expect(cleanBookings([base], source)[0]).toEqual(base);
    expect(cleanBookings([{ ...base, link: "https://malo.example/x", time: "25:00", kind: "otro" }], source)[0]).toMatchObject({ link: "", time: "", kind: "actividad" });
    expect(cleanBookings([{ ...base, date: "2027-02-31" }, { ...base, title: "" }, null, 3], source)).toEqual([]);
    expect(cleanBookings({}, source)).toEqual([]);
  });
});

describe("vuelos", () => {
  const AEP = { lat: -34.559, lon: -58.415 }, GRU = { lat: -23.435, lon: -46.473 }, FLN = { lat: -27.67, lon: -48.55 };
  const item = (o: Partial<PlanItem>): PlanItem => ({ id: "x", kind: "vuelo", title: "Vuelo", date: "2027-01-16", time: "08:00", place: "", lat: null, lon: null, code: "", link: "", notes: "", createdBy: "ana", ...o });
  const fly = (id: string, from: typeof AEP, to: typeof AEP, date: string, time: string, land: string, landDay = date) =>
    item({ id, ...from, date, time, flight: { number: "AR1", terminal: "", to: "Llegada", ...to, date: landDay, time: land } });
  const one = fly("1", AEP, GRU, "2027-01-16", "08:00", "11:00"), two = fly("2", GRU, FLN, "2027-01-16", "13:10", "14:20"), back = fly("3", FLN, AEP, "2027-01-31", "18:00", "20:00");
  const place = { name: "Bombinhas", lat: -27.15, lon: -48.49 };

  it("junta las escalas y separa la vuelta, aunque sea el mismo día", () => {
    expect(journeys([one, two, back]).map((j) => j.map((f) => f.id))).toEqual([["1", "2"], ["3"]]);
    expect(layover(one, two)).toBe(130);
    const same = fly("4", FLN, AEP, "2027-01-16", "20:00", "22:00");
    expect(journeys([fly("5", AEP, FLN, "2027-01-16", "08:00", "10:00"), same])).toHaveLength(2);
    expect(currentJourney(journeys([one, two, back]), "2027-01-17")![0].id).toBe("3");
    expect(currentJourney([])).toBeUndefined();
  });
  it("sigue por tierra hasta el alojamiento o el destino, y no al volver a casa", () => {
    expect(airWay([one, two], [one, two], place).map((p) => p.id)).toEqual(["1", "2", "2-llegada", "destino"]);
    const hotel = item({ id: "h", kind: "alojamiento", title: "Hotel", lat: -27.14, lon: -48.5 });
    expect(airWay([one, two], [one, two, hotel], place).at(-1)!.name).toBe("Hotel");
    expect(airWay([back], [back, hotel], place).map((p) => p.id)).toEqual(["3", "3-llegada"]);
    const other = fly("6", { lat: -23.0, lon: -47.13 }, FLN, "2027-01-16", "15:00", "16:00");
    expect(airWay([one, other], [], place).map((p) => p.id)).toEqual(["1", "1-llegada", "6", "6-llegada", "destino"]);
    expect(airWay([item({})], [], place)).toEqual([]);
  });
  it("cuenta lo que falta y la hora de estar en el aeropuerto", () => {
    expect(departure(one, new Date("2027-01-16T02:40:00"))).toEqual({ text: "Sale en 5 h 20 min", soon: true });
    expect(departure(one, new Date("2027-01-10T08:00:00"))!.text).toBe("Faltan 6 días");
    expect(departure(one, new Date("2027-01-16T08:01:00"))).toBeNull();
    expect(beThere(one, 2)).toBe("06:00");
    expect(beThere(item({ time: "01:30" }), 3)).toMatch(/15.*22:30$/);
  });
  it("encuentra el número, también en vuelos ya cargados", () => {
    expect(numberOf(one)).toBe("AR1");
    expect(numberOf(item({ title: "Vuelo ar 1670 a Bariloche" }))).toBe("AR1670");
    expect(numberOf(item({ title: "Vuelo a Bariloche" }))).toBe("");
    expect(statusLink("AR1670")).toContain("q=AR1670+");
  });
  it("una reserva trae la llegada solo si es un vuelo", () => {
    const raw = { kind: "vuelo", title: "AR1670", date: "2027-01-16", time: "22:00", place: "Aeroparque", search: "", code: "", link: "", notes: "", number: "ar 1670", terminal: "A", to: "Florianópolis", searchTo: "FLN", arrivalDate: "2027-01-17", arrivalTime: "00:40" };
    expect(cleanBookings([raw], "")[0]).toMatchObject({ searchTo: "FLN", flight: { number: "AR1670", terminal: "A", to: "Florianópolis", lat: null, lon: null, date: "2027-01-17", time: "00:40" } });
    expect(cleanBookings([{ ...raw, arrivalDate: "mañana", arrivalTime: "99:00" }], "")[0].flight).toMatchObject({ date: "2027-01-16", time: "" });
    expect(cleanBookings([{ ...raw, kind: "alojamiento" }], "")[0].flight).toBeUndefined();
  });
});

describe("check-in repetido", () => {
  const item = (id: string, o: Partial<PlanItem>): PlanItem => ({ id, kind: "actividad", title: "x", date: "2027-01-17", time: "15:00", place: "", lat: null, lon: null, code: "", link: "", notes: "", createdBy: "ana", ...o });
  const stay = item("casa", { kind: "alojamiento", title: "Bombinhas", code: "HM1" });
  it("detecta la idea que repite el alojamiento de ese día", () => {
    const idea = item("idea", { title: "Llegada y check-in al alojamiento" });
    expect(repeatedStays([stay, idea]).get("idea")).toBe(stay);
    expect(repeatedStays([idea]).size).toBe(0);
    expect(repeatedStays([stay, { ...idea, date: "2027-01-18" }, item("2", { title: "Llegada al mirador" }), item("3", { title: "Check-in", code: "Z" })]).size).toBe(0);
  });
  it("las ideas no traen llegadas ni salidas, y las notas no traen fechas en crudo", () => {
    const idea = (title: string) => ({ kind: "actividad", title, date: "2027-01-17", time: "08:00", place: "", search: "", notes: "" });
    const out = cleanIdeas(["Llegada y check-in al alojamiento", "Salida desde la reserva de São Gabriel", "Salida en barco", "Playa de Bombas"].map(idea), ["2027-01-17"]);
    expect(out.map((i) => i.title)).toEqual(["Salida en barco", "Playa de Bombas"]);
    expect(cleanBookings([{ kind: "alojamiento", title: "Casa", date: "2027-01-17", notes: "Salida: 2027-01-30 a las 10:00." }], "")[0].notes).toBe("Salida: sábado, 30 de enero a las 10:00.");
  });
});
