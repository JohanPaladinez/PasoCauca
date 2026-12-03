import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import { DemoTools } from "./demo/DemoTools";
import "./demo/demo.css";
import { StrictMode, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter,
  Link,
  Navigate,
  Route,
  Routes,
  Outlet,
  useLocation,
  useOutletContext,
} from "react-router-dom";
import type { Role } from "@paso/contracts";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { Login } from "./auth/Login";
import { Layout } from "./components/Layout";
import { Empty, Loading } from "./components/ui";
import { Dashboard } from "./pages/Dashboard";
import { PatientDetail, Patients } from "./pages/Patients";
import { AssessmentDetail, Assessments } from "./pages/Assessments";
import { AssessmentWizard } from "./pages/AssessmentWizard";
import { Directory } from "./pages/Directory";
import { MedicalContacts } from "./pages/MedicalContacts";
import { Admin } from "./pages/Admin";
import { Profiles } from "./pages/Profiles";
import { android } from "./lib/api";
import "./styles.css";
function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { user } = useAuth();
  return user?.role === role ? children : <Navigate to="/" replace />;
}
function WorkspaceGate() {
  const { user, workspace, workspaces } = useAuth();
  const { online } = useOutletContext<{ online: boolean }>();
  if (workspace) return <Outlet key={workspace.id} />;
  const specialist = user?.role === "specialist";
  const offline = specialist && !online;
  return (
    <section className="panel">
      <Empty
        title={offline ? "Consulta con conexión" : workspaces.length ? "Selecciona un centro" : "Agrega un centro de salud"}
        description={offline
          ? "Conéctate para verificar tu acceso y consultar pacientes y valoraciones."
          : workspaces.length
            ? "En tu perfil puedes elegir el centro que deseas consultar."
            : "Ingresa en tu perfil el código que te dio el equipo del centro."}
        action={<Link className="button primary" to="/profiles">{specialist ? "Ir a Mi perfil" : "Ir a Perfiles"}</Link>}
      />
    </section>
  );
}
function App() {
  const { user, loading } = useAuth();
  const location = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname, user?.id]);
  if (loading) return <Loading />;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="profiles" element={<Profiles />} />
        <Route element={<WorkspaceGate />}>
          <Route
            index
            element={user.role === "admin" ? <Admin /> : <Dashboard />}
          />
          <Route
            path="patients"
            element={
              user.role === "admin" ? (
                <Navigate to="/admin?tab=patients" replace />
              ) : (
                <Patients />
              )
            }
          />
          <Route
            path="patients/:id"
            element={
              user.role === "admin" ? (
                <Navigate to="/" replace />
              ) : (
                <PatientDetail />
              )
            }
          />
          <Route
            path="assessments"
            element={
              user.role === "admin" ? (
                <Navigate to="/" replace />
              ) : (
                <Assessments />
              )
            }
          />
          <Route
            path="assessments/new"
            element={
              <RoleGate role="nurse">
                <AssessmentWizard />
              </RoleGate>
            }
          />
          <Route
            path="assessments/:id"
            element={
              user.role === "admin" ? (
                <Navigate to="/" replace />
              ) : (
                <AssessmentDetail />
              )
            }
          />
          <Route
            path="directory"
            element={
              <RoleGate role="nurse">
                <Directory />
              </RoleGate>
            }
          />
          <Route
            path="contacts"
            element={
              <RoleGate role="nurse">
                <MedicalContacts />
              </RoleGate>
            }
          />
          <Route
            path="admin"
            element={
              <RoleGate role="admin">
                <Admin />
              </RoleGate>
            }
          />
          <Route
            path="*"
            element={
              <div className="empty">
                <h1>Página no encontrada</h1>
                <Link to="/">Volver al resumen</Link>
              </div>
            }
          />
        </Route>
      </Route>
    </Routes>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HashRouter>
      <AuthProvider>
        <App />
        <DemoTools />
      </AuthProvider>
    </HashRouter>
  </StrictMode>,
);

import "./internal-theme.css";

if (android) {
  window.addEventListener("load", () => window.dispatchEvent(new Event("paso-offline-ready")));
} else if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        registration.update().catch(() => undefined);
        window.dispatchEvent(new Event("paso-offline-ready"));
      })
      .catch(() => window.dispatchEvent(new Event("paso-offline-error")));
  });
}
