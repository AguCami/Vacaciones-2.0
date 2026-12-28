import type { Trip } from "./data";
import { t } from "./i18n";

export type Fuel = "nafta" | "diesel" | "gnc" | "electrico";
/** En qué viajan. Lo define quien creó el viaje. `every`: cada cuántos kilómetros cargan. */
export interface Car { kind: string; color: string; name: string; fuel: Fuel; every: number }

export const kinds = [
  { value: "auto", label: t("Auto") }, { value: "suv", label: t("SUV") }, { value: "4x4", label: t("4x4") }, { value: "renegade", label: t("Renegade") },
  { value: "camioneta", label: t("Camioneta") }, { value: "van", label: t("Van") }, { value: "motorhome", label: t("Motorhome") }, { value: "moto", label: t("Moto") },
];
export const colors = [
  { value: "azul", label: t("Azul"), hex: "#2f6f9f" }, { value: "rojo", label: t("Rojo"), hex: "#c8372d" }, { value: "blanco", label: t("Blanco"), hex: "#f2f3f3" },
  { value: "gris", label: t("Gris"), hex: "#8b959c" }, { value: "negro", label: t("Negro"), hex: "#353c43" }, { value: "verde", label: t("Verde"), hex: "#4a7a4f" },
  { value: "naranja", label: t("Naranja"), hex: "#ee8a3c" },
];
export const fuels: { value: Fuel; label: string }[] = [
  { value: "nafta", label: t("Nafta") }, { value: "diesel", label: t("Diésel") }, { value: "gnc", label: t("GNC") }, { value: "electrico", label: t("Eléctrico") },
];
export const DEFAULT_CAR: Car = { kind: "auto", color: "azul", name: "", fuel: "nafta", every: 350 };
export const carOf = (trip: Pick<Trip, "car">): Car => trip.car ?? DEFAULT_CAR;

/** La Renegade es una foto: no cambia de color. */
export const hasColor = (kind: string) => kind !== "renegade";

const wheel = (x: number, r = 5) => `<circle cx="${x}" cy="${30 - r}" r="${r}" fill="#1b2733"/><circle cx="${x}" cy="${30 - r}" r="${r * 0.45}" fill="#c9d1d8"/>`;
const glass = (d: string) => `<path d="${d}" fill="#bfdbe6"/>`;
const body = (d: string) => `<path d="${d}" fill="COLOR" stroke="#1b2733" stroke-width="1.2" stroke-linejoin="round"/>`;
const lights = (back: number, front: number, y: number) => `<rect x="${back}" y="${y}" width="2.4" height="3" rx="1" fill="#e5483d"/><rect x="${front}" y="${y}" width="3" height="3" rx="1" fill="#ffe08a"/>`;
/** Todos miran a la derecha, apoyados en el borde de abajo. */
const drawings: Record<string, string> = {
  auto: body("M4 25V18q0-3 4-3.5l8-1 7-6q2-1.5 5-1.5h9q3 0 5 1.6l8 6.4 9 1.6q5 1 5 5V25z") + glass("M20 13.5l5-4.4q1-.9 3-.9h3.5v5.3zM34 8.2h3q2 0 3.4 1.1l5 4.2H34z") + lights(4, 60, 17) + wheel(17) + wheel(51),
  suv: body("M4 25V11q0-6 6-6h27q3 0 5 2l7 6.5 10 1.7q5 1 5 5V25z") + glass("M8 13V10q0-2.6 2.6-2.6H17V13zM20 7.4h9V13h-9zM32 7.4h4.4q1.8 0 3 1.1L44.500 13H32z") + lights(4, 60, 16) + wheel(17, 5.6) + wheel(51, 5.6),
  "4x4": body("M8 24V6q0-2.500 2.500-2.500H38q2 0 2.600 2L43 12h16q4 0 4 4v8z") + '<rect x="3" y="10" width="5" height="10" rx="2" fill="#1b2733"/>' + glass("M11 6.500h10V12H11zM24 6.500h13L39 12H24z") + lights(9, 59, 14) + wheel(18, 6.2) + wheel(52, 6.2),
  camioneta: body("M3 25V14h25V7q0-2.500 2.500-2.500H41q2.500 0 4 2l5 7 10 1.600q4.500.8 4.500 5V25z") + '<path d="M3 14h25v2.500H3z" fill="#1b2733" opacity=".35"/>' + glass("M31 7h4.500v6.500H31zM38 7h2.700q1.300 0 2 1l4 5.500H38z") + lights(3, 60.500, 17.500) + wheel(15, 5.6) + wheel(52, 5.6),
  van: body("M3 25V6q0-3.500 3.500-3.500H44q4 0 6 3l6 8 6 1.800q3 1 3 4.200V25z") + glass("M8 6h9v6.500H8zM20 6h9v6.500h-9zM32 6h8v6.500h-8zM43 6h1.500q1.700 0 2.600 1.300l3.600 5.200H43z") + lights(3, 61.500, 17) + wheel(16) + wheel(53),
  motorhome: body("M3 25V4q0-3 3-3h42q5 0 5 4v3l5 6.500 5 1.500q3 1 3 4V25z") + '<path d="M3 14h50v2.500H3z" fill="#f4a261"/>' + glass("M8 5h9v6H8zM30 5h10v6H30zM51 9.500h1.600l3.600 5H51z") + '<rect x="20.500" y="5" width="6.500" height="19" rx="1" fill="#fff" opacity=".55"/>' + lights(3, 62, 18) + wheel(15) + wheel(54),
  moto: wheel(18, 7) + wheel(51, 7) + '<path d="M18 23l9-9h13l11 9M40 14l5-8M45 6l-5-1" fill="none" stroke="#1b2733" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>' + body("M27 12q6-5 12-3l3 4-4 5H27z") + '<path d="M13 11q8-2 15 1l-2 3H16z" fill="#1b2733"/><path d="M28 18h10l-2 6h-7z" fill="#8b959c"/><circle cx="46.500" cy="9.500" r="2" fill="#ffe08a"/>',
};
/** Solo usa dibujos y colores propios: nada de lo guardado en el viaje llega al HTML. */
export function carImage({ kind, color }: Pick<Car, "kind" | "color">): string {
  if (kind === "renegade") return "/jeep.webp";
  const hex = colors.find((c) => c.value === color)?.hex ?? colors[0].hex;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 31">${(drawings[kind] ?? drawings.auto).replaceAll("COLOR", hex)}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
