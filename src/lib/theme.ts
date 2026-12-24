export type Theme = "claro" | "oscuro" | "auto";
const KEY = "tema";
const night = matchMedia("(prefers-color-scheme: dark)");

export function getTheme(): Theme {
  const v = localStorage.getItem(KEY);
  return v === "oscuro" || v === "auto" ? v : "claro";
}
export function applyTheme(theme = getTheme()) {
  document.documentElement.dataset.theme = theme === "oscuro" || (theme === "auto" && night.matches) ? "oscuro" : "claro";
}
export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  applyTheme(theme);
}
night.addEventListener("change", () => applyTheme());
