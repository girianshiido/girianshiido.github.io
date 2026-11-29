"use strict";

const {
  machines, chapters, orders, parse, format, run, assess, fresh, restore, MAX_CHAIN, SANDBOX_LAPS, STORAGE_KEY
} = window.Fabrique;
const $ = id => document.getElementById(id);
const storage = {
  read() {
    try {
      return restore(JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch {
      return fresh();
    }
  },
  write() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      $("save-status").textContent = "Sauvegarde locale indisponible";
    }
  }
};
const state = storage.read();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let selected = -1;
let history = [];
let session = null;
let timer;

function currentOrder() {
  return state.mode === "campaign" ? orders[state.level] : null;
}

function draft() {
  const order = currentOrder();
  if (!order) return state.sandbox;
  return state.drafts[order.id] ||= { chain: [...(order.locked || [])], laps: 1, input: order.inputs?.[0] };
}

function cap() {
  return currentOrder()?.max || MAX_CHAIN;
}

function nextUnlocked() {
  const next = orders.findIndex(order => !state.records[order.id]);
  return next < 0 ? orders.length - 1 : next;
}

function lotDefinitions() {
  const order = currentOrder();
  if (!order) return [[draft().input, null]];
  if (order.inputs) return [[draft().input, draft().input]];
  return order.lots;
}

function results() {
  const order = currentOrder();
  const { chain, laps, input } = draft();
  if (order) return assess(order, chain, laps, input);
  const value = parse(input);
  return value ? { rows: [{ ...run(value, chain, laps), expected: null }], checkpoints: [] } : null;
}

function labelMachine(id) {
  return machines[id].name + " " + machines[id].symbol;
}

function status(message, type = "") {
  $("run-status").className = "run-status" + (type ? " " + type : "");
  $("run-status").textContent = message;
}

function idleStatus() {
  if (!currentOrder() && !parse(draft().input)) {
    status("Saisis un entier, une fraction ou un décimal valide.", "failure");
  } else if (!draft().chain.length) {
    status("Ajoute une machine pour démarrer.");
  } else {
    status("Lance la production ou observe chaque transformation pas à pas.");
  }
}

function refreshOverview() {
  const order = currentOrder();
  const count = Object.keys(state.records).length;
  $("campaign").setAttribute("aria-pressed", !!order);
  $("sandbox").setAttribute("aria-pressed", !order);
  $("order-kicker").textContent = order
    ? chapters[order.chapter] + " · Commande " + String(state.level + 1).padStart(2, "0")
    : "Atelier libre";
  $("order-title").textContent = order?.title || "Bac à sable";
  $("brief").textContent = order?.brief || "Choisis une entrée, assemble tes machines et fais tourner la ligne. Essaie aussi les nombres négatifs et les fractions.";
  $("map-count").textContent = count + "/" + orders.length;
  $("progress").setAttribute("aria-valuenow", count);
  $("progress").setAttribute("aria-valuemax", orders.length);
  $("progress").innerHTML = '<span style="width:' + (count / orders.length * 100) + '%"></span>';
}

function terminal(kind, value) {
  const name = kind === "source" ? "Entrée" : "Sortie";
  return '<div class="station ' + kind + '" data-station><span class="station-label">' + name +
    '</span><div class="terminal"><strong>' + value + '</strong></div></div>';
}

function renderBelt(keepScroll = true) {
  const order = currentOrder();
  const { chain, laps } = draft();
  const rail = $("rail");
  const scroll = $("rail-scroll");
  const offset = scroll.scrollLeft;
  const input = parse(lotDefinitions()[0][0]);
  const modules = chain.map((id, i) => {
    const machine = machines[id];
    return '<div class="station machine" data-color="' + machine.color + '" data-station>' +
      '<button type="button" class="module" data-select="' + i + '" aria-label="Poste ' + (i + 1) + ', ' + labelMachine(id) +
      '" aria-pressed="' + (selected === i) + '"' + (order?.locked ? " disabled" : "") + '>' +
      '<span class="station-label">Poste ' + (i + 1) + '</span><span class="machine-face"><strong>' + machine.symbol +
      '</strong><i class="rotor" aria-hidden="true"></i></span></button></div>';
  }).join("");
  rail.innerHTML = '<div class="belt" aria-hidden="true"></div>' + terminal("source", input ? format(input) : "—") +
    (modules || '<span class="hole">Installe une machine</span>') + terminal("exit", "—") +
    '<span id="crate" class="crate" aria-hidden="true" hidden></span>';
  scroll.scrollLeft = keepScroll ? offset : 0;
  $("machine-count").textContent = chain.length + " / " + cap();
  $("line-description").textContent = order?.locked ? "Installation scellée" : "Les lots circulent de gauche à droite";
  $("lap-caption").textContent = laps > 1 ? "Boucle engagée ×" + laps : "Circuit direct";
  $("factory-caption").textContent = !chain.length ? "Le tapis attend ses machines."
    : laps > 1 ? "Chaque sortie revient à l’entrée jusqu’au dernier passage."
    : "Chaque machine transmet son résultat au poste suivant.";
  $("factory").classList.remove("moving");
  $("line-state").textContent = "En attente";
}

function renderConfig() {
  const order = currentOrder();
  const { laps, input, chain } = draft();
  const maxLaps = order ? (order.maxLaps || 1) : SANDBOX_LAPS;
  const fields = [];
  if (!order) {
    fields.push('<label for="free-input">Entrée</label><input id="free-input" type="text" maxlength="16" autocomplete="off" aria-describedby="run-status">');
  } else if (order.inputs) {
    fields.push('<label for="choice-input">Lot à injecter</label><select id="choice-input">' + order.inputs.map(value =>
      '<option value="' + value + '">' + format(parse(value)) + '</option>').join("") + '</select>');
  }
  if (maxLaps > 1) {
    fields.push('<span id="laps-label" class="sub">Passages</span><button type="button" class="quiet" data-adjust="-1" aria-label="Retirer un passage"' +
      (laps === 1 ? " disabled" : "") + '>−</button><output aria-labelledby="laps-label">' + laps + '</output>' +
      '<button type="button" class="quiet" data-adjust="1" aria-label="Ajouter un passage"' + (laps === maxLaps ? " disabled" : "") + '>+</button>');
  }
  if (selected >= 0 && !order?.locked) {
    fields.push('<span class="sub selection-label">Poste ' + (selected + 1) + '</span>' +
      '<button type="button" data-edit="left" class="quiet" aria-label="Déplacer à gauche"' + (selected === 0 ? " disabled" : "") +
      '>Gauche</button><button type="button" data-edit="right" class="quiet" aria-label="Déplacer à droite"' +
      (selected === chain.length - 1 ? " disabled" : "") + '>Droite</button><button type="button" data-edit="remove" class="quiet">Retirer</button>');
  }
  $("config").innerHTML = fields.join("");
  $("config").hidden = !fields.length;
  if ($("free-input")) $("free-input").value = input;
  if ($("choice-input")) $("choice-input").value = input;
}

function renderStock() {
  const order = currentOrder();
  const stock = order ? order.stock : Object.keys(machines);
  $("stock-caption").textContent = order?.locked ? "Réglage par le nombre d’entrée" : "Touche une machine pour l’installer.";
  $("machine-stock").innerHTML = stock ? stock.map(id => {
    const machine = machines[id];
    return '<button type="button" class="stock-item machine" data-install="' + id + '" data-color="' + machine.color +
      '" title="' + machine.detail + '" aria-label="Installer ' + labelMachine(id) + '"' +
      (draft().chain.length >= cap() ? " disabled" : "") + '><strong>' + machine.symbol + '</strong><span>' + machine.name + '</span></button>';
  }).join("") : '<p class="stock-lock">Les machines sont déjà en place. Choisis un lot, puis observe la sortie.</p>';
}

function renderLots() {
  const order = currentOrder();
  const result = session?.result || results();
  $("shipment-title").textContent = order ? "Bordereau de livraison" : "Relevé de production";
  $("shipment-sub").textContent = order ? "Une même chaîne pour chaque lot." : "Les valeurs sont calculées exactement.";
  $("reference").hidden = !order?.reference;
  $("reference").innerHTML = order?.reference ? "Ligne témoin " +
    order.reference.map(id => '<span class="op-chip">' + machines[id].symbol + '</span>').join("") : "";
  const rows = lotDefinitions().map(([value], i) => {
    const row = result?.rows[i];
    const ready = session && i < session.arrived;
    const verdict = ready && order ? (row.match ? "match" : "miss") : "";
    return '<div class="lot" role="row"><span role="cell">' + (parse(value) ? format(parse(value)) : "—") +
      '</span><span role="cell">' + (row?.expected ? format(row.expected) : "—") +
      '</span><span role="cell" class="' + verdict + '">' + (ready ? format(row.output) : "—") +
      '</span><span role="cell" class="mark ' + verdict + '">' + (verdict === "match" ? "Conforme" : verdict === "miss" ? "Écart" : "—") + '</span></div>';
  });
  $("lots").innerHTML = '<div role="table" aria-label="Lots"><div class="lot-head" role="row"><span role="columnheader">Entrée</span>' +
    '<span role="columnheader">Cible</span><span role="columnheader">Sortie</span><span role="columnheader">Contrôle</span></div>' +
    rows.join("") + "</div>";
  renderTrace();
}

function renderTrace() {
  const order = currentOrder();
  const frame = session?.frames[session.cursor];
  const row = frame && session.result.rows[frame.lot];
  const checkpoints = order?.checkpoints || [];
  const trace = $("trace");
  trace.hidden = !frame && !checkpoints.length;
  trace.innerHTML = checkpoints.length ? '<p>Sorties attendues par passage</p><div class="trace-stack">' +
    checkpoints.map((goal, i) => '<span>' + (i + 1) + ' : ' + format(parse(goal)) + '</span>').join("") + '</div>' : "";
  if (!frame) return;
  const values = row.passes[frame.lap].slice(0, frame.station + 1)
    .map(value => '<span>' + format(value) + '</span>').join('<b aria-hidden="true">›</b>');
  trace.innerHTML += '<p>Lot ' + (frame.lot + 1) + ' · Passage ' + (frame.lap + 1) + '</p><div class="trace-stack">' + values + '</div>';
  if (row.passes.length > 1) {
    const completedPasses = frame.lap + Number(frame.station >= draft().chain.length);
    trace.innerHTML += '<p>Sorties des passages effectués</p><div class="trace-stack">' +
      row.passes.slice(0, completedPasses).map((pass, i) => {
        const verdict = checkpoints[i] ? (session.result.checkpoints[i] ? "match" : "miss") : "";
        return '<span class="' + verdict + '">' + (i + 1) + ' : ' + format(pass.at(-1)) + '</span>';
      }).join("") + '</div>';
  }
}

function renderWorkshop() {
  const order = currentOrder();
  const best = order && state.records[order.id];
  const optimum = best === order?.min;
  $("hint").hidden = !order;
  $("hint-text").textContent = order?.hint || "";
  $("record").textContent = order ? (order.locked ? "Trouver l’entrée qui convient" :
    best ? "Record : " + best + " · " + (optimum ? "Ligne optimale" : "Objectif : " + order.min)
      : "Objectif d’efficacité : " + order.min + (order.min === 1 ? " machine" : " machines")) :
    "Aucune commande à satisfaire";
  $("lesson").hidden = !best;
  $("lesson-title").textContent = best ? order.lesson[0] : "";
  $("lesson-text").textContent = best ? order.lesson[1] : "";
  $("next").hidden = !best;
  $("next").textContent = state.level === orders.length - 1 ? "Ouvrir le bac à sable" : "Commande suivante";
  $("workshop-help").textContent = order?.locked ? "Le bouton Pas à pas montre l’effet de chaque machine." :
    "Sélectionne une machine installée pour la déplacer ou la retirer.";
}

function refreshButtons() {
  const ready = !!draft().chain.length && (!!currentOrder() || !!parse(draft().input));
  $("run").disabled = !ready;
  $("run").innerHTML = session?.auto ? '<span aria-hidden="true">■</span> Mettre en pause' :
    '<span aria-hidden="true">▶</span> ' + (session && !session.done ? "Reprendre" : "Lancer le lot");
  $("step").disabled = !ready || !!session?.auto;
  $("step").textContent = session && !session.done ? "Étape suivante" : "Pas à pas";
  $("undo").disabled = !history.length;
  $("clear").disabled = !draft().chain.length || !!currentOrder()?.locked;
  $("fast").checked = state.fast;
}

function render(keepScroll = true) {
  refreshOverview();
  renderBelt(keepScroll);
  renderConfig();
  renderStock();
  renderLots();
  renderWorkshop();
  refreshButtons();
  idleStatus();
}

function stop() {
  clearTimeout(timer);
  session = null;
}

function edit(update, focusSelector, scrollToLast = false) {
  stop();
  history.push({ ...draft(), chain: [...draft().chain] });
  if (history.length > 40) history.shift();
  update(draft());
  storage.write();
  render();
  const focus = focusSelector && document.querySelector(focusSelector);
  if (focus && !focus.disabled) focus.focus({ preventScroll: true });
  if (scrollToLast) {
    const last = $("rail").querySelectorAll("[data-station]")[draft().chain.length];
    revealStation(last);
  }
}

function revealStation(station) {
  if (!station) return;
  const surface = $("rail-scroll");
  const x = station.offsetLeft;
  const right = x + station.offsetWidth;
  if (x < surface.scrollLeft + 8) surface.scrollLeft = x - 8;
  if (right > surface.scrollLeft + surface.clientWidth - 8) surface.scrollLeft = right - surface.clientWidth + 8;
}

function selectMode(mode, level = state.level) {
  if ($("dialog").open) $("dialog").close();
  stop();
  selected = -1;
  history = [];
  state.mode = mode;
  state.level = level;
  storage.write();
  $("hint").open = false;
  render(false);
  $("order-title").focus();
}

function makeSession() {
  const result = results();
  if (!result || !draft().chain.length) return null;
  const frames = [];
  const length = draft().chain.length;
  for (const [lot, row] of result.rows.entries()) {
    for (const [lap, pass] of row.passes.entries()) {
      pass.forEach((value, station) => frames.push({ lot, lap, station, value }));
      frames.push({ lot, lap, station: length + 1, value: pass.at(-1), departure: lap === row.passes.length - 1 });
    }
  }
  $("rail-scroll").scrollLeft = 0;
  return { result, frames, cursor: -1, arrived: 0, auto: false, done: false };
}

function paintFrame(frame) {
  const stations = $("rail").querySelectorAll("[data-station]");
  const station = stations[frame.station];
  $("rail").querySelector(".active")?.classList.remove("active");
  station.classList.add("active");
  const crate = $("crate");
  const jump = frame.station === 0;
  crate.classList.toggle("jump", jump);
  crate.hidden = false;
  crate.textContent = format(frame.value);
  crate.style.left = station.offsetLeft + station.offsetWidth / 2 + "px";
  $("rail").querySelector(".source strong").textContent = format(session.result.rows[frame.lot].passes[frame.lap][0]);
  $("rail").querySelector(".exit strong").textContent = frame.station === stations.length - 1 ? format(frame.value) : "—";
  $("lap-caption").textContent = "Passage " + (frame.lap + 1) + "/" + draft().laps;
  $("line-state").textContent = "Lot " + (frame.lot + 1) + "/" + session.result.rows.length;
  $("factory").classList.add("moving");
  revealStation(station);
}

function finish() {
  session.auto = false;
  session.done = true;
  $("factory").classList.remove("moving");
  $("line-state").textContent = "Production terminée";
  const order = currentOrder();
  if (!order) {
    status("Production terminée. Sortie : " + format(session.result.rows[0].output) + ".", "success");
  } else if (session.result.success) {
    const used = draft().chain.length;
    state.records[order.id] = Math.min(used, state.records[order.id] || Infinity);
    storage.write();
    status(used === order.min ? "Commande validée avec le minimum de machines. Découverte disponible." :
      "Commande validée. Tu peux encore optimiser ta ligne.", "success");
    refreshOverview();
    renderWorkshop();
  } else {
    let reason = "Vérifie les sorties du bordereau.";
    if (!session.result.prefixValid) reason = "Le premier poste doit être le doubleur ×2.";
    else if (!session.result.lapsValid) reason = "Vérifie le nombre de passages demandé.";
    else if (session.result.checkpoints.some(ok => !ok)) reason = "Compare les sorties intermédiaires à celles demandées.";
    status("Commande incomplète. " + reason, "failure");
  }
  refreshButtons();
}

function advance() {
  if (!session || session.done) return;
  const frame = session.frames[++session.cursor];
  paintFrame(frame);
  if (frame.departure) session.arrived++;
  renderLots();
  if (session.cursor === session.frames.length - 1) {
    finish();
  } else if (session.auto) {
    timer = setTimeout(advance, state.fast || reducedMotion.matches ? 155 : 445);
  } else {
    $("factory").classList.remove("moving");
    status("Lot " + (frame.lot + 1) + " · Passage " + (frame.lap + 1) + " · Valeur " + format(frame.value));
  }
  refreshButtons();
}

function start(automatic) {
  if (session?.auto) {
    clearTimeout(timer);
    session.auto = false;
    $("factory").classList.remove("moving");
    status("Production en pause.");
    refreshButtons();
    return;
  }
  if (!session || session.done) {
    session = makeSession();
    if (selected >= 0) {
      selected = -1;
      $("rail").querySelectorAll(".module").forEach(module => module.setAttribute("aria-pressed", "false"));
      renderConfig();
    }
    renderLots();
  }
  if (!session) return;
  session.auto = automatic;
  if (automatic) status("Production en cours…");
  advance();
}

function openDialog(type) {
  const journal = type === "journal";
  $("dialog-title").textContent = journal ? "Carnet des découvertes" : "Les commandes";
  if (journal) {
    $("dialog-body").innerHTML = orders.filter(order => state.records[order.id]).map(order =>
      '<article><h3>' + order.lesson[0] + '</h3><p>' + order.lesson[1] + '</p></article>').join("") ||
      '<p>Termine une première commande pour inscrire ta première découverte.</p>';
  } else {
    const limit = nextUnlocked();
    $("dialog-body").innerHTML = chapters.map((chapter, i) =>
      '<h3 class="chapter">' + chapter + '</h3>' + orders.map((order, j) => {
        if (order.chapter !== i) return "";
        const best = state.records[order.id];
        const detail = best ? (best === order.min ? "Optimal" : "Validé") : j > limit ? "Verrouillée" : "Disponible";
        return '<button type="button" class="quiet order-button" data-level="' + j + '"' +
          (j > limit ? " disabled" : "") + (j === state.level && currentOrder() ? ' aria-current="step"' : "") +
          '><b>' + String(j + 1).padStart(2, "0") + '</b><span>' + order.title + '</span><small>' + detail + '</small></button>';
      }).join("")).join("");
  }
  $("dialog").showModal();
}

$("map").onclick = () => openDialog("map");
$("journal").onclick = () => openDialog("journal");
$("dialog-body").onclick = event => {
  const button = event.target.closest("[data-level]");
  if (button) selectMode("campaign", Number(button.dataset.level));
};
$("campaign").onclick = () => { if (!currentOrder()) selectMode("campaign"); };
$("sandbox").onclick = () => { if (currentOrder()) selectMode("sandbox"); };
$("next").onclick = () => {
  if (state.level < orders.length - 1) selectMode("campaign", state.level + 1);
  else selectMode("sandbox");
};
$("run").onclick = () => start(true);
$("step").onclick = () => start(false);
$("fast").onchange = event => { state.fast = event.target.checked; storage.write(); };
$("machine-stock").onclick = event => {
  const button = event.target.closest("[data-install]");
  if (button && draft().chain.length < cap()) {
    const id = button.dataset.install;
    edit(config => config.chain.push(id), '[data-install="' + id + '"]', true);
  }
};
$("rail").onclick = event => {
  const button = event.target.closest("[data-select]");
  if (!button || currentOrder()?.locked) return;
  const index = Number(button.dataset.select);
  selected = index === selected ? -1 : index;
  $("rail").querySelectorAll(".module").forEach((module, i) => module.setAttribute("aria-pressed", i === selected));
  renderConfig();
};
$("config").onclick = event => {
  const action = event.target.closest("button")?.dataset;
  if (!action) return;
  if (action.adjust) {
    edit(config => { config.laps += Number(action.adjust); }, '[data-adjust="' + action.adjust + '"]');
  } else if (action.edit && selected >= 0) {
    edit(config => {
      if (action.edit === "remove") {
        config.chain.splice(selected, 1);
        selected = -1;
      } else {
        const other = selected + (action.edit === "left" ? -1 : 1);
        [config.chain[selected], config.chain[other]] = [config.chain[other], config.chain[selected]];
        selected = other;
      }
    }, '[data-edit="' + action.edit + '"]');
    if (selected >= 0) {
      const module = $("rail").querySelector('[data-select="' + selected + '"]');
      revealStation(module?.parentElement);
      if (document.activeElement === document.body) module?.focus({ preventScroll: true });
    } else {
      $("rail-scroll").focus({ preventScroll: true });
    }
  }
};
$("config").onchange = event => {
  if (event.target.id === "choice-input") {
    const value = event.target.value;
    edit(config => { config.input = value; }, "#choice-input");
  }
};
$("config").oninput = event => {
  if (event.target.id !== "free-input") return;
  stop();
  draft().input = event.target.value;
  storage.write();
  renderBelt();
  renderLots();
  refreshButtons();
  idleStatus();
};
$("undo").onclick = () => {
  if (!history.length) return;
  stop();
  selected = -1;
  Object.assign(draft(), history.pop());
  storage.write();
  render();
};
$("clear").onclick = () => {
  if (draft().chain.length && !currentOrder()?.locked) {
    selected = -1;
    edit(config => { config.chain = []; });
  }
};
window.addEventListener("resize", () => {
  const frame = session?.frames[session.cursor];
  if (!frame) return;
  const station = $("rail").querySelectorAll("[data-station]")[frame.station];
  $("crate").style.left = station.offsetLeft + station.offsetWidth / 2 + "px";
});

render(false);
