import { createWeatherAnimation } from "./weather.js";

const weather = ["sunny", "windy", "cloudy", "raining", "snowing", "stormy"];
const card = document.querySelector(".card");
const scene = document.querySelector(".scene");
const word = document.querySelector("#weather-word");
const listen = document.querySelector("#listen");
const audioStatus = document.querySelector("#audio-status");
const voice = document.querySelector("#voice");
const dots = Array.from(document.querySelectorAll(".pagination button"));
const animation = createWeatherAnimation(scene.querySelector("canvas"));
let current = 0;
let playback = 0;
let touchStart;

function showAudioError() {
  audioStatus.textContent = "Le son est indisponible. Réessaie avec le bouton Écouter.";
  audioStatus.hidden = false;
}

function playVoice() {
  const request = ++playback;
  audioStatus.hidden = true;
  if (voice.error) voice.load();
  voice.currentTime = 0;
  voice.play().catch(error => {
    if (request === playback && error.name !== "AbortError") showAudioError();
  });
}

function select(index) {
  const next = (index + weather.length) % weather.length;
  if (next !== current) {
    dots[current].removeAttribute("aria-current");
    current = next;
    dots[current].setAttribute("aria-current", "true");
    const condition = weather[current];
    word.textContent = condition;
    card.dataset.weather = condition;
    animation.show(condition);
    voice.src = `assets/audio/${condition}.mp3`;
  }
  playVoice();
}

function updatePlayingState() {
  listen.toggleAttribute("data-playing", !voice.paused && !voice.ended);
}

for (const event of ["playing", "pause", "ended", "emptied", "error"]) {
  voice.addEventListener(event, updatePlayingState);
}

listen.addEventListener("click", playVoice);
document.querySelector("#previous").addEventListener("click", () => select(current - 1));
document.querySelector("#next").addEventListener("click", () => select(current + 1));
dots.forEach((dot, index) => dot.addEventListener("click", () => select(index)));

document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  select(current + direction);
});

scene.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.pointerType === "mouse") return;
  touchStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
  scene.setPointerCapture(event.pointerId);
});

scene.addEventListener("pointerup", event => {
  if (touchStart?.id !== event.pointerId) return;
  const dx = event.clientX - touchStart.x;
  const dy = event.clientY - touchStart.y;
  touchStart = undefined;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    select(current + (dx < 0 ? 1 : -1));
  }
});

scene.addEventListener("lostpointercapture", event => {
  if (touchStart?.id === event.pointerId) touchStart = undefined;
});
