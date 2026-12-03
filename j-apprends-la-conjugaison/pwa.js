import {ask} from './dialogue.js';

const install = document.querySelector('#install');
const update = document.querySelector('#update');
const status = document.querySelector('#pwa-status');
const standalone = matchMedia('(display-mode: standalone)');
const installationKey = 'conjugaison-installe';
let promptEvent;
let registration;
let updating = false;
let updateTimeout;

function isInstalled() {
  if (standalone.matches || navigator.standalone) return true;
  try { return localStorage.getItem(installationKey) === 'oui'; } catch { return false; }
}

function rememberInstallation() {
  try { localStorage.setItem(installationKey, 'oui'); } catch {}
  refreshInstall();
}

function refreshInstall() {
  install.hidden = !('serviceWorker' in navigator) || isInstalled();
}

refreshInstall();
if (standalone.matches || navigator.standalone) rememberInstallation();
standalone.addEventListener('change', () => {
  if (standalone.matches) rememberInstallation();
  else refreshInstall();
});

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  refreshInstall();
});
window.addEventListener('appinstalled', () => {
  promptEvent = null;
  rememberInstallation();
});

install.addEventListener('click', async () => {
  if (promptEvent) {
    const offer = promptEvent;
    promptEvent = null;
    await offer.prompt();
    if ((await offer.userChoice).outcome === 'accepted') rememberInstallation();
    return;
  }
  const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  ask({
    title: 'Installer le jeu',
    description: iOS ?
      'Ouvre le menu Partager, puis choisis « Sur l’écran d’accueil ».' :
      'Ouvre le menu de ton navigateur et choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».',
    accept: 'Compris',
    cancel: false,
  });
});

function showUpdate() {
  update.hidden = !registration?.waiting || !navigator.serviceWorker.controller;
}

function checkNow() {
  if (!document.hidden && registration) registration.update().catch(() => {});
}

function updateFailed() {
  clearTimeout(updateTimeout);
  updating = false;
  update.disabled = false;
  update.textContent = 'Mise à jour';
  status.textContent = 'Mise à jour interrompue. Tu peux réessayer.';
  showUpdate();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'}).then(worker => {
    registration = worker;
    showUpdate();
    const watch = installing => {
      installing?.addEventListener('statechange', showUpdate);
    };
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
    window.addEventListener('focus', checkNow);
    document.addEventListener('visibilitychange', checkNow);
    window.addEventListener('online', checkNow);
    setInterval(checkNow, 60_000);

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (updating) {
        clearTimeout(updateTimeout);
        location.reload();
      } else {
        showUpdate();
      }
    });
    navigator.serviceWorker.addEventListener('message', ({data}) => {
      if (data === 'OFFLINE_READY' && !updating) status.textContent = 'Prêt hors connexion';
      if (data === 'UPDATE_FAILED' && updating) updateFailed();
    });
    navigator.serviceWorker.ready.then(ready => ready.active?.postMessage('PREPARE_OFFLINE'));
  }).catch(() => {
    install.hidden = true;
  });

  update.addEventListener('click', async () => {
    if (updating || !registration?.waiting) return;
    const action = {canContinue: true, mustConfirm: false};
    document.dispatchEvent(new CustomEvent('conjugaison:update', {detail: action}));
    if (!action.canContinue) {
      status.textContent = 'Attends la fin de la lecture, puis relance la mise à jour.';
      return;
    }
    if (action.mustConfirm && !await ask({
      title: 'Installer la mise à jour ?',
      description: 'Le jeu redémarrera et la partie en cours se terminera.',
      accept: 'Mettre à jour',
    })) return;
    const waiting = registration.waiting;
    if (!waiting) {
      showUpdate();
      return;
    }
    updating = true;
    update.disabled = true;
    update.textContent = 'Installation…';
    status.textContent = 'Téléchargement de la mise à jour…';
    waiting.postMessage('APPLY_UPDATE');
    updateTimeout = setTimeout(updateFailed, 90_000);
  });
}
