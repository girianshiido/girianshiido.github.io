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
    const available = Boolean(registration?.waiting);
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
