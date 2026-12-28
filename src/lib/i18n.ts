/** Los textos se escriben en español en el código, y ese mismo texto es la clave en los otros idiomas. */
export type Lang = "es" | "pt" | "en";
export const languages: { value: Lang; label: string }[] = [
  { value: "es", label: "Español" }, { value: "pt", label: "Português" }, { value: "en", label: "English" },
];
const KEY = "idioma";
// "en-CA" y no "en-US": distingue el dólar ("US$") del peso ("$").
const locales: Record<Lang, string> = { es: "es-AR", pt: "pt-BR", en: "en-CA" };

function saved(): Lang {
  const v = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  return languages.some((l) => l.value === v) ? (v as Lang) : "es";
}
export const lang = saved();
export const locale = locales[lang];

/** El país configurado en el teléfono: solo para proponer opciones más cercanas. */
export const region = (typeof document === "undefined" ? "" : new Intl.Locale(navigator.language || "es").region) || "AR";

/** Para pedirle a Gemini que conteste en el idioma elegido. */
export const answerIn = { es: "español rioplatense", pt: "portugués de Brasil", en: "inglés" }[lang];

let words: Record<string, string> = {};
/** Tiene que terminar antes de cargar las pantallas: algunas guardan textos al importarse. */
export async function loadLanguage() {
  document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
  if (lang === "pt") words = (await import("../lang/pt")).default;
  if (lang === "en") words = (await import("../lang/en")).default;
}
export function setLanguage(next: Lang) {
  localStorage.setItem(KEY, next);
  location.reload();
}

/** Traduce. `{0}`, `{1}`… se reemplazan por los valores, y los espacios de los bordes se respetan. */
export function t(text: string, ...values: (string | number)[]): string {
  const key = text.trim();
  const found = words[key];
  const out = found === undefined ? text : text.replace(key, () => found);
  return values.length ? out.replace(/\{(\d)\}/g, (_, i) => String(values[Number(i)] ?? "")) : out;
}
