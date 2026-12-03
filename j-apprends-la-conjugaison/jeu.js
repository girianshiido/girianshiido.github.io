import {ask} from './dialogue.js';
import {openSound, playPhrase, prepareSound, stopSound} from './son.js';

const $ = selector => document.querySelector(selector);
const avatarOptions = [
  ['renard', 'Renard'], ['lapin', 'Lapin'], ['hibou', 'Hibou'], ['chat', 'Chat'],
  ['panda', 'Panda'], ['ecureuil', 'Écureuil'], ['herisson', 'Hérisson'],
  ['ours', 'Ours'], ['grenouille', 'Grenouille'], ['cavalier', 'Cavalier King Charles'],
];
const storageKey = 'conjugaison-profil-v1';
const soundKey = 'conjugaison-son-v1';
const maxLevel = 3;
const endings = ['e', 'es', 'ons', 'ez', 'ent'];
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
const corpus = fetch('./niveaux.json').then(response => {
  if (!response.ok) throw new Error('Le recueil de phrases est indisponible.');
  return response.json();
}).catch(() => null);

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function levelOf(record) {
  const level = record?.level;
  return Number.isInteger(level) && level >= 1 && level <= maxLevel ? level : 1;
}

let profile = read(storageKey);
if (!profile?.name || !avatarOptions.some(([id]) => id === profile.avatar)) profile = null;
if (profile) profile.level = levelOf(profile);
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
    const star = $('#profile-level');
    star.textContent = profile.level;
    star.setAttribute('aria-label', 'Niveau ' + profile.level);
    showAvatar(profile.avatar);
  }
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

function showProfile() {
  setScreen('profile', Boolean(profile));
  const field = $('#first-name');
  field.value = profile?.name ?? '';
  const grid = $('#avatar-grid');
  for (const [id, label] of avatarOptions) {
    const option = document.createElement('label');
    option.className = 'avatar-option';
    option.title = label;
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'avatar';
    radio.value = id;
    radio.checked = id === (profile?.avatar ?? 'renard');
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
    profile = {...profile, name, avatar: data.get('avatar'), level: levelOf(profile)};
    save(storageKey, profile);
    syncProfile();
    showHome();
  });
}

function showHome(focus = true) {
  game = null;
  stopSound();
  setScreen('home', focus);
  $('#greeting').textContent = profile.name;
  const best = [];
  if (Number.isInteger(profile.aide)) best.push('Avec aide ' + profile.aide + '/10');
  if (Number.isInteger(profile.libre)) best.push('Sans aide ' + profile.libre + '/10');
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

function drawRound(questions, level) {
  const selected = [];
  const usedVerbs = new Set();
  const candidates = shuffle(questions.filter(question => !lastRound.includes(question.text)));
  const people = [0, 1, 2, 3, 4, 5];
  const extraPeople = shuffle(people).slice(0, 4);
  const objects = level === 2 ? new Set([5, ...shuffle([0, 1, 3, 4]).slice(0, 2)]) : new Set();
  const hasObject = question => question.tail !== '.';
  const nominal = question => !/^(?:J[’e]|Tu|Il|Elle|Nous|Vous|Ils|Elles)$/i.test(question.subject);
  const draw = (person, fit = () => true) => {
    const question = candidates.find(item => item.person === person && !usedVerbs.has(item.verb) && fit(item));
    selected.push(question);
    usedVerbs.add(question.verb);
  };
  for (const person of people) {
    if (level === 2) {
      draw(person, item => hasObject(item) === objects.has(person) && ((person !== 2 && person !== 5) || nominal(item)));
    } else if (level === 3 && person >= 3) {
      draw(person, item => item.subject.includes(' et '));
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
  const level = profile.level;
  const banks = await corpus;
  if (!button.isConnected) return;
  const questions = banks?.[level];
  if (!questions) {
    const status = document.createElement('p');
    status.setAttribute('role', 'alert');
    status.className = 'hint';
    status.textContent = 'Les phrases sont indisponibles. Recharge le jeu lorsque la connexion est rétablie.';
    button.parentElement.after(status);
    return;
  }
  game = {mode, level, questions: drawRound(questions, level), answers: [], busy: false};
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
  if (!muted) {
    prepareSound(question);
    prepareSound(round.questions[position + 1]);
  }

  setScreen('game', false);
  $('#progress-label').textContent = 'Question ' + (position + 1) + ' sur 10';
  $('#screen-title').textContent = assisted ? 'Choisis la terminaison.' : 'Écris la terminaison.';
  $('#screen-title').focus({preventScroll: true});
  $('#infinitive').textContent = question.verb;
  $('#quit').addEventListener('click', () => leaveRound(showHome));
  for (let index = 0; index < 10; index++) {
    const status = index === position ? 'current' : index < position ? (round.answers[index].correct ? 'good' : 'bad') : '';
    $('#steps').append(makeSpan('step ' + status, ''));
  }

  const sentence = $('#sentence');
  const verb = makeSpan('verb-part', '');
  const stem = document.createTextNode(stemForEnding(question.verb, ''));
  sentence.append(question.prefix + question.subject + (question.elision ? '' : ' '), verb, question.tail);

  const choices = [];
  const validate = $('#validate');
  const target = assisted ? makeSpan('blank', '…') : document.createElement('input');
  let chosen = '';
  verb.append(stem, target);

  function chooseEnding(ending) {
    chosen = ending;
    stem.data = stemForEnding(question.verb, ending);
    validate.disabled = !ending;
  }

  if (assisted) {
    $('#options').setAttribute('role', 'group');
    $('#options').setAttribute('aria-label', 'Terminaisons proposées');
    for (const ending of endings) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'ending-choice';
      option.textContent = ending;
      option.setAttribute('aria-pressed', 'false');
      option.addEventListener('click', () => {
        chooseEnding(ending);
        for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === option));
        target.textContent = ending;
      });
      choices.push(option);
      $('#options').append(option);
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
      chooseEnding(target.value.trim().toLocaleLowerCase('fr-FR'));
    });
  }

  $('#question-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!chosen || round.busy) return;
    round.busy = true;
    const correct = chosen === question.ending;
    round.answers.push({question, chosen, correct});
    stem.data = question.stem;
    const solution = makeSpan('blank ' + (correct ? 'correct' : 'incorrect'), question.ending);
    target.replaceWith(solution);
    for (const choice of choices) {
      choice.disabled = true;
      if (choice.textContent === question.ending) choice.classList.add('is-correct');
      else if (choice.textContent === chosen) choice.classList.add('is-wrong');
    }
    validate.disabled = true;
    const feedback = $('#feedback');
    const lead = document.createElement('strong');
    lead.textContent = correct ? 'Bonne réponse !' : 'Réponse incorrecte.';
    feedback.classList.toggle('wrong', !correct);
    feedback.append(lead);
    if (!correct) {
      feedback.append(' La terminaison est « ' + question.ending + ' » (' + persons[question.person] + ').');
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
  const stored = read(storageKey);
  profile.level = Math.max(profile.level, levelOf(stored), Math.min(maxLevel, round.level + Number(points === 10)));
  profile[round.mode] = Math.max(profile[round.mode] ?? 0, stored?.[round.mode] ?? 0, points);
  save(storageKey, profile);
  syncProfile();
  $('#score').textContent = points + ' / 10';
  $('#score').setAttribute('aria-label', points + ' sur 10');
  $('#score-summary').textContent = points === 10 ? 'Toutes les terminaisons sont correctes.' :
    points === 0 ? 'Tu peux revoir les phrases et réécouter chaque réponse.' :
    points === 1 ? 'Tu as trouvé une bonne terminaison.' : 'Tu as trouvé ' + points + ' bonnes terminaisons.';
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
      correction.textContent = 'Ta réponse « ' + chosen + ' » · Terminaison attendue « ' + question.ending + ' »';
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
$('#edit-profile').addEventListener('click', () => leaveRound(showProfile));
$('#show-rules').addEventListener('click', () => $('#rules-dialog').showModal());
syncSound();
syncProfile();
if (profile) showHome(false);
else showProfile();
