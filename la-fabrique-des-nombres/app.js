(() => {
  "use strict";

  const get = id => document.getElementById(id);
  const standalone = matchMedia("(display-mode: standalone)");
  const installedKey = "fabrique-app-installee";
  const updatedKey = "fabrique-app-mise-a-jour";
  const service = navigator.serviceWorker;
  let promptEvent = null;
  let installedHere = false;

  function read(store, key) {
    try { return window[store].getItem(key); } catch { return null; }
  }

  function put(store, key, value) {
    try {
      if (value === null) window[store].removeItem(key);
      else window[store].setItem(key, value);
    } catch {}
  }

  function appStatus(message) {
    get("app-status").textContent = message;
  }

  function installed() {
    return standalone.matches || navigator.standalone === true || installedHere ||
      read("localStorage", installedKey) === "1";
  }

  function refreshAppActions() {
    get("install-app").hidden = installed();
    get("update-app").hidden = !installed();
  }

  function refreshTitle() {
    const completed = Object.keys(state.records).length;
    const hasDraft = Object.values(state.drafts).some(draft => draft.chain.length) || state.sandbox.chain.length > 0;
    get("play").textContent = completed || hasDraft ? "Reprendre" : "Jouer";
    get("home-progress").textContent = completed + " / " + window.Fabrique.orders.length + " commandes";
    get("home-progress").hidden = !completed;
  }

  function showTitle(focus) {
    stop();
    render(false);
    document.dispatchEvent(new Event("fabrique:home"));
    get("home").hidden = false;
    get("game-header").hidden = true;
    get("main").hidden = true;
    get("skip-link").href = "#home";
    if (location.hash === "#reseau") {
      const url = new URL(location.href);
      url.hash = "";
      window.history.replaceState(null, "", url);
    }
    refreshTitle();
    if (focus) get("home-title").focus();
  }

  function showGame() {
    get("main").hidden = false;
    get("game-header").hidden = false;
    get("home").hidden = true;
    get("skip-link").href = "#main";
    const title = get("network-view").hidden ? "order-title" : "network-title";
    get(title).focus();
  }

  get("play").addEventListener("click", showGame);
  get("game-home").addEventListener("click", () => showTitle(true));

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    promptEvent = event;
    // A new prompt means the browser can install again, for instance after uninstalling.
    installedHere = false;
    put("localStorage", installedKey, null);
    refreshAppActions();
  });

  function markInstalled() {
    installedHere = true;
    promptEvent = null;
    put("localStorage", installedKey, "1");
    refreshAppActions();
    appStatus("Jeu installé.");
  }
  window.addEventListener("appinstalled", markInstalled);
  standalone.addEventListener?.("change", refreshAppActions);

  function showInstallHelp() {
    const ua = navigator.userAgent;
    const appleMobile = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const safariMac = /Macintosh.*Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua);
    get("install-instructions").textContent = appleMobile
      ? "Dans Safari, ouvre Partager, puis choisis « Sur l’écran d’accueil ». Lance ensuite le jeu depuis son icône."
      : safariMac
        ? "Dans Safari, ouvre le menu Fichier et choisis « Ajouter au Dock »."
        : "Ouvre le menu du navigateur et cherche « Installer l’application » ou « Ajouter à l’écran d’accueil ». Si l’option manque, essaie dans Chrome, Edge ou Safari.";
    get("install-dialog").showModal();
  }

  get("install-app").addEventListener("click", async () => {
    if (!promptEvent) {
      showInstallHelp();
      return;
    }
    const request = promptEvent;
    promptEvent = null;
    try {
      await request.prompt();
      const choice = await request.userChoice;
      if (choice.outcome === "accepted") markInstalled();
    } catch {
      showInstallHelp();
    }
  });

  const registrationResult = service?.register("./sw.js", { updateViaCache: "none" })
    .then(registration => ({ registration }), error => ({ error }));

  function waitForInstall(worker) {
    return new Promise((resolve, reject) => {
      const complete = callback => {
        clearTimeout(timer);
        worker.removeEventListener("statechange", inspect);
        callback();
      };
      const inspect = () => {
        if (["installed", "activating", "activated"].includes(worker.state)) complete(resolve);
        else if (worker.state === "redundant") complete(reject);
      };
      const timer = setTimeout(() => complete(reject), 12000);
      worker.addEventListener("statechange", inspect);
      inspect();
    });
  }

  function activateWorker(worker) {
    return new Promise((resolve, reject) => {
      const complete = callback => {
        clearTimeout(timer);
        service.removeEventListener("controllerchange", inspect);
        callback();
      };
      const inspect = () => { if (service.controller === worker) complete(resolve); };
      const timer = setTimeout(() => complete(reject), 9000);
      service.addEventListener("controllerchange", inspect);
      worker.postMessage("FABRIQUE_ACTIVATE");
      inspect();
    });
  }

  get("update-app").addEventListener("click", async () => {
    const button = get("update-app");
    button.disabled = true;
    appStatus("Recherche d’une mise à jour…");
    try {
      if (!registrationResult) {
        appStatus("Mise à jour indisponible dans ce navigateur.");
        return;
      }
      const { registration } = await registrationResult;
      if (!registration) throw new Error("Service worker indisponible");
      const previous = service.controller;
      if (!registration.waiting) {
        if (!navigator.onLine) {
          appStatus("Vérification impossible hors connexion.");
          return;
        }
        await registration.update();
      }
      const installing = registration.installing;
      if (installing) await waitForInstall(installing);
      if (registration.waiting) await activateWorker(registration.waiting);
      if (previous && previous !== service.controller) {
        put("sessionStorage", updatedKey, "1");
        location.reload();
      } else {
        appStatus("Le jeu est à jour.");
      }
    } catch {
      appStatus("Vérification impossible. Réessaie avec une connexion.");
    } finally {
      button.disabled = false;
    }
  });

  refreshAppActions();
  if (read("sessionStorage", updatedKey)) {
    put("sessionStorage", updatedKey, null);
    appStatus("Jeu mis à jour.");
  }
  if (location.hash === "#reseau") showGame();
  else refreshTitle();
})();
