import { useSyncExternalStore } from "react";

interface InstallEvent extends Event { prompt(): Promise<void> }

// Android lo ofrece una sola vez y temprano: hay que guardarlo antes de que cargue la app.
let event: InstallEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  event = e as InstallEvent;
  notify();
});
addEventListener("appinstalled", () => {
  event = null;
  notify();
});

const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** "boton": el navegador puede instalarla. "manual": iPhone, hay que explicarlo. */
export function useInstall() {
  const ready = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => event);
  const kind = installed() ? null : ready ? "boton" : "standalone" in navigator ? "manual" : null;
  return { kind, install: () => ready?.prompt() } as const;
}
