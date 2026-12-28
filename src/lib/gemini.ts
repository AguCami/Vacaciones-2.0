import type { InlineDataPart, Schema as SchemaType } from "firebase/ai";
import { app } from "../firebase";
import { t } from "./i18n";

/** Primero el que tiene más cupo gratis y responde antes. Si no está, tarda demasiado o agotó su cupo gratis, se prueba con el siguiente. */
const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];

/** Clave pública de reCAPTCHA. Con ella, Firebase comprueba que el pedido sale de esta app y no de un tercero que use el cupo. */
const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
let verified: Promise<void> | undefined;
async function verifyApp() {
  if (!siteKey) return;
  const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import("firebase/app-check");
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true });
}

/** Le pregunta a Gemini, con una foto o un PDF (como data URL) si hace falta, y devuelve los datos con la forma pedida. Lo que llega es de afuera: hay que revisarlo. */
export async function askGemini(text: string, file: string | null, shape: (schema: typeof SchemaType) => SchemaType): Promise<unknown> {
  // Se descarga recién al usarlo, para que la app siga abriendo rápido.
  const { getAI, getGenerativeModel, GoogleAIBackend, Schema } = await import("firebase/ai");
  await (verified ??= verifyApp());
  const request = file ? [text, { inlineData: { mimeType: file.slice(5, file.indexOf(";")), data: file.slice(file.indexOf(",") + 1) } } as InlineDataPart] : text;
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: Boolean(siteKey) });
  const generationConfig = { responseMimeType: "application/json", responseSchema: shape(Schema) };
  let failure: unknown;
  for (const model of models) {
    try {
      const { response } = await getGenerativeModel(ai, { model, generationConfig }, { timeout: 30_000 }).generateContent(request);
      return JSON.parse(response.text());
    } catch (error) {
      failure = error;
      // Pedido mal armado o servicio sin activar: con el otro modelo pasaría lo mismo.
      if ([400, 401, 403].includes(statusOf(error) ?? 0)) break;
    }
  }
  throw failure;
}

const statusOf = (error: unknown) => (error as { customErrorData?: { status?: number } })?.customErrorData?.status;
export function explain(error: unknown): string {
  const status = statusOf(error);
  const text = String(error);
  if (!navigator.onLine) return t("No hay conexión. Gemini necesita internet; probá cuando vuelva la señal.");
  if (text.includes("AppCheck")) return t("Google no pudo verificar la app. Si usás VPN o un bloqueador, apagalo y probá de nuevo.");
  if (status === 401) return t("Google no aceptó la verificación de la app. Cerrala del todo, volvé a abrirla y probá de nuevo.");
  if (status === 403 || (error as { code?: string })?.code === "api-not-enabled") return t("Gemini todavía no está activado en esta app.");
  if (/overloaded/i.test(text) || (status && status >= 500)) return t("Gemini está saturado en este momento. Probá de nuevo en unos minutos.");
  if (status === 429) return t("Se agotaron las consultas gratis por ahora. Probá más tarde.");
  if (/timeout|abort/i.test(text)) return t("Gemini tardó demasiado. Probá de nuevo, o pedí menos días.");
  if (/imported module|module script/i.test(text)) return t("Hay una versión nueva de Rumbo. Cerrá la app, volvé a abrirla y probá de nuevo.");
  return t("Gemini no pudo responder. Probá de nuevo. (Detalle: {0})", status ?? (error as { code?: string })?.code ?? (error as Error)?.name ?? "desconocido");
}
