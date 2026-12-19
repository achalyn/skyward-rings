// SKYWARD RINGS — an original chase-view flight game.
// 5 courses · 60 glowing target rings · 3 modes (Course / Time Attack / Free Flight).
// Software-3D canvas renderer: patchwork fields, a winding river, coast, mountains,
// a lit town and a home runway under dawn / morning / sunset / night / storm skies.
// Full instrument HUD: altitude & speed tapes, heading tape, artificial horizon,
// throttle, fuel, hull, minimap and a next-ring arrow. Keyboard + mouse, offline,
// no assets — every shape and sound is procedural.

import { COURSES, MODES, START, RUNWAY, buildRings } from './courses.js';
import { audioInit, audioEngine, audioMuteToggle, audioMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(1.6, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const deg = r => ((r * 180 / Math.PI) % 360 + 360) % 360;
function hash2(x, z) { let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); }
function fmtTime(s) { s = Math.max(0, s); const m = Math.floor(s / 60), ss = s - m * 60;
  return m + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1); }

// ---------- saved progress ----------
const save = (() => {
  try { return JSON.parse(localStorage.getItem('skyward-rings') || '{}'); } catch (e) { return {}; }
})();
save.unlocked = save.unlocked ?? 1; save.best = save.best || {}; save.stars = save.stars || {};
function persist() { try { localStorage.setItem('skyward-rings', JSON.stringify(save)); } catch (e) {} }

// ---------- game state ----------
const S = {
  screen: 'title',            // title | play | pause | win | loss
  mode: 0, course: 0, selMode: 0, selCourse: 0,
  plane: null, rings: [], next: 0, score: 0, combo: 0, bestCombo: 0,
  time: 0, timeLeft: 0, fuel: 100, hull: 100, msg: '', msgT: 0, sub: '',
  particles: [], shake: 0, windNow: 0, landed: false, landBonus: 0,
  centres: 0, nearMiss: 0, reason: '', stars: 0, newUnlock: -1, t: 0,
  demo: true, warnT: 0, ringFlash: 0, finalScore: 0, timeBonus: 0,
};
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, down: false, steer: false };
let hitAreas = [];

function freshPlane() {
  return { x: START.x, y: START.y, z: START.z, h: 0, pitch: 0.02, roll: 0,
           speed: 92, throttle: 0.62, vy: 0, prevSide: 0 };
}
function loadCourse(ci, modeIdx) {
  S.course = ci; S.mode = modeIdx;
  S.plane = freshPlane();
  S.rings = buildRings(COURSES[ci]);
  S.next = 0; S.score = 0; S.combo = 0; S.bestCombo = 0; S.centres = 0; S.nearMiss = 0;
  S.time = 0; S.timeLeft = 55; S.fuel = 100; S.hull = 100;
  S.particles = []; S.shake = 0; S.landed = false; S.landBonus = 0;
  S.msg = ''; S.msgT = 0; S.newUnlock = -1; S.demo = false;
}
loadCourse(0, 0); S.demo = true; S.screen = 'title';

function announce(msg, sub = '') { S.msg = msg; S.sub = sub; S.msgT = 2.2;
  if (statusEl) statusEl.textContent = msg; }

// ---------- terrain ----------
function riverX(z) { return 620 * Math.sin(z * 0.00042 + 0.8) - 350; }
function groundHeight(x, z) {
  // Coast: sea to the west.
  const coast = -1500 + 320 * Math.sin(z * 0.00045);
  if (x < coast) return -6;
  let h = 16 + 13 * Math.sin(x * 0.0011 + 2.1) * Math.cos(z * 0.0009)
             + 9 * Math.sin(x * 0.0027) * Math.sin(z * 0.0023 + 1.4);
  // Mountain ridges east and far north.
  const ridge = Math.pow(Math.max(0, Math.sin(x * 0.00055 + z * 0.00031 + 0.6)), 3);
  h += ridge * 210 * clamp((x - 700) / 1600, 0, 1);
  const ridge2 = Math.pow(Math.max(0, Math.cos(z * 0.0005 - x * 0.0002)), 4);
  h += ridge2 * 150 * clamp((-z - 2600) / 1800, 0, 1);
  // River carve.
  const rd = Math.abs(x - riverX(z));
  if (rd < 170) h = Math.min(h, lerp(1.5, h, rd / 170));
  // Flatten the home airfield + town shelf.
  const flat = clamp(1 - Math.hypot(x - 380, z - 620) / 950, 0, 1);
  h = lerp(h, 10, flat * flat);
  if (x < coast + 260) h = lerp(-6, h, clamp((x - coast) / 260, 0, 1));
  return h;
}
const FIELDS = ['#7fae4c', '#93bd55', '#c9b458', '#6d9c46', '#a8c46a', '#d9c06a',
                '#5f9448', '#b7a04e', '#86b45e', '#c98f4a'];
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255), g = clamp(((n >> 8) & 255) * f, 0, 255),
        b = clamp((n & 255) * f, 0, 255);
  return `rgb(${r|0},${g|0},${b|0})`;
}
function mixFog(rgb, fogHex, t) {
  const n = parseInt(fogHex.slice(1), 16);
  return [lerp(rgb[0], (n >> 16) & 255, t), lerp(rgb[1], (n >> 8) & 255, t), lerp(rgb[2], n & 255, t)];
}
function hexRgb(hex) { const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

function groundColour(x, z, h, course) {
  const coast = -1500 + 320 * Math.sin(z * 0.00045);
  let c;
  if (h < 0.5 || x < coast + 30) c = course.dark > 0.6 ? '#123a5e' : '#2e7fb8';       // sea
  else if (Math.abs(x - riverX(z)) < 52) c = course.dark > 0.6 ? '#17456e' : '#3f9fd0'; // river
  else if (x < coast + 190) c = '#e3cf9a';                                              // beach
  else if (h > 190) c = '#eef2f5';                                                      // snow
  else if (h > 120) c = '#8a7f74';                                                      // rock
  else if (h > 78) c = '#4e7a44';                                                       // pine slopes
  else {
    const cx = Math.floor(x / 240), cz = Math.floor(z / 240);
    c = FIELDS[Math.floor(hash2(cx, cz) * FIELDS.length)];
    // Hedgerow darkening at field edges reads as patchwork from altitude.
    const ex = Math.abs(((x / 240) % 1 + 1) % 1 - 0.5), ez = Math.abs(((z / 240) % 1 + 1) % 1 - 0.5);
    if (ex > 0.47 || ez > 0.47) c = shade(c, 0.72);
  }
  const rgb = c.startsWith('#') ? hexRgb(c)
    : c.match(/\d+/g).map(Number);
  return [rgb[0] * course.light, rgb[1] * course.light, rgb[2] * course.light];
}

// ---------- camera / projection ----------
let cam = null;
function makeCamera() {
  const p = S.plane;
  const fx = Math.sin(p.h), fz = -Math.cos(p.h);
  const camPitch = p.pitch * 0.55 - 0.045;
  const back = 30, up = 10.5;
  const cx = p.x - fx * back, cz = p.z - fz * back;
  const cy = Math.max(p.y + up, groundHeight(cx, cz) + 7);
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  const fwd = [fx * cp, sp, fz * cp];
  const right = [Math.cos(p.h), 0, Math.sin(p.h)];
  const upv = [right[1] * fwd[2] - right[2] * fwd[1],
               right[2] * fwd[0] - right[0] * fwd[2],
               right[0] * fwd[1] - right[1] * fwd[0]];
  cam = { x: cx, y: cy, z: cz, fwd, right, up: upv,
          f: H * 0.92, roll: p.roll * 0.4 };
}
function project(x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
  if (cz < 2) return null;
  const cx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
  const cy = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
  let sx = cx / cz * cam.f, sy = -cy / cz * cam.f;
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  const rx = sx * cr - sy * sr, ry = sx * sr + sy * cr;
  return { x: W / 2 + rx, y: H * 0.52 + ry, z: cz, s: cam.f / cz };
}

// ---------- flight model ----------
function update(dt) {
  S.t += dt;
  const p = S.plane, course = COURSES[S.course];
  if (S.msgT > 0) S.msgT -= dt;
  S.ringFlash = Math.max(0, S.ringFlash - dt * 2);
  updateParticles(dt);
  if (S.screen !== 'play' && !S.demo) { audioEngine(0, 0, false); return; }

  // --- controls (demo autopilot flies the title backdrop) ---
  let pitchIn = 0, rollIn = 0;
  if (S.demo) {
    const r = S.rings[S.next % S.rings.length];
    const want = Math.atan2(r.x - p.x, -(r.z - p.z));
    let dh = want - p.h; while (dh > Math.PI) dh -= TAU; while (dh < -Math.PI) dh += TAU;
    rollIn = clamp(dh * 1.6, -1, 1);
    pitchIn = clamp((r.y - p.y) / 90, -0.7, 0.7);
    p.throttle = 0.66;
    if (Math.hypot(r.x - p.x, r.z - p.z) < 120) S.next = (S.next + 1) % S.rings.length;
  } else {
    if (keys.has('arrowup') || keys.has('w')) pitchIn -= 1;      // push = dive
    if (keys.has('arrowdown') || keys.has('s')) pitchIn += 1;    // pull = climb
    if (keys.has('arrowleft') || keys.has('a')) rollIn -= 1;
    if (keys.has('arrowright') || keys.has('d')) rollIn += 1;
    if (mouse.steer) {
      rollIn += clamp((mouse.x - 0.5) * 2.6, -1, 1);
      pitchIn += clamp((0.5 - mouse.y) * 2.2, -1, 1);
    }
    if (keys.has('shift')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
    if (keys.has('control')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
    if (keys.has('+') || keys.has('=')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
    if (keys.has('-') || keys.has('_')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  }
  const boost = keys.has(' ') && S.fuel > 0 && !S.demo;
  const brake = keys.has('b') && !S.demo;

  p.roll = lerp(p.roll, clamp(rollIn, -1, 1) * 0.95, 1 - Math.pow(0.0018, dt));
  p.pitch = clamp(lerp(p.pitch, clamp(pitchIn, -1, 1) * 0.52, 1 - Math.pow(0.004, dt)), -0.6, 0.62);
  p.h += Math.sin(p.roll) * dt * (0.62 + p.speed / 260);

  // Wind gusts push the nose and shove the airframe sideways.
  S.windNow = course.wind * (0.6 + 0.4 * Math.sin(S.t * 0.7) + 0.35 * Math.sin(S.t * 2.3));
  const gust = S.demo ? 0 : S.windNow * Math.sin(S.t * 1.7 + p.z * 0.001);

  // Speed: throttle target, climb bleeds it, dive feeds it, boost/brake override.
  let target = 34 + p.throttle * 104 - Math.sin(p.pitch) * 46;
  if (boost) target += 42; if (brake) target -= 34;
  p.speed = lerp(p.speed, clamp(target, 16, 205), 1 - Math.pow(0.25, dt));

  const stalled = p.speed < 44 && p.pitch > 0.12;
  p.vy = Math.sin(p.pitch) * p.speed * 0.62 - (stalled ? 15 : 0) + gust * 0.35;
  p.x += (Math.sin(p.h) * p.speed + Math.cos(p.h) * gust * 0.5) * dt;
  p.z += (-Math.cos(p.h) * p.speed + Math.sin(p.h) * gust * 0.5) * dt;
  p.y += p.vy * dt;
  p.y = Math.min(p.y, 640);
  S.stalled = stalled;

  if (!S.demo) {
    S.time += dt;
    S.fuel = Math.max(0, S.fuel - dt * (0.55 + p.throttle * 1.15 + (boost ? 2.4 : 0)));
    if (S.fuel <= 0) p.throttle = Math.max(0, p.throttle - dt * 0.4);
    if (MODES[S.mode].id === 'time') {
      S.timeLeft -= dt;
      if (S.timeLeft <= 0) { endRun(false, 'OUT OF TIME — the clock beat you to the next ring.'); return; }
    }
    if (stalled || p.y - groundHeight(p.x, p.z) < 34) {
      S.warnT -= dt; if (S.warnT <= 0) { sfx.warn(); S.warnT = 0.55; }
    }
    checkRing(dt);
    checkGround(dt);
    // Exhaust + wingtip vapour.
    if (Math.random() < 0.75) spawnParticle(p, 'exhaust');
    if (Math.abs(p.roll) > 0.55 && Math.random() < 0.6) spawnParticle(p, 'vapour');
  }
  audioEngine(p.throttle, p.speed, !S.demo);
}

function spawnParticle(p, kind) {
  const fx = Math.sin(p.h), fz = -Math.cos(p.h), rx = Math.cos(p.h), rz = Math.sin(p.h);
  const side = Math.random() < 0.5 ? -1 : 1;
  if (kind === 'exhaust') S.particles.push({ x: p.x - fx * 7, y: p.y - 0.6, z: p.z - fz * 7,
    vx: -fx * 14, vy: -1.5, vz: -fz * 14, life: 0.9, max: 0.9, kind });
  else if (kind === 'vapour') S.particles.push({ x: p.x + rx * 11 * side, y: p.y, z: p.z + rz * 11 * side,
    vx: -fx * 8, vy: 0.4, vz: -fz * 8, life: 1.1, max: 1.1, kind });
  else if (kind === 'burst') for (let i = 0; i < 42; i++) {
    const a = Math.random() * TAU, sp = 6 + Math.random() * 26;
    S.particles.push({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * sp,
      vy: (Math.random() - 0.3) * 22, vz: Math.sin(a) * sp, life: 1.4, max: 1.4, kind });
  } else if (kind === 'smoke') S.particles.push({ x: p.x, y: p.y + 1, z: p.z,
    vx: (Math.random() - 0.5) * 4, vy: 5 + Math.random() * 5, vz: (Math.random() - 0.5) * 4,
    life: 2.6, max: 2.6, kind });
  if (S.particles.length > 420) S.particles.splice(0, S.particles.length - 420);
}
function updateParticles(dt) {
  for (const q of S.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.life -= dt; }
  S.particles = S.particles.filter(q => q.life > 0);
}

function checkRing(dt) {
  if (MODES[S.mode].id === 'free' || S.next >= S.rings.length) return;
  const p = S.plane, r = S.rings[S.next];
  const nx = Math.sin(r.heading), nz = -Math.cos(r.heading);
  const side = (p.x - r.x) * nx + (p.z - r.z) * nz;
  if (p.prevSide !== 0 && Math.sign(side) !== Math.sign(p.prevSide) && Math.abs(side) < 60) {
    const radial = Math.hypot(p.x - r.x - nx * side, p.y - r.y, p.z - r.z - nz * side);
    if (radial < r.r) {
      r.passed = true; r.flash = 1; S.ringFlash = 1;
      const centre = radial < r.r * 0.38;
      S.combo++; S.bestCombo = Math.max(S.bestCombo, S.combo);
      const pts = (centre ? 1000 : 500) + (S.combo - 1) * 100;
      S.score += pts;
      if (centre) { S.centres++; sfx.centre(); announce('CENTRE HIT  +' + pts, 'combo ×' + S.combo); }
      else { sfx.ring(S.combo); announce('RING ' + (S.next + 1) + '  +' + pts, 'combo ×' + S.combo); }
      if (MODES[S.mode].id === 'time') { S.timeLeft += centre ? 9 : 7; }
      spawnParticle(p, 'burst');
      S.next++;
      if (S.next >= S.rings.length) { finishCourse(); return; }
    } else if (radial < r.r * 1.7) {
      S.nearMiss++; S.combo = 0; sfx.miss();
      announce('NEAR MISS!', 'thread the gold ring — turn back for it');
    }
  }
  p.prevSide = side;
}

function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 6 &&
         Math.abs(z - RUNWAY.z) < RUNWAY.length / 2;
}
function checkGround(dt) {
  const p = S.plane, gh = groundHeight(p.x, p.z);
  if (p.y > gh + 2.2) { S.landed = false; return; }
  const aligned = Math.abs(((deg(p.h) + 180) % 180) - 90) > 62; // roughly N/S
  if (onRunway(p.x, p.z) && p.vy > -9 && p.speed < 88 && aligned && Math.abs(p.roll) < 0.35) {
    p.y = gh + 2.2; p.vy = 0; p.pitch = lerp(p.pitch, 0, dt * 4);
    p.speed = Math.max(0, p.speed - dt * 26); p.throttle = Math.max(0, p.throttle - dt);
    if (!S.landed) {
      S.landed = true;
      const grease = p.speed < 62 ? 1500 : 800;
      if (S.landBonus === 0) { S.landBonus = grease; S.score += grease; }
      sfx.land(); announce('TOUCHDOWN  +' + grease, 'runway landing bonus — throttle up to fly again');
      if (MODES[S.mode].id === 'free' && p.speed < 8) finishCourse();
    }
    return;
  }
  if (p.vy > -7 && gh < 60 && p.speed < 96 && Math.abs(p.roll) < 0.3) {
    // Rough-field bounce: hull damage, combo lost, keep flying.
    p.y = gh + 3; p.vy = 6; p.pitch = Math.max(p.pitch, 0.14);
    S.hull -= 18; S.combo = 0; S.shake = 0.7; sfx.thump();
    announce('ROUGH TOUCHDOWN!', 'hull ' + Math.max(0, Math.round(S.hull)) + '% — climb away');
    if (S.hull <= 0) endRun(false, 'AIRFRAME BROKEN — one bounce too many.');
    return;
  }
  endRun(false, gh > 90 ? 'MOUNTAIN IMPACT — the ridge was higher than the climb.'
                        : 'TERRAIN IMPACT — altitude is life, pilot.');
}

function finishCourse() {
  const course = COURSES[S.course];
  S.timeBonus = MODES[S.mode].id === 'free' ? 0
    : Math.max(0, Math.round((course.par - S.time) * 25));
  S.finalScore = S.score + S.timeBonus + Math.round(S.hull) * 5;
  const ratio = S.centres / Math.max(1, S.rings.length);
  S.stars = S.time <= course.par && ratio >= 0.4 ? 3 : S.time <= course.par * 1.35 ? 2 : 1;
  if (MODES[S.mode].id === 'free') S.stars = S.landBonus ? 3 : 2;
  const key = S.course + ':' + MODES[S.mode].id;
  if (!save.best[key] || S.time < save.best[key]) save.best[key] = +S.time.toFixed(1);
  save.stars[S.course] = Math.max(save.stars[S.course] || 0, S.stars);
  if (S.course + 1 < COURSES.length && save.unlocked < S.course + 2) {
    save.unlocked = S.course + 2; S.newUnlock = S.course + 1;
  }
  persist(); sfx.fanfare();
  S.screen = 'win';
}
function endRun(won, reason) {
  if (S.screen !== 'play') return;
  S.reason = reason; S.finalScore = S.score;
  S.shake = 1.2; sfx.crash(); spawnParticle(S.plane, 'burst');
  for (let i = 0; i < 26; i++) spawnParticle(S.plane, 'smoke');
  S.screen = 'loss';
}
function startRun() {
  audioInit(); sfx.click();
  loadCourse(S.selCourse, S.selMode);
  S.screen = 'play';
  announce(COURSES[S.course].name, MODES[S.mode].id === 'free'
    ? 'explore freely — land on the home runway to finish'
    : 'fly through the gold ring — ' + S.rings.length + ' rings');
}

// ---------- world rendering ----------
function poly(pts, fill) {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function drawSky(course) {
  const p = S.plane;
  const horizonY = H * 0.52 + Math.sin(p.pitch * 0.55) * H * 0.55;
  const g = ctx.createLinearGradient(0, 0, 0, Math.max(H * 0.75, horizonY + 60));
  g.addColorStop(0, course.sky[0]); g.addColorStop(0.55, course.sky[1]); g.addColorStop(1, course.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Stars (night / storm courses).
  if (course.dark > 0.25) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 170; i++) {
      const sx = hash2(i, 7) * W, sy = hash2(i, 13) * H * 0.55;
      ctx.globalAlpha = course.dark * (0.35 + 0.65 * hash2(i, 29)) * clamp(1 - sy / (H * 0.6), 0, 1);
      ctx.fillRect(sx, sy, hash2(i, 3) > 0.9 ? 2.4 : 1.4, 1.4);
    }
    ctx.globalAlpha = 1;
  }
  // Sun / moon disc with glow, placed by course azimuth.
  const sunDir = course.sunAz * Math.PI / 180;
  const sp = project(p.x + Math.sin(sunDir) * 6000, p.y + course.sunEl * 4200,
                     p.z - Math.cos(sunDir) * 6000);
  if (sp && sp.x > -300 && sp.x < W + 300 && sp.y > -300 && sp.y < H) {
    const R = course.dark > 0.6 ? 34 : 52;
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, R * 4.2);
    glow.addColorStop(0, course.sun); glow.addColorStop(0.25, course.sun + '88');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sp.x, sp.y, R * 4.2, 0, TAU); ctx.fill();
    ctx.fillStyle = course.sun; ctx.beginPath(); ctx.arc(sp.x, sp.y, R, 0, TAU); ctx.fill();
    if (course.dark > 0.6) { ctx.fillStyle = course.sky[0];
      ctx.beginPath(); ctx.arc(sp.x + 16, sp.y - 8, R * 0.86, 0, TAU); ctx.fill(); }
  }
  // Distant mountain silhouette across the horizon.
  ctx.beginPath();
  const baseY = horizonY + 4;
  ctx.moveTo(-40, baseY);
  for (let sx = -40; sx <= W + 40; sx += 26) {
    const ang = p.h + (sx - W / 2) / cam.f;
    const mh = 18 + 74 * Math.pow(Math.max(0, Math.sin(ang * 3.1 + 1.2)), 2)
                  + 38 * Math.pow(Math.max(0, Math.sin(ang * 7.3)), 3);
    ctx.lineTo(sx, baseY - mh * clamp(1 - Math.abs(p.pitch), 0.4, 1));
  }
  ctx.lineTo(W + 40, baseY); ctx.closePath();
  ctx.fillStyle = shade(course.fog, course.dark > 0.6 ? 0.55 : 0.78);
  ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
}

function drawGround(course) {
  const p = S.plane;
  const fx = Math.sin(p.h), fz = -Math.cos(p.h), rx = Math.cos(p.h), rz = Math.sin(p.h);
  const ROWS = 44, COLS = 34;
  const depths = [];
  for (let i = 0; i <= ROWS; i++) depths.push(36 * Math.pow(1.115, i)); // to ~4.6 km
  let prevRow = null;
  for (let i = 0; i <= ROWS; i++) {
    const d = depths[i], half = d * 1.25 + 90;
    const row = [];
    for (let j = 0; j <= COLS; j++) {
      const lat = (j / COLS - 0.5) * 2 * half;
      const wx = p.x + fx * d + rx * lat, wz = p.z + fz * d + rz * lat;
      const wy = groundHeight(wx, wz);
      row.push({ pt: project(wx, wy, wz), wx, wz, wy });
    }
    if (prevRow) {
      for (let j = 0; j < COLS; j++) {
        const a = prevRow[j], b = prevRow[j + 1], c = row[j + 1], e = row[j];
        if (!a.pt || !b.pt || !c.pt || !e.pt) continue;
        const cx = (a.wx + c.wx) / 2, cz = (a.wz + c.wz) / 2, ch = (a.wy + c.wy) / 2;
        let rgb = groundColour(cx, cz, ch, course);
        // Slope shading: faces tilted toward the sun read brighter.
        rgb = rgb.map(v => v * clamp(0.86 + (c.wy - a.wy) / 90, 0.68, 1.18));
        const fogT = clamp((d - 900) / 3400, 0, 0.88);
        rgb = mixFog(rgb, course.fog, fogT);
        poly([a.pt, b.pt, c.pt, e.pt], `rgb(${rgb[0]|0},${rgb[1]|0},${rgb[2]|0})`);
      }
    }
    prevRow = row;
  }
}

function drawRunway(course) {
  const { x, z, length, width } = RUNWAY, y = groundHeight(x, z) + 0.6;
  const corners = [[-width/2, -length/2], [width/2, -length/2], [width/2, length/2], [-width/2, length/2]]
    .map(([dx, dz]) => project(x + dx, y, z + dz));
  if (corners.some(c => !c)) return;
  poly(corners, shade('#3c4148', course.light + 0.15));
  // Threshold bars, centreline dashes, edge lights.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  for (let i = 0; i < 9; i++) {
    const zz = z - length / 2 + 40 + i * (length - 80) / 8;
    const a = project(x, y + 0.3, zz - 16), b = project(x, y + 0.3, zz + 16);
    if (a && b) { ctx.lineWidth = Math.max(1, a.s * 2.2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  for (const end of [-1, 1]) for (let i = -2; i <= 2; i++) {
    const a = project(x + i * 8, y + 0.3, z + end * (length / 2 - 26));
    const b = project(x + i * 8, y + 0.3, z + end * (length / 2 - 6));
    if (a && b) { ctx.lineWidth = Math.max(1, a.s * 3);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  for (let i = 0; i <= 14; i++) for (const s of [-1, 1]) {
    const pt = project(x + s * (width / 2 + 3), y + 1.2, z - length / 2 + i * length / 14);
    if (!pt) continue;
    ctx.fillStyle = course.dark > 0.3 ? '#ffd98a' : '#fff6d8';
    ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.s * 1.1, 1, 4.5), 0, TAU); ctx.fill();
  }
  // Hangars + windsock beside the strip.
  drawBox(x + 90, z - 120, 46, 26, 13, '#9a4a3a', course);
  drawBox(x + 96, z - 40, 38, 22, 11, '#5d7d99', course);
  drawBox(x - 84, z + 90, 34, 20, 10, '#c8b280', course);
}

function drawBox(x, z, w, d, hgt, colour, course) {
  const y = groundHeight(x, z);
  const c = [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
  const base = c.map(([dx, dz]) => project(x + dx, y, z + dz));
  const top = c.map(([dx, dz]) => project(x + dx, y + hgt, z + dz));
  if (base.some(p => !p) || top.some(p => !p)) return;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    poly([base[i], base[j], top[j], top[i]], shade(colour, course.light * (0.62 + i * 0.13)));
  }
  poly(top, shade(colour, course.light * 1.18));
  if (course.dark > 0.3) { // lit windows
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 7; i++) {
      const wx = x + (hash2(x, i) - 0.5) * w * 0.8, wz = z + (hash2(z, i) - 0.5) * d * 0.8;
      const pt = project(wx, y + hgt * (0.3 + hash2(i, x) * 0.55), wz);
      if (pt) ctx.fillRect(pt.x, pt.y, Math.max(1.4, pt.s * 1.6), Math.max(1.4, pt.s * 1.6));
    }
  }
}

function drawTownAndTrees(course) {
  const p = S.plane;
  // Town east of the airfield: deterministic rooftops, church spire, water tower.
  if (Math.hypot(p.x - 760, p.z - 560) < 3400) {
    const palette = ['#c96f4a', '#e0cfa8', '#a85f4e', '#d9b380', '#8fa3b8', '#b8574a'];
    for (let i = 0; i < 46; i++) {
      const gx = 560 + (i % 8) * 72 + hash2(i, 1) * 30;
      const gz = 300 + Math.floor(i / 8) * 84 + hash2(i, 2) * 34;
      drawBox(gx, gz, 22 + hash2(i, 3) * 16, 20 + hash2(i, 4) * 14,
              9 + hash2(i, 5) * 15, palette[i % palette.length], course);
    }
    drawBox(820, 560, 26, 26, 58, '#e8e0cc', course); // church tower
    const spireBase = project(820, groundHeight(820, 560) + 58, 560);
    const spireTip = project(820, groundHeight(820, 560) + 92, 560);
    if (spireBase && spireTip) { ctx.strokeStyle = shade('#5d6d7e', course.light + 0.2);
      ctx.lineWidth = Math.max(2, spireBase.s * 7);
      ctx.beginPath(); ctx.moveTo(spireBase.x, spireBase.y); ctx.lineTo(spireTip.x, spireTip.y); ctx.stroke(); }
  }
  // Pine clusters scattered by cell hash (skipped on water / fields centre / strip).
  const cell = 190, R = 9;
  const pcx = Math.floor(p.x / cell), pcz = Math.floor(p.z / cell);
  const trees = [];
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    const cx = pcx + i, cz = pcz + j, hsh = hash2(cx * 3, cz * 7);
    if (hsh < 0.42) continue;
    const wx = cx * cell + hash2(cx, cz) * cell, wz = cz * cell + hash2(cz, cx) * cell;
    const gh = groundHeight(wx, wz);
    if (gh < 4 || gh > 170 || onRunway(wx, wz)) continue;
    if (Math.abs(wx - riverX(wz)) < 70) continue;
    const pt = project(wx, gh, wz);
    if (pt && pt.z < 2100 && pt.x > -60 && pt.x < W + 60) trees.push({ pt, gh, wx, wz, hsh });
  }
  trees.sort((a, b) => b.pt.z - a.pt.z);
  for (const t of trees.slice(0, 240)) {
    const th = (15 + t.hsh * 13) * t.pt.s;
    if (th < 3) continue;
    ctx.fillStyle = shade('#5a4230', course.light);
    ctx.fillRect(t.pt.x - th * 0.035, t.pt.y - th * 0.22, th * 0.07, th * 0.22);
    ctx.fillStyle = shade(t.hsh > 0.75 ? '#3d6e3a' : '#2f5d33', course.light + 0.12);
    for (let k = 0; k < 3; k++) {
      const wdt = th * (0.42 - k * 0.1), yy = t.pt.y - th * (0.18 + k * 0.27);
      ctx.beginPath(); ctx.moveTo(t.pt.x - wdt / 2, yy);
      ctx.lineTo(t.pt.x + wdt / 2, yy); ctx.lineTo(t.pt.x, yy - th * 0.4);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawClouds(course) {
  const p = S.plane;
  const puffs = [];
  for (let i = 0; i < 64; i++) {
    // Clouds wrap in a 6 km box around the plane so the sky never empties.
    let wx = hash2(i, 11) * 6000, wz = hash2(i, 17) * 6000;
    wx = p.x + ((wx - p.x) % 6000 + 6000) % 6000 - 3000;
    wz = p.z + ((wz - p.z) % 6000 + 6000) % 6000 - 3000;
    const wy = 330 + hash2(i, 23) * 210;
    const pt = project(wx, wy, wz);
    if (pt && pt.z > 260 && pt.z < 5200) puffs.push({ pt, i });
  }
  puffs.sort((a, b) => b.pt.z - a.pt.z);
  for (const { pt, i } of puffs) {
    const s = (34 + hash2(i, 31) * 52) * pt.s;
    if (s < 4) continue;
    const base = course.dark > 0.6 ? 'rgba(70,90,130,' : course.dark > 0.15 ? 'rgba(255,205,180,' : 'rgba(255,255,255,';
    ctx.fillStyle = base + clamp(0.85 - pt.z / 6000, 0.25, 0.85) + ')';
    for (let k = 0; k < 5; k++) {
      const ox = (hash2(i, k) - 0.5) * s * 1.7, oy = (hash2(k, i) - 0.5) * s * 0.34;
      ctx.beginPath(); ctx.ellipse(pt.x + ox, pt.y + oy, s * (0.55 - k * 0.05), s * 0.24, 0, 0, TAU); ctx.fill();
    }
  }
  // A skein of birds wheeling near the river.
  ctx.strokeStyle = course.dark > 0.5 ? 'rgba(200,215,240,0.8)' : 'rgba(40,50,70,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const bx = p.x + Math.sin(S.t * 0.24 + i) * 420 + i * 26 - 80;
    const bz = p.z - 700 + Math.cos(S.t * 0.24 + i) * 300 + i * 18;
    const pt = project(bx, p.y + 46 + Math.sin(S.t * 2 + i) * 4, bz);
    if (!pt || pt.z > 1600) continue;
    const wdt = clamp(9 * pt.s, 3, 20), flap = Math.sin(S.t * 9 + i * 1.7) * wdt * 0.35;
    ctx.beginPath();
    ctx.moveTo(pt.x - wdt, pt.y + flap); ctx.quadraticCurveTo(pt.x, pt.y - wdt * 0.3, pt.x, pt.y);
    ctx.quadraticCurveTo(pt.x, pt.y - wdt * 0.3, pt.x + wdt, pt.y + flap);
    ctx.stroke();
  }
}

function drawRings(course) {
  const p = S.plane;
  // Dotted guide line through the remaining ring centres.
  if (MODES[S.mode].id !== 'free') {
    ctx.strokeStyle = 'rgba(255,230,160,0.4)'; ctx.lineWidth = 2; ctx.setLineDash([2, 9]);
    ctx.beginPath(); let started = false;
    for (let i = S.next; i < S.rings.length; i++) {
      const pt = project(S.rings[i].x, S.rings[i].y, S.rings[i].z);
      if (!pt) { started = false; continue; }
      if (!started) { ctx.moveTo(pt.x, pt.y); started = true; } else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  const order = S.rings.map((r, i) => ({ r, i,
    d: Math.hypot(r.x - p.x, r.z - p.z) })).sort((a, b) => b.d - a.d);
  for (const { r, i } of order) {
    const isNext = i === S.next && MODES[S.mode].id !== 'free';
    const centre = project(r.x, r.y, r.z);
    if (!centre || centre.z > 5200) continue;
    const ux = Math.cos(r.heading), uz = Math.sin(r.heading); // ring right vector
    const pulse = isNext ? 1 + Math.sin(S.t * 5) * 0.035 : 1;
    const pts = [];
    for (let k = 0; k <= 44; k++) {
      const a = k / 44 * TAU;
      const pt = project(r.x + ux * Math.cos(a) * r.r * pulse,
                         r.y + Math.sin(a) * r.r * pulse,
                         r.z + uz * Math.cos(a) * r.r * pulse);
      if (!pt) { pts.length = 0; break; }
      pts.push(pt);
    }
    if (!pts.length) continue;
    const col = r.passed ? '#57e389' : isNext ? '#ffc93c' : 'rgba(110,220,255,0.85)';
    const lw = clamp(centre.s * (isNext ? 2.6 : 1.7), 1.6, 26);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = col; ctx.globalAlpha = r.passed ? 0.4 : isNext ? 0.35 : 0.16;
    ctx.lineWidth = lw * 2.6; tracePath(pts); ctx.stroke();
    ctx.globalAlpha = r.passed ? 0.65 : 1; ctx.lineWidth = lw; tracePath(pts); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1, lw * 0.32);
    ctx.setLineDash([lw * 1.6, lw * 2.2]); ctx.lineDashOffset = -S.t * 46;
    tracePath(pts); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Beacon lights around the rim + number / distance on the target ring.
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU + S.t * (isNext ? 0.9 : 0.25);
      const pt = project(r.x + ux * Math.cos(a) * r.r, r.y + Math.sin(a) * r.r,
                         r.z + uz * Math.cos(a) * r.r);
      if (pt) { ctx.fillStyle = isNext ? '#fff2c0' : col;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(centre.s * 0.85, 1.2, 6), 0, TAU); ctx.fill(); }
    }
    if (isNext && centre.z < 2600) {
      const dist = Math.round(Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z));
      label(centre.x, centre.y - r.r * centre.s - 16,
            'RING ' + (i + 1) + ' · ' + dist + ' m', '#ffe9a8', 15, true);
      // Chevron pointing into the gate.
      const ch = clamp(centre.s * 5, 7, 26), bob = Math.sin(S.t * 5) * 4;
      ctx.fillStyle = '#ffc93c';
      ctx.beginPath(); ctx.moveTo(centre.x - ch, centre.y - r.r * centre.s - 44 + bob);
      ctx.lineTo(centre.x + ch, centre.y - r.r * centre.s - 44 + bob);
      ctx.lineTo(centre.x, centre.y - r.r * centre.s - 44 + ch + bob);
      ctx.closePath(); ctx.fill();
    }
    if (r.passed) label(centre.x, centre.y, '✓', '#57e389', clamp(centre.s * 9, 12, 44), true);
  }
}
function tracePath(pts) { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); }

function drawParticles() {
  for (const q of S.particles) {
    const pt = project(q.x, q.y, q.z); if (!pt) continue;
    const a = clamp(q.life / q.max, 0, 1);
    if (q.kind === 'burst') {
      ctx.fillStyle = `rgba(255,${190 + Math.floor(a * 60)},90,${a})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.s * 1.5, 1, 7), 0, TAU); ctx.fill();
    } else if (q.kind === 'smoke') {
      ctx.fillStyle = `rgba(60,60,66,${a * 0.38})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.s * (3.4 - a * 2), 2, 17), 0, TAU); ctx.fill();
    } else if (q.kind === 'vapour') {
      ctx.fillStyle = `rgba(255,255,255,${a * 0.4})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.s * 1.1, 1, 9), 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(230,235,240,${a * 0.32})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.s * 0.9, 1, 8), 0, TAU); ctx.fill();
    }
  }
}

// The hero aircraft, drawn in chase view: banking wings, striped tail,
// spinning prop blur, nav lights, exhaust haze. Pitch shifts it in frame.
function drawAircraft() {
  const p = S.plane;
  // Ground shadow.
  const gh = groundHeight(p.x, p.z);
  const sh = project(p.x, gh + 0.8, p.z);
  if (sh && p.y - gh < 420) {
    ctx.fillStyle = `rgba(20,30,20,${clamp(0.4 - (p.y - gh) / 1100, 0.05, 0.4)})`;
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, clamp(sh.s * 13, 6, 90), clamp(sh.s * 3.4, 2, 24),
      -p.roll * 0.5, 0, TAU); ctx.fill();
  }
  const u = Math.min(W, H) / 1120;               // aircraft scale unit
  const cx = W / 2, cy = H * 0.7 + p.pitch * H * 0.1 + Math.sin(S.t * 7) * 1.6;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(p.roll * 0.72);
  ctx.scale(u, u);
  const wingDrop = Math.abs(Math.sin(p.roll)) * 26;
  // Main wings (swept, crimson tips, cream centres, roundels).
  for (const s of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, 0, s * 300, 0);
    grad.addColorStop(0, '#f3e6cf'); grad.addColorStop(0.72, '#e8d5b5'); grad.addColorStop(1, '#b8312f');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 26, -34);
    ctx.lineTo(s * 298, 6 + wingDrop);
    ctx.lineTo(s * 306, 30 + wingDrop);
    ctx.lineTo(s * 40, 34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,30,25,0.55)'; ctx.lineWidth = 2.4; ctx.stroke();
    // Aileron line + roundel.
    ctx.strokeStyle = 'rgba(90,50,40,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(s * 170, 8 + wingDrop * 0.6); ctx.lineTo(s * 292, 22 + wingDrop); ctx.stroke();
    ctx.fillStyle = '#2456a6'; ctx.beginPath();
    ctx.ellipse(s * 205, 12 + wingDrop * 0.66, 27, 11, s * 0.1, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f5f0e2'; ctx.beginPath();
    ctx.ellipse(s * 205, 12 + wingDrop * 0.66, 17, 7, s * 0.1, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c33'; ctx.beginPath();
    ctx.ellipse(s * 205, 12 + wingDrop * 0.66, 8, 3.6, s * 0.1, 0, TAU); ctx.fill();
    // Nav light: red port, green starboard, strobing.
    const blink = (S.t % 1.1) < 0.12 ? 1 : 0.45;
    ctx.fillStyle = s < 0 ? `rgba(255,60,50,${blink})` : `rgba(60,255,130,${blink})`;
    ctx.beginPath(); ctx.arc(s * 302, 18 + wingDrop, 6, 0, TAU); ctx.fill();
  }
  // Tailplane.
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#b8312f';
    ctx.beginPath(); ctx.moveTo(s * 14, 96); ctx.lineTo(s * 118, 122);
    ctx.lineTo(s * 120, 140); ctx.lineTo(s * 18, 128); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,30,25,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  }
  // Fuselage: nose (far, up-frame) tapering to the tail near camera.
  const body = ctx.createLinearGradient(-40, 0, 40, 0);
  body.addColorStop(0, '#8e2321'); body.addColorStop(0.32, '#d8433c');
  body.addColorStop(0.52, '#f0715f'); body.addColorStop(0.75, '#c23330'); body.addColorStop(1, '#7c1d1b');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -168);
  ctx.bezierCurveTo(30, -140, 38, -70, 34, 10);
  ctx.bezierCurveTo(30, 80, 20, 128, 9, 152);
  ctx.lineTo(-9, 152);
  ctx.bezierCurveTo(-20, 128, -30, 80, -34, 10);
  ctx.bezierCurveTo(-38, -70, -30, -140, 0, -168);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,20,18,0.6)'; ctx.lineWidth = 2.4; ctx.stroke();
  // Cream cheatline + tail stripes.
  ctx.fillStyle = '#f3e6cf';
  ctx.beginPath(); ctx.moveTo(-33, -6); ctx.lineTo(33, -6); ctx.lineTo(30, 14); ctx.lineTo(-30, 14);
  ctx.closePath(); ctx.fill();
  for (let i = 0; i < 3; i++) { ctx.fillStyle = i % 2 ? '#f3e6cf' : '#2456a6';
    ctx.fillRect(-13 + i * 2, 118 + i * 11, 26 - i * 4, 7); }
  // Canopy glass with sky reflection + pilot silhouette.
  const glass = ctx.createLinearGradient(0, -118, 0, -30);
  glass.addColorStop(0, '#bfe6ff'); glass.addColorStop(0.5, '#4d84b8'); glass.addColorStop(1, '#22486e');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -72, 21, 47, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(20,40,60,0.8)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-7, -94, 6, 20, 0.35, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(30,36,48,0.85)';
  ctx.beginPath(); ctx.arc(0, -58, 10, 0, TAU); ctx.fill();          // helmet
  ctx.fillRect(-11, -50, 22, 16);                                     // shoulders
  // Vertical fin + rudder flash.
  ctx.fillStyle = '#b8312f';
  ctx.beginPath(); ctx.moveTo(0, 62); ctx.lineTo(7, 132); ctx.lineTo(-7, 132);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffc93c'; ctx.beginPath();
  ctx.moveTo(0, 84); ctx.lineTo(5, 122); ctx.lineTo(-5, 122); ctx.closePath(); ctx.fill();
  // Propeller blur disc at the nose + spinner.
  ctx.fillStyle = 'rgba(30,32,38,0.20)';
  ctx.beginPath(); ctx.ellipse(0, -170, 74, 15, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(240,240,235,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -170, 74, 15, 0, 0, TAU); ctx.stroke();
  const pa = S.t * 42;
  ctx.strokeStyle = 'rgba(40,40,46,0.55)'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(Math.cos(pa) * 70, -170 + Math.sin(pa) * 13);
  ctx.lineTo(-Math.cos(pa) * 70, -170 - Math.sin(pa) * 13); ctx.stroke();
  ctx.fillStyle = '#f3e6cf'; ctx.beginPath(); ctx.ellipse(0, -170, 11, 8, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

// ---------- HUD / instruments ----------
function label(x, y, text, colour = '#fff', size = 16, bold = false, align = 'center') {
  ctx.font = (bold ? '800 ' : '600 ') + size + 'px system-ui, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,18,32,0.72)';
  ctx.fillText(text, x + 1.6, y + 1.6);
  ctx.fillStyle = colour; ctx.fillText(text, x, y);
}
function panel(x, y, w, h, alpha = 0.58) {
  ctx.fillStyle = `rgba(9,22,38,${alpha})`;
  ctx.strokeStyle = 'rgba(140,210,255,0.5)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
}
function bar(x, y, w, frac, colour, text) {
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 13, 6); ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) { ctx.beginPath(); ctx.roundRect(x, y, w * clamp(frac, 0, 1), 13, 6); ctx.fill(); }
  label(x + 4, y + 7, text, '#fff', 11.5, true, 'left');
}

function drawHUD(course) {
  const p = S.plane;
  const agl = Math.max(0, Math.round(p.y - groundHeight(p.x, p.z)));
  const spd = Math.round(p.speed * 1.45);              // knots
  const alt = Math.round(p.y * 3.28);                  // feet
  const hdg = Math.round(deg(p.h));

  // Top-left: score / combo / clock / course.
  panel(16, 14, 252, 104);
  label(30, 36, 'SCORE  ' + S.score.toLocaleString('en-US'), '#ffe9a8', 21, true, 'left');
  label(30, 62, 'COMBO ×' + S.combo + '   BEST ×' + S.bestCombo, '#bfe6ff', 14.5, true, 'left');
  const clock = MODES[S.mode].id === 'time'
    ? 'TIME LEFT  ' + fmtTime(S.timeLeft)
    : 'TIME  ' + fmtTime(S.time) + '   PAR ' + fmtTime(course.par);
  label(30, 86, clock, MODES[S.mode].id === 'time' && S.timeLeft < 12 ? '#ff8a7a' : '#fff', 15, true, 'left');
  label(30, 106, MODES[S.mode].name + ' · ' + course.name, '#9fd8a8', 12.5, true, 'left');

  // Top-right: rings progress + scope chip.
  panel(W - 268, 14, 252, 104);
  const ringText = MODES[S.mode].id === 'free' ? 'FREE FLIGHT'
    : 'RINGS  ' + S.next + ' / ' + S.rings.length;
  label(W - 254, 36, ringText, '#ffe9a8', 21, true, 'left');
  // Ring pips.
  for (let i = 0; i < S.rings.length; i++) {
    ctx.fillStyle = S.rings[i].passed ? '#57e389' : i === S.next ? '#ffc93c' : 'rgba(160,220,255,0.45)';
    ctx.beginPath(); ctx.arc(W - 242 + i * 19, 62, i === S.next ? 7 : 5.4, 0, TAU); ctx.fill();
  }
  label(W - 254, 88, '5 COURSES · 60 RINGS · 3 MODES', '#bfe6ff', 13.5, true, 'left');
  label(W - 254, 106, course.tod + ' · WIND ' + Math.round(S.windNow) + ' kt' +
        (audioMuted() ? ' · MUTED' : ''), '#9fd8a8', 12.5, true, 'left');

  // Heading tape, top centre.
  const tw = Math.min(460, W * 0.36), tx = W / 2 - tw / 2;
  panel(tx, 14, tw, 46, 0.5);
  ctx.save(); ctx.beginPath(); ctx.rect(tx + 4, 16, tw - 8, 42); ctx.clip();
  for (let raw = Math.ceil((hdg - 60) / 5) * 5; raw <= hdg + 60; raw += 5) {
    const d = raw - hdg;
    const hd = ((raw % 360) + 360) % 360;
    const x = W / 2 + d * (tw / 110);
    const major = hd % 30 === 0;
    ctx.strokeStyle = 'rgba(200,235,255,0.9)'; ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x, major ? 34 : 41); ctx.stroke();
    if (major) label(x, 27, hd === 0 ? 'N' : hd === 90 ? 'E' : hd === 180 ? 'S' : hd === 270 ? 'W'
      : String(hd / 10).padStart(2, '0'), hd % 90 === 0 ? '#ffe9a8' : '#dff2ff', 13, true);
  }
  ctx.restore();
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath(); ctx.moveTo(W / 2 - 8, 60); ctx.lineTo(W / 2 + 8, 60);
  ctx.lineTo(W / 2, 50); ctx.closePath(); ctx.fill();
  label(W / 2, 74, 'HDG ' + String(hdg).padStart(3, '0') + '°', '#fff', 14, true);

  // Speed tape (left) and altitude tape (right), flight-director style.
  drawTape(26, H * 0.3, H * 0.4, spd, 20, 'KT', '#8ef0b0');
  drawTape(W - 96, H * 0.3, H * 0.4, alt, 100, 'FT', '#8ed8f0');
  label(W - 61, H * 0.3 + H * 0.4 + 20, 'AGL ' + agl + ' m', agl < 40 ? '#ff8a7a' : '#dff2ff', 13.5, true);

  // Artificial horizon + pitch ladder, centre.
  drawHorizon(p);

  // Bottom-left: throttle / fuel / hull.
  panel(16, H - 128, 252, 112);
  bar(30, H - 112, 224, p.throttle, '#ffc93c', 'THROTTLE ' + Math.round(p.throttle * 100) + '%');
  bar(30, H - 88, 224, S.fuel / 100, S.fuel < 22 ? '#ff8a7a' : '#57c8e3',
      'FUEL ' + Math.round(S.fuel) + '%');
  bar(30, H - 64, 224, S.hull / 100, S.hull < 35 ? '#ff8a7a' : '#57e389',
      'HULL ' + Math.round(S.hull) + '%');
  label(30, H - 34, 'V/S ' + (p.vy >= 0 ? '+' : '') + Math.round(p.vy * 3.28 * 60 / 10) * 10 + ' fpm',
        '#bfe6ff', 13, true, 'left');

  // Bottom centre: round instrument dials (lit).
  drawDial(W / 2 - 118, H - 62, 44, spd / 260, spd + '', 'KT');
  drawDial(W / 2, H - 62, 44, clamp(alt / 2200, 0, 1), alt + '', 'FT ALT');
  drawDial(W / 2 + 118, H - 62, 44, p.throttle, Math.round(p.throttle * 100) + '%', 'POWER');

  drawMinimap(course);

  // Next-ring edge arrow when the gate is off-screen or behind.
  if (MODES[S.mode].id !== 'free' && S.next < S.rings.length && S.screen === 'play') {
    const r = S.rings[S.next];
    const pt = project(r.x, r.y, r.z);
    const off = !pt || pt.x < 70 || pt.x > W - 70 || pt.y < 90 || pt.y > H - 90;
    if (off) {
      let ang;
      if (pt) ang = Math.atan2(pt.y - H / 2, pt.x - W / 2);
      else { let dh = Math.atan2(r.x - p.x, -(r.z - p.z)) - p.h;
             ang = dh - Math.PI / 2; }
      const ax = W / 2 + Math.cos(ang) * Math.min(W, H) * 0.36;
      const ay = H / 2 + Math.sin(ang) * Math.min(W, H) * 0.36;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
      ctx.fillStyle = '#ffc93c';
      ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-14, -15); ctx.lineTo(-6, 0);
      ctx.lineTo(-14, 15); ctx.closePath(); ctx.fill(); ctx.restore();
      label(ax, ay + 34, 'NEXT RING', '#ffe9a8', 12.5, true);
    }
  }

  // Centre announcements + warnings.
  if (S.msgT > 0 && S.msg) {
    ctx.globalAlpha = clamp(S.msgT, 0, 1);
    label(W / 2, H * 0.2, S.msg, '#ffe9a8', 34, true);
    if (S.sub) label(W / 2, H * 0.2 + 34, S.sub, '#dff2ff', 17, true);
    ctx.globalAlpha = 1;
  }
  if (S.screen === 'play') {
    if (S.stalled) warnBanner('⚠ STALL — nose down, add power');
    else if (agl < 34 && !S.landed) warnBanner('⚠ TERRAIN — pull up');
    else if (S.fuel < 18) warnBanner('⚠ LOW FUEL');
  }
  if (S.ringFlash > 0) {
    ctx.strokeStyle = `rgba(255,220,120,${S.ringFlash * 0.8})`; ctx.lineWidth = 7;
    ctx.strokeRect(4, 4, W - 8, H - 8);
  }
  label(W / 2, H - 12, '←→ roll · ↑↓ pitch · Shift/Ctrl throttle · Space boost · B brake · mouse steer · P pause · M mute · R restart',
        'rgba(230,244,255,0.85)', 12.5, false);
}
function warnBanner(text) {
  if ((S.t * 2.4) % 1 > 0.72) return;
  panel(W / 2 - 190, H * 0.27, 380, 40, 0.72);
  label(W / 2, H * 0.27 + 20, text, '#ffb0a0', 19, true);
}
function drawTape(x, y, h, value, step, unit, colour) {
  panel(x, y, 70, h, 0.5);
  ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 2, 66, h - 4); ctx.clip();
  const px = h / 6;
  for (let i = -4; i <= 4; i++) {
    const v = Math.round(value / step) * step + i * step;
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) / step * px;
    ctx.strokeStyle = 'rgba(210,240,255,0.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 8, yy); ctx.lineTo(x + 24, yy); ctx.stroke();
    label(x + 46, yy, String(v), '#dff2ff', 12.5, true);
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(10,30,20,0.92)';
  ctx.strokeStyle = colour; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x + 4, y + h / 2 - 17, 62, 34, 7); ctx.fill(); ctx.stroke();
  label(x + 35, y + h / 2 - 2, String(value), colour, 18, true);
  label(x + 35, y + h / 2 + 12, unit, colour, 10, true);
}
function drawHorizon(p) {
  // Transparent flight-director pitch ladder: the target ring stays visible
  // through it, exactly as on a real HUD.
  const cx = W / 2, cy = H * 0.44, R = Math.min(W, H) * 0.082;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-p.roll);
  ctx.translate(0, p.pitch * R * 1.7);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 2.6;
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sgn * R * 0.34, 0); ctx.lineTo(sgn * R * 1.25, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sgn * R * 1.25, 0); ctx.lineTo(sgn * R * 1.25, R * 0.14); ctx.stroke();
  }
  ctx.lineWidth = 1.8; ctx.strokeStyle = 'rgba(210,240,255,0.75)';
  for (const sgn of [-1, 1]) for (let i = 1; i <= 2; i++) {
    const yy = sgn * i * R * 0.44, ww = R * (0.52 - i * 0.1);
    ctx.setLineDash(sgn > 0 ? [7, 6] : []);
    ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(-R * 0.2, yy);
    ctx.moveTo(R * 0.2, yy); ctx.lineTo(ww, yy); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
  // Fixed aircraft symbol + bank arc.
  ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(cx - R * 0.3, cy); ctx.lineTo(cx - R * 0.1, cy); ctx.lineTo(cx - R * 0.1, cy + 8);
  ctx.moveTo(cx + R * 0.3, cy); ctx.lineTo(cx + R * 0.1, cy); ctx.lineTo(cx + R * 0.1, cy + 8);
  ctx.stroke();
  ctx.fillStyle = '#ffc93c'; ctx.beginPath(); ctx.arc(cx, cy, 3.8, 0, TAU); ctx.fill();
  for (const a of [-60, -30, 0, 30, 60]) {
    const rad = (a - 90) * Math.PI / 180, rr = R * 1.02;
    ctx.strokeStyle = a === 0 ? '#ffc93c' : 'rgba(220,245,255,0.85)'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * rr, cy + Math.sin(rad) * rr);
    ctx.lineTo(cx + Math.cos(rad) * (rr + 10), cy + Math.sin(rad) * (rr + 10)); ctx.stroke();
  }
  // Bank pointer rides the arc.
  const ba = (-90 + p.roll * 57) * Math.PI / 180;
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ba) * (R * 1.02 - 4), cy + Math.sin(ba) * (R * 1.02 - 4));
  ctx.lineTo(cx + Math.cos(ba + 0.09) * (R * 1.02 + 12), cy + Math.sin(ba + 0.09) * (R * 1.02 + 12));
  ctx.lineTo(cx + Math.cos(ba - 0.09) * (R * 1.02 + 12), cy + Math.sin(ba - 0.09) * (R * 1.02 + 12));
  ctx.closePath(); ctx.fill();
}
function drawDial(cx, cy, R, frac, value, name) {
  ctx.fillStyle = 'rgba(8,20,34,0.78)';
  ctx.strokeStyle = 'rgba(150,215,255,0.65)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill(); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.strokeStyle = i > 8 ? '#ff8a7a' : 'rgba(220,245,255,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (R - 9), cy + Math.sin(a) * (R - 9));
    ctx.lineTo(cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3)); ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (R - 12), cy + Math.sin(na) * (R - 12)); ctx.stroke();
  ctx.fillStyle = '#ffc93c'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, TAU); ctx.fill();
  label(cx, cy + R * 0.52, value, '#fff', 15, true);
  label(cx, cy - R * 0.58, name, '#9fd8ff', 10.5, true);
}
function drawMinimap(course) {
  const size = 176, x = W - size - 16, y = H - size - 16;
  panel(x, y, size, size, 0.62);
  label(x + size / 2, y + 15, 'MAP · ' + course.name, '#bfe6ff', 11.5, true);
  const pts = [...S.rings, { x: RUNWAY.x, z: RUNWAY.z }, S.plane];
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const q of pts) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x);
                         minZ = Math.min(minZ, q.z); maxZ = Math.max(maxZ, q.z); }
  const pad = 420; minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const mx = wx => x + 12 + (wx - minX) / (maxX - minX) * (size - 24);
  const mz = wz => y + 28 + (wz - minZ) / (maxZ - minZ) * (size - 40);
  // River + coast hints.
  ctx.strokeStyle = 'rgba(90,190,240,0.75)'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let wz = minZ; wz <= maxZ; wz += (maxZ - minZ) / 24) {
    const px = mx(riverX(wz)), py = mz(wz);
    wz === minZ ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Runway.
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(mx(RUNWAY.x), mz(RUNWAY.z - RUNWAY.length / 2));
  ctx.lineTo(mx(RUNWAY.x), mz(RUNWAY.z + RUNWAY.length / 2)); ctx.stroke();
  label(mx(RUNWAY.x) + 4, mz(RUNWAY.z), 'RWY', '#fff', 9.5, true, 'left');
  // Ring line + dots.
  ctx.strokeStyle = 'rgba(255,230,160,0.55)'; ctx.lineWidth = 1.6; ctx.setLineDash([3, 4]);
  ctx.beginPath();
  S.rings.forEach((r, i) => i === 0 ? ctx.moveTo(mx(r.x), mz(r.z)) : ctx.lineTo(mx(r.x), mz(r.z)));
  ctx.stroke(); ctx.setLineDash([]);
  S.rings.forEach((r, i) => {
    ctx.fillStyle = r.passed ? '#57e389' : i === S.next ? '#ffc93c' : '#8ed8f0';
    ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), i === S.next ? 5 : 3.4, 0, TAU); ctx.fill();
  });
  // Plane wedge.
  const px = mx(S.plane.x), py = mz(S.plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(S.plane.h);
  ctx.fillStyle = '#ff6a5e';
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.restore();
  label(x + 16, y + 34, 'N ↑', '#ffe9a8', 12, true, 'left');
}

// ---------- menus ----------
function button(x, y, w, h, text, action, opts = {}) {
  const hover = mouse.px >= x && mouse.px <= x + w && mouse.py >= y && mouse.py <= y + h;
  ctx.fillStyle = opts.primary ? (hover ? '#ffd35e' : '#ffc93c')
    : opts.selected ? 'rgba(255,201,60,0.9)'
    : hover ? 'rgba(70,130,180,0.92)' : 'rgba(16,42,68,0.88)';
  ctx.strokeStyle = opts.selected || opts.primary ? '#fff2c0' : 'rgba(150,215,255,0.7)';
  ctx.lineWidth = opts.selected ? 3 : 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  label(x + w / 2, y + h / 2 + (opts.sub ? -11 : 0), text,
        opts.primary || opts.selected ? '#26303c' : '#eaf6ff', opts.size || 18, true);
  if (opts.sub) label(x + w / 2, y + h / 2 + 15, opts.sub,
        opts.primary || opts.selected ? '#4a4230' : '#a8d4f0', 12.5, false);
  if (!opts.disabled) hitAreas.push({ x, y, w, h, action });
  if (opts.disabled) { ctx.fillStyle = 'rgba(8,16,28,0.55)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); }
}

function drawTitle() {
  // Dim the demo flight slightly so the menu reads over live gameplay.
  ctx.fillStyle = 'rgba(6,16,30,0.34)'; ctx.fillRect(0, 0, W, H);
  const cx = W / 2;
  label(cx, 64, '✈  S K Y W A R D   R I N G S', '#ffffff', Math.min(58, W * 0.045), true);
  label(cx, 106, '5 COURSES · 60 RINGS · 3 MODES · DAWN TO STORM', '#ffe9a8', 19, true);
  label(cx, 132, 'Thread the gold rings over fields, river, coast and town — then grease the runway landing.',
        '#dff2ff', 15.5, false);

  // Mode cards.
  const mw = Math.min(300, W * 0.27), mh = 74, gap = 16;
  const mx0 = cx - (mw * 3 + gap * 2) / 2, my = 158;
  MODES.forEach((m, i) => {
    button(mx0 + i * (mw + gap), my, mw, mh, m.name,
      () => { S.selMode = i; audioInit(); sfx.click(); },
      { selected: S.selMode === i, sub: m.short, size: 19 });
  });
  // Course cards (locked until the previous course is finished).
  const cw = Math.min(268, W * 0.185), chh = 118;
  const cx0 = cx - (cw * 5 + gap * 4) / 2, cy = my + mh + 22;
  COURSES.forEach((c, i) => {
    const locked = i + 1 > save.unlocked;
    const stars = save.stars[i] || 0;
    const best = save.best[i + ':' + MODES[S.selMode].id];
    button(cx0 + i * (cw + gap), cy, cw, chh, '',
      () => { if (!locked) { S.selCourse = i; audioInit(); sfx.click(); } },
      { selected: S.selCourse === i && !locked, disabled: locked, size: 16.5 });
    label(cx0 + i * (cw + gap) + cw / 2, cy + 27,
      (locked ? '🔒 ' : '') + (i + 1) + '. ' + c.name,
      S.selCourse === i && !locked ? '#26303c' : '#eaf6ff', 16.5, true);
    label(cx0 + i * (cw + gap) + cw / 2, cy + 52, c.tod + ' · ' + c.short,
      S.selCourse === i && !locked ? '#4a4230' : '#a8d4f0', 12.5, false);
    label(cx0 + i * (cw + gap) + cw / 2, cy + chh - 36,
      locked ? 'finish course ' + i + ' to unlock'
             : '★'.repeat(stars) + '☆'.repeat(3 - stars) +
               (best ? '   best ' + fmtTime(best) : '   par ' + fmtTime(c.par)),
      locked ? '#9fb6c8' : '#ffe9a8', 13.5, true);
    label(cx0 + i * (cw + gap) + cw / 2, cy + chh - 15,
      '12 rings · wind ' + c.wind + ' kt', '#a8d4f0', 12, false);
  });

  button(cx - 190, cy + chh + 26, 380, 62,
    '▶  TAKE OFF — ' + COURSES[S.selCourse].name, startRun, { primary: true, size: 21 });
  panel(cx - 470, cy + chh + 104, 940, 92, 0.66);
  label(cx, cy + chh + 126,
    '←→ / A D  bank & turn      ↑↓ / W S  pitch (pull ↓ to climb)      Shift / Ctrl  throttle      Space  boost      B  brake',
    '#eaf6ff', 15.5, true);
  label(cx, cy + chh + 152,
    'Mouse steers too — move to bank & climb.   P pause · M mute · R restart · Enter take off',
    '#bfe6ff', 14.5, false);
  label(cx, cy + chh + 176,
    'Centre hits pay 1,000 and grow your combo. Watch the stall, the terrain and the fuel gauge.',
    '#ffe9a8', 14.5, false);
}

function drawEndPanel(won) {
  ctx.fillStyle = won ? 'rgba(6,26,20,0.42)' : 'rgba(34,8,8,0.45)';
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2, pw = Math.min(620, W * 0.8), px = cx - pw / 2;
  const py = H * 0.13, ph = H * 0.72;
  panel(px, py, pw, ph, 0.88);
  if (won) {
    label(cx, py + 52, '🏆 COURSE COMPLETE!', '#ffe9a8', 38, true);
    label(cx, py + 92, COURSES[S.course].name + ' · ' + MODES[S.mode].name, '#bfe6ff', 17, true);
    for (let i = 0; i < 3; i++)
      label(cx + (i - 1) * 74, py + 142, i < S.stars ? '★' : '☆',
            i < S.stars ? '#ffc93c' : 'rgba(200,220,240,0.4)', 56, true);
  } else {
    label(cx, py + 52, '💥 CRASHED', '#ffb0a0', 40, true);
    label(cx, py + 92, S.reason, '#ffd9d0', 16, true);
    label(cx, py + 124, COURSES[S.course].name + ' · ' + MODES[S.mode].name, '#bfe6ff', 16, true);
  }
  const rows = [
    ['Rings threaded', S.next + ' / ' + S.rings.length],
    ['Centre hits', String(S.centres)],
    ['Best combo', '×' + S.bestCombo],
    ['Near misses', String(S.nearMiss)],
    ['Flight time', fmtTime(S.time) + (won ? '  (par ' + fmtTime(COURSES[S.course].par) + ')' : '')],
    ['Landing bonus', S.landBonus ? '+' + S.landBonus.toLocaleString('en-US') : '—'],
  ];
  if (won) rows.push(['Time bonus', '+' + S.timeBonus.toLocaleString('en-US')],
                     ['Hull bonus', '+' + (Math.round(S.hull) * 5).toLocaleString('en-US')]);
  let ry = py + (won ? 196 : 168);
  for (const [k, v] of rows) {
    label(px + 56, ry, k, '#a8d4f0', 17, false, 'left');
    label(px + pw - 56, ry, v, '#ffffff', 17, true, 'right');
    ry += 32;
  }
  label(cx, ry + 16, 'FINAL SCORE  ' + S.finalScore.toLocaleString('en-US'), '#ffe9a8', 30, true);
  if (won && S.newUnlock >= 0)
    label(cx, ry + 52, '★ Unlocked: ' + COURSES[S.newUnlock].name + '!', '#9fd8a8', 18, true);
  const by = py + ph - 76;
  const three = won && S.course + 1 < COURSES.length;
  const bw = three ? (pw - 96) / 3 : 250;
  button(px + 32, by, bw, 54, won ? '↻ FLY AGAIN' : '↻ RETRY COURSE',
    () => { S.selCourse = S.course; S.selMode = S.mode; startRun(); }, { primary: true, size: 17 });
  if (three)
    button(px + 48 + bw, by, bw, 54, 'NEXT COURSE ▶',
      () => { S.selCourse = S.course + 1; startRun(); }, { size: 17 });
  button(px + pw - 32 - bw, by, bw, 54, '☰ MAIN MENU', toTitle, { size: 17 });
  label(cx, py + ph + 26, 'Enter — fly again · Esc — main menu', '#dff2ff', 14, false);
}
function toTitle() {
  audioInit(); sfx.click();
  loadCourse(S.selCourse, S.selMode); S.demo = true; S.screen = 'title';
}
function drawPause() {
  ctx.fillStyle = 'rgba(6,16,30,0.55)'; ctx.fillRect(0, 0, W, H);
  const cx = W / 2;
  panel(cx - 260, H * 0.24, 520, 340, 0.9);
  label(cx, H * 0.24 + 56, '⏸ PAUSED', '#ffffff', 38, true);
  label(cx, H * 0.24 + 96, COURSES[S.course].name + ' · ' + MODES[S.mode].name +
        ' · ring ' + Math.min(S.next + 1, S.rings.length) + '/' + S.rings.length, '#bfe6ff', 16, true);
  button(cx - 170, H * 0.24 + 126, 340, 54, '▶ RESUME (P)', () => { S.screen = 'play'; sfx.click(); },
         { primary: true });
  button(cx - 170, H * 0.24 + 194, 340, 54, '↻ RESTART (R)',
         () => { S.selCourse = S.course; S.selMode = S.mode; startRun(); });
  button(cx - 170, H * 0.24 + 262, 340, 54, '☰ MAIN MENU (Esc)', toTitle);
}

// ---------- input ----------
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  audioInit();
  if (k === 'm') { const m = audioMuteToggle(); announce(m ? 'SOUND OFF' : 'SOUND ON'); return; }
  if (S.screen === 'title') {
    if (k === 'enter') startRun();
    if (k === 'arrowleft' || k === 'a') S.selCourse = Math.max(0, S.selCourse - 1);
    if (k === 'arrowright' || k === 'd')
      S.selCourse = Math.min(Math.min(COURSES.length, save.unlocked) - 1, S.selCourse + 1);
    if (k === 'tab') { e.preventDefault(); S.selMode = (S.selMode + 1) % MODES.length; }
    return;
  }
  if (k === 'p' || (k === 'escape' && S.screen === 'play')) {
    if (S.screen === 'play') S.screen = 'pause';
    else if (S.screen === 'pause') S.screen = 'play';
    sfx.click(); return;
  }
  if (S.screen === 'pause' && k === 'escape') { toTitle(); return; }
  if ((S.screen === 'win' || S.screen === 'loss')) {
    if (k === 'enter' || k === 'r') { S.selCourse = S.course; S.selMode = S.mode; startRun(); }
    if (k === 'escape') toTitle();
    return;
  }
  if (S.screen === 'play' && k === 'r') {
    S.selCourse = S.course; S.selMode = S.mode; startRun(); return;
  }
  keys.add(k);
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', e => {
  mouse.px = e.clientX; mouse.py = e.clientY;
  mouse.x = e.clientX / W; mouse.y = e.clientY / H;
  if (S.screen === 'play' && Math.abs(mouse.x - 0.5) + Math.abs(mouse.y - 0.5) > 0.06)
    mouse.steer = true;
});
canvas.addEventListener('mousedown', e => {
  audioInit();
  mouse.px = e.clientX; mouse.py = e.clientY;
  for (const a of hitAreas)
    if (e.clientX >= a.x && e.clientX <= a.x + a.w && e.clientY >= a.y && e.clientY <= a.y + a.h) {
      a.action(); return;
    }
});
canvas.addEventListener('touchstart', e => {
  const t = e.touches[0]; mouse.x = t.clientX / W; mouse.y = t.clientY / H;
  mouse.px = t.clientX; mouse.py = t.clientY; mouse.steer = true; audioInit();
  for (const a of hitAreas)
    if (t.clientX >= a.x && t.clientX <= a.x + a.w && t.clientY >= a.y && t.clientY <= a.y + a.h) {
      a.action(); return;
    }
}, { passive: true });
canvas.addEventListener('touchmove', e => {
  const t = e.touches[0]; mouse.x = t.clientX / W; mouse.y = t.clientY / H;
}, { passive: true });

// ---------- deterministic screenshot staging (?shot=cover|title|win|loss) ----------
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
function stageShot(name) {
  S.t = 12.4;
  if (name === 'title') {
    save.unlocked = Math.max(save.unlocked, 3);
    save.stars = { 0: 3, 1: 2 }; save.best = { '0:course': 81.4, '1:course': 93.2 };
    S.selMode = 0; S.selCourse = 2;
    loadCourse(2, 0); S.demo = true; S.screen = 'title';
    // Demo plane mid-bank over the sunset coast for a living backdrop.
    Object.assign(S.plane, { x: -180, y: 205, z: 260, h: -0.34, pitch: 0.05, roll: -0.42, speed: 118 });
    S.next = 2;
  } else if (name === 'win') {
    loadCourse(2, 0);
    Object.assign(S.plane, { x: -160, y: 205, z: 760, h: 0.18, pitch: 0.05, roll: 0.26, speed: 116, throttle: 0.66 });
    S.rings.forEach(r => r.passed = true);
    S.next = 12; S.centres = 7; S.bestCombo = 9; S.nearMiss = 1; S.time = 88.6;
    S.score = 11400; S.landBonus = 1500; S.hull = 92; S.fuel = 41; S.combo = 9;
    S.timeBonus = 410; S.finalScore = 11400 + 410 + 460; S.stars = 3; S.newUnlock = 3;
    S.screen = 'win';
  } else if (name === 'loss') {
    loadCourse(4, 1);
    Object.assign(S.plane, { x: 640, y: 96, z: -980, h: 0.5, pitch: -0.3, roll: 0.78, speed: 64 });
    S.rings.slice(0, 7).forEach(r => r.passed = true);
    S.next = 7; S.centres = 3; S.bestCombo = 5; S.nearMiss = 2; S.time = 61.3;
    S.score = 4850; S.finalScore = 4850; S.hull = 0; S.fuel = 28; S.timeLeft = 14;
    S.reason = 'MOUNTAIN IMPACT — the ridge was higher than the climb.';
    for (let i = 0; i < 34; i++) spawnParticle(S.plane, 'smoke');
    S.particles.forEach((q, i) => { q.x += (i % 7 - 3) * 9; q.y += i * 1.6; q.z -= i * 5; });
    S.screen = 'loss';
  } else { // cover: dense mid-action chase view, gold ring ahead, full HUD
    loadCourse(2, 0);
    S.rings[0].passed = true; S.rings[1].passed = true;
    Object.assign(S.rings[0], { x: 402, y: 168, z: 1290 });
    Object.assign(S.rings[1], { x: 438, y: 178, z: 1046 });
    Object.assign(S.rings[2], { x: 452, y: 222, z: 612, heading: 0.1 });
    Object.assign(S.rings[3], { x: 610, y: 248, z: 168, heading: 0.34 });
    Object.assign(S.rings[4], { x: 760, y: 205, z: -300, heading: 0.18 });
    Object.assign(S.plane, {
      x: 402, y: 208, z: 952, h: 0.1,
      pitch: 0.06, roll: -0.27, speed: 124, throttle: 0.78,
    });
    S.next = 2; S.score = 12450; S.combo = 4; S.bestCombo = 6; S.centres = 2;
    S.time = 24.6; S.fuel = 76; S.hull = 100; S.windNow = 6;
    announce('CENTRE HIT  +1,100', 'combo ×4 — ring 3 dead ahead');
    S.screen = 'play';
  }
}
if (shot) stageShot(shot);

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (shot) dt = 0;                       // frozen, deterministic renders
  if (dt > 0) update(dt);
  const course = COURSES[S.course];
  makeCamera();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.shake > 0) {
    ctx.translate((Math.random() - 0.5) * S.shake * 14, (Math.random() - 0.5) * S.shake * 10);
    if (!shot) S.shake = Math.max(0, S.shake - dt * 1.6);
  }
  hitAreas = [];
  drawSky(course);
  drawGround(course);
  drawRunway(course);
  drawTownAndTrees(course);
  drawClouds(course);
  drawRings(course);
  drawParticles();
  drawAircraft();
  if (S.screen === 'title') drawTitle();
  else {
    drawHUD(course);
    if (S.screen === 'pause') drawPause();
    else if (S.screen === 'win') drawEndPanel(true);
    else if (S.screen === 'loss') drawEndPanel(false);
  }
}
requestAnimationFrame(frame);

// Test / debug surface (also handy for curious pilots in the console).
window.__sky = { S, COURSES, MODES, startRun, loadCourse, groundHeight,
                 keys, stageShot };
