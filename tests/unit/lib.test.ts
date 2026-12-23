import { afterEach, describe, expect, it, vi } from "vitest";
import { balances, byCurrency, formatMoney, parseAmount, settle, splitEvenly } from "../../src/lib/money";
import { countdown, daysBetween, range } from "../../src/lib/dates";
import { distance, farFlights, formatLeg, roadSections, searchCities, wazeLink, type Stop } from "../../src/lib/geo";
import { cleanIdeas, ideasPrompt, openDays } from "../../src/lib/ideas";
import { nextItem, normalizeLink } from "../../src/lib/plan";
import { sky } from "../../src/lib/weather";
import type { PlanItem } from "../../src/lib/data";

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

describe("destino", () => {
  const city = (name: string, admin1: string, country: string, country_code: string, latitude: number, longitude: number, population?: number) =>
    ({ name, admin1, country, country_code, latitude, longitude, population });
  const known: Record<string, unknown[]> = {
    bombas: [city("Bombas", "Oromía", "Etiopía", "ET", 9.3, 42), city("Bombas", "Estado de Santa Catarina", "Brasil", "BR", -27.13, -48.51)],
    bombinhas: [city("Bombinhas", "Estado de Santa Catarina", "Brasil", "BR", -27.14, -48.48, 20335)],
    madrid: [city("Madrid", "Cundinamarca", "Colombia", "CO", 4.7, -74.2, 50000), city("Madrid", "Madrid", "España", "ES", 40.4, -3.7, 3200000)],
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
  it("sin resultados", async () => expect(await search("zzzz")).toEqual([]));
});
