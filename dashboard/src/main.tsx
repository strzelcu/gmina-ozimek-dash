import { lazy, Suspense, useLayoutEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import localities from "virtual:ozimek-localities";
import { RecoveryBoundary } from "./components/RecoveryBoundary";
import { clearLocalityData } from "./lib/locality-storage";

const Dashboard = lazy(() => import("./Dashboard"));
const Directory = lazy(() => import("./Directory"));
const base = import.meta.env.BASE_URL;
const slug = location.pathname.startsWith(base) ? location.pathname.slice(base.length).replace(/\/$/, "") : "";
const locality = localities.find(locality => locality.slug === slug);

function finishStartup() {
  window.dispatchEvent(new Event("dashboard:startup-finished"));
}

function InteractiveView({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const fallback = document.getElementById("static-fallback");
    if (fallback) fallback.hidden = true;
    finishStartup();
    return () => { if (fallback) fallback.hidden = false; };
  }, []);
  return children;
}

function StartupRecovery() {
  useLayoutEffect(() => {
    const status = document.getElementById("dashboard-status");
    if (status) status.textContent = "Nie udało się wczytać dashboardu. Możesz skorzystać z widoku podstawowego.";
    finishStartup();
  }, []);

  function reset() {
    if (locality) clearLocalityData(locality.slug);
    const retry = document.getElementById("dashboard-retry");
    if (retry) retry.click();
    else location.reload();
  }

  return locality && <aside className="startup-recovery">
    <button type="button" onClick={reset}>Wyczyść dane tej miejscowości i spróbuj ponownie</button>
  </aside>;
}

if (locality) document.title = `${locality.name} · Dashboard miejscowości`;
const root = document.getElementById("root");
if (root) createRoot(root).render(
  <RecoveryBoundary fallback={<StartupRecovery />}>
    <Suspense fallback={null}>
      <InteractiveView>
        {locality ? <Dashboard locality={locality} /> : <Directory localities={localities} />}
      </InteractiveView>
    </Suspense>
  </RecoveryBoundary>,
);
