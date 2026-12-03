const key = 'conjugaison-joueurs-v2';
const legacyKey = 'conjugaison-profil-v1';
export const levelsPerTense = 3;
export const totalStars = 2 * levelsPerTense;
let memory;

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function write(state) {
  memory = state;
  try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
}

function roster() {
  const saved = read(key);
  if (saved?.players) return saved;
  if (memory) return memory;
  const legacy = read(legacyKey);
  const state = {active: null, players: []};
  if (legacy?.name && legacy.avatar) {
    const {name, avatar, aide, libre} = legacy;
    const stars = Number.isInteger(legacy.level) ? Math.min(2, Math.max(0, legacy.level - 1)) : 0;
    const player = {id: 'premier-joueur', name, avatar, stars, tense: 'present', revision: 0, aide, libre};
    state.active = player.id;
    state.players.push(player);
  }
  write(state);
  return state;
}

export function listPlayers() {
  return roster().players;
}

export function currentPlayer() {
  const {active, players} = roster();
  return players.find(player => player.id === active) ?? null;
}

export function selectPlayer(id) {
  const state = roster();
  const player = state.players.find(player => player.id === id);
  if (!player) return null;
  write({...state, active: id});
  return player;
}

export function createPlayer(name, avatar) {
  const state = roster();
  const player = {id: crypto.randomUUID(), name, avatar, stars: 0, tense: 'present', revision: 0};
  write({active: player.id, players: [...state.players, player]});
  return player;
}

export function updatePlayer(id, update) {
  const state = roster();
  const index = state.players.findIndex(player => player.id === id);
  if (index < 0) return null;
  const players = state.players.slice();
  players[index] = update(players[index]);
  write({...state, players});
  return players[index];
}

export function levelFor(player, tense) {
  return Math.min(levelsPerTense, Math.max(1, player.stars - (tense === 'futur' ? levelsPerTense : 0) + 1));
}

export function scoreRound(player, round, points) {
  if (player.revision !== round.revision) return player;
  const earned = round.level + (round.tense === 'futur' ? levelsPerTense : 0);
  const stars = points === 10 && earned === player.stars + 1 ? earned : player.stars;
  return {...player, stars, [round.mode]: Math.max(player[round.mode] ?? 0, points)};
}

export function resetPlayer(player) {
  const {id, name, avatar, revision} = player;
  return {id, name, avatar, revision: revision + 1, stars: 0, tense: 'present'};
}
