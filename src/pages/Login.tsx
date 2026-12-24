import { useState, type FormEvent } from "react";
import { useLocation } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { authMessage, resetPassword, signIn, signInGoogle, signUp, useAuth } from "../lib/auth";
import { Field } from "../components/ui";
import { t } from "../lib/i18n";

type View = "entrar" | "crear" | "recuperar";
const titles: Record<View, string> = { entrar: t("Iniciar sesión"), crear: t("Crear cuenta"), recuperar: t("Recuperar contraseña") };

export default function Login() {
  const { refresh } = useAuth();
  const invited = useLocation().pathname.startsWith("/unirse/");
  const [view, setView] = useState<View>(invited ? "crear" : "entrar");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);

  async function attempt(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(authMessage(e));
    }
    setBusy(false);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (k: string) => String(data.get(k) ?? "").trim();
    const password = String(data.get("password") ?? "");
    attempt(async () => {
      if (view === "entrar") await signIn(text("email"), password);
      else if (view === "crear") {
        await signUp(text("name"), text("email"), password);
        // El nombre se guarda después de crear la cuenta: hay que releerlo.
        refresh();
      } else {
        await resetPassword(text("email"));
        setSent(true);
      }
    });
  }

  function go(next: View) {
    setView(next);
    setError(null);
    setSent(false);
  }

  return (
    <main className="login">
      <header className="login-brand">
        <img src="/logo.webp" alt="" width={112} height={112} />
        <h1>{t("Rumbo")}</h1>
        <p>{t("Gestión de vacaciones")}</p>
      </header>

      <section className="login-card">
        <h2>{titles[view]}</h2>
        {invited && view !== "recuperar" && <p className="login-invite">{t("Te invitaron a un viaje. Entrá o creá tu cuenta para sumarte.")}</p>}
        {sent ? (
          <p role="status">{t("Si hay una cuenta con ese email, en unos minutos te llega un link para elegir otra contraseña. Mirá también en correo no deseado.")}</p>
        ) : (
          <form onSubmit={submit} className="form">
            {view === "crear" && (
              <Field label={t("Tu nombre")} hint={t("Así te va a ver el grupo.")}>
                <input name="name" required maxLength={60} autoComplete="name" pattern=".*\S.*" />
              </Field>
            )}
            <Field label={t("Email")}>
              <input name="email" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" />
            </Field>
            {view !== "recuperar" && (
              <div className="field">
                <label className="field-label" htmlFor="password">{t("Contraseña")}</label>
                <span className="password">
                  <input
                    id="password" name="password" type={visible ? "text" : "password"} required minLength={view === "crear" ? 8 : undefined}
                    autoComplete={view === "crear" ? "new-password" : "current-password"} autoCapitalize="none" autoCorrect="off"
                    aria-describedby={view === "crear" ? "password-hint" : undefined}
                  />
                  <button type="button" className="icon-btn" onClick={() => setVisible(!visible)} aria-label={visible ? t("Ocultar contraseña") : t("Mostrar contraseña")}>
                    {visible ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </span>
                {view === "crear" && <span id="password-hint" className="field-hint">{t("Al menos 8 caracteres.")}</span>}
              </div>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn btn-primary btn-wide" disabled={busy}>
              {busy ? t("Un momento…") : view === "entrar" ? t("Entrar") : view === "crear" ? t("Crear cuenta") : t("Enviar link")}
            </button>
          </form>
        )}

        {view !== "recuperar" && (
          <>
            <p className="or"><span>{t("o entrá con")}</span></p>
            <button type="button" className="btn btn-wide btn-google" disabled={busy} onClick={() => attempt(signInGoogle)}>
              <GoogleLogo />{t(" Google")}
            </button>
          </>
        )}

        <nav className="login-links">
          {view === "entrar" && <button type="button" className="link-btn" onClick={() => go("recuperar")}>{t("Olvidé mi contraseña")}</button>}
          {view === "entrar"
            ? <button type="button" className="link-btn" onClick={() => go("crear")}>{t("Crear cuenta")}</button>
            : <button type="button" className="link-btn" onClick={() => go("entrar")}>{t("Ya tengo cuenta")}</button>}
        </nav>
      </section>
      <p className="version"><span>{t("Versión {0}", __VERSION__)}</span></p>
    </main>
  );
}

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
