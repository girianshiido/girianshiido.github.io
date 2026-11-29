(() => {
  "use strict";

  const { machines, parse, format, equal, runCircuit } = window.Fabrique;
  const id = name => document.getElementById(name);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const SAVE = "fabrique-reseau-v1";
  const CAP = 4;
  const labels = ["A", "B"];
  const mergeLabels = { "+": "A + B", "−": "A − B", "×": "A × B" };
  const contracts = [
    {
      key: "moities", name: "Deux moitiés",
      brief: "Fais travailler les deux lignes pour retrouver chaque nombre à la sortie.",
      stock: ["d2", "d3", "m2"], merges: ["+", "−"],
      lots: [["6", "6"], ["3", "3"], ["5/2", "5/2"]],
      note: "Chaque ligne produit une moitié. En les réunissant, tu obtiens x/2 + x/2 = x."
    },
    {
      key: "ecart", name: "Un écart constant",
      brief: "Avec les deux lignes, obtiens toujours 6, quel que soit le lot.",
      stock: ["a3", "s3", "m2", "d2"], merges: ["+", "−"],
      lots: [["2", "6"], ["−4", "6"], ["7/2", "6"]],
      note: "Ajouter 3 sur A et retirer 3 sur B donne (x + 3) − (x − 3) = 6. Le nombre de départ disparaît au moment de la soustraction."
    },
    {
      key: "carre", name: "À un du carré",
      brief: "Produis le carré de chaque entrée, moins 1. La fusion peut aussi multiplier.",
      stock: ["a1", "s1", "m2", "neg"], merges: ["+", "−", "×"],
      lots: [["−2", "3"], ["0", "−1"], ["1", "0"], ["4", "15"]],
      note: "Augmenter une copie de 1 et diminuer l’autre de 1 permet de former (x + 1)(x − 1). Ce produit vaut x² − 1."
    }
  ];
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SAVE)) || {}; } catch {}
  const records = {};
  const drafts = {};
  for (const contract of contracts) {
    const raw = saved.drafts?.[contract.key];
    const best = saved.records?.[contract.key];
    if (Number.isInteger(best) && best >= 2 && best <= CAP * 2) records[contract.key] = best;
    drafts[contract.key] = {
      lines: [0, 1].map(i => Array.isArray(raw?.lines?.[i])
        ? raw.lines[i].filter(machine => contract.stock.includes(machine)).slice(0, CAP) : []),
      merge: contract.merges.includes(raw?.merge) ? raw.merge : contract.merges[0]
    };
  }
  let current = Math.max(0, contracts.findIndex(contract => contract.key === saved.selected));
  let selectedLine = 0;
  let rowResults = [];
  let active = false;
  let delivered = false;
  let frame = null;
  let timer;

  const contract = () => contracts[current];
  const config = () => drafts[contract().key];

  function save() {
    try {
      localStorage.setItem(SAVE, JSON.stringify({ selected: contract().key, records, drafts }));
    } catch {
      id("save-status").textContent = "Sauvegarde locale indisponible";
    }
  }

  function stopNetwork() {
    clearTimeout(timer);
    active = false;
    frame = null;
    rowResults = [];
    delivered = false;
  }

  function networkStatus(message, type = "") {
    id("network-status").textContent = message;
    id("network-status").className = "run-status" + (type ? " " + type : "");
  }

  function renderContracts() {
    id("network-title").textContent = contract().name;
    id("network-brief").textContent = contract().brief;
    id("network-picker").innerHTML = contracts.map((item, index) => '<option value="' + index + '">' +
      item.name + (records[item.key] ? " ✓" : "") + '</option>').join("");
    id("network-picker").value = String(current);
    id("network-merge").innerHTML = contract().merges.map(symbol =>
      '<option>' + mergeLabels[symbol] + '</option>').join("");
    id("network-merge").value = mergeLabels[config().merge];
    id("network-explanation").textContent = contract().note;
    id("network-note").hidden = !records[contract().key];
  }

  function renderLanes() {
    const { lines } = config();
    id("network-lanes").innerHTML = lines.map((line, i) => {
      const branch = labels[i];
      const ops = line.map((machine, index) => {
        const item = machines[machine];
        return '<button type="button" class="network-module machine" data-color="' + item.color +
          '" data-remove="' + index + '" data-branch="' + i + '" aria-label="Retirer ' + item.symbol + ' de la ligne ' + branch +
          '"><b>' + item.symbol + '</b><span aria-hidden="true">×</span></button>';
      }).join("");
      return '<div class="network-lane" data-lane="' + i + '"><button type="button" class="lane-select quiet" data-lane-select="' +
        i + '" aria-pressed="' + (selectedLine === i) + '">Ligne ' + branch + '</button><div class="network-belt">' +
        (ops || '<span class="lane-empty">Vide</span>') + '</div><output class="lane-value" aria-label="Sortie ligne ' +
        branch + '">—</output></div>';
    }).join("");
  }

  function renderNetworkStock() {
    id("network-stock-title").textContent = "Machines · Ligne " + labels[selectedLine];
    id("network-stock").innerHTML = contract().stock.map(machine => {
      const item = machines[machine];
      return '<button type="button" class="stock-item machine" data-color="' + item.color + '" data-network-add="' + machine +
        '" aria-label="Installer ' + item.name + ' ' + item.symbol + ' sur la ligne ' + labels[selectedLine] + '"' +
        (config().lines[selectedLine].length >= CAP ? " disabled" : "") +
        '><strong>' + item.symbol + '</strong><span>' + item.name + '</span></button>';
    }).join("");
  }

  function renderNetworkLots() {
    const header = '<div class="lot-head net-lot" role="row"><span role="columnheader">Entrée</span><span role="columnheader">Cible</span><span role="columnheader">Sortie</span></div>';
    id("network-lots").innerHTML = '<div role="table" aria-label="Lots du réseau">' + header +
      contract().lots.map(([input, goal], index) => {
        const result = rowResults[index];
        return '<div class="lot net-lot" role="row"><span role="cell">' + input + '</span><span role="cell">' + goal +
          '</span><span role="cell" class="' + (result ? (result.match ? "match" : "miss") : "") + '">' +
          (result ? format(result.output) + (result.match ? " ✓" : " ×") : "—") + '</span></div>';
      }).join("") + '</div>';
  }

  function paintNetworkValues() {
    id("network-in").textContent = frame ? format(frame.input) : contract().lots[0][0];
    id("network-result").textContent = frame?.fused ? format(frame.result.output) : "—";
    id("network-view").classList.toggle("network-active", active);
    id("network-view").classList.toggle("network-delivered", delivered);
    for (const [i, lane] of Array.from(id("network-lanes").children).entries()) {
      const steps = frame?.result.branches[i];
      const station = steps ? Math.min(steps.length - 1, frame.tick) : 0;
      lane.querySelector("output").textContent = steps ? format(steps[station]) : "—";
      lane.querySelectorAll(".network-module").forEach((module, j) => {
        module.classList.toggle("engaged", active && frame.tick === j + 1);
      });
    }
  }

  function updateNetworkAction() {
    const canAdvance = !active && delivered && current < contracts.length - 1;
    id("network-run").hidden = canAdvance;
    id("network-next").hidden = !canAdvance;
    id("network-run").textContent = active ? "Arrêter" : config().lines.every(line => line.length)
      ? (delivered ? "Relancer" : "Lancer") : "Équiper une ligne";
    id("network-merge").disabled = active;
  }

  function renderNetwork() {
    renderContracts();
    renderLanes();
    renderNetworkStock();
    renderNetworkLots();
    paintNetworkValues();
    updateNetworkAction();
  }

  function chooseContract(index) {
    stopNetwork();
    current = index;
    selectedLine = 0;
    save();
    id("network-note").open = false;
    networkStatus("");
    renderNetwork();
    id("network-title").focus();
  }

  function editNetwork(update) {
    stopNetwork();
    update(config());
    save();
    networkStatus("");
    renderNetwork();
  }

  function openNetwork(open) {
    if (open === !id("network-view").hidden) return;
    stop();
    stopNetwork();
    id("campaign-view").hidden = open;
    id("network-view").hidden = !open;
    id("network-open").setAttribute("aria-pressed", String(open));
    historyReplace(open);
    if (open) {
      id("campaign").setAttribute("aria-pressed", "false");
      id("sandbox").setAttribute("aria-pressed", "false");
      networkStatus("");
      renderNetwork();
      id("network-title").focus();
    } else {
      render(false);
      id("order-title").focus();
    }
  }

  function historyReplace(open) {
    const address = new URL(location.href);
    if (open) address.hash = "reseau";
    else if (address.hash === "#reseau") address.hash = "";
    if (address.href !== location.href) window.history.replaceState(null, "", address);
  }

  function inspectLot(index) {
    const [input, target] = contract().lots[index].map(parse);
    const { lines, merge } = config();
    frame = { input, result: runCircuit(input, lines, merge), tick: 0, fused: false };
    const delay = reduced.matches ? 80 : 300;
    const lastMachine = Math.max(...lines.map(line => line.length));
    function advance() {
      paintNetworkValues();
      if (frame.fused) {
        rowResults.push({ ...frame.result, match: equal(frame.result.output, target) });
        renderNetworkLots();
        if (index + 1 === contract().lots.length) {
          finishNetwork();
        } else {
          timer = setTimeout(() => inspectLot(index + 1), delay);
        }
      } else {
        timer = setTimeout(() => {
          frame.tick++;
          frame.fused = frame.tick > lastMachine;
          advance();
        }, delay);
      }
    }
    advance();
  }

  function finishNetwork() {
    active = false;
    delivered = rowResults.every(row => row.match);
    const cost = config().lines.reduce((sum, line) => sum + line.length, 0);
    if (delivered) {
      records[contract().key] = Math.min(records[contract().key] || Infinity, cost);
      save();
      renderContracts();
      networkStatus(cost === 2 ? "Livré · Réseau optimal" : "Livré · " + cost + " machines", "success");
      id("network-note").open = true;
    } else {
      networkStatus("Une sortie diffère de sa cible.", "failure");
    }
    paintNetworkValues();
    const focusNext = document.activeElement === id("network-run");
    updateNetworkAction();
    if (focusNext && !id("network-next").hidden) id("network-next").focus({ preventScroll: true });
  }

  id("network-open").addEventListener("click", () => openNetwork(true));
  for (const mode of ["campaign", "sandbox"]) {
    id(mode).addEventListener("click", () => openNetwork(false), { capture: true });
  }
  id("network-picker").addEventListener("change", event => chooseContract(Number(event.target.value)));
  id("network-next").addEventListener("click", () => chooseContract(current + 1));
  id("network-merge").addEventListener("change", event => {
    editNetwork(data => {
      data.merge = contract().merges.find(symbol => mergeLabels[symbol] === event.target.value);
    });
  });

  id("network-lanes").addEventListener("click", event => {
    const choose = event.target.closest("[data-lane-select]");
    const remove = event.target.closest("[data-remove]");
    if (choose) {
      selectedLine = Number(choose.dataset.laneSelect);
      id("network-lanes").querySelectorAll("[data-lane-select]").forEach(button => {
        button.setAttribute("aria-pressed", String(Number(button.dataset.laneSelect) === selectedLine));
      });
      renderNetworkStock();
    } else if (remove) {
      const branch = Number(remove.dataset.branch);
      selectedLine = branch;
      editNetwork(data => data.lines[branch].splice(Number(remove.dataset.remove), 1));
      id("network-lanes").querySelector('[data-lane-select="' + branch + '"]').focus({ preventScroll: true });
    }
  });

  id("network-stock").addEventListener("click", event => {
    const button = event.target.closest("[data-network-add]");
    if (!button || config().lines[selectedLine].length >= CAP) return;
    const machine = button.dataset.networkAdd;
    editNetwork(data => data.lines[selectedLine].push(machine));
    const replacement = id("network-stock").querySelector('[data-network-add="' + machine + '"]');
    if (!replacement.disabled) replacement.focus({ preventScroll: true });
  });

  id("network-run").addEventListener("click", () => {
    if (active) {
      stopNetwork();
      renderNetwork();
      networkStatus("Production arrêtée.");
      return;
    }
    const empty = config().lines.findIndex(line => !line.length);
    if (empty >= 0) {
      id("network-lanes").querySelector('[data-lane-select="' + empty + '"]').click();
      const first = id("network-stock").querySelector("button");
      first.focus();
      first.scrollIntoView({ block: "nearest" });
      return;
    }
    stopNetwork();
    active = true;
    renderNetworkLots();
    updateNetworkAction();
    networkStatus("");
    inspectLot(0);
  });

  if (location.hash === "#reseau") openNetwork(true);
})();
