import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import {
  connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
} from "firebase/firestore";
import { lang } from "./lib/i18n";

const env = import.meta.env;
const emulators = env.VITE_USE_EMULATORS === "true";

const config = emulators
  ? { apiKey: "demo", authDomain: "demo-vacaciones.firebaseapp.com", projectId: "demo-vacaciones", appId: "demo" }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    };

/** Falso cuando se publicó sin completar .env.production: la app lo avisa en pantalla. */
export const configured = Object.values(config).every(Boolean);

export const app = initializeApp(configured ? config : { apiKey: "sin-configurar", projectId: "sin-configurar" });

export const auth = getAuth(app);
auth.languageCode = lang;

// La copia local permite ver y cargar cosas sin señal; se sincroniza al volver.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (emulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
