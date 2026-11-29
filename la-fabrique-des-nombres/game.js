"use strict";

const {
  machines, chapters, orders, parse, format, run, assess, fresh, restore, MAX_CHAIN, SANDBOX_LAPS, STORAGE_KEY
} = window.Fabrique;
const $ = id => document.getElementById(id);
const cue = (name, detail) => window.FabriqueSound?.play(name, detail);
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
let reworking = false;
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
  return value ? { rows: [{ ...run(value, chain, laps), expected: null }] } : null;
}

function labelMachine(id) {
  return machines[id].name + " " + machines[id].symbol;
}

function status(message, type = "") {
  $("run-status").className = "run-status" + (type ? " " + type : "");
  $("run-status").textContent = message;
}

function refreshOverview() {
  const order = currentOrder();
  const count = Object.keys(state.records).length;
  $("campaign").setAttribute("aria-pressed", !!order);
  $("sandbox").setAttribute("aria-pressed", !order);
  $("order-kicker").textContent = order
    ? chapters[order.chapter] + " · Commande " + String(state.level + 1).padStart(2, "0")
    : "";
  $("order-title").textContent = order?.title || "Bac à sable";
  const tutorial = order && !state.records[order.id] ? order.tutorial : "";
  $("tutorial").hidden = !tutorial;
  $("tutorial").textContent = tutorial;
  $("map-count").textContent = count + "/" + orders.length;
}

function terminal(kind, value) {
  const name = kind === "source" ? "Entrée" : "Sortie";
  return '<div class="station ' + kind + '" data-station><span class="station-label">' + name +
    '</span><div class="terminal"><i aria-hidden="true"></i><strong>' + value + '</strong></div></div>';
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
      '<span class="station-label">Poste ' + (i + 1) + '</span><span class="machine-face"><i class="signal" aria-hidden="true"></i><strong>' +
      machine.symbol + '</strong><i class="rotor" aria-hidden="true"></i><i class="spark" aria-hidden="true"></i></span></button></div>';
  }).join("");
  rail.innerHTML = '<div class="belt" aria-hidden="true"></div>' + terminal("source", input ? format(input) : "—") +
    (modules || '<span class="hole" aria-hidden="true"></span>') + terminal("exit", "—") +
    lotDefinitions().map((_, i) => '<span ' + (i === 0 ? 'id="crate" ' : "") +
      'class="crate" data-crate="' + i + '" aria-hidden="true" hidden></span>').join("");
  scroll.scrollLeft = keepScroll ? offset : 0;
  $("machine-count").textContent = chain.length + " / " + cap();
  $("lap-caption").textContent = laps > 1 ? "Boucle ×" + laps : "";
  $("factory").classList.remove("moving", "delivered", "fault");
  $("line-state").textContent = "En attente";
}

function renderConfig() {
  const order = currentOrder();
  const { laps, input, chain } = draft();
  const maxLaps = order ? (order.maxLaps || 1) : SANDBOX_LAPS;
  const fields = [];
  if (order?.prefix) fields.push('<span class="pill">Premier poste : ' + machines[order.prefix].symbol + '</span>');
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
  $("machine-stock").innerHTML = stock ? stock.map(id => {
    const machine = machines[id];
    return '<button type="button" class="stock-item machine" data-install="' + id + '" data-color="' + machine.color +
      '" title="' + machine.detail + '" aria-label="Installer ' + labelMachine(id) + '"' +
      (draft().chain.length >= cap() ? " disabled" : "") + '><strong>' + machine.symbol + '</strong><span>' + machine.name + '</span></button>';
  }).join("") : '<p class="stock-lock">Ligne scellée</p>';
}

function renderLots() {
  const order = currentOrder();
  const result = session?.result || results();
  $("shipment-title").textContent = order ? "Lots" : "Résultat";
  $("reference").hidden = !order?.reference;
  $("orbit-rule").hidden = !order?.rule;
  $("orbit-rule").textContent = order?.rule || "";
  $("reference").innerHTML = order?.reference ? "Ligne témoin " +
    order.reference.map(id => '<span class="op-chip">' + machines[id].symbol + '</span>').join("") : "";
  const rows = lotDefinitions().map(([value], i) => {
    const row = result?.rows[i];
    const ready = session && i < session.arrived;
    const match = ready && order ? row.match && row.orbitMatch : null;
    const verdict = match === null ? "" : match ? "match" : "miss";
    const report = match === null ? "" : match
      ? ' <span class="sr-only">conforme</span><span aria-hidden="true">✓</span>'
      : ' <span class="sr-only">non conforme</span><span aria-hidden="true">×</span>';
    return '<div class="lot net-lot" role="row"><span role="cell">' + (parse(value) ? format(parse(value)) : "—") +
      '</span><span role="cell">' + (row?.expected ? format(row.expected) : "—") +
      '</span><span role="cell" class="' + verdict + '">' + (ready ? format(row.output) : "—") + report + '</span></div>';
  });
  $("lots").innerHTML = '<div role="table" aria-label="Lots"><div class="lot-head net-lot" role="row"><span role="columnheader">Entrée</span>' +
    '<span role="columnheader">Cible</span><span role="columnheader">Sortie</span></div>' + rows.join("") + "</div>";
  renderTrace();
}

function renderTrace() {
  const frame = session?.showTrace && session.frames[session.cursor]?.[0];
  const trace = $("trace");
  trace.hidden = !frame;
  trace.replaceChildren();
  if (!frame) return;
  const pass = session.result.rows[frame.lot].passes[frame.lap];
  const values = pass.slice(0, frame.station + 1)
    .map(value => '<span>' + format(value) + '</span>').join('<b aria-hidden="true">›</b>');
  trace.innerHTML = '<p>Lot ' + (frame.lot + 1) + ' · Passage ' + (frame.lap + 1) + '</p><div class="trace-stack">' + values + '</div>';
}

function productionReady() {
  return !!draft().chain.length && (!!currentOrder() || !!parse(draft().input));
}

function refreshButtons() {
  const order = currentOrder();
  const completed = order && (session ? session.done && session.result.success : !reworking && state.records[order.id]);
  const ready = productionReady();
  $("run").hidden = !!completed;
  $("next").hidden = !completed;
  $("explain").hidden = !order || !state.records[order.id];
  $("next").textContent = state.level === orders.length - 1 ? "Ouvrir le bac à sable" : "Commande suivante";
  $("run").textContent = session?.auto ? "Mettre en pause"
    : session && !session.done ? "Reprendre"
    : !draft().chain.length ? "Choisir une machine"
    : !ready ? "Saisir un nombre"
    : "Lancer";
  $("step").disabled = !ready || !!session?.auto;
  $("step").textContent = session && !session.done ? "Étape suivante" : "Pas à pas";
  $("undo").disabled = !history.length;
  $("clear").disabled = !draft().chain.length || !!order?.locked;
  $("fast").checked = state.fast;
}

function render(keepScroll = true) {
  refreshOverview();
  renderBelt(keepScroll);
  renderConfig();
  renderStock();
  renderLots();
  refreshButtons();
  status("");
}

function stop() {
  clearTimeout(timer);
  session = null;
}

function edit(update, focusSelector, scrollToLast = false) {
  stop();
  reworking = true;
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
  reworking = false;
  state.mode = mode;
  state.level = level;
  storage.write();
  $("controls").open = false;
  render(false);
  $("order-title").focus();
}

function makeSession(automatic) {
  const result = results();
  if (!result || !draft().chain.length) return null;
  const frames = [];
  const length = draft().chain.length;
  const parallel = automatic && draft().laps === 1 && result.rows.length > 1;
  for (const [lot, row] of result.rows.entries()) {
    for (const [lap, pass] of row.passes.entries()) {
      const steps = pass.map((value, station) => ({ lot, lap, station, value }));
      steps.push({ lot, lap, station: length + 1, value: pass.at(-1), departure: lap === row.passes.length - 1 });
      if (parallel) {
        steps.forEach((step, i) => (frames[i + lot] ||= []).push(step));
      } else {
        steps.forEach(step => frames.push([step]));
      }
    }
  }
  $("factory").classList.remove("delivered", "fault");
  $("rail-scroll").scrollLeft = 0;
  return { result, frames, cursor: -1, arrived: 0, auto: false, done: false, parallel, showTrace: !automatic };
}

function positionCrates(frames) {
  const stations = $("rail").querySelectorAll("[data-station]");
  for (const frame of frames) {
    const crate = $("rail").querySelector('[data-crate="' + frame.lot + '"]');
    const station = stations[frame.station];
    crate.style.left = station.offsetLeft + station.offsetWidth / 2 + "px";
  }
}

function paintFrames(frames) {
  const stations = $("rail").querySelectorAll("[data-station]");
  const crates = $("rail").querySelectorAll("[data-crate]");
  $("rail").querySelectorAll(".active").forEach(station => station.classList.remove("active"));
  for (const [index, crate] of crates.entries()) {
    const frame = frames.find(item => item.lot === index);
    crate.hidden = !frame;
    if (!frame) continue;
    const station = stations[frame.station];
    station.classList.add("active");
    crate.classList.toggle("jump", frame.station === 0);
    crate.textContent = format(frame.value);
  }
  positionCrates(frames);
  const front = frames[0];
  const source = frames.find(frame => frame.station === 0);
  const exit = frames.find(frame => frame.station === stations.length - 1);
  if (source) $("rail").querySelector(".source strong").textContent = format(source.value);
  if (exit) $("rail").querySelector(".exit strong").textContent = format(exit.value);
  else if (session.cursor === 0 || !session.parallel) $("rail").querySelector(".exit strong").textContent = "—";
  $("lap-caption").textContent = draft().laps > 1 ? "Passage " + (front.lap + 1) + "/" + draft().laps : "";
  $("line-state").textContent = session.parallel
    ? session.arrived + "/" + session.result.rows.length + " livrés"
    : "Lot " + (front.lot + 1) + "/" + session.result.rows.length;
  $("factory").classList.add("moving");
  revealStation(stations[front.station]);
}

function finish() {
  const moveFocus = document.activeElement === $("run");
  session.auto = false;
  session.done = true;
  $("factory").classList.remove("moving");
  $("line-state").textContent = "Terminé";
  const order = currentOrder();
  if (!order) {
    cue("deliver");
    status("Production terminée. Sortie : " + format(session.result.rows[0].output) + ".", "success");
  } else if (session.result.success) {
    cue("success");
    const used = draft().chain.length;
    state.records[order.id] = Math.min(used, state.records[order.id] || Infinity);
    storage.write();
    $("factory").classList.add("delivered");
    $("line-state").textContent = "Livraison validée";
    status(used === order.min ? "Commande validée · Ligne optimale" : "Commande validée", "success");
    refreshOverview();
  } else {
    cue("miss");
    let reason = "Sortie non conforme.";
    if (!session.result.prefixValid) reason = "Le premier poste doit être le doubleur ×2.";
    else if (session.result.rows.some(row => !row.orbitMatch)) reason = "Comportement du lot non conforme.";
    $("factory").classList.add("fault");
    status(reason, "failure");
  }
  refreshButtons();
  if (moveFocus && !$("next").hidden) $("next").focus({ preventScroll: true });
}

function advance() {
  if (!session || session.done) return;
  const frames = session.frames[++session.cursor];
  const chain = draft().chain;
  const operation = frames.find(frame => frame.station > 0 && frame.station <= chain.length);
  if (operation) cue("machine", machines[chain[operation.station - 1]].color);
  session.arrived += frames.filter(frame => frame.departure).length;
  paintFrames(frames);
  renderLots();
  if (session.cursor === session.frames.length - 1) {
    finish();
  } else if (session.auto) {
    if (frames.some(frame => frame.departure)) cue("deliver");
    timer = setTimeout(advance, state.fast || reducedMotion.matches ? 155 : 445);
  } else {
    $("factory").classList.remove("moving");
    status(frames.length === 1 ? "Valeur : " + format(frames[0].value) : "Lots sur le tapis : " + frames.length);
  }
  refreshButtons();
}

function start(automatic) {
  if (session?.auto) {
    clearTimeout(timer);
    session.auto = false;
    $("factory").classList.remove("moving");
    cue("pause");
    status("Production en pause.");
    refreshButtons();
    return;
  }
  if (!session || session.done) {
    session = makeSession(automatic);
    if (selected >= 0) {
      selected = -1;
      $("rail").querySelectorAll(".module").forEach(module => module.setAttribute("aria-pressed", "false"));
      renderConfig();
    }
    renderLots();
  }
  if (!session) return;
  session.auto = automatic;
  session.showTrace = !automatic;
  if (automatic) {
    cue("launch");
    status("");
  }
  advance();
}

function openDialog(type) {
  const journal = type === "journal";
  const discovery = type === "discovery";
  $("dialog-title").textContent = discovery ? "Découverte" : journal ? "Carnet des découvertes" : "Les commandes";
  if (discovery) {
    const [title, explanation] = currentOrder().lesson;
    $("dialog-body").innerHTML = '<article><h3>' + title + '</h3><p>' + explanation + '</p></article>';
  } else if (journal) {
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
$("run").onclick = () => {
  if (!draft().chain.length) {
    const first = $("machine-stock").querySelector("button");
    first?.focus();
    first?.scrollIntoView({ block: "nearest" });
  } else if (!productionReady()) {
    $("free-input").focus();
  } else {
    start(true);
  }
};
$("explain").onclick = () => openDialog("discovery");
$("step").onclick = () => start(false);
$("fast").onchange = event => { state.fast = event.target.checked; storage.write(); };
$("machine-stock").onclick = event => {
  const button = event.target.closest("[data-install]");
  if (button && draft().chain.length < cap()) {
    const id = button.dataset.install;
    cue("install");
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
    cue(action.edit === "remove" ? "remove" : "install");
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
  status("");
};
$("undo").onclick = () => {
  if (!history.length) return;
  stop();
  reworking = true;
  selected = -1;
  Object.assign(draft(), history.pop());
  storage.write();
  render();
};
$("clear").onclick = () => {
  if (draft().chain.length && !currentOrder()?.locked) {
    selected = -1;
    cue("remove");
    edit(config => { config.chain = []; });
  }
};
window.addEventListener("resize", () => {
  const frames = session?.frames[session.cursor];
  if (frames) positionCrates(frames);
});

render(false);
