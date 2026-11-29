(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const settingsKey = "fabrique-audio-v1";
  const tracks = {
    home: "./audio/lampes-de-veille.mp3",
    floor: "./audio/les-convoyeurs.mp3",
    network: "./audio/relais-de-cuivre.mp3"
  };
  let saved;
  try { saved = JSON.parse(localStorage.getItem(settingsKey)); } catch {}
  function gainValue(value, fallback) {
    if (!Number.isFinite(value)) return fallback;
    return Math.min(1, Math.max(0, value));
  }
  const preferences = {
    music: gainValue(saved?.music, .33),
    fx: gainValue(saved?.fx, .56),
    muted: saved?.muted === true
  };

  let context;
  let musicBus;
  let effectBus;
  let noise;
  let player;
  let pending;
  const buffers = new Map();
  const offsets = new Map();

  function storePreferences() {
    try { localStorage.setItem(settingsKey, JSON.stringify(preferences)); } catch {}
  }

  function getCurrentScene() {
    if (!byId("home").hidden) return "home";
    return byId("network-view").hidden ? "floor" : "network";
  }

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!context) {
      context = new Audio();
      musicBus = context.createGain();
      effectBus = context.createGain();
      musicBus.gain.value = preferences.muted ? 0 : preferences.music;
      effectBus.gain.value = preferences.muted ? 0 : preferences.fx;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.knee.value = 5;
      limiter.ratio.value = 8;
      limiter.attack.value = .003;
      limiter.release.value = .1;
      musicBus.connect(limiter);
      effectBus.connect(limiter);
      limiter.connect(context.destination);
    }
    if (context.state !== "running") context.resume().then(syncMusic, () => {});
    else syncMusic();
  }

  function retireMusic() {
    if (!player) return;
    const old = player;
    const now = context.currentTime;
    offsets.set(old.scene, (old.offset + now - old.started) % old.source.buffer.duration);
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setTargetAtTime(0, now, .12);
    old.source.stop(now + .42);
    player = null;
  }

  async function bufferFor(scene) {
    if (buffers.has(scene)) {
      const hit = buffers.get(scene);
      buffers.delete(scene);
      buffers.set(scene, hit);
      return hit;
    }
    const response = await fetch(tracks[scene]);
    if (!response.ok) throw new Error("Musique indisponible");
    const decoded = await context.decodeAudioData(await response.arrayBuffer());
    buffers.set(scene, decoded);
    // Keep the current and most recently visited room decoded.
    if (buffers.size > 2) buffers.delete(buffers.keys().next().value);
    return decoded;
  }

  async function syncMusic() {
    if (!context || context.state !== "running") return;
    if (preferences.muted || !preferences.music || document.hidden) {
      pending = null;
      retireMusic();
      return;
    }
    const scene = getCurrentScene();
    if (player?.scene === scene) {
      pending = null;
      return;
    }
    if (pending?.scene === scene) return;
    const request = { scene };
    pending = request;
    try {
      const buffer = await bufferFor(scene);
      if (pending !== request || getCurrentScene() !== scene || document.hidden) return;
      retireMusic();
      const source = context.createBufferSource();
      const gain = context.createGain();
      const now = context.currentTime;
      const offset = (offsets.get(scene) || 0) % buffer.duration;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + .32);
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain).connect(musicBus);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start(now, offset);
      player = { scene, source, gain, offset, started: now };
    } catch {
      // A missing track should not affect play or the separately generated effects.
      if (pending === request) retireMusic();
    } finally {
      if (pending === request) pending = null;
    }
  }

  function tone(type, pitch, end, duration, volume, delay = 0) {
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const env = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(pitch, start);
    osc.frequency.exponentialRampToValueAtTime(end, start + duration);
    env.gain.setValueAtTime(.0001, start);
    env.gain.exponentialRampToValueAtTime(volume, start + .009);
    env.gain.exponentialRampToValueAtTime(.0001, start + duration);
    osc.connect(env).connect(effectBus);
    osc.onended = () => { osc.disconnect(); env.disconnect(); };
    osc.start(start);
    osc.stop(start + duration + .01);
  }

  function metal(frequency, duration, amount, delay = 0) {
    if (!noise) {
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * .25), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const at = context.currentTime + delay;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const env = context.createGain();
    source.buffer = noise;
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = 1.8;
    env.gain.setValueAtTime(.0001, at);
    env.gain.exponentialRampToValueAtTime(amount, at + .006);
    env.gain.exponentialRampToValueAtTime(.0001, at + duration);
    source.connect(filter).connect(env).connect(effectBus);
    source.onended = () => { source.disconnect(); filter.disconnect(); env.disconnect(); };
    source.start(at);
    source.stop(at + duration);
  }

  const machineTones = { amber: [450, 320], mint: [590, 475], violet: [760, 485], rust: [325, 203] };
  let lastMachine = -Infinity;
  const cues = {
    install() {
      metal(1230, .11, .36);
      tone("triangle", 209, 99, .17, .24);
      tone("sine", 610, 462, .13, .10, .02);
    },
    remove() {
      metal(1530, .085, .27);
      tone("triangle", 330, 155, .13, .17);
    },
    launch() {
      tone("triangle", 115, 275, .22, .19);
      metal(740, .18, .21, .04);
      tone("sine", 440, 440, .17, .13, .13);
    },
    pause() {
      tone("triangle", 240, 89, .16, .16);
      metal(900, .10, .19, .04);
    },
    machine(color) {
      if (context.currentTime - lastMachine < .09) return;
      lastMachine = context.currentTime;
      const [pitch, lower] = machineTones[color] || machineTones.amber;
      metal(pitch * 2.75, .10, .25);
      tone("triangle", pitch, lower, .12, .11);
    },
    merge() {
      metal(1370, .13, .26);
      tone("sine", 329.63, 329.63, .22, .13);
      tone("sine", 493.88, 493.88, .22, .10, .057);
    },
    deliver() {
      tone("sine", 522, 522, .17, .12);
      tone("triangle", 659, 659, .21, .09, .05);
    },
    success() {
      [392, 493.88, 587.33, 783.99].forEach((pitch, i) =>
        tone(i === 0 ? "triangle" : "sine", pitch, pitch, .32, .17 - i * .02, .083 * i));
    },
    miss() {
      tone("triangle", 241, 186, .18, .15);
      tone("sine", 147, 113, .23, .17, .13);
    }
  };

  function play(name, detail) {
    if (!context || context.state !== "running" || preferences.muted || !preferences.fx || document.hidden) return;
    cues[name]?.(detail);
  }

  function refreshSettings() {
    for (const track of ["music", "fx"]) {
      const percent = Math.round(preferences[track] * 100);
      byId(track + "-level").value = percent;
      byId(track + "-percent").textContent = percent + " %";
    }
    byId("mute-sound").setAttribute("aria-pressed", String(preferences.muted));
    byId("mute-sound").textContent = preferences.muted ? "Rétablir le son" : "Couper le son";
  }

  function applySettings() {
    refreshSettings();
    storePreferences();
    if (context) {
      const now = context.currentTime;
      musicBus.gain.setTargetAtTime(preferences.muted ? 0 : preferences.music, now, .07);
      effectBus.gain.setTargetAtTime(preferences.muted ? 0 : preferences.fx, now, .03);
      syncMusic();
    }
  }

  function openSettings() {
    refreshSettings();
    byId("sound-dialog").showModal();
  }

  for (const track of ["music", "fx"]) {
    byId(track + "-level").addEventListener("input", event => {
      preferences[track] = Number(event.target.value) / 100;
      applySettings();
    });
  }
  byId("fx-level").addEventListener("change", () => play("install"));
  byId("mute-sound").addEventListener("click", () => {
    preferences.muted = !preferences.muted;
    applySettings();
  });
  byId("title-sound").addEventListener("click", openSettings);
  byId("game-sound").addEventListener("click", openSettings);
  for (const type of ["click", "keydown"]) {
    document.addEventListener(type, event => {
      if (event.isTrusted && (!context || context.state !== "running")) unlock();
    }, { capture: true });
  }
  document.addEventListener("visibilitychange", syncMusic);
  const changes = new MutationObserver(syncMusic);
  for (const area of ["home", "network-view"]) {
    changes.observe(byId(area), { attributes: true, attributeFilter: ["hidden"] });
  }
  window.FabriqueSound = Object.freeze({ play });
})();
