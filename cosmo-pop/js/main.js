import { BUILDINGS, UPGRADES, RESEARCH, DESTINATIONS, TIERS, ACHIEVEMENTS, MISSIONS, fresh, fmt, timeFmt, tier, cost, production, tapValue, comboLimit, comboMaximum, comboMultiplier, tap, quote, buyBuilding, buyUpgrade, buyResearch, researchCost, voyageDuration, voyageCost, claimVoyageBonus, cometReward, cometDuration, boostDuration, launch, finishExpedition, recallExpedition, boost, prestige, prestigeGain, earn, offline, claimMission, refreshMissions, missionReady, buildingOutput, globalMultiplier, CHAPTERS, synergy, buildingGate, upgradeGate, prestigeTarget, MILESTONES, milestoneVisible, milestoneReady, buyMilestone, upgradeVisible, AUTOMATION, buyAutomation, automateUpgrades, availableRecipes, buyAllRecipes, musicAvailable, buyMusic, weeklyHarvest, buyWeeklyHarvest, WEEKLY_HARVEST_COST, } from "./engine.js";
import { Storage, exportEncrypted, importEncrypted } from "./storage.js";
import { AudioManager } from "./audio.js";
import { MUSIC_TRACKS } from "./music.js";
import { icon, planetArt, planetForm, PLANET_FORMS, workshopArt } from "./art.js";
const $ = (q) => document.querySelector(q);
const app = $("#app"), modal = $("#modal"), audio = new AudioManager(), storage = new Storage();
let family = 0;
let state = fresh(), view = "planet", shopTab = "machines", quantity = 1, combo = 0, lastTap = 0, lastFrame = Date.now(), lastPaint = 0, lastAudit = 0, lastSave = 0, nextComet = Date.now() + 35000, cometEnds = 0, readOnly = false, storageFailed = false, initialized = false, saveTimer;
let raf = 0;
let renderedShopSignature = "";
let waitingUpdate = false;
let installed = matchMedia("(display-mode: standalone)").matches ||
    Boolean(navigator.standalone);
try {
    installed ||=
        localStorage.getItem("cosmo-pop-installed:" + location.pathname) === "1";
}
catch { }
function syncAppControl() {
    const button = $("#app-control");
    if (!button)
        return;
    button.dataset.action = installed || waitingUpdate ? "update" : "install";
    button.innerHTML = icon(installed || waitingUpdate ? "refresh" : "download");
    button.classList.toggle("update-ready", waitingUpdate);
    button.setAttribute("aria-label", waitingUpdate
        ? "Installer la mise à jour"
        : installed
            ? "Rechercher une mise à jour"
            : "Installer le jeu");
    button.title = button.getAttribute("aria-label");
}
function rememberInstallation() {
    installed = true;
    try {
        localStorage.setItem("cosmo-pop-installed:" + location.pathname, "1");
    }
    catch { }
    syncAppControl();
}
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e;
});
window.addEventListener("appinstalled", () => {
    installPrompt = null;
    rememberInstallation();
    toast("Cosmo Pop est installé.", "success");
});
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function toast(message, type = "normal") {
    const box = document.createElement("div");
    box.className = "toast " + type;
    box.innerHTML =
        icon(type === "success" ? "check" : "spark") +
            '<span class="toast-message"></span>';
    box.querySelector(".toast-message").textContent = message;
    while ($("#toasts").children.length >= 2)
        $("#toasts").firstElementChild.remove();
    $("#toasts").append(box);
    setTimeout(() => box.remove(), type === "success" ? 3300 : 4500);
}
function dialog(title, content) {
    modal.innerHTML = `<div class="modal-heading"><h2 id="modal-title">${title}</h2><button class="icon-button" data-action="close" aria-label="Fermer">${icon("close")}</button></div>${content}`;
    if (!modal.open)
        modal.showModal();
}
function syncSettings() {
    document.documentElement.dataset.theme = state.settings.theme;
    document.querySelector("meta[name=theme-color]")?.setAttribute("content", {
        lavande: "#7851e8",
        menthe: "#2d8b78",
        aurore: "#bd6b58",
        minuit: "#171d35",
    }[state.settings.theme]);
    audio.enabled = state.settings.sound && !state.settings.muted;
    audio.volume = state.settings.volume;
    audio.setActive(initialized && !readOnly && !document.hidden);
    audio.setMusic(state.settings.music && !state.settings.muted, state.settings.musicVolume, state.settings.musicTrack);
    document.documentElement.dataset.motion = String(state.settings.motion && !reduced.matches);
    const sound = $("#sound");
    sound.innerHTML = icon(state.settings.muted ? "mute" : "volume");
    sound.setAttribute("aria-label", state.settings.muted ? "Réactiver tous les sons" : "Couper tous les sons");
    sound.setAttribute("aria-pressed", String(!state.settings.muted));
}
function shell() {
    app.innerHTML = `
<div class="game-scroll" id="game-scroll">
<header class="site-header"><a class="brand" href="./" aria-label="Cosmo Pop, accueil"><img src="./icon-192-v13.png" alt="" width="42" height="42"><span>cosmo<span class="brand-pop">pop</span><small>L’ATELIER DES ÉTOILES</small></span></a>
<nav class="desktop-nav" aria-label="Navigation principale">${navItems(false)}</nav>
<div class="header-tools"><button id="app-control" class="icon-button" data-action="install" aria-label="Installer le jeu">${icon("download")}</button><span class="save-status" id="save-status">${icon("lock")} Chiffrée</span><button class="icon-button" id="sound" data-action="sound" aria-label="Couper tous les sons"></button><button class="icon-button" data-action="settings" aria-label="Réglages et sauvegarde">${icon("settings")}</button></div></header>
<main id="main" tabindex="-1"><div class="intro"><div><p class="eyebrow">UN PETIT POP. DES POSSIBILITÉS INFINIES.</p><h1>La tête dans les étoiles.<br class="mobile-break"> Les mains dans le sucre.</h1></div><span class="live-pill"><i></i> Votre univers prend vie</span></div>
<section class="resources" aria-label="Vos ressources"><div class="resource primary"><span class="resource-icon">${icon("sugar")}</span><div><span class="resource-label">Vos douceurs</span><strong id="sugar">0</strong></div><span class="resource-extra">À savourer<br>sans modération.</span></div><div class="resource"><span class="resource-icon mint">${icon("bolt")}</span><div><span class="resource-label">Production</span><strong><span id="rate">0</span><small> / s</small></strong></div></div><div class="resource"><span class="resource-icon peach">${icon("star")}</span><div><span class="resource-label">Poussière d’étoile</span><strong id="dust">0</strong></div><button class="subtle-info" data-action="dust-info" aria-label="À quoi sert la poussière d’étoile ?">${icon("info")}</button></div></section>
<div id="voyage-perks" class="voyage-perks" hidden></div>
<div class="game-layout"><section class="planet-column" aria-label="Votre planète"><div class="scene"><div class="scene-heading"><span class="section-kicker">${icon("planet")} PLANÈTE <span id="planet-number">01</span></span><span class="stage-label" id="stage-label">Niveau 1</span></div><h2 id="planet-name">Pépite naissante</h2><p class="scene-subtitle" id="scene-subtitle">Les plus grands empires commencent tout petits.</p>
<div class="planet-stage"><button id="planet" class="planet-button" data-action="tap" aria-label="Récolter des douceurs">${planetArt(tier(state) + 1)}</button><div id="particles" aria-hidden="true"></div><button class="comet" id="comet" data-action="comet" hidden>${icon("comet")}<span>Une comète !<small>Attrapez-moi</small></span></button><div class="orbit-note note-left">${icon("heart")} 100 % fait avec amour</div><div class="orbit-note note-right">${icon("spark")} Un univers à croquer</div></div>
<div class="tap-caption"><span>Touchez la planète pour récolter</span><b id="tap-value">+1 douceur</b></div><div class="combo"><div class="combo-top"><span>${icon("bolt")} <span id="combo-label">Trouvez votre rythme</span></span><strong id="combo-value">× 1</strong></div><div class="progress combo-progress"><i id="combo-bar"></i></div></div>
<div class="planet-progress"><div><span>Prochaine évolution</span><strong id="evolution-count">0 / 500</strong></div><div class="progress"><i id="evolution-bar"></i></div><p id="evolution-name">Petite confiserie ${icon("arrow")}</p></div>
<button class="boost-button" data-action="boost" id="boost-button" disabled><span class="boost-icon">${icon("bolt")}</span><span><strong>Supernova sucrée</strong><small id="boost-desc">Disponible à 500 douceurs produites</small></span><b id="boost-tag">× 3</b></button>
</div><section class="mission-card" aria-label="Votre objectif"><div class="mission-icon">${icon("rocket")}</div><div class="mission-body"><span class="section-kicker" id="mission-kicker">LE PETIT DÉFI</span><h3 id="mission-title"></h3><p id="mission-desc"></p><p id="mission-note" class="mission-note" hidden>Récompense conservée après renaissance.</p><div class="mission-bottom"><div class="progress"><i id="mission-bar"></i></div><span id="mission-count"></span></div></div><button id="mission-claim" data-action="mission" class="reward-button" disabled></button></section></section>
<section class="workshop" aria-label="Gestion de votre empire"><div id="panel"></div></section></div>
<footer class="site-footer"><span>${icon("leaf")} Un petit univers, à votre rythme.</span><span id="footer-stat">36 machines · 6 chapitres à explorer · des milliards de douceurs</span><button data-action="help">Comment jouer ${icon("arrow")}</button></footer></main></div>
<nav class="mobile-nav" aria-label="Navigation mobile">${navItems(true)}</nav><div class="session-banner" id="session-banner" hidden>Cette partie est déjà ouverte dans un autre onglet. Fermez cet onglet, puis actualisez ici.</div>`;
    syncSettings();
    syncAppControl();
    renderPanel();
    setView("planet");
}
function navItems(mobile) {
    return [
        ["planet", "planet", "Planète"],
        ["atelier", "bot", "Atelier"],
        ["voyages", "rocket", "Voyages"],
        ["cosmos", "star", "Cosmos"],
    ]
        .map(([id, i, label]) => `<button data-view="${id}" class="nav-item ${id === "planet" ? "active" : ""}" aria-current="${id === "planet" ? "page" : "false"}">${icon(i)}<span>${label}</span>${mobile ? "" : "<i></i>"}</button>`)
        .join("");
}
function setView(v) {
    view = v;
    document.body.dataset.view = v;
    document.querySelectorAll("[data-view]").forEach((n) => {
        const active = n.dataset.view === v;
        n.classList.toggle("active", active);
        n.setAttribute("aria-current", active ? "page" : "false");
    });
    if (v === "planet")
        shopTab = "machines";
    if (v === "atelier")
        shopTab = "machines";
    renderPanel();
    if (innerWidth < 760)
        $("#game-scroll").scrollTo({ top: 0, behavior: "instant" });
}
function renderPanel() {
    if (view === "planet" || view === "atelier")
        renderShop();
    else if (view === "voyages")
        renderVoyages();
    else
        renderCosmos();
    paint(Date.now());
}
function visibleRecipes() {
    return BUILDINGS.flatMap((_, i) => {
        const base = MILESTONES.find((m) => m.building === i && !m.revival && !state.milestones.includes(m.id));
        const revival = MILESTONES.find((m) => m.building === i && m.revival && !state.milestones.includes(m.id));
        return [base, revival].filter((m) => Boolean(m && milestoneVisible(state, m)));
    });
}
function shopSignature() {
    return [
        ...UPGRADES.filter((u) => upgradeVisible(state, u.id)).map((u) => u.id),
        ...visibleRecipes().map((m) => m.id),
        String(state.upgrades.length),
        String(state.milestones.length),
    ].join("|");
}
function renderShop() {
    renderedShopSignature = shopSignature();
    const recipes = visibleRecipes(), ideas = UPGRADES.filter((u) => upgradeVisible(state, u.id));
    $("#panel").innerHTML =
        `<div class="panel-heading"><div><span class="eyebrow">UN EMPIRE QUI GRANDIT</span><h2>Votre atelier<span class="title-dot">.</span></h2></div><span class="badge">${icon("bot")} <span id="total-machines">0</span></span></div>
 <div class="shop-tabs" role="tablist" aria-label="Catégories de l’atelier"><button role="tab" data-shop="machines" aria-selected="${shopTab === "machines"}" class="${shopTab === "machines" ? "active" : ""}">${icon("bot")} Machines</button><button role="tab" data-shop="upgrades" aria-selected="${shopTab === "upgrades"}" class="${shopTab === "upgrades" ? "active" : ""}">${icon("book")} Recettes <span class="tab-dot" id="upgrade-dot"></span></button></div>
 ${shopTab === "machines"
            ? `<div class="shop-toolbar"><span>Un peu d’aide pour voir grand.</span><div class="quantity" role="group" aria-label="Quantité à acheter">${[1, 10, "max"].map((q) => `<button data-quantity="${q}" aria-pressed="${quantity === q}" class="${quantity === q ? "active" : ""}">${q === "max" ? "Max" : "×" + q}</button>`).join("")}</div></div>
 <div class="chapter-tabs" role="group" aria-label="Chapitres de l’atelier">${CHAPTERS.map((name, i) => `<button data-family="${i}" aria-pressed="${family === i}" title="${name}" class="${family === i ? "active" : ""}">${i + 1}</button>`).join("")}</div><p class="chapter-description"><strong>${CHAPTERS[family]}</strong> · synergie : +${fmt(synergy(state, family) * 100)} %.<br>10 de chaque machine : +5 % de production globale, jusqu’à +25 %.</p>
 <div class="machine-list">${BUILDINGS.map((b, i) => (Math.floor(i / 6) === family ? `<article class="machine" id="machine-${i}"><div class="machine-icon artwork">${workshopArt(i)}<i class="machine-ready" id="machine-ready-${i}" hidden aria-hidden="true"></i></div><div class="machine-body"><div class="machine-title"><h3>${b.name}</h3><span class="owned" id="owned-${i}">0</span></div><p>${b.desc}</p><div class="machine-meta"><span>${icon("bolt")} <b id="machine-rate-${i}">0</b> / s</span><span class="milestone" id="milestone-${i}"></span></div></div><button class="buy-button" data-buy="${i}" id="buy-${i}" disabled><span>${icon("sugar")} <b id="price-${i}">${fmt(b.cost)}</b></span><small id="buy-label-${i}">Recruter</small></button></article>` : "")).join("")}</div><div class="shop-tip">${icon("book")}<p>Les paliers débloquent des <strong>recettes à acheter</strong>. Les effets varient selon l’atelier ; certaines découvertes redonnent un rôle aux premiers marmitons.</p></div>`
            : `${state.research.catalogue ? `<div class="bulk-recipes"><button class="primary-button full" id="buy-all-recipes" data-action="buy-all-recipes">${icon("book")} Acheter tout</button><p>Recettes débloquées et abordables, des moins chères aux plus coûteuses.</p><p id="bulk-recipe-feedback" role="status"></p></div>` : state.prestiges >= 1 ? `<p class="panel-description">Le Catalogue des recettes, dans Cosmos, débloque le bouton « Acheter tout ».</p>` : ""}<p class="panel-description">Les découvertes apparaissent quand vous vous en approchez. Une recette de palier s’achète avec des douceurs et agit sur son atelier jusqu’à la prochaine renaissance.</p>
 ${ideas.length ? '<h3 class="subheading">Les nouvelles idées</h3>' : ""}<div class="upgrade-list">${ideas.map((u) => `<article class="upgrade-card" id="upgrade-${u.id}"><span class="machine-icon violet">${icon(u.icon)}</span><div><h3>${u.name}</h3><p>${u.desc}</p><small class="unlock-hint" id="unlock-${u.id}"></small></div><button class="buy-button" data-upgrade="${u.id}" id="upgrade-buy-${u.id}"><span>${icon("sugar")}${fmt(u.cost)}</span><small>Améliorer</small></button></article>`).join("")}</div>
 ${recipes.length ? '<h3 class="subheading">Le savoir-faire des ateliers</h3>' : ""}<div class="upgrade-list">${recipes.map((m) => `<article class="upgrade-card ${m.revival ? "revival-card" : ""}"><span class="machine-icon artwork">${workshopArt(m.building)}</span><div><h3>${m.name}</h3><p>${BUILDINGS[m.building].name} · production × ${fmt(m.multiplier)}</p><small class="unlock-hint">${m.at} exemplaires${m.unlock ? " · " + fmt(m.unlock) + " produites" : ""}${m.revival ? " · bonus limité à " + fmt(m.cap) + "/s avant bonus globaux" : ""}</small></div><button class="buy-button" data-milestone="${m.id}" id="milestone-buy-${m.id}"><span>${icon("sugar")}${fmt(m.price)}</span><small>Acheter</small></button></article>`).join("")}</div>
 ${!ideas.length && !recipes.length ? `<div class="empty-discovery">${icon("spark")}<h3>Une idée est en train de germer…</h3><p>Développez vos ateliers pour découvrir les prochaines recettes.</p></div>` : ""}
 <details class="acquired-recipes"><summary>Recettes acquises dans cette vie · ${state.upgrades.length + state.milestones.length}</summary><ul>${state.upgrades.map((id) => `<li>${UPGRADES.find((u) => u.id === id)?.name ?? ""}</li>`).join("")}${state.milestones
                .map((id) => {
                const m = MILESTONES.find((m) => m.id === id);
                return `<li>${BUILDINGS[m.building].name} · ${m.name} × ${fmt(state.legacyMilestones.includes(id) ? 1.5 : m.multiplier)}</li>`;
            })
                .join("")}</ul></details>`}`;
}
function voyageRewardCard() {
    const id = state.voyages.reward;
    if (id === null)
        return "";
    return `<section class="voyage-reward"><span class="section-kicker">${icon("spark")} VOTRE ESCALE A PORTÉ SES FRUITS</span><h3>${DESTINATIONS[id].name}</h3><p>${DESTINATIONS[id].benefit}</p>${id === 1 ? `<label for="voyage-building">Choisissez l’atelier bénéficiaire</label><select id="voyage-building">${BUILDINGS.map((b, i) => state.prestiges >= buildingGate(i) ? `<option value="${i}">${b.name} · ${state.buildings[i]} unités</option>` : "").join("")}</select><small>Le bon remplace tout bon restant. Les lots ×10 et Max n’appliquent la réduction qu’aux cinq unités concernées.</small>` : `<small>La durée commence à l’activation. Un nouveau bonus de même type renouvelle sa durée, sans la cumuler.</small>`}<button class="primary-button full" data-action="voyage-claim" ${readOnly ? "disabled" : ""}>${id === 1 ? "Récupérer le bon" : "Activer l’avantage"} ${icon("arrow")}</button><small>La poussière a déjà été ajoutée à votre réserve.</small></section>`;
}
function renderVoyages() {
    $("#panel").innerHTML = `<div class="panel-heading"><div><span class="eyebrow">CINQ ROUTES, CINQ FAÇONS DE GRANDIR</span><h2>Les grands voyages<span class="title-dot">.</span></h2></div><span class="badge">${icon("rocket")}</span></div><p class="panel-description">Un seul équipage, des escales à choisir selon vos projets.<br>Les avantages attendent votre retour ; activez-les quand vous êtes prêt.</p><div id="expedition-status" class="expedition-status"></div>${voyageRewardCard()}<div class="destination-list">${DESTINATIONS.map((d, i) => `<article class="destination ${state.prestiges < d.gate ? "destination-locked" : ""}"><div class="destination-art ${d.color}">${icon(i === 2 ? "nebula" : d.icon)}<i></i><i></i><i></i><span>0${i + 1}</span></div><div class="destination-body"><h3>${d.name}</h3><p>${d.desc}</p><div class="destination-meta"><span>${icon("clock")} ${timeFmt(voyageDuration(state, i))}</span><span>${icon("star")} +${d.dust} poussière${d.dust > 1 ? "s" : ""}</span></div><p class="voyage-benefit">${d.benefit}</p>${state.prestiges < d.gate ? `<p class="unlock-hint">${icon("lock")} Après ${d.gate} renaissances · encore ${d.gate - state.prestiges}</p>` : ""}<button class="wide-buy" data-launch="${i}" id="launch-${i}"><span>${state.prestiges < d.gate ? "À découvrir" : "Explorer"} ${icon("arrow")}</span><b>${icon("sugar")}<span id="voyage-price-${i}">${fmt(voyageCost(state, i))}</span></b></button><small class="voyage-fare" id="voyage-fare-${i}"></small></div></article>`).join("")}</div><details class="voyage-pricing"><summary>Comment sont calculés les frais de départ ?</summary><p>Chaque route coûte au minimum son tarif initial, ou l’équivalent de ${DESTINATIONS.map(d => d.fuel).join(" / ")} secondes de production normale si ce montant est supérieur. Les bonus temporaires et votre stock ne modifient pas ce calcul.</p><p>Chaque départ sur une route ajoute 2 % à ses frais, jusqu’à +50 %. Cette hausse est remise à zéro à chaque renaissance. Les durées bénéficient de la Cartographie cosmique.</p></details><div class="shop-tip">${icon("star")}<p>Chaque poussière <strong>gagnée</strong> ajoute définitivement <strong>+2 %</strong> aux récoltes et à la production. Les avantages de voyage et les bons sont temporaires ; ils disparaissent à la renaissance.</p></div>`;
}
let voyagePerksSignature = "";
function paintVoyagePerks(now) {
    const v = state.voyages, parts = [];
    if (v.tapUntil > now)
        parts.push(`Récoltes +50 % · ${timeFmt((v.tapUntil - now) / 1000)}`);
    if (v.cometUntil > now)
        parts.push(`Comètes +25 % · ${timeFmt((v.cometUntil - now) / 1000)}`);
    if (v.coupon)
        parts.push(`${BUILDINGS[v.coupon.building].name} · −20 % sur ${v.coupon.remaining} unité${v.coupon.remaining > 1 ? "s" : ""}`);
    const html = parts.map(text => `<span>${text}</span>`).join("") + (v.reward !== null ? `<button data-action="voyage-open">Un avantage de voyage vous attend ${icon("arrow")}</button>` : "");
    const box = $("#voyage-perks");
    if (box && (html !== voyagePerksSignature || (!box.innerHTML && html))) {
        box.innerHTML = html;
        box.hidden = !html;
        voyagePerksSignature = html;
    }
    document.querySelectorAll('.nav-item[data-view="voyages"]').forEach(n => {
        n.classList.toggle("reward-ready", v.reward !== null);
        n.title = v.reward !== null ? "Un avantage de voyage est à récupérer" : "Voyages";
    });
}
function automationCard() {
    const owned = state.automation.owned;
    return `<section class="automation-card research-card"><span class="machine-icon mint">${icon("bot")}</span><div><h3>${AUTOMATION.name}<small>Recherche permanente · achat unique</small></h3><p>Achète les recettes générales et celles des ateliers avec vos douceurs, des moins chères aux plus coûteuses. Jusqu’à 3 achats par seconde. Les recherches à poussière restent manuelles.</p>${!owned ? `<small class="unlock-hint">À partir de ${AUTOMATION.gate} renaissances · conservé à chaque renaissance</small>` : ""}</div>${owned ? `<button class="automation-toggle secondary-button" ${readOnly ? "disabled" : ""} data-action="toggle-automation" aria-pressed="${state.automation.enabled}">${state.automation.enabled ? "Actif" : "En pause"}</button>` : `<button class="buy-button" id="buy-automation" data-action="buy-automation"><span>${icon("star")} ${fmt(AUTOMATION.cost)}</span><small>Débloquer</small></button>`}</section>`;
}
function stardustShop() {
    return `<section aria-labelledby="stardust-shop-title">
    <h3 class="subheading" id="stardust-shop-title">La boutique stellaire</h3>
    <div class="research-list">
      ${MUSIC_TRACKS.filter(track => track.cost !== 0).map(track => {
        const owned = musicAvailable(state, track.id);
        return `<article class="research-card">
          <span class="machine-icon pink">${icon("volume")}</span>
          <div><h3>${track.name}<small>Musique · achat permanent</small></h3><p>${track.description} À choisir dans les options.</p></div>
          <button class="buy-button" id="music-buy-${track.id}" data-music-buy="${track.id}" aria-label="${owned ? `${track.name} · acquis` : `Débloquer ${track.name} pour ${track.cost} poussières`}" ${owned ? "disabled" : ""}>
            <span>${owned ? "Acquis" : `${icon("star")} ${track.cost}`}</span>
            <small>${owned ? "Permanent" : "Débloquer"}</small>
          </button>
        </article>`;
    }).join("")}
      <article class="research-card">
        <span class="machine-icon yellow">${icon("clock")}</span>
        <div><h3>Récolte d’une semaine<small>Gain instantané · achat renouvelable</small></h3>
        <p>Sept jours de production passive au rythme normal de votre atelier, hors bonus temporaires.</p>
        <small class="unlock-hint" id="weekly-harvest-amount"></small></div>
        <button class="buy-button" id="buy-weekly-harvest" data-action="buy-weekly-harvest" aria-label="Acheter la récolte d’une semaine pour ${WEEKLY_HARVEST_COST} poussières" aria-describedby="weekly-harvest-amount">
          <span>${icon("star")} ${WEEKLY_HARVEST_COST}</span><small>Récolter</small>
        </button>
      </article>
    </div>
  </section>`;
}
function renderCosmos() {
    $("#panel").innerHTML =
        `<div class="panel-heading"><div><span class="eyebrow">PLUS LOIN, PLUS LONGTEMPS</span><h2>Votre constellation<span class="title-dot">.</span></h2></div><span class="badge peach">${icon("star")} <span id="cosmos-dust">${fmt(state.dust)}</span></span></div><div class="cosmos-summary"><span>Bonus permanent de poussière</span><strong>+${fmt(state.totalDust * 2)} %</strong><p>Chaque étoile compte. Même celles déjà dépensées.</p></div><h3 class="subheading">Les recherches permanentes</h3><div class="research-list">${RESEARCH.filter((r) => state.prestiges >= Math.max(0, r.gate - 1)).map((r) => `<article class="research-card"><span class="machine-icon ${r.id === "radiance" ? "yellow" : r.id === "touch" ? "pink" : "mint"}">${icon(r.icon)}</span><div><h3>${r.name}<small>${r.costs.length === 1 ? state.research[r.id] ? "Acquis · permanent" : "Achat unique · permanent" : `Niv. ${state.research[r.id]} / ${r.costs.length}`}</small></h3><p>${r.desc}</p>${state.prestiges < r.gate ? `<small class="unlock-hint">À partir de ${r.gate} renaissances</small>` : ""}</div><button data-research="${r.id}" class="buy-button" id="research-${r.id}"><span>${icon("star")} ${state.research[r.id] >= r.costs.length ? r.costs.length === 1 ? "Acquis" : "MAX" : researchCost(state, r.id)}</span><small>${r.costs.length === 1 ? state.research[r.id] ? "Permanent" : "Débloquer" : "Rechercher"}</small></button></article>`).join("")}</div>${automationCard()}${stardustShop()}<section class="prestige-card"><p>Prochaine étape : ${BUILDINGS.find((_, i) => buildingGate(i) > state.prestiges)?.name ?? "Maîtrise de toutes les machines"}. Seuil : ${fmt(prestigeTarget(state))} douceurs dans cette vie.</p><span class="prestige-visual">${icon("orbit")}</span><h3>Une planète. Un nouveau départ.</h3><p>Recommencez avec une pluie de poussière d’étoile. Vos recherches, succès et bonus permanents vous accompagnent.</p><button class="primary-button" data-action="prestige" id="prestige">${icon("spark")} Renaître <span id="prestige-gain"></span></button><small id="prestige-hint"></small></section><div class="subheading achievement-heading"><h3>Vos petits exploits</h3><span id="achievement-count">0 / ${ACHIEVEMENTS.length}</span></div><p class="achievement-hint">Chaque succès débloqué ajoute +2 % de production.</p><div class="achievement-grid">${ACHIEVEMENTS.map((a) => `<div class="achievement ${state.achievements.includes(a.id) ? "earned" : ""}" id="achievement-${a.id}" title="${a.desc}">${icon(a.icon)}<strong>${a.name}</strong><span>${a.desc}</span></div>`).join("")}</div><button class="text-button" data-action="stats">${icon("chart")} Voir les statistiques</button>`;
}
let pendingPlanetForm = -1;
let planetRetryAt = 0;
function syncPlanetArt(level) {
    const form = planetForm(level);
    const current = $("#planet .planet-art");
    if (!current || Number(current.dataset.form) === form || pendingPlanetForm === form || Date.now() < planetRetryAt)
        return;
    pendingPlanetForm = form;
    const template = document.createElement("template");
    template.innerHTML = planetArt(level);
    const markup = template.content.firstElementChild;
    const image = new Image();
    for (const attr of Array.from(markup.attributes))
        if (attr.name !== "src")
            image.setAttribute(attr.name, attr.value);
    image.src = markup.getAttribute("src");
    // Decode before replacing: retain the previous planet during load or network failure.
    void image.decode().then(() => {
        if (planetForm(tier(state) + 1) !== form)
            return;
        $("#planet .planet-art")?.replaceWith(image);
        toast("Votre planète évolue : " + PLANET_FORMS[form].name, "success");
    }).catch(() => { planetRetryAt = Date.now() + 30000; }).finally(() => {
        if (pendingPlanetForm === form)
            pendingPlanetForm = -1;
    });
}
function paint(now) {
    if (!initialized)
        return;
    if (!readOnly && refreshMissions(state))
        queueSave();
    paintVoyagePerks(now);
    $("#sugar").textContent = fmt(state.sugar);
    $("#rate").textContent = fmt(production(state, now));
    $("#dust").textContent = fmt(state.dust);
    $("#sugar").title = state.sugar.toExponential(4);
    $("#rate").title =
        production(state, now).toExponential(4) + " douceurs par seconde";
    const t = tier(state), next = TIERS[t + 1];
    syncPlanetArt(t + 1);
    $("#planet-name").textContent = TIERS[t].name;
    $("#planet-number").textContent = String(t + 1).padStart(2, "0");
    $("#stage-label").textContent = "Niveau " + (t + 1);
    document.documentElement.style.setProperty("--planet-color", TIERS[t].color);
    $("#evolution-count").textContent = next
        ? `${fmt(state.total)} / ${fmt(next.at)}`
        : "L’univers vous appartient";
    $("#evolution-bar").style.width = next
        ? `${Math.max(0, Math.min(100, ((state.total - TIERS[t].at) / (next.at - TIERS[t].at)) * 100))}%`
        : "100%";
    $("#evolution-name").innerHTML =
        (next?.name ?? "Évolution maximale") + " " + icon("arrow");
    $("#tap-value").textContent =
        "+" + fmt(tapValue(state, combo, now)) + " par récolte";
    const comboPercent = Math.min(100, (combo / comboLimit(state)) * 100) * (now - lastTap < 1200 ? 1 : 0);
    $("#combo-bar").style.width = comboPercent + "%";
    $("#combo-value").textContent = "× " + fmt(comboMultiplier(state, combo));
    $("#combo-label").textContent =
        (combo >= comboLimit(state)
            ? "Vous êtes en orbite !"
            : combo > 0 ? "Encore un petit pop…" : "Trouvez votre rythme") +
            ` · max. ×${comboMaximum(state)}`;
    const boosted = now < state.boostUntil;
    $("#boost-button").classList.toggle("boosting", boosted);
    $("#boost-button").disabled =
        readOnly || state.total < 500 || now < state.boostReady;
    $("#boost-desc").textContent =
        state.total < 500
            ? "Disponible à 500 douceurs produites"
            : boosted
                ? "Production triplée · " + timeFmt((state.boostUntil - now) / 1000)
                : now < state.boostReady
                    ? "Recharge · " + timeFmt((state.boostReady - now) / 1000)
                    : `${boostDuration(state)} secondes de production triplée`;
    $("#boost-tag").textContent = boosted ? "ACTIF" : "× 3";
    const mission = MISSIONS[state.mission];
    $("#mission-title").textContent =
        mission?.title ?? "Tous les défis accomplis !";
    $("#mission-desc").textContent =
        mission?.desc ?? "Le cosmos n’a plus de secrets pour vous.";
    const ready = missionReady(state);
    $("#mission-kicker").textContent = ready ? "DÉFI VALIDÉ · À RÉCUPÉRER" : "LE PETIT DÉFI";
    $("#mission-note").hidden = !ready;
    const progress = mission ? ready ? mission.target : Math.min(mission.target, mission.read(state)) : 1;
    $("#mission-bar").style.width =
        (mission ? (progress / mission.target) * 100 : 100) + "%";
    $("#mission-count").textContent = mission
        ? `${fmt(progress, 0)} / ${fmt(mission.target, 0)}`
        : "Bravo !";
    const claim = $("#mission-claim");
    claim.disabled = readOnly || !mission || !ready;
    claim.innerHTML = mission
        ? `<span>+${fmt(mission.reward)}</span><small>${ready ? "Récupérer" : "Récompense"}</small>`
        : icon("trophy");
    if (view === "planet" || view === "atelier") {
        if (shopTab === "upgrades" && shopSignature() !== renderedShopSignature)
            renderShop();
        $("#total-machines").textContent = fmt(state.buildings.reduce((a, b) => a + b, 0));
        $("#upgrade-dot").classList.toggle("available", visibleRecipes().some((m) => milestoneReady(state, m) && state.sugar >= m.price) ||
            UPGRADES.some((u) => !state.upgrades.includes(u.id) &&
                state.prestiges >= upgradeGate(u.id) &&
                state.total >= u.unlock &&
                state.sugar >= u.cost));
        if (shopTab === "machines")
            BUILDINGS.forEach((b, i) => {
                if (!$("#machine-" + i))
                    return;
                const count = state.buildings[i] ?? 0, q = quote(state, i, quantity), gate = buildingGate(i), locked = state.prestiges < gate;
                $("#owned-" + i).textContent = String(count);
                $("#machine-rate-" + i).textContent = fmt(buildingOutput(state, i) * globalMultiplier(state));
                $("#price-" + i).textContent = fmt(q.count ? q.price : cost(state, i));
                $("#buy-label-" + i).textContent = locked
                    ? "Verrouillé"
                    : q.count > 1
                        ? `Acheter × ${q.count}`
                        : count === 0
                            ? "Recruter"
                            : "Acheter";
                const btn = $("#buy-" + i);
                btn.disabled = readOnly || q.count === 0;
                btn.setAttribute("aria-label", `Acheter ${q.count || 1} ${b.name} pour ${fmt(q.count ? q.price : cost(state, i))} douceurs`);
                $("#milestone-" + i).textContent = locked
                    ? `${gate} renaissances requises`
                    : "";
                $("#machine-ready-" + i).hidden =
                    locked ||
                        !MILESTONES.some((m) => m.building === i &&
                            milestoneReady(state, m) &&
                            state.sugar >= m.price);
                $("#machine-" + i).classList.toggle("affordable", q.count > 0);
            });
        else {
            const allRecipes = $("#buy-all-recipes");
            if (allRecipes)
                allRecipes.disabled = readOnly || !availableRecipes(state);
            UPGRADES.forEach((u) => {
                if (!$("#upgrade-buy-" + u.id))
                    return;
                const owned = state.upgrades.includes(u.id), locked = state.total < u.unlock || state.prestiges < upgradeGate(u.id);
                $("#upgrade-buy-" + u.id).disabled =
                    readOnly || owned || locked || state.sugar < u.cost;
                $("#unlock-" + u.id).textContent = owned
                    ? "Acquise"
                    : state.prestiges < upgradeGate(u.id)
                        ? `${upgradeGate(u.id)} renaissances requises`
                        : locked
                            ? `Débloquée à ${fmt(u.unlock)} douceurs produites`
                            : "";
                $("#upgrade-" + u.id).classList.toggle("locked", locked);
            });
            visibleRecipes().forEach((m) => {
                const button = $("#milestone-buy-" + m.id);
                if (button)
                    button.disabled =
                        readOnly || !milestoneReady(state, m) || state.sugar < m.price;
            });
        }
    }
    if (view === "voyages") {
        const e = state.expedition;
        const status = $("#expedition-status");
        const key = e ? `${e.id}:${e.ends}` : state.voyages.reward !== null ? "reward" : "idle";
        if (status.dataset.route !== key) {
            status.dataset.route = key;
            status.innerHTML = e
                ? `${icon("rocket")}<div><strong>En route vers ${DESTINATIONS[e.id].name}</strong><span id="voyage-countdown"></span><div class="progress"><i id="voyage-progress"></i></div><button class="text-button" data-action="voyage-recall" ${readOnly ? "disabled" : ""}>Rappeler l’équipage</button></div>`
                : `${icon("check")}<div><strong>${state.voyages.reward !== null ? "Votre avantage vous attend" : "Votre équipage est prêt"}</strong><span>${state.voyages.reward !== null ? "Récupérez-le avant le prochain départ." : "Choisissez une destination."}</span></div>`;
        }
        if (e) {
            $("#voyage-countdown").textContent = `Retour dans ${timeFmt((e.ends - now) / 1000)}`;
            $("#voyage-progress").style.width = `${Math.max(0, 100 - (e.ends - now) / 10 / e.duration)}%`;
        }
        DESTINATIONS.forEach((d, i) => {
            $("#launch-" + i).disabled =
                readOnly || Boolean(e) || state.voyages.reward !== null || state.prestiges < d.gate || state.sugar < voyageCost(state, i);
            $("#voyage-price-" + i).textContent = fmt(voyageCost(state, i));
            $("#voyage-fare-" + i).textContent = `Frais de cette route : +${Math.min(25, state.voyages.departures[i] ?? 0) * 2} % · remis à zéro à la renaissance`;
        });
    }
    if (view === "cosmos") {
        $("#cosmos-dust").textContent = fmt(state.dust);
        for (const track of MUSIC_TRACKS) {
            if (!track.cost)
                continue;
            $("#music-buy-" + track.id).disabled =
                readOnly || musicAvailable(state, track.id) || state.dust < track.cost;
        }
        const harvest = weeklyHarvest(state);
        $("#weekly-harvest-amount").textContent = harvest > 0
            ? `Gain immédiat : +${fmt(harvest)} douceurs`
            : "Aucun gain disponible pour le moment.";
        $("#buy-weekly-harvest").disabled = readOnly || !harvest || state.dust < WEEKLY_HARVEST_COST;
        RESEARCH.forEach((r) => {
            const button = $("#research-" + r.id);
            if (!button)
                return;
            button.disabled =
                readOnly || state.prestiges < r.gate ||
                    state.research[r.id] >= r.costs.length ||
                    state.dust < researchCost(state, r.id);
        });
        const autoButton = $("#buy-automation");
        if (autoButton)
            autoButton.disabled =
                readOnly ||
                    state.prestiges < AUTOMATION.gate ||
                    state.dust < AUTOMATION.cost;
        const gain = prestigeGain(state);
        $("#prestige").disabled =
            readOnly || gain < 5 || Boolean(state.expedition);
        $("#prestige-gain").textContent = "+" + gain + " ✦";
        $("#prestige-hint").textContent = state.expedition
            ? "Votre équipage doit d’abord rentrer."
            : gain < 5
                ? `${fmt(state.run)} / ${fmt(prestigeTarget(state))} dans cette vie`
                : `Renaissance ${state.prestiges + 1} · bonus permanent de cycle +50 %.`;
        $("#achievement-count").textContent =
            state.achievements.length + " / " + ACHIEVEMENTS.length;
        ACHIEVEMENTS.forEach((a) => $("#achievement-" + a.id).classList.toggle("earned", state.achievements.includes(a.id)));
    }
}
function particles(amount, critical) {
    if (document.documentElement.dataset.motion !== "true")
        return;
    const layer = $("#particles");
    if (layer.children.length > 26)
        return;
    const p = document.createElement("span");
    p.className = "pop-number" + (critical ? " critical" : "");
    p.textContent = "+" + fmt(amount) + (critical ? " ✦" : "");
    p.style.left = 44 + Math.random() * 12 + "%";
    p.style.top = 44 + Math.random() * 12 + "%";
    layer.append(p);
    p.addEventListener("animationend", () => p.remove(), { once: true });
    for (let i = 0; i < 4; i++) {
        const dot = document.createElement("i");
        dot.className = "pop-spark";
        const angle = Math.random() * Math.PI * 2;
        dot.style.setProperty("--x", Math.cos(angle) * (50 + Math.random() * 70) + "px");
        dot.style.setProperty("--y", Math.sin(angle) * (50 + Math.random() * 70) + "px");
        dot.style.setProperty("--c", ["#f3b9d3", "#a5dfc8", "#ffc969", "#aa93e9"][i]);
        layer.append(dot);
        dot.addEventListener("animationend", () => dot.remove(), { once: true });
    }
}
function audit() {
    for (const a of ACHIEVEMENTS) {
        if (!state.achievements.includes(a.id) && a.test(state)) {
            state.achievements.push(a.id);
            toast("Succès : " + a.name + " · +2 % de production", "success");
            audio.play("reward");
        }
    }
}
async function save() {
    if (readOnly || !initialized || storageFailed)
        return;
    try {
        state.savedAt = Date.now();
        await storage.save(state);
        $("#save-status").innerHTML = icon("lock") + " Chiffrée";
    }
    catch {
        storageFailed = true;
        $("#save-status").textContent = "Non enregistrée";
        toast("La sauvegarde est indisponible. Exportez votre partie depuis les réglages.");
    }
}
function queueSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void save(), 300);
}
function settle(now) {
    const dt = Math.max(0, (now - lastFrame) / 1000);
    lastFrame = now;
    if (readOnly || !initialized)
        return;
    if (dt > 10) {
        const old = state.savedAt;
        state.savedAt = now - dt * 1000;
        const result = offline(state, now);
        if (result.amount > 1)
            toast(`Pendant votre absence : +${fmt(result.amount)} douceurs`, "success");
        if (result.dust)
            toast(`Expédition terminée : +${result.dust} poussière`, "success");
        state.savedAt = Math.max(old, state.savedAt);
    }
    else {
        const active = Math.max(0, Math.min(dt, (state.boostUntil - (now - dt * 1000)) / 1000));
        earn(state, production(state) * (dt + active * 2));
        state.playSeconds += dt;
    }
    const dust = finishExpedition(state, now);
    if (dust) {
        toast(`L’équipage est rentré ! +${dust} poussière${dust > 1 ? "s" : ""}${state.voyages.reward !== null ? " · avantage à récupérer dans Voyages" : ""}`, "success");
        audio.play("reward");
        queueSave();
        if (view === "voyages")
            renderVoyages();
    }
}
function frame() {
    const now = Date.now();
    settle(now);
    if (now - lastTap > 1200)
        combo = 0;
    if (now > nextComet && cometEnds === 0) {
        cometEnds = now + cometDuration(state) * 1000;
        $("#comet").hidden = false;
        audio.play("comet");
    }
    if (cometEnds && now > cometEnds) {
        cometEnds = 0;
        nextComet = now + 60000;
        $("#comet").hidden = true;
    }
    if (now - lastPaint > 125) {
        paint(now);
        lastPaint = now;
    }
    if (now - lastAudit > 1000) {
        if (!readOnly) {
            const purchases = automateUpgrades(state);
            if (purchases.length) {
                if (view === "planet" || view === "atelier")
                    renderShop();
                queueSave();
            }
        }
        audit();
        lastAudit = now;
    }
    if (now - lastSave > 5000) {
        void save();
        lastSave = now;
    }
    if (!document.hidden)
        raf = requestAnimationFrame(frame);
}
function help() {
    dialog("Bienvenue dans l’atelier", `<div class="help-intro">${icon("planet")}<p>Une petite planète, des douceurs…<br>et tout un univers à inventer.</p></div><ol class="help-steps"><li><strong>Faites un petit pop.</strong><p>Touchez votre planète. Enchaînez les récoltes à moins de 1,2 seconde d’intervalle pour monter votre combo jusqu’à ×${comboMaximum(state)}. La recherche permanente Cadence stellaire porte ce plafond successivement à ×4, ×8 puis ×16. La montée conserve le même rythme : un palier de multiplicateur pour 25 clics enchaînés.</p></li><li><strong>Laissez travailler les marmitons.</strong><p>Achetez des machines. Les paliers révèlent des recettes payantes : ×1,5, ×3 ou de grandes secondes jeunesses plus tardives. L’intendant des recettes pourra les acheter automatiquement plus tard, une fois sa recherche permanente acquise.</p></li><li><strong>Gardez un œil sur le ciel.</strong><p>Attrapez les comètes et activez la Supernova pour accélérer la production.</p></li><li><strong>Voyagez, puis recommencez.</strong><p>Les expéditions et renaissances offrent de la poussière d’étoile. Chaque poussière gagnée donne +2 % à vie. Investissez-la dans les recherches du Cosmos.</p></li></ol><p class="modal-note">Votre atelier continue hors ligne à 75 % de sa production, pendant 8 h au maximum (jusqu’à 32 h avec les recherches). Sur ordinateur : Entrée ou Espace lorsque la planète est sélectionnée.</p><button class="primary-button full" data-action="close">C’est parti ${icon("arrow")}</button>`);
}
function settings() {
    const tracks = MUSIC_TRACKS.filter(track => musicAvailable(state, track.id));
    const moreTracks = tracks.length < MUSIC_TRACKS.length;
    const musicPicker = `<div class="music-picker"><label for="music-track">Morceau</label>
    <select id="music-track" ${moreTracks ? 'aria-describedby="music-unlock-hint"' : ""} ${readOnly ? "disabled" : ""}>${tracks.map(track => `<option value="${track.id}" ${state.settings.musicTrack === track.id ? "selected" : ""}>${track.name}</option>`).join("")}</select>
    ${moreTracks ? '<span id="music-unlock-hint">Autres morceaux à débloquer dans la boutique stellaire du Cosmos.</span>' : ""}
  </div>`;
    dialog("Votre petit univers", `${state.settings.muted ? `<p class="modal-note">Le son général est coupé. <button class="text-button" data-action="sound">Réactiver musique et bruitages</button></p>` : ""}<div class="setting-row"><div><strong>Les petits bruitages</strong><p>Des notes douces, au format OGG.</p></div><button class="toggle ${state.settings.sound ? "on" : ""}" data-action="settings-sound" role="switch" aria-checked="${state.settings.sound}" aria-label="Bruitages"><i></i></button></div><label class="volume-control">Bruitages <input id="volume" type="range" min="0" max="100" value="${state.settings.volume * 100}" aria-label="Volume des bruitages"></label><div class="setting-row"><div><strong>La musique des étoiles</strong><p>Les morceaux se jouent en boucle.</p></div><button class="toggle ${state.settings.music ? "on" : ""}" data-action="music" role="switch" aria-checked="${state.settings.music}" aria-label="Musique"><i></i></button></div>${musicPicker}<label class="volume-control" for="music-volume">Musique <input id="music-volume" type="range" min="0" max="100" step="1" value="${Math.round(state.settings.musicVolume * 100)}" aria-label="Volume de la musique" aria-valuetext="${Math.round(state.settings.musicVolume * 100)} %"><output id="music-volume-value" for="music-volume">${Math.round(state.settings.musicVolume * 100)} %</output></label><div class="setting-row"><div><strong>Animations</strong><p>Respecte aussi les réglages de votre appareil.</p></div><button class="toggle ${state.settings.motion ? "on" : ""}" data-action="motion" role="switch" aria-checked="${state.settings.motion}" aria-label="Animations"><i></i></button></div>
<details class="number-help"><summary>Lire les très grandes quantités</summary><p>k = mille ; M = million ; Md = milliard. Les grandes unités nommées vont jusqu’à 10⁸¹. Au-delà, la notation devient scientifique : 2,5×10⁸⁴ représente 2,5 multiplié par 10 puissance 84, jusqu’à 10³⁰⁰.</p></details><section class="theme-section"><h3>Les couleurs de votre univers</h3><div class="theme-picker" role="group" aria-label="Thème de couleurs">${["lavande", "menthe", "aurore", "minuit"].map((t) => `<button data-theme="${t}" aria-pressed="${state.settings.theme === t}" class="theme-option ${t}"><i></i><span>${{ lavande: "Lavande", menthe: "Menthe", aurore: "Aurore", minuit: "Minuit" }[t]}</span>${state.settings.theme === t ? icon("check") : ""}</button>`).join("")}</div></section><section class="save-section"><h3>${icon("lock")} Sauvegarde chiffrée</h3><p>Enregistrement automatique AES-256-GCM sur cet appareil. Pour transférer votre partie, exportez une copie protégée par un mot de passe.</p><label class="input-label" for="password">Mot de passe de l’export ou de l’import</label><input id="password" type="password" autocomplete="new-password" minlength="10" maxlength="256" placeholder="Au moins 10 caractères"><p class="field-help">Conservez ce mot de passe : il ne peut pas être récupéré.</p><div class="save-actions"><button class="secondary-button" data-action="export">${icon("download")} Exporter</button><button class="secondary-button" data-action="import">${icon("upload")} Importer</button></div><input type="file" id="import-file" accept=".cosmopop,application/json" hidden><p id="save-feedback" class="save-feedback" role="status"></p></section><button class="secondary-button full" data-action="update">Vérifier les mises à jour</button><div class="settings-links"><button class="text-button" data-action="help">${icon("info")} Comment jouer</button><button class="text-button" data-action="stats">${icon("chart")} Statistiques</button></div><p class="modal-note">Cosmo Pop · 1.10.2 · Sans publicité ni suivi. Vos données restent sur votre appareil.</p>`);
}
function stats() {
    dialog("Votre histoire en chiffres", `<div class="stats-grid">${[
        ["Douceurs produites", fmt(state.total)],
        ["Dans cette vie", fmt(state.run)],
        ["Récoltes manuelles", fmt(state.clicks)],
        ["Machines en activité", fmt(state.buildings.reduce((a, b) => a + b, 0))],
        ["Expéditions terminées", String(state.expeditions)],
        ["Poussières gagnées", fmt(state.totalDust)],
        ["Renaissances", String(state.prestiges)],
        ["Temps de jeu actif", timeFmt(state.playSeconds)],
        ["Évolution de la planète", `${tier(state) + 1} / ${TIERS.length}`],
    ]
        .map(([a, b]) => `<div><span>${a}</span><strong>${b}</strong></div>`)
        .join("")}</div><button class="primary-button full" data-action="close">Retour aux étoiles</button>`);
}
async function action(target) {
    const act = target.dataset.action;
    if (act === "install") {
        if (installPrompt) {
            const prompt = installPrompt;
            installPrompt = null;
            await prompt.prompt();
            await prompt.userChoice;
        }
        else {
            dialog("Installer Cosmo Pop", `<div class="help-intro">${icon("download")}<p>Votre atelier, comme une application : plein écran et disponible hors ligne après une première ouverture connectée.</p></div><h3>Sur iPhone ou iPad</h3><p>Ouvrez ce jeu dans <strong>Safari</strong>, touchez <strong>Partager</strong>, puis <strong>Sur l’écran d’accueil</strong> et <strong>Ajouter</strong>.</p><h3>Sur Android</h3><p>Ouvrez ce jeu dans <strong>Chrome</strong>, puis utilisez son menu <strong>⋮ → Installer l’application</strong> ou <strong>Ajouter à l’écran d’accueil</strong>.</p><p class="modal-note">Si vous jouez depuis une autre application, ouvrez d’abord le lien dans votre navigateur. Pour transférer une partie entre Safari, une application installée ou un autre appareil, utilisez l’export chiffré.</p><button class="primary-button full" data-action="close">Compris</button>`);
        }
        return;
    }
    if (act === "close") {
        modal.close();
        return;
    }
    if (act === "update") {
        await checkUpdate(true);
        return;
    }
    if (act === "help") {
        help();
        return;
    }
    if (act === "settings") {
        settings();
        return;
    }
    if (act === "stats") {
        stats();
        return;
    }
    if (act === "dust-info") {
        dialog("Les étoiles vous font grandir", `<div class="help-intro">${icon("star")}<p>Chaque poussière gagnée donne <strong>+2 %</strong> de production et de récolte, définitivement.</p></div><p>Gagnez-en grâce aux expéditions, aux défis et aux renaissances. Dépensez-les dans les recherches ou la boutique stellaire du Cosmos. Leur bonus de +2 % est conservé.</p><button class="primary-button full" data-action="close">Bien compris</button>`);
        return;
    }
    if (act === "sound") {
        state.settings.muted = !state.settings.muted;
        syncSettings();
        if (modal.open)
            settings();
        queueSave();
        return;
    }
    if (act === "settings-sound") {
        state.settings.sound = !state.settings.sound;
        syncSettings();
        if (act === "settings-sound")
            settings();
        if (state.settings.sound) {
            await audio.unlock();
            audio.play("pop");
        }
        queueSave();
        return;
    }
    if (act === "music") {
        state.settings.music = !state.settings.music;
        syncSettings();
        settings();
        queueSave();
        return;
    }
    if (act === "motion") {
        state.settings.motion = !state.settings.motion;
        syncSettings();
        settings();
        queueSave();
        return;
    }
    if (act === "export") {
        const pass = $("#password").value;
        const feedback = $("#save-feedback");
        try {
            feedback.textContent = "Chiffrement en cours…";
            const raw = await exportEncrypted(state, pass), url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = `cosmo-pop-${new Date().toISOString().slice(0, 10)}.cosmopop`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            feedback.textContent = "Copie chiffrée exportée.";
        }
        catch (e) {
            feedback.textContent = e.message;
        }
        return;
    }
    if (act === "import") {
        if (readOnly)
            return;
        const pass = $("#password").value;
        if (pass.length < 10) {
            $("#save-feedback").textContent =
                "Saisissez le mot de passe de la copie (10 caractères minimum).";
            return;
        }
        $("#import-file").click();
        return;
    }
    if (target.dataset.theme) {
        state.settings.theme = target.dataset.theme;
        syncSettings();
        settings();
        queueSave();
        return;
    }
    if (target.dataset.family !== undefined) {
        family = Number(target.dataset.family);
        renderPanel();
        return;
    }
    if (act === "voyage-open") {
        setView("voyages");
        return;
    }
    if (target.dataset.view) {
        setView(target.dataset.view);
        return;
    }
    if (target.dataset.shop) {
        shopTab = target.dataset.shop;
        renderPanel();
        return;
    }
    if (target.dataset.quantity) {
        quantity =
            target.dataset.quantity === "max"
                ? "max"
                : target.dataset.quantity === "10"
                    ? 10
                    : 1;
        renderPanel();
        return;
    }
    if (readOnly)
        return;
    const now = Date.now();
    settle(now);
    if (target.dataset.musicBuy) {
        const track = buyMusic(state, target.dataset.musicBuy);
        if (track) {
            audio.play("reward");
            renderPanel();
            toast(`${track.name} débloqué · à choisir dans les options`, "success");
        }
    }
    if (act === "buy-weekly-harvest") {
        const amount = buyWeeklyHarvest(state);
        if (amount > 0) {
            audio.play("reward");
            toast(`Récolte d’une semaine · +${fmt(amount)} douceurs`, "success");
        }
    }
    if (act === "buy-all-recipes") {
        const before = state.sugar, purchased = buyAllRecipes(state);
        if (purchased.length) {
            audio.play("reward");
            renderPanel();
            const summary = `${purchased.length} recette${purchased.length > 1 ? "s" : ""} acquise${purchased.length > 1 ? "s" : ""} · ${fmt(before - state.sugar)} douceurs dépensées`;
            const feedback = $("#bulk-recipe-feedback");
            if (feedback)
                feedback.textContent = summary;
            toast(summary, "success");
        }
    }
    if (act === "voyage-recall" && state.expedition) {
        dialog("Rappeler l’équipage ?", `<p>L’expédition sera abandonnée sans poussière ni avantage. Les frais de départ restent dépensés. Vous pourrez immédiatement repartir ou renaître.</p><div class="save-actions"><button class="secondary-button" data-action="close">Poursuivre le voyage</button><button class="primary-button" data-action="voyage-recall-confirm">Rappeler sans récompense</button></div>`);
        return;
    }
    if (act === "voyage-recall-confirm") {
        const recalled = recallExpedition(state);
        modal.close();
        renderPanel();
        toast(recalled ? "L’équipage est revenu sans récompense." : "L’équipage est déjà rentré. Votre récompense est conservée.");
    }
    if (act === "voyage-claim") {
        const id = state.voyages.reward;
        const building = Number($("#voyage-building")?.value ?? 0);
        if (claimVoyageBonus(state, now, building)) {
            audio.play("reward");
            toast(id === 1 ? `Bon récupéré : ${BUILDINGS[building].name} · 5 unités à −20 %` : id === 0 ? "Élan lunaire : récoltes +50 % pendant 15 min" : "Chasse aux comètes : douceurs +25 % pendant 20 min", "success");
            renderPanel();
            queueSave();
        }
    }
    if (act === "tap") {
        if (now - lastTap < 45)
            return;
        combo = now - lastTap < 1200 ? Math.min(comboLimit(state), combo + 1) : 0;
        lastTap = now;
        const result = tap(state, combo, Math.random(), now);
        particles(result.amount, result.critical);
        audio.play("pop");
        const planet = $("#planet");
        planet.classList.remove("tapped");
        void planet.offsetWidth;
        planet.classList.add("tapped");
    }
    if (target.dataset.buy !== undefined) {
        const id = Number(target.dataset.buy), bought = buyBuilding(state, id, quantity);
        if (bought) {
            audio.play("buy");
        }
    }
    if (target.dataset.milestone &&
        buyMilestone(state, target.dataset.milestone)) {
        audio.play("reward");
        const recipe = MILESTONES.find((m) => m.id === target.dataset.milestone);
        toast(`${BUILDINGS[recipe.building].name} : ${recipe.name} achetée`, "success");
        renderPanel();
    }
    if (target.dataset.upgrade && buyUpgrade(state, target.dataset.upgrade)) {
        audio.play("reward");
        renderPanel();
        toast("Recette acquise : " +
            UPGRADES.find((u) => u.id === target.dataset.upgrade).name, "success");
    }
    if (target.dataset.launch !== undefined &&
        launch(state, Number(target.dataset.launch), now)) {
        audio.play("launch");
        toast("Bon voyage, petit équipage !", "success");
        renderPanel();
    }
    if (target.dataset.research &&
        buyResearch(state, target.dataset.research)) {
        audio.play("reward");
        renderPanel();
        const research = RESEARCH.find((r) => r.id === target.dataset.research);
        toast(research.costs.length === 1 ? `${research.name} débloqué` : `${research.name} · niveau ${state.research[research.id]} acquis`, "success");
    }
    if (act === "boost" && boost(state, now)) {
        audio.play("launch");
        toast(`Supernova ! Production × 3 pendant ${boostDuration(state)} secondes.`, "success");
    }
    if (act === "comet" && cometEnds > now) {
        const amount = cometReward(state, now);
        earn(state, amount);
        particles(amount, true);
        cometEnds = 0;
        nextComet = now + 65000;
        $("#comet").hidden = true;
        audio.play("reward");
        toast("Comète attrapée ! +" + fmt(amount) + " douceurs", "success");
    }
    if (act === "mission") {
        const mission = MISSIONS[state.mission];
        if (mission && claimMission(state)) {
            audio.play("reward");
            toast(`Défi accompli : ${mission.title} · +${fmt(mission.reward)} douceurs`, "success");
        }
    }
    if (act === "buy-automation" && buyAutomation(state)) {
        audio.play("reward");
        renderPanel();
        toast(`${AUTOMATION.name} débloqué pour toutes vos vies`, "success");
    }
    if (act === "toggle-automation" && state.automation.owned) {
        state.automation.enabled = !state.automation.enabled;
        renderPanel();
    }
    if (act === "prestige") {
        const gain = prestigeGain(state);
        if (gain < 5 || state.expedition)
            return;
        dialog("Un nouveau ciel vous attend", `<div class="help-intro">${icon("orbit")}<p>Cette renaissance vous offre <strong>${gain} poussières d’étoile</strong>, soit <strong>+${gain * 2} %</strong> de bonus de poussière, et un bonus permanent de cycle de <strong>+50 %</strong>. Les nouveaux ateliers s’ouvrent progressivement jusqu’au cycle 36.</p></div><p>Votre réserve de douceurs, vos machines et les améliorations de l’atelier repartent de zéro. Les recherches, les succès, les défis validés et toute votre poussière sont conservés. Une récompense de défi non récupérée reste disponible après la renaissance. Les avantages de voyage et les bons disparaissent ; les frais supplémentaires de départ reviennent à zéro.</p><div class="save-actions"><button class="secondary-button" data-action="close">Continuer cette vie</button><button class="primary-button" data-action="confirm-prestige">Renaître ${icon("spark")}</button></div>`);
        return;
    }
    if (act === "confirm-prestige" && prestige(state, now)) {
        combo = 0;
        modal.close();
        audio.play("reward");
        setView("planet");
        toast("Bienvenue dans votre nouvelle vie !", "success");
    }
    audit();
    paint(now);
    queueSave();
}
document.addEventListener("click", (e) => {
    const target = e.target.closest("button");
    if (!target || target.hasAttribute("disabled"))
        return;
    void audio.unlock();
    void action(target).catch(() => toast("Cette action n’a pas pu aboutir. Réessayez."));
});
modal.addEventListener("click", (e) => {
    if (e.target === modal) {
        const r = modal.getBoundingClientRect();
        if (e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom)
            modal.close();
    }
});
document.addEventListener("input", (e) => {
    const input = e.target;
    if (input.id === "music-volume") {
        state.settings.musicVolume = Number(input.value) / 100;
        input.setAttribute("aria-valuetext", `${input.value} %`);
        $("#music-volume-value").textContent = `${input.value} %`;
        syncSettings();
        void audio.unlock();
        queueSave();
    }
    if (input.id === "volume") {
        state.settings.volume = Number(input.value) / 100;
        syncSettings();
        queueSave();
    }
});
document.addEventListener("change", (e) => {
    if (e.target instanceof HTMLSelectElement && e.target.id === "music-track") {
        if (!readOnly && musicAvailable(state, e.target.value)) {
            state.settings.musicTrack = e.target.value;
            syncSettings();
            void audio.unlock();
            queueSave();
        }
        return;
    }
    const file = e.target;
    if (file.id !== "import-file" || !file.files?.[0] || readOnly)
        return;
    const f = file.files[0], pass = $("#password").value;
    file.value = "";
    if (f.size > 200000) {
        $("#save-feedback").textContent = "Ce fichier est trop volumineux.";
        return;
    }
    $("#save-feedback").textContent = "Déchiffrement et vérification…";
    void f
        .text()
        .then((raw) => importEncrypted(raw, pass))
        .then((imported) => {
        dialog("Restaurer cette partie ?", `<p>Cette copie contient <strong>${fmt(imported.total)} douceurs produites</strong> et <strong>${imported.totalDust} poussières gagnées</strong>. Elle remplacera la partie actuelle sur cet appareil.</p><div class="save-actions"><button class="secondary-button" id="cancel-import">Annuler</button><button class="primary-button" id="confirm-import">Restaurer</button></div>`);
        $("#cancel-import").onclick = () => modal.close();
        $("#confirm-import").onclick = () => {
            state = imported;
            storageFailed = false;
            const result = offline(state, Date.now());
            combo = 0;
            lastFrame = Date.now();
            syncSettings();
            renderPanel();
            modal.close();
            queueSave();
            toast(`Partie restaurée${result.amount > 1 ? " · +" + fmt(result.amount) + " hors ligne" : ""}.`, "success");
        };
    })
        .catch((e) => {
        if ($("#save-feedback"))
            $("#save-feedback").textContent = e.message;
    });
});
reduced.addEventListener("change", () => {
    if (initialized)
        syncSettings();
});
document.addEventListener("visibilitychange", () => {
    if (!initialized)
        return;
    audio.setActive(!readOnly && !document.hidden);
    if (document.hidden) {
        cancelAnimationFrame(raf);
        settle(Date.now());
        void save();
    }
    else {
        cancelAnimationFrame(raf);
        lastPaint = 0;
        raf = requestAnimationFrame(frame);
    }
});
window.addEventListener("pageshow", () => {
    audio.setActive(initialized && !readOnly && !document.hidden);
});
window.addEventListener("pagehide", () => {
    audio.setActive(false);
    void save();
});
async function init() {
    if (navigator.locks) {
        await new Promise((resolve) => {
            void navigator.locks.request("cosmo-pop:" + location.pathname.replace(/index\.html$/, ""), { ifAvailable: true }, async (lock) => {
                if (!lock) {
                    readOnly = true;
                    resolve();
                    return;
                }
                resolve();
                await new Promise(() => { });
            });
        });
    }
    let result = null, newPlayer = true;
    try {
        const loaded = await storage.load();
        if (loaded.state) {
            state = loaded.state;
            newPlayer = false;
            result = offline(state, Date.now());
            if (loaded.recovered)
                setTimeout(() => toast("Copie de secours restaurée.", "success"), 300);
        }
    }
    catch {
        storageFailed = true;
        setTimeout(() => toast("Stockage chiffré indisponible ou sauvegarde illisible. Utilisez l’export dans les réglages."), 500);
    }
    shell();
    initialized = true;
    lastFrame = Date.now();
    syncSettings();
    paint(Date.now());
    if (storageFailed)
        $("#save-status").textContent = "Export conseillé";
    if (readOnly) {
        $("#session-banner").hidden = false;
        $("#planet").disabled = true;
    }
    else if (!storageFailed)
        void save();
    if (result && (result.amount > 5 || result.dust > 0))
        dialog("Vos marmitons ont bien travaillé", `<div class="offline-reward">${icon("moon")}<span>De retour après ${timeFmt(result.seconds)}</span><strong>+${fmt(result.amount)}</strong><span>douceurs récoltées${result.dust ? " · +" + result.dust + " poussière" : ""}</span></div><p class="modal-note">Production hors ligne à 75 %, plafonnée à ${8 + state.research.time * 2} heures. Votre équipage voyage aussi pendant votre absence.</p><button class="primary-button full" data-action="close">C’est bon de rentrer ${icon("heart")}</button>`);
    if (newPlayer)
        setTimeout(() => toast("Bienvenue ! Touchez la planète, puis recrutez votre premier marmiton."), 900);
    raf = requestAnimationFrame(frame);
    if (installed)
        rememberInstallation();
    if ("serviceWorker" in navigator) {
        let hadController = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener("controllerchange", () => {
            if (hadController) {
                settle(Date.now());
                void save().finally(() => location.reload());
            }
            hadController = Boolean(navigator.serviceWorker.controller);
        });
        navigator.serviceWorker
            .register("./sw.js", { scope: "./", updateViaCache: "none" })
            .then((reg) => {
            const notify = () => {
                waitingUpdate = Boolean(reg.waiting);
                syncAppControl();
                if (waitingUpdate)
                    toast("Mise à jour disponible : touchez le bouton lumineux en haut.");
            };
            notify();
            reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", notify));
        })
            .catch(() => { });
        setInterval(() => {
            if (!document.hidden && navigator.onLine)
                void checkUpdate(false);
        }, 300000);
    }
}
void init().catch(() => {
    app.innerHTML =
        '<div class="loading"><h1>Une étoile a trébuché.</h1><p>Actualisez la page pour relancer l’atelier.</p><button class="primary-button" onclick="location.reload()">Réessayer</button></div>';
});
async function checkUpdate(manual) {
    if (!("serviceWorker" in navigator)) {
        if (manual)
            toast("La mise à jour nécessite un navigateur compatible.");
        return;
    }
    try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg)
            return;
        if (!reg.waiting) {
            await reg.update();
            const worker = reg.installing;
            if (worker)
                await new Promise((resolve) => {
                    const done = () => {
                        if (worker.state !== "installing") {
                            clearTimeout(timer);
                            worker.removeEventListener("statechange", done);
                            resolve();
                        }
                    };
                    const timer = setTimeout(() => {
                        worker.removeEventListener("statechange", done);
                        resolve();
                    }, 10000);
                    worker.addEventListener("statechange", done);
                    done();
                });
        }
        waitingUpdate = Boolean(reg.waiting);
        syncAppControl();
        if (manual && reg.waiting) {
            settle(Date.now());
            await save();
            reg.waiting.postMessage("ACTIVATE");
        }
        else if (manual) {
            toast(reg.installing
                ? "Téléchargement de la mise à jour en cours. Le bouton du haut s’allumera quand elle sera prête."
                : "Votre atelier est à jour.");
        }
    }
    catch {
        if (manual)
            toast("Vérification impossible. Vérifiez votre connexion.");
    }
}
// Rapid harvesting should not trigger double-tap zoom; native pinch remains available.
document.addEventListener("dblclick", (e) => {
    if (!e.target.closest('input, textarea, [contenteditable="true"]'))
        e.preventDefault();
}, { passive: false });
