import { toast } from "./toast";
import { t } from "./i18n";

export async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast(t("No se pudo copiar. Mantené apretado el texto para copiarlo a mano."));
  }
}

/** Menú de compartir del teléfono (WhatsApp y demás); si no existe, copia el link. */
export async function share(title: string, text: string, url: string) {
  if (navigator.share) {
    try {
      return await navigator.share({ title, text, url });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  await copy(url, t("Link copiado. Pegalo donde quieras."));
}
