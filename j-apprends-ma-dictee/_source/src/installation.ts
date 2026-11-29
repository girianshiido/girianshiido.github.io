import { useEffect, useRef, useState } from "react";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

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
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    function onPrompt(event: Event) {
      event.preventDefault();
      installPrompt.current = event as InstallPrompt;
    }
    function onInstalled() {
      installPrompt.current = null;
      setNote("Le jeu est installé.");
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator) {
      registration.current = navigator.serviceWorker
        .register("./service-worker.js", { updateViaCache: "none" })
        .catch(() => null);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    const prompt = installPrompt.current;
    if (prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        setNote(outcome === "accepted" ? "Le jeu est installé." : "Tu pourras l’installer plus tard.");
        installPrompt.current = null;
        return;
      } catch {
        installPrompt.current = null;
      }
    }
    if (window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone) {
      setNote("Le jeu est déjà installé.");
    } else {
      setNote("Sur iPhone ou iPad, ouvre le menu Partager puis choisis « Sur l’écran d’accueil ». Dans Chrome, utilise le menu Installer l’application.");
    }
  }

  async function update() {
    setUpdating(true);
    setNote("Recherche d’une nouvelle version…");
    try {
      const workerRegistration = await registration.current;
      if (!workerRegistration) {
        setNote("La mise à jour est indisponible dans ce navigateur.");
        return;
      }
      await workerRegistration.update();
      if (workerRegistration.installing) await waitForInstall(workerRegistration.installing);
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

  return { note, updating, install, update };
}
