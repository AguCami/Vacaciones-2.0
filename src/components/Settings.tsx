import { useState, type FormEvent } from "react";
import { Camera, Download, KeyRound, LogOut, Trash2 } from "lucide-react";
import { closeSession, hasPassword, rename, resetPassword, useAuth, useMe } from "../lib/auth";
import { renameInTrips, useTrips } from "../lib/data";
import { lang, languages, setLanguage, t } from "../lib/i18n";
import { useInstall } from "../lib/install";
import { savePhoto, squarePhoto, usePhoto } from "../lib/photos";
import { getTheme, setTheme, type Theme } from "../lib/theme";
import { save, toast } from "../lib/toast";
import { Avatar, Choice, Field, Sheet, useCloseSheet } from "./ui";

/** Todo lo de la persona: cómo la ven, y cómo ve la app en este teléfono. */
export function SettingsSheet({ onClose }: { onClose: () => void }) {
  return <Sheet title={t("Tu cuenta")} onClose={onClose} tall><Settings /></Sheet>;
}

function Settings() {
  const me = useMe();
  const { refresh } = useAuth();
  const { data: trips } = useTrips(me.uid);
  const { kind, install } = useInstall();
  const close = useCloseSheet();
  const photo = usePhoto(me.uid);
  const [theme, pickTheme] = useState<Theme>(getTheme);
  const [name, setName] = useState(me.name);
  const [busy, setBusy] = useState(false);
  const clean = name.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await rename(clean);
      await renameInTrips(trips, me, clean);
      refresh();
      close();
    } catch (error) {
      console.error(error);
      toast(t("No se pudo cambiar el nombre. Revisá la conexión y probá de nuevo."));
      setBusy(false);
    }
  }
  async function choose(file: File | undefined) {
    if (!file) return;
    try {
      const small = await squarePhoto(file);
      save(savePhoto(me.uid, small), t("No se pudo guardar la foto. Probá de nuevo."));
    } catch (error) {
      console.warn("Foto", error);
      toast(t("No pudimos abrir esa foto. Probá con otra."));
    }
  }
  async function password() {
    try {
      await resetPassword(me.email);
      toast(t("Te mandamos un link a {0} para elegir otra contraseña.", me.email));
    } catch (error) {
      console.error(error);
      toast(t("No se pudo completar. Revisá la conexión y probá de nuevo."));
    }
  }
  async function leave() {
    setBusy(true);
    if (!(await closeSession())) {
      toast(t("Hay cambios sin enviar. Conectate a internet antes de cerrar la sesión."));
      setBusy(false);
    }
  }

  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form settings">
        <div className="profile">
          <Avatar uid={me.uid} name={me.name} size="l" />
          <div className="actions">
            <label className="btn btn-s">
              <Camera size={18} aria-hidden />{photo ? t(" Cambiar foto") : t(" Poner foto")}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {photo && <button type="button" className="btn btn-s" onClick={() => save(savePhoto(me.uid, null))}><Trash2 size={18} aria-hidden />{t(" Quitar foto")}</button>}
          </div>
        </div>
        <Field label={t("Tu nombre")} hint={t("Tu nombre y tu foto los ve la gente de tus viajes.")}>
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} autoComplete="name" />
        </Field>

        <div className="field">
          <span className="field-label" aria-hidden>{t("Apariencia")}</span>
          <Choice label={t("Apariencia")} value={theme} onChange={(v) => { pickTheme(v); setTheme(v); }} options={[
            { value: "claro", label: t("Claro") }, { value: "oscuro", label: t("Oscuro") }, { value: "auto", label: t("Como el teléfono") },
          ]} />
        </div>
        <div className="field">
          <span className="field-label" aria-hidden>{t("Idioma")}</span>
          <Choice label={t("Idioma")} value={lang} onChange={setLanguage} options={languages} />
          <span className="field-hint">{t("Se guarda en este teléfono. Lo que escribe cada uno no se traduce.")}</span>
        </div>

        <div className="settings-list">
          {hasPassword() && <button type="button" onClick={password}><KeyRound size={20} aria-hidden />{t(" Cambiar contraseña")}</button>}
          {kind === "boton" && <button type="button" onClick={install}><Download size={20} aria-hidden />{t(" Instalar en este teléfono")}</button>}
          <button type="button" className="minus" onClick={leave} disabled={busy}><LogOut size={20} aria-hidden />{t(" Cerrar sesión")}</button>
        </div>
        <p className="muted settings-end">{t("Entraste como {0}", me.email)}<br />{t("Versión {0}", __VERSION__)}</p>
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary btn-wide" disabled={busy || !clean || clean === me.name}>{t("Guardar")}</button>
      </div>
    </form>
  );
}
