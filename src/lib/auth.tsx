import { createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, type User,
} from "firebase/auth";
import { clearIndexedDbPersistence, terminate, waitForPendingWrites } from "firebase/firestore";
import { auth, configured, db } from "../firebase";
import { clearRoutes } from "./geo";
import { t } from "./i18n";

export interface Session { uid: string; name: string; email: string }

const toSession = (u: User): Session => ({
  uid: u.uid,
  name: (u.displayName?.trim() || u.email?.split("@")[0] || t("Viajero")).slice(0, 60),
  email: u.email ?? "",
});

const Context = createContext<{ user: Session | null; loading: boolean; refresh: () => void }>({
  user: null, loading: true, refresh: () => {},
});
export const useAuth = () => use(Context);

/** Solo para pantallas que ya están detrás del login. */
export function useMe(): Session {
  const { user } = useAuth();
  if (!user) throw new Error("Esta pantalla necesita una sesión iniciada");
  return user;
}

// Mientras se cierra la sesión no se redibuja nada: la página se recarga enseguida.
let closing = false;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Session | null>(null);
  const [loading, setLoading] = useState(configured);
  const refresh = useCallback(() => setUser(auth.currentUser && toSession(auth.currentUser)), []);
  useEffect(() => {
    if (!configured) return;
    return onAuthStateChanged(auth, (u) => {
      if (closing) return;
      setUser(u && toSession(u));
      setLoading(false);
    });
  }, []);
  return <Context value={{ user, loading, refresh }}>{children}</Context>;
}

export const signInGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const signIn = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password);
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);

export async function signUp(name: string, email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(user, { displayName: name });
}
/** Con Google la contraseña se cambia en la cuenta de Google. */
export const hasPassword = () => auth.currentUser?.providerData.some((p) => p.providerId === "password") ?? false;
export async function rename(name: string) {
  if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: name });
}

/** Cierra la sesión y borra la copia local. Devuelve false si quedan cambios sin enviar. */
export async function closeSession(): Promise<boolean> {
  const sent = await Promise.race([
    waitForPendingWrites(db).then(() => true),
    new Promise<boolean>((done) => setTimeout(() => done(false), 4000)),
  ]);
  if (!sent) return false;
  closing = true;
  await signOut(auth);
  clearRoutes();
  await terminate(db);
  // Falla si hay otra pestaña abierta; en ese caso la copia local queda sin uso.
  await clearIndexedDbPersistence(db).catch(() => {});
  location.assign("/");
  return true;
}

const mismatch = t("El email o la contraseña no coinciden.");
const messages: Record<string, string> = {
  "auth/invalid-credential": mismatch,
  // Proyectos sin protección contra enumeración de emails: mismo texto, para no revelar cuentas.
  "auth/user-not-found": mismatch,
  "auth/wrong-password": mismatch,
  "auth/email-already-in-use": t("Ya hay una cuenta con ese email. Probá entrar, o recuperá la contraseña."),
  "auth/weak-password": t("Esa contraseña es muy fácil de adivinar. Usá al menos 8 caracteres."),
  "auth/password-does-not-meet-requirements": t("Esa contraseña es muy fácil de adivinar. Usá al menos 8 caracteres."),
  "auth/invalid-email": t("Revisá el email: parece incompleto."),
  "auth/user-disabled": t("Esta cuenta está deshabilitada."),
  "auth/too-many-requests": t("Hubo muchos intentos seguidos. Esperá unos minutos y probá de nuevo."),
  "auth/network-request-failed": t("No hay conexión. Revisá internet y probá de nuevo."),
  "auth/popup-blocked": t("El navegador bloqueó la ventana de Google. Permití las ventanas emergentes y probá de nuevo."),
  "auth/operation-not-allowed": t("Esta forma de entrar todavía no está activada en Firebase."),
  "auth/unauthorized-domain": t("Este dominio no está autorizado en Firebase."),
};

/** Texto para mostrar, o null si la persona simplemente cerró la ventana de Google. */
export function authMessage(error: unknown): string | null {
  const code = (error as { code?: string }).code ?? "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") return null;
  return messages[code] ?? t("No pudimos entrar. Probá de nuevo en un momento.");
}
