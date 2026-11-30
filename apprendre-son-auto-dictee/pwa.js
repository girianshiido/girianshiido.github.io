const appNavigator = navigator;
const standalone = matchMedia('(display-mode: standalone)');
const installButton = document.querySelector('#install-app');
const installHelp = document.querySelector('#install-help');
let installPrompt;
let installedThisPage = false;
let relatedAppInstalled = false;
function showInstallButton() {
    installButton.hidden = standalone.matches || appNavigator.standalone === true || installedThisPage || relatedAppInstalled;
}
async function checkInstallation() {
    if (!appNavigator.getInstalledRelatedApps) return;
    try {
        const manifestURL = new URL('manifest.webmanifest', document.baseURI).href;
        const apps = await appNavigator.getInstalledRelatedApps();
        relatedAppInstalled = apps.some((app)=>app.platform === 'webapp' && app.url === manifestURL);
        showInstallButton();
    } catch  {}
}
function showInstallHelp() {
    const agent = navigator.userAgent;
    const touchApple = /iPhone|iPad|iPod/.test(agent) || /Macintosh/.test(agent) && navigator.maxTouchPoints > 1;
    const safariOnMac = /Macintosh/.test(agent) && /Safari/.test(agent) && !/Chrome|Chromium|Edg/.test(agent);
    const help = document.querySelector('#install-help-message');
    if (touchApple) {
        help.textContent = 'Dans Safari, touche Partager puis « Sur l’écran d’accueil ». Active « Ouvrir comme app web » si l’option est proposée, puis touche Ajouter.';
    } else if (safariOnMac) {
        help.textContent = 'Dans Safari, ouvre le menu Fichier, puis choisis « Ajouter au Dock ».';
    } else {
        help.textContent = 'Ouvre le menu du navigateur et choisis « Installer l’application » ou « Ajouter à l’écran d’accueil » si cette option est proposée.';
    }
    installHelp.showModal();
}
window.addEventListener('beforeinstallprompt', (event)=>{
    event.preventDefault();
    installPrompt = event;
    installedThisPage = false;
    relatedAppInstalled = false;
    showInstallButton();
});
window.addEventListener('appinstalled', ()=>{
    installedThisPage = true;
    installPrompt = undefined;
    if (installHelp.open) installHelp.close();
    showInstallButton();
});
standalone.addEventListener('change', showInstallButton);
window.addEventListener('pageshow', ()=>{
    void checkInstallation();
});
document.addEventListener('visibilitychange', ()=>{
    if (document.visibilityState === 'visible') void checkInstallation();
});
installButton.onclick = async ()=>{
    const prompt = installPrompt;
    if (!prompt) {
        showInstallHelp();
        return;
    }
    installPrompt = undefined;
    try {
        await prompt.prompt();
        await prompt.userChoice;
        void checkInstallation();
    } catch  {
        showInstallHelp();
    }
};
showInstallButton();
void checkInstallation();
const updateButton = document.querySelector('#update-app');
const updateStatus = document.querySelector('#update-status');
const offlineStatus = document.querySelector('#offline-status');
let registration;
let applying = false;
function status(text) {
    updateStatus.textContent = text;
    updateStatus.hidden = !text;
}
function showAvailable() {
    const available = Boolean(navigator.serviceWorker?.controller && registration?.waiting);
    updateButton.classList.toggle('update-ready', available);
    updateButton.textContent = available ? '↻ Mise à jour disponible' : '↻ Mise à jour';
    return available;
}
async function checkUpdate(manual = false) {
    if (!registration) {
        if (manual) status('La recherche de mises à jour n’est pas disponible.');
        return;
    }
    if (showAvailable()) return;
    if (manual) status('Recherche d’une nouvelle version…');
    try {
        await registration.update();
        if (manual) status(showAvailable() ? '' : registration.installing ? 'Téléchargement de la nouvelle version…' : 'Le jeu est à jour.');
    } catch  {
        if (manual) status('Connecte-toi à Internet pour rechercher une mise à jour.');
    }
}
function watch(worker) {
    if (!worker) return;
    worker.addEventListener('statechange', ()=>{
        if (worker.state === 'installed' && showAvailable()) status('Une nouvelle version est prête.');
        if (worker.state === 'redundant' && !registration?.waiting && updateStatus.textContent === 'Téléchargement de la nouvelle version…') status('Le téléchargement a échoué. Réessaie dans un instant.');
    });
}
updateButton.onclick = ()=>{
    const next = registration?.waiting;
    if (!next) {
        void checkUpdate(true);
        return;
    }
    applying = true;
    updateButton.disabled = true;
    status('Application de la mise à jour…');
    next.postMessage({
        type: 'ACTIVATE_UPDATE'
    });
};
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', ()=>{
        if (applying) location.reload();
        else showAvailable();
    });
    navigator.serviceWorker.register('./sw.js', {
        scope: './',
        updateViaCache: 'none'
    }).then(async (reg)=>{
        registration = reg;
        if (showAvailable()) status('Une nouvelle version est prête.');
        watch(reg.installing);
        reg.addEventListener('updatefound', ()=>watch(reg.installing));
        window.addEventListener('online', ()=>{
            void checkUpdate();
        });
        document.addEventListener('visibilitychange', ()=>{
            if (document.visibilityState === 'visible') void checkUpdate();
        });
        setInterval(()=>{
            if (document.visibilityState === 'visible') void checkUpdate();
        }, 120_000);
        await navigator.serviceWorker.ready;
        offlineStatus.textContent = '✓ Jeu et voix disponibles hors connexion';
    }).catch(()=>{
        offlineStatus.textContent = 'Le mode hors connexion n’a pas pu être préparé.';
    });
}
