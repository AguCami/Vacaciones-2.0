/** Las marcas de estaciones que se ofrecen en cada país, las más comunes primero. */
const byCountry: Record<string, string[]> = {
  ar: ["YPF", "Shell", "Axion", "Puma", "Gulf"], br: ["Petrobras", "Ipiranga", "Shell", "ALE"], uy: ["Ancap", "Axion"], cl: ["Copec", "Shell", "Aramco"],
  py: ["Petropar", "Copetrol", "Shell", "Puma", "Petrobras"], bo: ["YPFB"], pe: ["Primax", "Repsol", "Petroperú"], ec: ["Primax", "Petroecuador", "Terpel"],
  co: ["Terpel", "Primax", "Texaco", "Biomax"], mx: ["Pemex", "Shell", "BP", "Mobil", "G500"], us: ["Shell", "Chevron", "Exxon", "Mobil", "BP", "Circle K"],
  ca: ["Petro-Canada", "Esso", "Shell", "Canadian Tire"], es: ["Repsol", "Moeve", "Cepsa", "BP", "Galp", "Shell"], pt: ["Galp", "BP", "Repsol", "Prio"],
  fr: ["TotalEnergies", "Esso", "Avia", "BP", "Shell"], it: ["Eni", "Q8", "IP", "Tamoil", "Esso"], de: ["Aral", "Shell", "Esso", "Jet", "TotalEnergies"],
  gb: ["BP", "Shell", "Esso", "Texaco"], au: ["Ampol", "BP", "Shell", "7-Eleven"], nz: ["Z", "BP", "Mobil"],
};
const WORLD = ["Shell", "BP", "TotalEnergies", "Esso", "Repsol", "Puma"];
export const brandsIn = (countries: string[]) => {
  const list = [...new Set(countries.flatMap((c) => byCountry[c] ?? []))];
  return list.length ? list.slice(0, 10) : WORLD;
};

// Conocidas pero chicas o regionales: alcanzan para confiar, no para llenar la pantalla de opciones.
const OTHERS = ["SIM", "Voy", "Dapsa", "Refinor", "Buffon", "Charrua", "Graal", "Rodoil", "Agip", "Total", "Petronor"];
const patterns = [...new Set([...Object.values(byCountry).flat(), ...OTHERS])].filter((b) => b.length > 1)
  .map((b) => [b, new RegExp(`(^|[^\\p{L}\\p{N}])${b}([^\\p{L}\\p{N}]|$)`, "iu")] as const);
const find = (s: string) => patterns.find(([, re]) => re.test(s))?.[0];
/** La marca, por el nombre o por el dato del mapa. Si el mapa trae una que no está en la lista, también vale. */
export const brandOf = (name?: string, tag?: string): string => find(name ?? "") ?? find(tag ?? "") ?? (tag?.trim() || "");
