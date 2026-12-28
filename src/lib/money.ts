import { locale, region, t } from "./i18n";

export interface Expense {
  id: string;
  kind: "gasto" | "pago";
  title: string;
  cents: number;
  /** Los gastos viejos no la tienen: van en la moneda principal del viaje. */
  currency?: string;
  paidBy: string;
  splitBetween: string[];
  date: string;
  createdBy: string;
}
type Split = Pick<Expense, "cents" | "paidBy" | "splitBetween">;

const main = [
  ["ARS", t("Peso argentino")], ["USD", t("Dólar")], ["BRL", t("Real")], ["EUR", t("Euro")], ["UYU", t("Peso uruguayo")], ["CLP", t("Peso chileno")],
  ["PYG", t("Guaraní")], ["BOB", t("Boliviano")], ["PEN", t("Sol")], ["COP", t("Peso colombiano")], ["MXN", t("Peso mexicano")], ["GBP", t("Libra")],
] as const;
const names = new Intl.DisplayNames(locale, { type: "currency" });
/** El resto, con el nombre que les da el teléfono. */
const others = ["AED", "AUD", "CAD", "CHF", "CNY", "CRC", "CUP", "CZK", "DKK", "DOP", "EGP", "GTQ", "HKD", "HNL", "HUF", "IDR", "ILS", "INR", "ISK", "JPY", "KRW",
  "MAD", "MYR", "NIO", "NOK", "NZD", "PAB", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "TWD", "VES", "VND", "ZAR"]
  .map((code) => { const n = names.of(code) ?? code; return [code, n[0].toUpperCase() + n.slice(1)] as const; })
  .sort((a, b) => a[1].localeCompare(b[1], locale));
export const currencies: readonly (readonly [string, string])[] = [...main, ...others];

const homes: Record<string, string> = {
  AR: "ARS", BR: "BRL", UY: "UYU", CL: "CLP", PY: "PYG", BO: "BOB", PE: "PEN", CO: "COP", MX: "MXN", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD", CH: "CHF", JP: "JPY",
  CR: "CRC", DO: "DOP", GT: "GTQ", ES: "EUR", PT: "EUR", FR: "EUR", IT: "EUR", DE: "EUR", IE: "EUR", NL: "EUR", BE: "EUR", AT: "EUR",
};
/** La que se propone al crear un viaje, según el país del teléfono. */
export const homeCurrency = homes[region] ?? "USD";
export const currencyName = (code: string) => currencies.find(([c]) => c === code)?.[1] ?? code;

/** Interpreta "12.500,50", "12,500.50", "12500" o "12,5" y devuelve centavos. */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[\s$]/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  let whole = s;
  let frac = "";
  if (last >= 0) {
    const sep = s[last];
    const tail = s.slice(last + 1);
    const mixed = s.includes(",") && s.includes(".");
    const repeated = s.indexOf(sep) !== last;
    // Un único separador seguido de tres dígitos es de miles: "12.500".
    const thousands = !mixed && (repeated || tail.length === 3);
    if (!thousands) {
      whole = s.slice(0, last);
      frac = tail;
    }
  }
  if (frac.length > 2) return null;
  const cents = Number(whole.replace(/[.,]/g, "")) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 1e12 ? cents : null;
}

/** Reparte en partes iguales sin perder centavos: el resto va a los primeros. */
export function splitEvenly(cents: number, people: string[]): Record<string, number> {
  const sorted = [...new Set(people)].sort();
  const base = Math.floor(cents / sorted.length);
  const rest = cents - base * sorted.length;
  return Object.fromEntries(sorted.map((p, i) => [p, base + (i < rest ? 1 : 0)]));
}

/** Positivo: le deben. Negativo: debe. La suma siempre da cero. */
export function balances(expenses: Split[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of expenses) {
    out[e.paidBy] = (out[e.paidBy] ?? 0) + e.cents;
    for (const [p, c] of Object.entries(splitEvenly(e.cents, e.splitBetween))) out[p] = (out[p] ?? 0) - c;
  }
  return out;
}

/** Cada moneda lleva su propia cuenta, sin convertir. La principal va primero. */
export function byCurrency<T extends { currency?: string }>(expenses: T[], main: string): { currency: string; expenses: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const e of expenses) {
    const c = e.currency ?? main;
    groups.set(c, [...(groups.get(c) ?? []), e]);
  }
  return [...groups].map(([currency, list]) => ({ currency, expenses: list }))
    .sort((a, b) => Number(b.currency === main) - Number(a.currency === main) || a.currency.localeCompare(b.currency));
}

export interface Transfer { from: string; to: string; cents: number }

/** Pagos para saldar: siempre el mayor deudor al mayor acreedor. */
export function settle(bal: Record<string, number>): Transfer[] {
  const rest = Object.entries(bal).filter(([, c]) => c !== 0);
  const out: Transfer[] = [];
  while (rest.some(([, c]) => c !== 0)) {
    rest.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    const debtor = rest[0];
    const creditor = rest[rest.length - 1];
    const cents = Math.min(-debtor[1], creditor[1]);
    if (cents <= 0) break;
    out.push({ from: debtor[0], to: creditor[0], cents });
    debtor[1] += cents;
    creditor[1] -= cents;
  }
  return out;
}

/** Su símbolo corto es "$", como el del peso argentino: van con "US$", "UYU"… para no confundirlas. */
const sharesSign = new Set(["USD", "UYU", "CLP", "COP", "MXN", "CAD", "AUD", "NZD", "HKD", "SGD", "TWD", "DOP", "CUP", "NIO", "CNY", "NOK", "DKK", "ISK", "EGP"]);

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency", currency, currencyDisplay: sharesSign.has(currency) ? "symbol" : "narrowSymbol",
    minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2,
  }).format(cents / 100);
}
