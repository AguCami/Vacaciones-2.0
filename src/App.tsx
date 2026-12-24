import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { Loading, OfflineBar, Toaster } from "./components/ui";
import { configured } from "./firebase";
import { useAuth } from "./lib/auth";
import Expenses from "./pages/Expenses";
import Group from "./pages/Group";
import Join from "./pages/Join";
import Login from "./pages/Login";
import Overview from "./pages/Overview";
import Packing from "./pages/Packing";
import Plan from "./pages/Plan";
import TripLayout from "./pages/TripLayout";
import Trips from "./pages/Trips";
import { t } from "./lib/i18n";

// El mapa pesa bastante: se descarga recién al abrirlo.
const MapPage = lazy(() => import("./pages/MapPage"));

export default function App() {
  const { user, loading } = useAuth();
  if (!configured) {
    return (
      <main className="page page-center">
        <h1>{t("Falta conectar Firebase")}</h1>
        <p>{t("Completá ")}<code>.env.production</code>{t(" con los datos de tu proyecto y volvé a publicar. Los pasos están en el README.")}</p>
      </main>
    );
  }
  if (loading) return <div className="splash"><img src="/logo-claro.webp" alt={t("Cargando Rumbo")} width={128} height={128} /></div>;
  return (
    <>
      <OfflineBar />
      {user ? (
        // Al cambiar de cuenta se descarta todo lo que había en pantalla.
        <Routes key={user.uid}>
          <Route path="/" element={<Trips />} />
          <Route path="/unirse/:code?" element={<Join />} />
          <Route path="/viaje/:id" element={<TripLayout />}>
            <Route index element={<Overview />} />
            <Route path="plan" element={<Plan />} />
            <Route path="mapa" element={<Suspense fallback={<main className="page"><Loading rows={1} /></main>}><MapPage /></Suspense>} />
            <Route path="gastos" element={<Expenses />} />
            <Route path="equipaje" element={<Packing />} />
            <Route path="grupo" element={<Group />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      ) : (
        // El login se muestra sin cambiar la dirección: después de entrar, una invitación sigue ahí.
        <Login />
      )}
      <Toaster />
    </>
  );
}
