import { useEffect, useRef, useState } from "react";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const INSTALLED_KEY = "ma-dictee-installee-v1";
const STANDALONE_MODE = "(display-mode: standalone)";
const UPDATE_INTERVAL = 60_000;

function isStandalone() {
  return window.matchMedia(STANDALONE_MODE).matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function wasInstalled() {
  if (isStandalone()) return true;
  try { return localStorage.getItem(INSTALLED_KEY) === "yes"; } catch { return false; }
}

function rememberInstallation(installed: boolean) {
  try {
    if (installed) localStorage.setItem(INSTALLED_KEY, "yes");
    else localStorage.removeItem(INSTALLED_KEY);
  } catch { /* La détection reste disponible pour cette session. */ }
}

function waitForInstall(worker: ServiceWorker) {
  if (worker.state === "installed") return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error("Installation trop longue.")), 30000);
    const onState = () => {
      if (worker.state === "installed" || worker.state === "activated") finish();
      if (worker.state === "redundant") finish(new Error("Installation interrompue."));
    };
    function finish(error?: Error) {
      window.clearTimeout(timeout);
      worker.removeEventListener("statechange", onState);
      if (error) reject(error);
      else resolve();
    }
    worker.addEventListener("statechange", onState);
    onState();
  });
}

function activateUpdate(worker: ServiceWorker) {
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener("controllerchange", onController);
      reject(new Error("Activation trop longue."));
    }, 12000);
    function onController() {
      window.clearTimeout(timeout);
      resolve();
    }
    navigator.serviceWorker.addEventListener("controllerchange", onController, { once: true });
    worker.postMessage("APPLY_UPDATE");
  });
}

export function useInstallation() {
  const installPrompt = useRef<InstallPrompt | null>(null);
  const registration = useRef<Promise<ServiceWorkerRegistration | null> | null>(null);
  const [note, setNote] = useState("");
  const [installed, setInstalled] = useState(wasInstalled);
  const [promptReady, setPromptReady] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    const displayMode = window.matchMedia(STANDALONE_MODE);
    function rememberStandalone() {
      if (isStandalone()) {
        rememberInstallation(true);
        setInstalled(true);
      }
    }
    function onPrompt(event: Event) {
      event.preventDefault();
      if (isStandalone()) return;
      installPrompt.current = event as InstallPrompt;
      setPromptReady(true);
      rememberInstallation(false);
      setInstalled(false);
    }
    function onInstalled() {
      installPrompt.current = null;
      setPromptReady(false);
      rememberInstallation(true);
      setInstalled(true);
      setNote("Le jeu est installé.");
    }
    rememberStandalone();
    displayMode.addEventListener("change", rememberStandalone);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      displayMode.removeEventListener("change", rememberStandalone);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const serviceWorkers = navigator.serviceWorker;
    let current: ServiceWorkerRegistration | null = null;
    let installing: ServiceWorker | null = null;
    let stopped = false;
    let checking = false;

    function refreshAvailability() {
      if (!stopped) setUpdateAvailable(Boolean(current?.active && current.waiting));
    }
    function watchInstall() {
      installing?.removeEventListener("statechange", refreshAvailability);
      installing = current?.installing ?? null;
      installing?.addEventListener("statechange", refreshAvailability);
      refreshAvailability();
    }
    async function checkForUpdate() {
      if (!current || checking || current.waiting || current.installing ||
          document.visibilityState !== "visible" || navigator.onLine === false) return;
      checking = true;
      try { await current.update(); } catch { /* Une vérification en arrière-plan peut attendre le réseau. */ }
      finally {
        checking = false;
        refreshAvailability();
      }
    }

    registration.current = serviceWorkers.register("./service-worker.js", { updateViaCache: "none" }).catch(() => null);
    void registration.current.then((value) => {
      if (stopped || !value) return;
      current = value;
      current.addEventListener("updatefound", watchInstall);
      watchInstall();
      void checkForUpdate();
    });
    serviceWorkers.addEventListener("controllerchange", refreshAvailability);
    document.addEventListener("visibilitychange", checkForUpdate);
    window.addEventListener("focus", checkForUpdate);
    window.addEventListener("online", checkForUpdate);
    const interval = window.setInterval(checkForUpdate, UPDATE_INTERVAL);
    return () => {
      stopped = true;
      window.clearInterval(interval);
      installing?.removeEventListener("statechange", refreshAvailability);
      current?.removeEventListener("updatefound", watchInstall);
      serviceWorkers.removeEventListener("controllerchange", refreshAvailability);
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("focus", checkForUpdate);
      window.removeEventListener("online", checkForUpdate);
    };
  }, []);

  async function install() {
    const prompt = installPrompt.current;
    if (prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        if (outcome === "accepted") {
          rememberInstallation(true);
          setInstalled(true);
        }
        setNote(outcome === "accepted" ? "Le jeu est installé." : "Tu pourras l’installer plus tard.");
        installPrompt.current = null;
        setPromptReady(false);
        return;
      } catch {
        installPrompt.current = null;
        setPromptReady(false);
      }
    }
    if (wasInstalled()) {
      setInstalled(true);
      setNote("Le jeu est déjà installé.");
    } else {
      setNote("Sur iPhone ou iPad, ouvre le menu Partager puis choisis « Sur l’écran d’accueil ». Dans Chrome, utilise le menu Installer l’application.");
    }
  }

  async function update() {
    setUpdating(true);
    setNote(updateAvailable ? "Application de la mise à jour…" : "Recherche d’une nouvelle version…");
    try {
      const workerRegistration = await registration.current;
      if (!workerRegistration) {
        setNote("La mise à jour est indisponible dans ce navigateur.");
        return;
      }
      if (!workerRegistration.waiting) {
        if (!workerRegistration.installing) await workerRegistration.update();
        if (workerRegistration.installing) await waitForInstall(workerRegistration.installing);
      }
      if (workerRegistration.waiting) {
        await activateUpdate(workerRegistration.waiting);
        window.location.reload();
        return;
      }
      setNote("Le jeu est à jour.");
    } catch {
      setNote("La mise à jour a échoué. Vérifie la connexion puis réessaie.");
    } finally {
      setUpdating(false);
    }
  }

  const canInstall = !installed && (promptReady || !("onbeforeinstallprompt" in window));
  return { note, canInstall, updating, updateAvailable, install, update };
}
