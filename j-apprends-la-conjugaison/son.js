const AudioEngine = window.AudioContext || window.webkitAudioContext;
const buffers = new Map();
let engine;
let generation = 0;
let phraseSource;
let sequence;
const audioRoot = new URL('./assets/audio/', import.meta.url);

export function openSound() {
  if (!AudioEngine) return;
  engine ??= new AudioEngine();
  if (engine.state !== 'running') engine.resume().catch(() => {});
}

async function bufferFor(file) {
  if (!engine) return null;
  if (!buffers.has(file)) {
    const loading = fetch(new URL(file, audioRoot))
      .then(resp => {
        if (!resp.ok) throw new Error('Enregistrement indisponible');
        return resp.arrayBuffer();
      })
      .then(bytes => engine.decodeAudioData(bytes))
      .catch(error => {
        buffers.delete(file);
        throw error;
      });
    if (buffers.size >= 7) buffers.delete(buffers.keys().next().value);
    buffers.set(file, loading);
  }
  return buffers.get(file);
}

export function prepareSound(question) {
  if (question) bufferFor(question.audio[0]).catch(() => {});
}

export function stopSound() {
  generation += 1;
  if (phraseSource) {
    phraseSource.stop();
    phraseSource = null;
  }
  for (const note of sequence ?? []) {
    try { note.stop(); } catch {}
  }
  sequence = undefined;
}

function chime(correct) {
  const tones = correct ? [659.25, 880, 1174.66] : [659.25, 523.25];
  sequence = tones.map((frequency, index) => {
    const start = engine.currentTime + 0.02 + index * 0.067;
    const oscillator = engine.createOscillator();
    const envelope = engine.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(correct ? 0.052 : 0.031, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.20);
    oscillator.connect(envelope).connect(engine.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.21);
    return oscillator;
  });
}

export async function playPhrase(question, correct) {
  stopSound();
  openSound();
  if (!engine) return 'unavailable';
  const id = generation;
  const [file, start, duration] = question.audio;
  let timeout;
  try {
    const buffer = await Promise.race([
      bufferFor(file),
      new Promise(resolve => {timeout = setTimeout(() => resolve(null), 4200);}),
    ]);
    if (id !== generation) return 'cancelled';
    if (!buffer || engine.state !== 'running') return 'unavailable';
    if (typeof correct === 'boolean') chime(correct);
    const voice = engine.createBufferSource();
    voice.buffer = buffer;
    voice.connect(engine.destination);
    phraseSource = voice;
    return await new Promise(resolve => {
      const fallback = setTimeout(() => {
        if (phraseSource === voice) {
          phraseSource = null;
          voice.stop();
        }
        resolve('unavailable');
      }, (duration + 1.4) * 1000);
      voice.onended = () => {
        clearTimeout(fallback);
        if (phraseSource === voice) phraseSource = null;
        resolve(id === generation ? 'played' : 'cancelled');
      };
      voice.start(engine.currentTime + (typeof correct === 'boolean' ? 0.22 : 0.015), start, duration);
    });
  } catch {
    return 'unavailable';
  } finally {
    clearTimeout(timeout);
  }
}
