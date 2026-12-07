import {ask} from './dialogue.js';
import {openSound, playPhrase, prepareSound, stopSound} from './son.js';
import {createPlayer, currentPlayer, levelFor, levelsPerTense, listPlayers, resetPlayer, scoreRound, selectPlayer, updatePlayer} from './joueurs.js';

const $ = selector => document.querySelector(selector);
const avatarOptions = [
  ['renard', 'Renard'], ['lapin', 'Lapin'], ['hibou', 'Hibou'], ['chat', 'Chat'],
  ['panda', 'Panda'], ['ecureuil', 'Écureuil'], ['herisson', 'Hérisson'],
  ['ours', 'Ours'], ['grenouille', 'Grenouille'], ['cavalier', 'Cavalier King Charles'],
];
const soundKey = 'conjugaison-son-v1';
const personEndings = {
  present: ['e', 'es', 'e', 'ons', 'ez', 'ent'],
  futur: ['ai', 'as', 'a', 'ons', 'ez', 'ont'],
};
const persons = [
  'première personne du singulier', 'deuxième personne du singulier',
  'troisième personne du singulier', 'première personne du pluriel',
  'deuxième personne du pluriel', 'troisième personne du pluriel',
];
const speakerStart = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3z"/>';
const speaker = speakerStart + '<path d="M16 9a4 4 0 0 1 0 6m2.8-8.5a7.5 7.5 0 0 1 0 11"/></svg>';
const mutedSpeaker = speakerStart + '<path d="m16 10 5 5m0-5-5 5"/></svg>';
const screen = $('#screen');
const avatarImage = $('#portrait');
const tenseSelector = $('#tense-selector');
const corpora = new Map();

function corpusFor(tense) {
  if (!corpora.has(tense)) {
    corpora.set(tense, fetch('./niveaux-' + tense + '.json').then(response => {
      if (!response.ok) throw new Error('Le recueil de phrases est indisponible.');
      return response.json();
    }).catch(() => {
      corpora.delete(tense);
      return null;
    }));
  }
  return corpora.get(tense);
}

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
let profile = currentPlayer();
let muted = read(soundKey) === true;
let game = null;
let lastRound = [];

function setScreen(template, focus = true) {
  screen.replaceChildren($('#' + template + '-template').content.cloneNode(true));
  if (focus) $('#screen-title').focus({preventScroll: true});
}

function showAvatar(id) {
  avatarImage.src = 'assets/' + id + '.webp';
}

function syncProfile() {
  $('#cover-profile').hidden = !profile;
  if (profile) {
    $('#profile-name').textContent = profile.name;
    const stars = $('#profile-level');
    stars.hidden = profile.stars === 0;
    stars.replaceChildren(...Array.from({length: profile.stars}, () => makeSpan('earned-star', '')));
    stars.setAttribute('aria-label', profile.stars + (profile.stars === 1 ? ' étoile' : ' étoiles'));
    showAvatar(profile.avatar);
  }
  const future = profile?.tense === 'futur';
  const switchable = profile?.stars >= levelsPerTense;
  const title = future ? 'Le futur' : 'Le présent';
  tenseSelector.disabled = !switchable;
  tenseSelector.dataset.tense = future ? 'futur' : 'present';
  tenseSelector.setAttribute('aria-label', switchable ? title + (future ? ' · Revenir au présent' : ' · Passer au futur') : title);
  $('#tense-name').textContent = title;
  $('#tense-chip').textContent = future ? '-ai' : '-e';
  $('#footer-tense').textContent = future ? 'Futur simple de l’indicatif' : 'Présent de l’indicatif';
}

function syncSound() {
  const button = $('#sound');
  button.innerHTML = muted ? mutedSpeaker : speaker;
  const label = muted ? 'Activer le son' : 'Couper le son';
  button.setAttribute('aria-label', label);
  button.title = label;
  for (const control of screen.querySelectorAll('.review-sound')) control.disabled = muted;
}

$('#sound').addEventListener('click', () => {
  muted = !muted;
  save(soundKey, muted);
  syncSound();
  if (muted) stopSound();
  else {
    openSound();
    if (game) prepareSound(game.questions[game.answers.length]);
  }
});

function showProfile(creating = !profile) {
  setScreen('profile', Boolean(profile));
  const active = profile;
  const edited = creating ? null : active;
  $('#screen-title').textContent = creating ? 'Crée ton profil' : 'Ton profil';
  const field = $('#first-name');
  field.value = edited?.name ?? '';
  showAvatar(edited?.avatar ?? 'renard');
  const grid = $('#avatar-grid');
  for (const [id, label] of avatarOptions) {
    const option = document.createElement('label');
    option.className = 'avatar-option';
    option.title = label;
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'avatar';
    radio.value = id;
    radio.checked = id === (edited?.avatar ?? 'renard');
    radio.setAttribute('aria-label', label);
    const portrait = document.createElement('img');
    portrait.src = 'assets/' + id + '.webp';
    portrait.alt = '';
    portrait.width = 100;
    portrait.height = 100;
    radio.addEventListener('change', () => showAvatar(id));
    option.append(radio, portrait);
    grid.append(option);
  }
  field.addEventListener('input', () => field.setCustomValidity(''));
  $('#profile-form').addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = data.get('name').trim();
    if (!name) {
      field.setCustomValidity('Entre ton prénom.');
      field.reportValidity();
      return;
    }
    const avatar = data.get('avatar');
    profile = creating ? createPlayer(name, avatar) : updatePlayer(edited.id, player => ({...player, name, avatar}));
    syncProfile();
    showHome();
  });

  if (active) {
    $('#player-tools').hidden = false;
    $('#new-player').hidden = creating;
    $('#reset-player').hidden = creating;
    $('#new-player').addEventListener('click', () => showProfile(true));
    $('#cancel-profile').addEventListener('click', showHome);
    $('#reset-player').addEventListener('click', () => eraseProgress(active));
    for (const other of listPlayers().filter(player => player.id !== active.id)) {
      const option = document.createElement('button');
      option.type = 'button';
      const portrait = document.createElement('img');
      portrait.src = 'assets/' + other.avatar + '.webp';
      portrait.alt = '';
      option.append(portrait, other.name);
      option.addEventListener('click', () => {
        profile = selectPlayer(other.id);
        lastRound = [];
        showHome();
      });
      $('#player-list').append(option);
    }
  }
}

async function eraseProgress(player) {
  if (!await ask({
    title: 'Effacer la partie ?',
    description: 'Les étoiles et les scores de ' + player.name + ' seront effacés. Son prénom et son avatar seront conservés.',
    accept: 'Effacer',
  })) return;
  profile = updatePlayer(player.id, resetPlayer);
  lastRound = [];
  showHome();
}

function showHome(focus = true) {
  game = null;
  stopSound();
  syncProfile();
  setScreen('home', focus);
  $('#greeting').textContent = profile.name;
  const best = [];
  if (Number.isInteger(profile.aide)) best.push('Avec aide ' + profile.aide + '/10');
  if (Number.isInteger(profile.libre)) best.push('Sans aide ' + profile.libre + '/10');
  if (Number.isInteger(profile.sujet)) best.push('Sujet ' + profile.sujet + '/10');
  if (best.length) {
    $('#best').textContent = 'Meilleurs scores · ' + best.join(' · ');
    $('#best').hidden = false;
  }
  for (const button of screen.querySelectorAll('[data-mode]')) {
    button.addEventListener('click', () => start(button.dataset.mode, button));
  }
}

function shuffle(items) {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function subjectChoices(question, pools, tense) {
  const forms = personEndings[tense];
  // « Je » et « il/elle/on » peuvent s’accorder avec la même graphie au présent.
  const wrongPeople = shuffle(forms.map((_, person) => person)
    .filter(person => forms[person] !== question.ending)).slice(0, 3);
  const wrong = wrongPeople.map(person => {
    const subject = shuffle(pools[person])[0];
    if (person !== 0) return subject;
    return subject[0] + (/^[aâeéèêiouy]/u.test(question.verb) ? '’' : 'e');
  });
  return shuffle([question.subject, ...wrong]);
}

function drawRound(questions, level) {
  const selected = [];
  const usedVerbs = new Set();
  const candidates = shuffle(questions.filter(question => !lastRound.includes(question.text)));
  const people = [0, 1, 2, 3, 4, 5];
  const extraPeople = shuffle(people).slice(0, level === 2 ? 3 : 4);
  const objects = level === 2 ? new Set([5, ...shuffle([0, 1, 3, 4]).slice(0, 2)]) : new Set();
  const hasObject = question => question.tail !== '.';
  const on = question => question.subject.toLowerCase() === 'on';
  const nominal = question => !/^(?:J[’e]|Tu|Il|Elle|On|Nous|Vous|Ils|Elles)$/i.test(question.subject);
  const draw = (person, fit = () => true) => {
    const question = candidates.find(item => item.person === person && !usedVerbs.has(item.verb) && fit(item));
    selected.push(question);
    usedVerbs.add(question.verb);
  };
  if (level === 2) draw(2, item => on(item) && !hasObject(item));
  for (const person of people) {
    if (level === 2) {
      draw(person, item => hasObject(item) === objects.has(person) && ((person !== 2 && person !== 5) || nominal(item)));
    } else if (level === 3 && person >= 3) {
      draw(person, item => item.subject.includes(' et '));
    } else if (person === 2) {
      draw(person, on);
    } else {
      draw(person);
    }
  }
  for (const [index, person] of extraPeople.entries()) {
    if (level === 2) draw(person, item => hasObject(item) === (index === 0));
    else draw(person);
  }
  lastRound = selected.map(question => question.text);
  return shuffle(selected);
}

async function start(mode, button) {
  const siblings = screen.querySelectorAll('[data-mode], #replay, #change-mode');
  for (const entry of siblings) entry.disabled = true;
  if (!muted) openSound();
  profile = listPlayers().find(player => player.id === profile.id) ?? profile;
  const {tense, id, revision} = profile;
  const level = levelFor(profile, tense);
  const banks = await corpusFor(tense);
  if (!button.isConnected) return;
  const questions = banks?.[level];
  if (!questions) {
    for (const entry of siblings) entry.disabled = false;
    if ($('#bank-error')) return;
    const status = document.createElement('p');
    status.id = 'bank-error';
    status.setAttribute('role', 'alert');
    status.className = 'hint';
    status.textContent = 'Les phrases sont indisponibles. Recharge le jeu lorsque la connexion est rétablie.';
    button.parentElement.after(status);
    return;
  }
  $('#bank-error')?.remove();
  const subjects = mode === 'sujet'
    ? persons.map((_, person) => [...new Set(questions.filter(item => item.person === person).map(item => item.subject))])
    : null;
  game = {mode, level, tense, playerId: id, revision, questions: drawRound(questions, level), subjects, answers: [], busy: false};
  showQuestion();
}

function makeSpan(className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}

function stemForEnding(infinitive, ending) {
  const stem = infinitive.slice(0, -2);
  if (!/^[aou]/.test(ending)) return stem;
  if (stem.endsWith('g')) return stem + 'e';
  if (stem.endsWith('c')) return stem.slice(0, -1) + 'ç';
  return stem;
}

function showQuestion() {
  const round = game;
  const position = round.answers.length;
  const question = round.questions[position];
  const assisted = round.mode === 'aide';
  const subjectMode = round.mode === 'sujet';
  const expected = subjectMode ? question.subject : question.ending;
  if (!muted) {
    prepareSound(question);
    prepareSound(round.questions[position + 1]);
  }

  setScreen('game', false);
  $('#progress-label').textContent = 'Question ' + (position + 1) + ' sur 10';
  $('#screen-title').textContent = subjectMode ? 'Choisis le sujet.' : assisted ? 'Choisis la terminaison.' : 'Écris la terminaison.';
  $('#screen-title').focus({preventScroll: true});
  $('#infinitive').textContent = question.verb;
  $('#quit').addEventListener('click', () => leaveRound(showHome));
  for (let index = 0; index < 10; index++) {
    const status = index === position ? 'current' : index < position ? (round.answers[index].correct ? 'good' : 'bad') : '';
    $('#steps').append(makeSpan('step ' + status, ''));
  }

  const sentence = $('#sentence');
  const verb = makeSpan('verb-part', '');
  const displayStem = ending => round.tense === 'futur' ? question.stem : stemForEnding(question.verb, ending);
  const stem = document.createTextNode(subjectMode ? question.stem + question.ending : displayStem(''));
  verb.append(stem);
  const choices = [];
  const validate = $('#validate');
  const target = assisted || subjectMode ? makeSpan('blank', '…') : document.createElement('input');
  const subjectSpace = document.createTextNode(' ');
  let chosen = '';
  if (subjectMode) {
    sentence.append(question.prefix, target, subjectSpace, verb, question.tail);
  } else {
    verb.append(target);
    sentence.append(question.prefix + question.subject + (question.elision ? '' : ' '), verb, question.tail);
  }

  function choose(answer) {
    chosen = answer;
    if (subjectMode) subjectSpace.data = answer.endsWith('’') ? '' : ' ';
    else stem.data = displayStem(answer);
    validate.disabled = !answer;
  }

  if (assisted || subjectMode) {
    const options = $('#options');
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', subjectMode ? 'Sujets proposés' : 'Terminaisons proposées');
    options.classList.toggle('subject-options', subjectMode);
    options.classList.toggle('six', assisted && round.tense === 'futur');
    const offered = subjectMode ? subjectChoices(question, round.subjects, round.tense) : [...new Set(personEndings[round.tense])];
    for (const answer of offered) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = subjectMode ? 'ending-choice subject-choice' : 'ending-choice';
      option.textContent = answer;
      option.setAttribute('aria-pressed', 'false');
      option.addEventListener('click', () => {
        choose(answer);
        for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === option));
        target.textContent = answer;
      });
      choices.push(option);
      options.append(option);
    }
  } else {
    target.type = 'text';
    target.className = 'ending-input';
    target.maxLength = 12;
    target.setAttribute('aria-label', 'Terminaison du verbe ' + question.verb);
    target.setAttribute('aria-describedby', 'infinitive');
    target.placeholder = '…';
    target.autocomplete = 'off';
    target.autocapitalize = 'none';
    target.spellcheck = false;
    target.addEventListener('input', () => {
      choose(target.value.trim().toLocaleLowerCase('fr-FR'));
    });
  }

  $('#question-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!chosen || round.busy) return;
    round.busy = true;
    const correct = chosen === expected;
    round.answers.push({question, chosen, correct});
    if (subjectMode) subjectSpace.data = question.elision ? '' : ' ';
    else stem.data = question.stem;
    const solution = makeSpan('blank ' + (correct ? 'correct' : 'incorrect'), expected);
    target.replaceWith(solution);
    for (const choice of choices) {
      choice.disabled = true;
      if (choice.textContent === expected) choice.classList.add('is-correct');
      else if (choice.textContent === chosen) choice.classList.add('is-wrong');
    }
    validate.disabled = true;
    const feedback = $('#feedback');
    const lead = document.createElement('strong');
    lead.textContent = correct ? 'Bonne réponse !' : 'Réponse incorrecte.';
    feedback.classList.toggle('wrong', !correct);
    feedback.append(lead);
    if (!correct) {
      feedback.append((subjectMode ? ' Le sujet est « ' : ' La terminaison est « ') + expected + ' » (' + persons[question.person] + ').');
    }

    const audio = muted ? 'muted' : await playPhrase(question, correct);
    if (game !== round) return;
    if (audio === 'unavailable') feedback.append(' Lecture audio indisponible.');
    const wait = audio === 'played' ? 1000 : correct ? 1000 : 2400;
    setTimeout(() => {
      if (game !== round) return;
      round.busy = false;
      if (round.answers.length === 10) showResult(round);
      else showQuestion();
    }, wait);
  });
}

async function leaveRound(destination) {
  if (game && !await ask({
    title: 'Quitter la partie ?',
    description: 'La partie en cours se terminera sans enregistrer le score.',
    accept: 'Quitter',
  })) return;
  game = null;
  stopSound();
  destination();
}

function showResult(round) {
  game = null;
  setScreen('result');
  const points = round.answers.filter(answer => answer.correct).length;
  const subjectMode = round.mode === 'sujet';
  profile = updatePlayer(round.playerId, player => scoreRound(player, round, points));
  syncProfile();
  $('#score').textContent = points + ' / 10';
  $('#score').setAttribute('aria-label', points + ' sur 10');
  $('#score-summary').textContent = points === 10 ? (subjectMode ? 'Tous les sujets sont corrects.' : 'Toutes les terminaisons sont correctes.') :
    points === 0 ? 'Tu peux revoir les phrases et réécouter chaque réponse.' :
    points === 1 ? 'Tu as trouvé une bonne réponse.' : 'Tu as trouvé ' + points + ' bonnes réponses.';
  $('#replay').addEventListener('click', event => start(round.mode, event.currentTarget));
  $('#change-mode').addEventListener('click', () => showHome());
  for (const {question, chosen, correct} of round.answers) {
    const line = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'review-row';
    const copy = document.createElement('div');
    const mark = makeSpan('review-mark' + (correct ? '' : ' wrong'), correct ? '✓' : '×');
    mark.setAttribute('aria-label', correct ? 'Correct' : 'Incorrect');
    copy.append(mark, question.text);
    if (!correct) {
      const correction = document.createElement('small');
      const expected = subjectMode ? question.subject : question.ending;
      correction.textContent = 'Ta réponse « ' + chosen + ' » · ' +
        (subjectMode ? 'Sujet attendu' : 'Terminaison attendue') + ' « ' + expected + ' »';
      copy.append(correction);
    }
    const listen = document.createElement('button');
    listen.type = 'button';
    listen.className = 'review-sound';
    listen.disabled = muted;
    listen.innerHTML = speaker;
    listen.setAttribute('aria-label', 'Écouter : ' + question.text);
    listen.addEventListener('click', async () => {
      listen.title = '';
      if (await playPhrase(question) === 'unavailable') {
        listen.title = 'Lecture audio indisponible';
        listen.setAttribute('aria-label', 'Lecture audio indisponible. Réessayer : ' + question.text);
      }
    });
    row.append(copy, listen);
    line.append(row);
    $('#review').append(line);
  }
}

document.addEventListener('conjugaison:update', event => {
  event.detail.canContinue = !game || !game.busy;
  event.detail.mustConfirm = Boolean(game);
});
function switchTense(tense) {
  if (!profile || profile.stars < levelsPerTense || profile.tense === tense || $('#dialog').open) return;
  leaveRound(() => {
    profile = updatePlayer(profile.id, player => ({...player, tense}));
    lastRound = [];
    showHome();
    tenseSelector.focus({preventScroll: true});
  });
}

let swipeStart;
let swipeAt = -Infinity;
tenseSelector.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || tenseSelector.disabled) return;
  swipeStart = {x: event.clientX, y: event.clientY, id: event.pointerId};
  tenseSelector.setPointerCapture(event.pointerId);
});
tenseSelector.addEventListener('pointercancel', () => {swipeStart = null;});
tenseSelector.addEventListener('pointerup', event => {
  if (swipeStart?.id !== event.pointerId) return;
  const horizontal = event.clientX - swipeStart.x;
  const vertical = event.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(horizontal) < 34 || Math.abs(horizontal) <= Math.abs(vertical) * 1.3) return;
  swipeAt = performance.now();
  switchTense(horizontal < 0 ? 'futur' : 'present');
});
tenseSelector.addEventListener('click', event => {
  if (event.detail === 0 || performance.now() - swipeAt > 400) {
    switchTense(profile?.tense === 'futur' ? 'present' : 'futur');
  }
});
tenseSelector.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  switchTense(event.key === 'ArrowRight' ? 'futur' : 'present');
});

$('#edit-profile').addEventListener('click', () => leaveRound(() => showProfile()));
$('#show-rules').addEventListener('click', () => $('#rules-dialog').showModal());
syncSound();
syncProfile();
if (profile) showHome(false);
else showProfile();
