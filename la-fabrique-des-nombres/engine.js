(function (root) {
  "use strict";

  // Reduced rational pairs keep every transformation exact, even after repeated division.
  function gcd(a, b) {
    while (b !== 0n) [a, b] = [b, a % b];
    return a < 0n ? -a : a;
  }

  function fraction(n, d = 1n) {
    if (!d) throw new RangeError("Le dénominateur ne peut pas être nul.");
    if (d < 0n) [n, d] = [-n, -d];
    const divisor = gcd(n, d);
    return [n / divisor, d / divisor];
  }

  function parse(value) {
    const normalized = String(value).trim().replace(/−/g, "-").replace(",", ".");
    if (/^[+-]?\d{1,5}\s*\/\s*\d{1,5}$/.test(normalized)) {
      const [n, d] = normalized.split("/").map(BigInt);
      if (d !== 0n) return fraction(n, d);
    }
    if (/^[+-]?\d{1,5}(?:\.\d{1,4})?$/.test(normalized)) {
      const [integer, decimals = ""] = normalized.split(".");
      return fraction(BigInt(integer + decimals), 10n ** BigInt(decimals.length));
    }
    return null;
  }

  function format([n, d]) {
    return (d === 1n ? String(n) : n + "/" + d).replace("-", "−");
  }

  function equal(a, b) {
    return a[0] === b[0] && a[1] === b[1];
  }

  const machines = {
    a1: { symbol: "+1", name: "Ajouteur", detail: "Ajoute une unité", color: "amber", a: 1, b: 1, q: 1 },
    a2: { symbol: "+2", name: "Ajouteur", detail: "Ajoute deux unités", color: "amber", a: 1, b: 2, q: 1 },
    a3: { symbol: "+3", name: "Ajouteur", detail: "Ajoute trois unités", color: "amber", a: 1, b: 3, q: 1 },
    a6: { symbol: "+6", name: "Ajouteur", detail: "Ajoute six unités", color: "amber", a: 1, b: 6, q: 1 },
    s1: { symbol: "−1", name: "Retireur", detail: "Retire une unité", color: "rust", a: 1, b: -1, q: 1 },
    s3: { symbol: "−3", name: "Retireur", detail: "Retire trois unités", color: "rust", a: 1, b: -3, q: 1 },
    m2: { symbol: "×2", name: "Doubleur", detail: "Double le nombre", color: "mint", a: 2, b: 0, q: 1 },
    m3: { symbol: "×3", name: "Tripleur", detail: "Triple le nombre", color: "mint", a: 3, b: 0, q: 1 },
    d2: { symbol: "÷2", name: "Diviseur", detail: "Divise par deux", color: "violet", a: 1, b: 0, q: 2 },
    d3: { symbol: "÷3", name: "Diviseur", detail: "Divise par trois", color: "violet", a: 1, b: 0, q: 3 },
    neg: { symbol: "×(−1)", name: "Inverseur de signe", detail: "Prend l’opposé", color: "violet", a: -1, b: 0, q: 1 }
  };

  function apply(id, [n, d]) {
    const { a, b, q } = machines[id];
    return fraction(BigInt(a) * n + BigInt(b) * d, BigInt(q) * d);
  }

  function run(input, chain, laps = 1) {
    const passes = [];
    let current = input;
    for (let lap = 0; lap < laps; lap++) {
      const steps = [current];
      for (const id of chain) {
        current = apply(id, current);
        steps.push(current);
      }
      passes.push(steps);
    }
    return { input, output: current, passes };
  }

  function runCircuit(input, lines, merge) {
    const branches = lines.map(line => run(input, line).passes[0]);
    const [[a, b], [c, d]] = branches.map(pass => pass.at(-1));
    let output;
    switch (merge) {
      case "+": output = fraction(a * d + c * b, b * d); break;
      case "−": output = fraction(a * d - c * b, b * d); break;
      case "×": output = fraction(a * c, b * d); break;
      default: throw new RangeError("Fusion inconnue");
    }
    return { branches, output };
  }

  const chapters = ["L’atelier", "La manufacture", "La raffinerie", "Le laboratoire", "La centrale"];
  const orders = [
    {
      id: "premier-lot", chapter: 0, title: "Premier lot",
      brief: "Transforme 3 en 24.",
      hint: "Un nombre peut passer plusieurs fois dans le même type de machine. Essaie de fabriquer 6, puis de le doubler.",
      stock: ["a3", "m2", "m3"], lots: [["3", "24"]], min: 3, solution: ["a3", "m2", "m2"],
      lesson: ["Composer des transformations", "Chaque machine reçoit le résultat de la précédente. Avec +3, puis ×2, puis ×2, le lot devient successivement 3, 6, 12 et 24. On peut écrire ce trajet sous la forme ((3 + 3) × 2) × 2."]
    },
    {
      id: "serie", chapter: 0, title: "Production en série",
      brief: "Trois lots différents doivent emprunter la même chaîne. Fabrique toutes les sorties demandées.",
      hint: "Compare ce qu’on ajoute à chaque entrée. Cherche un réglage qui fonctionne pour les trois lots.",
      stock: ["a1", "a3", "m2"], lots: [["2", "6"], ["5", "9"], ["9", "13"]], min: 2, solution: ["a3", "a1"],
      lesson: ["Une règle pour plusieurs entrées", "Cette chaîne ajoute 4 à chaque nombre. Les entrées varient, mais le réglage reste le même. Elle représente la fonction x ↦ x + 4."]
    },
    {
      id: "ordre", chapter: 0, title: "Le bon ordre",
      brief: "L’usine a deux machines. Place-les dans le bon ordre pour livrer les deux lots.",
      hint: "Avec 4 en entrée, compare (4 + 3) × 2 et 4 × 2 + 3.",
      stock: ["a3", "m2"], lots: [["4", "14"], ["7", "20"]], max: 2, min: 2, solution: ["a3", "m2"],
      lesson: ["L’ordre des transformations", "Ajouter 3 puis doubler produit 2(x + 3). Doubler puis ajouter 3 produit 2x + 3. Ces résultats diffèrent de 3. Dans 2 × (x + 3), les parenthèses gardent la trace du premier passage."]
    },
    {
      id: "distributivite", chapter: 1, title: "Deux lignes, même sortie",
      brief: "La ligne témoin ajoute 3 puis double. Construis une autre ligne qui double d’abord et livre les mêmes résultats.",
      hint: "Chaque unité ajoutée avant le doubleur devient deux unités après le doubleur.",
      stock: ["m2", "a3", "a6"], reference: ["a3", "m2"], prefix: "m2", lots: [["1"], ["4"], ["8"]], min: 2, solution: ["m2", "a6"],
      lesson: ["Distributivité", "Doubler la somme de x et de 3, c’est doubler chacun des deux termes puis les additionner. Ainsi 2(x + 3) = 2x + 6 pour tout x. Les lots testent cette égalité sur quelques nombres. La distributivité l’explique pour tous."]
    },
    {
      id: "raccourci", chapter: 1, title: "Ligne compacte",
      brief: "La ligne témoin est encombrée. Livre les mêmes lots avec moins de machines.",
      hint: "Deux ajouts de 3 peuvent être regroupés. Deux doubleurs font-ils aussi un tripleur ?",
      stock: ["a3", "a6", "m2", "m3"], reference: ["a3", "a3", "m2"], lots: [["0"], ["3"], ["10"]], max: 2, min: 2, solution: ["a6", "m2"],
      lesson: ["Optimiser une chaîne", "Ajouter 3 deux fois revient à ajouter 6. Remplacer plusieurs étapes par une transformation équivalente réduit le nombre de machines sans changer les sorties."]
    },
    {
      id: "repartir", chapter: 2, title: "Partage exact",
      brief: "Divise les lots en deux. Même un lot impair doit être livré exactement.",
      hint: "Un lot de 3 peut donner une part de 3/2. Il n’y a pas d’arrondi.",
      stock: ["d2", "d3", "a1"], lots: [["6", "3"], ["3", "3/2"], ["9", "9/2"]], min: 1, solution: ["d2"],
      lesson: ["La fraction comme quotient", "Partager 3 en deux parts égales donne 3/2. C’est exactement 1,5. La fabrique conserve cette valeur jusqu’à la sortie, y compris si le dénominateur est différent de 2."]
    },
    {
      id: "portion", chapter: 2, title: "Deux tiers pour l’expédition",
      brief: "Pour chaque lot, expédie deux parts sur trois. Observe ce que deviennent les lots qui ne se divisent pas en trois entiers.",
      hint: "Fabrique un tiers, puis prends-en deux. Tu peux aussi doubler avant de diviser.",
      stock: ["d3", "d2", "m2", "a2"], lots: [["9", "6"], ["4", "8/3"], ["1", "2/3"]], min: 2, solution: ["d3", "m2"],
      lesson: ["Multiplier par une fraction", "Diviser par 3 puis doubler produit 2x/3. Doubler puis diviser par 3 donne la même valeur. Ici, les deux opérations multiplient le lot par un facteur constant, donc on peut échanger leur ordre."]
    },
    {
      id: "retour", chapter: 2, title: "Retour à l’envoyeur",
      brief: "Chaque lot a d’abord fait +3 puis ×2. Reconstitue les lots d’origine dans ta nouvelle chaîne.",
      hint: "Pour défaire deux transformations, commence par défaire la dernière.",
      stock: ["s3", "d2", "a3", "m2"], lots: [["14", "4"], ["24", "9"], ["9", "3/2"]], min: 2, solution: ["d2", "s3"],
      lesson: ["Fonction réciproque", "Pour annuler +3 puis ×2, il faut faire ÷2 puis −3. La réciproque de la chaîne x ↦ 2(x + 3) est y ↦ y/2 − 3. L’ordre s’inverse parce qu’on remonte le trajet à partir de la sortie."]
    },
    {
      id: "balance", chapter: 3, title: "Le lot immobile",
      brief: "La ligne est scellée. Change seulement le nombre d’entrée. Trouve le lot qui sort exactement comme il est entré.",
      hint: "La chaîne produit 2x − 3. Essaie 2, 3 et 4. Que doit vérifier le nombre pour ne pas changer ?",
      locked: ["m2", "s3"], inputs: ["0", "1", "2", "3", "4", "6"], min: 2, solution: ["m2", "s3"], input: "3",
      lesson: ["Point fixe", "Un point fixe d’une fonction f est un nombre x tel que f(x) = x. Ici 2x − 3 = x impose x = 3. Les machines agissent bien sur ce lot. C’est leur effet combiné qui le ramène à 3."]
    },
    {
      id: "ancrage", chapter: 3, title: "Point d’ancrage",
      brief: "Le lot 6 doit rester à 6. Les lots 4 et 8 doivent s’éloigner de 6. Respecte les trois cibles avec une seule chaîne.",
      hint: "Essaie de ramener le milieu des trois lots à 3 avant de doubler.",
      stock: ["m2", "a6", "s3", "d2"], lots: [["6", "6"], ["4", "2"], ["8", "10"]], min: 2, solution: ["s3", "m2"],
      lesson: ["S’éloigner d’un point fixe", "La chaîne x ↦ 2x − 6 fixe 6 et double l’écart signé à 6. En effet, (2x − 6) − 6 = 2(x − 6). Les lots 4 et 8 passent ainsi de deux à quatre unités d’écart."]
    },
    {
      id: "demi-tour", chapter: 3, title: "Demi-tour sur le tapis",
      brief: "Construis une ligne qui envoie 2 sur 4 et 4 sur 2. Surveille aussi le lot du milieu.",
      hint: "L’opposé renverse l’ordre des nombres. Quel ajout remet ensuite 2 et 4 aux bonnes places ?",
      stock: ["neg", "a6", "a3", "s3"], lots: [["2", "4"], ["4", "2"], ["3", "3"]], min: 2, solution: ["neg", "a6"],
      lesson: ["Symétrie et involution", "La transformation x ↦ 6 − x réfléchit chaque nombre autour de 3. Si tu la fais deux fois, 6 − (6 − x) redonne x. Une fonction qui est sa propre réciproque s’appelle une involution."]
    },
    {
      id: "relais", chapter: 4, title: "Le relais",
      brief: "Fabrique 48 à partir de 3. La même chaîne revient en boucle. Tu peux régler jusqu’à quatre passages.",
      hint: "Une seule machine ×2 suffit si le lot revient assez de fois à son entrée.",
      stock: ["a3", "m2", "m3"], lots: [["3", "48"], ["1", "16"]], maxLaps: 4, min: 1, solution: ["m2"], laps: 4,
      lesson: ["Itération et puissances", "Itérer, c’est réappliquer la même transformation au résultat précédent. Quatre passages par ×2 multiplient le lot par 2⁴ = 16. On compte une seule machine installée, même si elle travaille quatre fois."]
    },
    {
      id: "ping-pong", chapter: 4, title: "Ping-pong",
      brief: "Fais alterner 2 et 4. L’usine attend 4 au premier passage, 2 au deuxième, 4 au troisième et 2 au quatrième.",
      hint: "Réutilise la symétrie autour de 3. Une ligne qui laisse simplement le lot à 2 échouera dès le premier passage.",
      stock: ["neg", "a6", "a3", "m2", "d2"], lots: [["2", "2"]], checkpoints: ["4", "2", "4", "2"], maxLaps: 4, min: 2, solution: ["neg", "a6"], laps: 4,
      lesson: ["Période d’une orbite", "En partant de 2, la ligne x ↦ 6 − x donne 2, 4, 2, 4, … Le premier retour à 2 arrive au deuxième passage. L’orbite a donc une période de 2. Si on part de 3, le premier retour a lieu dès le premier passage."]
    },
    {
      id: "approche", chapter: 4, title: "Approche en douceur",
      brief: "Fais passer 10 par 6, puis par 4 et enfin par 3. Chaque sortie revient dans la même chaîne.",
      hint: "Partage en deux, puis ajoute toujours la même chose. Compare les écarts à 2 après chaque passage.",
      stock: ["d2", "a1", "a2", "s1"], lots: [["10", "3"]], checkpoints: ["6", "4", "3"], maxLaps: 4, min: 2, solution: ["d2", "a1"], laps: 3,
      lesson: ["Se rapprocher d’un point fixe", "La chaîne x ↦ x/2 + 1 fixe 2. À chaque passage, l’écart à 2 est divisé par deux. À partir de 10, on obtient 6, 4, 3, 5/2, … Les sorties se rapprochent de 2 sans l’atteindre en un nombre fini de passages."]
    },
    {
      id: "commission", chapter: 4, title: "Dernière commission",
      brief: "La même ligne doit traiter trois lots, dont un négatif. Cherche une chaîne courte et utilise au besoin la boucle.",
      hint: "Regarde le lot 0 aux passages successifs. Cherche une transformation qui double puis ajoute 1.",
      stock: ["a1", "a2", "m2", "m3", "s1", "d2"], lots: [["0", "7"], ["2", "23"], ["-1", "-1"]], maxLaps: 4, min: 2, solution: ["m2", "a1"], laps: 3,
      lesson: ["Composer puis itérer", "Un passage donne 2x + 1, deux donnent 4x + 3 et trois donnent 8x + 7. Le lot −1 reste inchangé. Une seule installation permet à la fois de traiter plusieurs entrées et de réutiliser ses machines."]
    },
    {
      id: "jumelles", chapter: 4, title: "Usines jumelles",
      brief: "La ligne témoin utilise trois machines. Trouve une ligne plus courte qui l’égale sur des lots entiers et fractionnaires.",
      hint: "Regarde ce que fait la ligne témoin à 0, puis l’écart entre les sorties de 0 et de 1.",
      stock: ["a1", "a2", "m2", "m3", "s1", "d2", "d3", "neg"], reference: ["a1", "m2", "s1"], lots: [["0"], ["1"], ["-3/2"], ["5"]], max: 2, min: 2, solution: ["m2", "a1"],
      lesson: ["Reconnaître deux lignes équivalentes", "La ligne témoin donne 2(x + 1) − 1 = 2x + 1. Deux transformations de la forme ax + b sont identiques si elles ont les mêmes coefficients. La sortie de 0 donne b et l’écart entre les sorties de 1 et 0 donne a."]
    }
  ];

  const MAX_CHAIN = 8;
  const SANDBOX_LAPS = 8;
  const STORAGE_KEY = "fabrique-nombres-v1";

  function expectedFor(order, input, goal) {
    return order.reference ? run(input, order.reference).output : parse(goal);
  }

  function assess(order, chain, laps = 1, selected = order.inputs?.[0]) {
    const lots = order.inputs ? [[selected, selected]] : order.lots;
    const rows = lots.map(([value, goal]) => {
      const input = parse(value);
      const expected = expectedFor(order, input, goal);
      const trace = run(input, chain, laps);
      return { ...trace, expected, match: equal(trace.output, expected) };
    });
    const checkpoints = order.checkpoints
      ? order.checkpoints.map((goal, i) => !!rows[0].passes[i] && equal(rows[0].passes[i].at(-1), parse(goal)))
      : [];
    const prefixValid = !order.prefix || chain[0] === order.prefix;
    const lapsValid = !order.checkpoints || laps === checkpoints.length;
    const success = chain.length > 0 && rows.every(row => row.match) && checkpoints.every(Boolean) && lapsValid && prefixValid;
    return { rows, checkpoints, success, prefixValid, lapsValid };
  }

  function fresh() {
    return { version: 1, mode: "campaign", level: 0, records: {}, drafts: {}, sandbox: { chain: [], laps: 1, input: "3" }, fast: false };
  }

  function cleanChain(chain, stock, cap) {
    return Array.isArray(chain) ? chain.filter(id => stock.includes(id)).slice(0, cap) : [];
  }

  function bound(value, min, max, fallback) {
    return Number.isInteger(value) ? Math.max(min, Math.min(max, value)) : fallback;
  }

  function restore(raw) {
    const base = fresh();
    if (!raw || raw.version !== 1) return base;
    let unlocked = 0;
    for (const [i, order] of orders.entries()) {
      if (i > unlocked) break;
      const best = raw.records?.[order.id];
      if (Number.isInteger(best) && best >= order.min && best <= (order.max || MAX_CHAIN)) {
        base.records[order.id] = best;
        unlocked = i + 1;
      }
      const draft = raw.drafts?.[order.id];
      if (draft && typeof draft === "object") {
        base.drafts[order.id] = {
          chain: order.locked ? [...order.locked] : cleanChain(draft.chain, order.stock, order.max || MAX_CHAIN),
          laps: bound(draft.laps, 1, order.maxLaps || 1, 1),
          input: order.inputs?.includes(draft.input) ? draft.input : order.inputs?.[0]
        };
      }
    }
    base.level = bound(raw.level, 0, Math.min(unlocked, orders.length - 1), 0);
    base.mode = raw.mode === "sandbox" ? "sandbox" : "campaign";
    base.fast = raw.fast === true;
    base.sandbox = {
      chain: cleanChain(raw.sandbox?.chain, Object.keys(machines), MAX_CHAIN),
      laps: bound(raw.sandbox?.laps, 1, SANDBOX_LAPS, 1),
      input: typeof raw.sandbox?.input === "string" && raw.sandbox.input.length <= 16 ? raw.sandbox.input : "3"
    };
    return base;
  }

  const api = { machines, chapters, orders, parse, format, apply, equal, run, runCircuit, assess, fresh, restore, MAX_CHAIN, SANDBOX_LAPS, STORAGE_KEY };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Fabrique = Object.freeze(api);
})(globalThis);
