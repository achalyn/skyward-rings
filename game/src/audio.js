// SKYWARD RINGS — procedural WebAudio: engine hum tied to throttle, wind,
// ring chimes that rise with the combo, UI clicks, warning buzzer, crash.
// No audio files, no network. Everything is created lazily on first input
// (browser autoplay rules) and M mutes the master gain.

let ctx = null, master = null, engine = null, engineGain = null;
let windSrc = null, windGain = null, muted = false;

export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass — a prop-plane growl.
    engine = ctx.createOscillator(); engine.type = 'sawtooth'; engine.frequency.value = 62;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 31;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engine.connect(lp); sub.connect(lp); lp.connect(engineGain); engineGain.connect(master);
    engine.start(); sub.start(); engine._sub = sub; engine._lp = lp;
    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    windSrc = ctx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windSrc.connect(bp); bp.connect(windGain); windGain.connect(master);
    windSrc.start();
  } catch (e) { ctx = null; }
}

export function audioEngine(throttle, speed, flying) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  const f = 48 + throttle * 74 + speed * 0.12;
  engine.frequency.setTargetAtTime(f, t, 0.08);
  engine._sub.frequency.setTargetAtTime(f / 2, t, 0.08);
  engine._lp.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
  engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.12);
  windGain.gain.setTargetAtTime(flying ? Math.min(0.14, speed / 1400) : 0, t, 0.15);
}

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  click: () => tone(880, 0.07, 'triangle', 0.12),
  ring: (combo) => { const base = 660 * Math.pow(1.059, Math.min(combo, 12));
                     tone(base, 0.35, 'sine', 0.22); tone(base * 1.5, 0.4, 'sine', 0.14, null, 0.06); },
  centre: () => { tone(1320, 0.3, 'triangle', 0.2); tone(1980, 0.45, 'sine', 0.16, null, 0.07); },
  miss: () => tone(220, 0.25, 'triangle', 0.12, 160),
  warn: () => tone(1180, 0.11, 'square', 0.05),
  thump: () => tone(70, 0.3, 'sine', 0.35, 38),
  crash: () => { tone(120, 0.9, 'sawtooth', 0.3, 30); tone(55, 1.1, 'sine', 0.4, 26, 0.03); },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'triangle', 0.2, null, i * 0.13)),
  land: () => { tone(392, 0.3, 'triangle', 0.18); tone(587, 0.5, 'triangle', 0.18, null, 0.12); },
};

export function audioMuteToggle() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.55;
  return muted;
}
export const audioMuted = () => muted;
