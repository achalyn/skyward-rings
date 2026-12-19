// SKYWARD RINGS — course data. Five courses of twelve rings each (60 rings),
// three modes. Each course is a heading/altitude script flown from the same
// home airfield; the ring line is generated deterministically from it, so a
// course is identical on every run and every machine.

export const MODES = [
  { id: 'course', name: 'COURSE', blurb: 'Fly all 12 rings in order. Centre hits build your combo.', short: '12 rings in order · combo scoring' },
  { id: 'time',   name: 'TIME ATTACK', blurb: 'The clock is falling. Every ring buys back seconds.', short: 'Beat the clock · rings add time' },
  { id: 'free',   name: 'FREE FLIGHT', blurb: 'No clock, no gates. Explore, then grease a runway landing.', short: 'Explore · land on the runway' },
];

// sky: [zenith, mid, horizon]; sun: azimuth deg / elevation; fog: horizon haze.
export const COURSES = [
  {
    name: 'MEADOW DAWN', sub: 'Patchwork fields & the home strip', short: 'fields & home strip', tod: 'DAWN',
    sky: ['#2e6fb7', '#7db8e8', '#f6d9a8'], fog: '#cfe3ee', sunAz: 78, sunEl: 0.32,
    sun: '#fff3c4', light: 1.0, wind: 2, dark: 0,
    heads: [0, -18, 14, -8, 22, -26, 10, 0, -16, 18, -6, 0],
    alts:  [150, 170, 140, 190, 160, 210, 150, 180, 140, 200, 160, 150],
    par: 95,
  },
  {
    name: 'RIVERBEND', sub: 'Follow the silver river north', short: 'follow the river', tod: 'MORNING',
    sky: ['#1f5fa8', '#5ea9dd', '#cfeaf2'], fog: '#c4e2ea', sunAz: 115, sunEl: 0.62,
    sun: '#fff8d8', light: 1.05, wind: 4, dark: 0,
    heads: [-12, -34, -6, 26, 44, 12, -22, -44, -14, 18, 38, 6],
    alts:  [130, 110, 160, 200, 150, 120, 180, 220, 160, 130, 190, 150],
    par: 100,
  },
  {
    name: 'CANYON COAST', sub: 'Golden hour over coast & town', short: 'coast & town', tod: 'SUNSET',
    sky: ['#3a3f7d', '#c65d7b', '#ffb36b'], fog: '#e8a37c', sunAz: 262, sunEl: 0.13,
    sun: '#ffd27a', light: 0.88, wind: 6, dark: 0.18,
    heads: [16, 38, 8, -28, -48, -16, 24, 46, 14, -20, -40, -4],
    alts:  [170, 210, 160, 130, 190, 240, 180, 140, 200, 250, 180, 160],
    par: 105,
  },
  {
    name: 'ALPINE NIGHT', sub: 'Lit rings over a sleeping town', short: 'lit rings, dark town', tod: 'NIGHT',
    sky: ['#050b24', '#10244d', '#2c4a73'], fog: '#1d3355', sunAz: 40, sunEl: 0.5,
    sun: '#e8f0ff', light: 0.42, wind: 5, dark: 1,
    heads: [-24, -52, -20, 18, 52, 24, -14, -46, -58, -24, 16, 0],
    alts:  [220, 260, 210, 170, 240, 290, 230, 190, 270, 300, 240, 210],
    par: 110,
  },
  {
    name: 'STORM CROWN', sub: 'Gusts, low cloud, thin margins', short: 'gusts & low cloud', tod: 'STORM DAWN',
    sky: ['#33455e', '#6d8299', '#d9b98a'], fog: '#9db0b8', sunAz: 95, sunEl: 0.22,
    sun: '#ffe9bb', light: 0.72, wind: 13, dark: 0.35,
    heads: [28, 58, 22, -30, -62, -28, 34, 64, 26, -36, -58, -10],
    alts:  [190, 150, 240, 290, 210, 160, 260, 310, 220, 170, 250, 200],
    par: 115,
  },
];

export const RING_RADIUS = 21;      // metres — generous, centre hits are the skill
export const START = { x: 0, y: 150, z: 620, heading: 0 };
export const RUNWAY = { x: 260, z: 620, length: 620, width: 46, heading: 0 };

// Build the 12 ring centres for a course. Heading 0 = north (-z).
export function buildRings(course) {
  const rings = [];
  let x = START.x, z = START.z - 430;
  for (let i = 0; i < course.heads.length; i++) {
    const h = course.heads[i] * Math.PI / 180;
    if (i > 0) { x += Math.sin(h) * 430; z += -Math.cos(h) * 430; }
    rings.push({
      x, y: course.alts[i], z, heading: h, r: RING_RADIUS,
      passed: false, centre: 0, flash: 0,
    });
  }
  return rings;
}
