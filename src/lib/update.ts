/**
 * Pasa a la versión nueva apenas se descarga, sin esperar a que se abra la app dos veces.
 * Si hay algo a medio escribir, espera a que se guarde o se cierre.
 */
export function keepUpdated() {
  const sw = navigator.serviceWorker;
  // Sin una versión anterior instalada no hay nada que reemplazar.
  if (!sw?.controller) return;
  let ready = false;
  const busy = () =>
    document.querySelector("dialog[open]") !== null
    || [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=checkbox], [type=radio], [type=file]), textarea")].some((i) => i.value !== "");
  const apply = () => {
    if (!ready || busy()) return;
    ready = false;
    location.reload();
  };
  sw.addEventListener("controllerchange", () => { ready = true; apply(); });
  setInterval(apply, 3000);
  document.addEventListener("visibilitychange", () => {
    // Una app instalada puede quedar días abierta: al volver a ella, busca si hay algo nuevo.
    if (document.visibilityState === "visible") void sw.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}
