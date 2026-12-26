// WebAudio synth. No files. Created on first pointerdown.
let ctx = null;
let master = null;
const MAX_VOICES = 6;
let muted = false;
// Active voices tracked by their end time, so a stuck counter can never block sound.
let activeVoices = [];

function pruneVoices() {
  if (!ctx) return;
  const now = ctx.currentTime;
  activeVoices = activeVoices.filter((end) => end > now - 0.02);
}

export function setMuted(value) {
  muted = !!value;
  if (master) master.gain.value = muted ? 0 : 0.3;
}

export function suspendAudio() {
  try {
    if (ctx && ctx.state === 'running') ctx.suspend();
  } catch {}
}

export function resumeAudio() {
  try {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      ctx.resume();
    }
  } catch {}
}

export function isMuted() {
  return muted;
}

export function getCtx() {
  return ctx;
}

export function ensureAudio() {
  if (ctx) {
    // self-heal: if a context exists but is suspended, try to resume it
    try { if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume(); } catch {}
    return ctx;
  }
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.3;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

function voiceCount() {
  pruneVoices();
  return activeVoices.length;
}

function trackVoice(dur, delay = 0) {
  if (!ctx) return;
  const end = ctx.currentTime + (delay || 0) + (dur || 0) + 0.05;
  activeVoices.push(end);
}

function voice(kind, freq, dur, gain, sweep, delay = 0) {
  if (!ctx || muted) return;
  pruneVoices();
  if (activeVoices.length >= MAX_VOICES) return;
  trackVoice(dur, delay);
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = kind;
  osc.frequency.setValueAtTime(freq, t);
  if (sweep) osc.frequency.exponentialRampToValueAtTime(Math.max(1, sweep), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t);
  osc.stop(t + dur);
  osc.onended = () => {
    try { osc.disconnect(); g.disconnect(); } catch {}
  };
}

function noise(dur, filterFreq, gain, delay = 0) {
  if (!ctx || muted) return;
  pruneVoices();
  if (activeVoices.length >= MAX_VOICES) return;
  trackVoice(dur, delay);
  const t = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filt = ctx.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filt);
  filt.connect(g);
  g.connect(master);
  src.start(t);
  src.stop(t + dur);
  src.onended = () => {
    try { src.disconnect(); filt.disconnect(); g.disconnect(); } catch {}
  };
}

export function audioDebug() {
  pruneVoices();
  return {
    state: ctx ? ctx.state : 'none',
    voices: activeVoices.length,
    muted,
  };
}

export function soundGem(color, chainLen) {
  const notes = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880];
  const idx = Math.max(0, Math.min(9, (chainLen || 0) - 1));
  const f = notes[idx];
  voice('triangle', f, 0.12, 0.25, null);
}

export function soundChainBreak() {
  voice('sawtooth', 440, 0.25, 0.2, 110);
}

export function soundDirt() {
  noise(0.07, 800, 0.12);
}

export function soundRock() {
  noise(0.12, 300, 0.18);
}

export function soundRumble() {
  noise(0.3, 180, 0.22);
  voice('sine', 60, 0.3, 0.12, 30);
}

export function soundRockfall() {
  noise(0.25, 1200, 0.22);
  voice('sawtooth', 220, 0.25, 0.15, 55);
}

export function soundBank() {
  voice('square', 659, 0.1, 0.22, null);
  voice('square', 880, 0.12, 0.2, null, 0.08);
  voice('triangle', 1047, 0.18, 0.18, null, 0.18);
}

export function soundPickup() {
  voice('sine', 784, 0.1, 0.2, null);
  voice('sine', 988, 0.12, 0.18, null, 0.08);
}

export function soundCrack(hits) {
  const f = 220 + (hits || 1) * 90;
  noise(0.08, f, 0.16);
  voice('square', f, 0.06, 0.12, f * 0.5);
}

export function soundBattery() {
  voice('sine', 523, 0.12, 0.2, null);
  voice('sine', 659, 0.12, 0.2, null, 0.1);
  voice('sine', 784, 0.15, 0.2, null, 0.2);
}

export function soundHeartbeat() {
  voice('sine', 52, 0.18, 0.12, 48);
  voice('sine', 78, 0.12, 0.08, null, 0.05);
}

export function soundChainMilestone(n) {
  const f = n >= 10 ? 880 : 659;
  voice('square', f, 0.12, 0.22, null);
  voice('triangle', f * 1.5, 0.16, 0.18, null, 0.06);
}

export function soundRunEnd() {
  voice('sine', 392, 0.25, 0.2, null);
  voice('sine', 294, 0.3, 0.2, null, 0.25);
  voice('sine', 196, 0.4, 0.2, null, 0.55);
}