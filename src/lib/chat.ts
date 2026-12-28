import type { Trip } from "./data";
import { daysBetween } from "./dates";
import { currencies, parseAmount, type Expense } from "./money";

export type Draft = Pick<Expense, "kind" | "title" | "cents" | "paidBy" | "splitBetween" | "date"> & { currency: string };
type Group = Pick<Trip, "currency" | "startDate" | "endDate" | "memberIds" | "members">;

/** Minúsculas y sin acentos, letra por letra, para que las posiciones coincidan con el texto original. */
const fold = (s: string) => [...s].map((c) => { const f = c.normalize("NFD")[0].toLowerCase(); return f.length === c.length ? f : c; }).join("");

const pesos = new Set(["ARS", "UYU", "CLP", "COP", "MXN"]);
const coins: [string, string][] = [
  ["UYU", "uyu|pesos? uruguayos?"], ["CLP", "clp|pesos? chilenos?"], ["COP", "cop|pesos? colombianos?"], ["MXN", "mxn|pesos? mexicanos?"],
  ["ARS", "ars|pesos? argentinos?"], ["USD", "usd|u\\$s|us\\$|u\\$d|dolar(?:es)?|dollars?"], ["BRL", "brl|r\\$|real(?:es)?|reais"], ["EUR", "eur|euros?|€"],
  ["PYG", "pyg|guarani(?:es)?"], ["BOB", "bob|bolivianos?"], ["PEN", "pen|soles"], ["GBP", "gbp|libras?|£"], ["JPY", "yen(?:es)?"], ["CHF", "francos?"], ["TRY", "liras?"], ["CNY", "yuan(?:es)?"],
];
// Las demás, por su código. TRY y CUP no: en inglés son palabras comunes.
for (const [code] of currencies) if (!["TRY", "CUP"].includes(code) && !coins.some(([c, w]) => c === code && w.startsWith(code.toLowerCase()))) coins.push([code, code.toLowerCase()]);
coins.push(["$", "pesos?|\\$"]);
/** Países que escriben "$" para su propio dólar. */
const dollars = new Set(["USD", "CAD", "AUD", "NZD", "SGD", "HKD"]);
const coin = coins.map(([, words]) => words).join("|");
const number = "\\d[\\d.,]*\\d|\\d";
/** Monto con su moneda delante o detrás: "20 usd", "US$ 20", "15 mil pesos", "3000". */
const money = new RegExp(`(?<![\\w/.,$-])(?:(${coin})\\s*)?(${number})(?![\\d/-])(?:\\s*(mil|k|lucas?)(?![a-z]))?(?:\\s*(?:de\\s+)?(${coin})(?![a-z]))?(?![a-z])`, "g");

const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** En portugués e inglés, en el mismo orden. */
const otherMonths = [
  ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
  ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"],
];
const monthOf = (w: string) => (w === "setiembre" ? 9 : Math.max(...[months, ...otherMonths].map((l) => l.indexOf(w))) + 1);
const lead = "(?:(?:\\bel\\s+|\\bdel\\s+)(?:dia\\s+)?)?";
const numeric = new RegExp(`${lead}(?<![\\d/.,-])(\\d{1,2})([/-])(\\d{1,2})(?:\\2(\\d{4}|\\d{2}))?(?![\\d/-])(?!\\s*(?:kg|kilos?|docenas?|litros?)\\b)`);
const written = new RegExp(`${lead}\\b(\\d{1,2})\\s+(?:de\\s+(${[...months, ...otherMonths[0]].join("|")}|setiembre)|(?:of\\s+)?(${otherMonths[1].join("|")}))\\b(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?\\b`);

const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
function toDate(d: number, m: number, y: number): string | null {
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : null;
}
/** Sin año: el que cae durante el viaje o, si no, el más cercano a hoy. */
function pickYear(d: number, m: number, trip: Group, now: string): string | null {
  const year = Number(now.slice(0, 4));
  const options = [year - 1, year, year + 1, Number(trip.startDate.slice(0, 4)), Number(trip.endDate.slice(0, 4))]
    .map((y) => toDate(d, m, y)).filter((x): x is string => x !== null);
  return options.find((x) => x >= trip.startDate && x <= trip.endDate)
    ?? options.sort((a, b) => Math.abs(daysBetween(a, now)) - Math.abs(daysBetween(b, now)))[0] ?? null;
}

/** Entiende "20 usd comida en la playa 17/01". Devuelve el gasto, o qué falta para poder anotarlo. */
export function readMessage(message: string, trip: Group, me: string, now: string): Draft | { missing: "monto" | "titulo" } {
  let text = message.normalize("NFC").replace(/\s+/g, " ").trim();
  let flat = fold(text);
  const cut = (at: number, length: number) => {
    text = `${text.slice(0, at)} ${text.slice(at + length)}`;
    flat = `${flat.slice(0, at)} ${flat.slice(at + length)}`;
  };

  let date = now;
  const n = numeric.exec(flat);
  const w = n ? null : written.exec(flat);
  const found = n ?? w;
  if (found) {
    const day = Number(found[1]);
    const month = n ? Number(n[3]) : monthOf(w![2] ?? w![3]);
    const year = n ? n[4] : w![4];
    const read = year ? toDate(day, month, Number(year.length === 2 ? `20${year}` : year)) : pickYear(day, month, trip, now);
    if (read) {
      date = read;
      cut(found.index, found[0].length);
    }
  } else {
    const word = /\b(hoy|ayer|anteayer|antes de ayer|hoje|ontem|anteontem|today|yesterday)\b/.exec(flat);
    if (word) {
      date = shift(now, /^(hoy|hoje|today)$/.test(word[1]) ? 0 : /^(ayer|ontem|yesterday)$/.test(word[1]) ? -1 : -2);
      cut(word.index, word[0].length);
    }
  }

  // Con varios números ("2 cervezas 3000", "3 noches 400 usd") manda el que tiene moneda y, si no, el más grande.
  const amounts = [...flat.matchAll(money)].flatMap((m) => {
    const base = parseAmount(m[2]);
    return base ? [{ at: m.index, length: m[0].length, cents: base * (m[3] ? 1000 : 1), sign: m[4] ?? m[1] }] : [];
  }).filter((a) => a.cents <= 1e12);
  const amount = amounts.sort((a, b) => Number(!!b.sign) - Number(!!a.sign) || b.cents - a.cents)[0];
  if (!amount) return { missing: "monto" };
  const code = amount.sign ? coins.find(([, words]) => new RegExp(`^(?:${words})$`).test(amount.sign!))![0] : trip.currency;
  const currency = code !== "$" ? code : pesos.has(trip.currency) || (amount.sign === "$" && dollars.has(trip.currency)) ? trip.currency : "ARS";
  cut(amount.at, amount.length);

  const { payer, others } = people(trip, me);
  // "Le pagué a Beto" y "Beto me pagó" saldan una deuda: no son un gasto para dividir.
  const rest = flat.replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
  const paid = /^(?:yo )?(?:le )?(?:pague|devolvi|transferi|pase|di) a (.+)$/.exec(rest) ?? /^(?:yo )?a (.+?) le (?:pague|devolvi|transferi|pase|di)$/.exec(rest)
    ?? /^(?:eu )?(?:paguei|devolvi|transferi) (?:a|ao|para|pra) (?:o |a )?(.+)$/.exec(rest) ?? /^(?:i )?paid (?:back )?(.+)$/.exec(rest);
  const got = /^(.+?) me (?:pago|devolvio|transfirio|paso|dio)$/.exec(rest) ?? /^me (?:pago|devolvio|transfirio|paso|dio) (.+)$/.exec(rest)
    ?? /^(?:o |a )?(.+?) me (?:pagou|devolveu|transferiu)$/.exec(rest) ?? /^(.+?) paid me(?: back)?$/.exec(rest);
  const other = payer(paid?.[1] ?? got?.[1] ?? "");
  if (other && other !== me) {
    return { kind: "pago", title: "Pago", cents: amount.cents, currency, date, paidBy: paid ? me : other, splitBetween: [paid ? other : me] };
  }

  let paidBy = me;
  for (const { name, uid } of others) {
    const m = new RegExp(`(?:\\b(?:lo |la )?(?:pago|pagou|paid by) ${name}(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])${name} (?:lo |la )?(?:pago|pagou|paid)\\b)`, "u").exec(flat);
    if (m) {
      paidBy = uid;
      cut(m.index, m[0].length);
      break;
    }
  }
  let splitBetween = [...trip.memberIds];
  const among = /\b(?:entre|between) (.+)$/.exec(flat);
  if (among) {
    const names = among[1].replace(/[^\p{L}\p{N}, ]/gu, " ").split(/,| y | e | and /).map((s) => s.trim()).filter(Boolean);
    const uids = names.map(payer);
    const all = /^(todos|todas|everyone|all)$/.test(names.join());
    if (all || (names.length > 0 && uids.every(Boolean))) {
      if (!all) splitBetween = trip.memberIds.filter((id) => uids.includes(id));
      cut(among.index, among[0].length);
    }
  }

  const filler = /^(?:(?:gaste|gastamos|pague|pagamos|puse|gastei|paguei|spent|en|em|no|na|on|de|del|por|para|el)(?![\p{L}\p{N}])|[\s.,;:·-])+/u;
  const start = filler.exec(flat)?.[0].length ?? 0;
  const title = text.slice(start).replace(/\s+/g, " ").replace(/(?:[\s.,;:·-]|\s(?:de|en|el|del|por|y))+$/iu, "").replace(/ ([.,;:])/g, "$1").trim().slice(0, 100);
  if (!/[\p{L}\p{N}]/u.test(title)) return { missing: "titulo" };
  return { kind: "gasto", title: title[0].toUpperCase() + title.slice(1), cents: amount.cents, currency, paidBy, splitBetween, date };
}

/** Reconoce a alguien por su nombre completo o por el de pila, si nadie más lo comparte. */
function people(trip: Group, me: string) {
  const full = trip.memberIds.map((uid) => ({ uid, name: fold((trip.members[uid]?.name ?? "").normalize("NFC")).replace(/\s+/g, " ").trim() })).filter((p) => p.name);
  const first = full.map((p) => ({ uid: p.uid, name: p.name.split(" ")[0] })).filter((p, _, all) => all.filter((o) => o.name === p.name).length === 1);
  const known = [...full, ...first];
  const payer = (name: string) => (/^(yo|mi|eu|mim|me|i)$/.test(name) ? me : known.find((p) => p.name === name)?.uid);
  const others = known.filter((p) => p.uid !== me).map((p) => ({ uid: p.uid, name: p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") }));
  return { payer, others };
}

/** Empieza con la hora, para que en el chat los gastos de un mismo día queden en el orden en que se mandaron. */
export const messageId = (time = Date.now()) =>
  `t${time.toString(36).padStart(9, "0")}-${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join("")}`;
const isTimed = (id: string) => /^t[0-9a-z]{9}-/.test(id);
export const bySent = (a: Expense, b: Expense) =>
  a.date.localeCompare(b.date) || Number(isTimed(a.id)) - Number(isTimed(b.id)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
