// world.js — the Ember Canyon: analytic terrain, the ring course, the runway,
// wind turbines, pines and clouds. Everything is deterministic from a seed so
// every sortie flies the same recognisable valley.

export const RUNWAY = { x: 0, z: 0, heading: 0, length: 900, width: 64 };

export const PALETTES = {
  dawn: {
    skyTop: '#2b4a8f', skyMid: '#7fb2e5', skyLow: '#ffd9a0', sun: '#fff3c4',
    fog: [250, 205, 160], groundLow: [64, 122, 66], groundHigh: [112, 116, 72],
    rock: [104, 84, 72], snow: [245, 248, 255], water: [64, 140, 190],
  },
  dusk: {
    skyTop: '#1c2450', skyMid: '#6a4a8f', skyLow: '#ff9a5c', sun: '#ffd27a',
    fog: [238, 150, 110], groundLow: [56, 98, 62], groundHigh: [132, 104, 76],
    rock: [104, 78, 76], snow: [255, 226, 214], water: [52, 104, 168],
  },
  storm: {
    skyTop: '#141c30', skyMid: '#3d4c66', skyLow: '#8fa3b8', sun: '#dfe8f2',
    fog: [150, 164, 182], groundLow: [58, 86, 66], groundHigh: [116, 102, 84],
    rock: [88, 84, 88], snow: [235, 240, 248], water: [44, 92, 130],
  },
};

function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function ridgeNoise(x, z) {
  let sum = 0, amp = 1, scale = 2600;
  for (let octave = 0; octave < 4; octave++) {
    const n = valueNoise(x + octave * 917, z - octave * 613, scale);
    sum += (1 - Math.abs(2 * n - 1)) * amp;
    amp *= 0.55; scale *= 0.5;
  }
  return sum / 1.9;
}

// The valley the course follows: a gentle S-curve heading north (-z).
export function valleyCenterX(z) {
  return Math.sin(z * 0.00042) * 900 + Math.sin(z * 0.0011 + 1.7) * 260;
}

export function terrainHeight(x, z) {
  const distFromValley = Math.abs(x - valleyCenterX(z));
  const wall = Math.pow(Math.min(distFromValley / 1700, 1.6), 1.8) * 430;
  const hills = ridgeNoise(x, z) * 250 + valueNoise(x, z, 420) * 46;
  let h = 24 + hills * Math.min(0.25 + distFromValley / 900, 1) + wall;
  // Carve the river bed along the valley floor.
  const river = Math.exp(-(distFromValley * distFromValley) / (2 * 90 * 90));
  h = h * (1 - river * 0.55) + 6 * river;
  // Flatten the airfield plateau around the runway.
  const dx = x - RUNWAY.x, dz = z - (RUNWAY.z - 200);
  const flat = Math.exp(-((dx / 520) ** 2 + (dz / 1250) ** 2));
  return h * (1 - flat) + 18 * flat;
}

export function isWater(x, z) {
  return Math.abs(x - valleyCenterX(z)) < 78 && terrainHeight(x, z) < 16;
}

// One ring of the course: an out-and-back circuit. Rings thread the valley
// northbound on the west lane, climb over the saddle, then return southbound
// on the east lane and finish lined up for final approach to runway 36.
export function buildRingCourse(count, seedLift) {
  const rings = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const outbound = t < 0.52;
    const leg = outbound ? t / 0.52 : (t - 0.52) / 0.48;
    const z = outbound ? -1400 - leg * 5100 : -6500 + leg * 4900;
    const lane = outbound ? -170 : 310;
    const x = valleyCenterX(z) + lane + Math.sin(i * 1.35) * 200;
    const climb = Math.sin(t * Math.PI) * 330;
    const y = terrainHeight(x, z) + 215 + climb + Math.sin(i * 2.1) * 45 + seedLift;
    rings.push({ x, y, z, radius: 62 - Math.min(i, 10) * 1.6, taken: false, index: i });
  }
  return rings;
}

export function buildEnergyCores(rings) {
  return rings.filter((_, i) => i % 2 === 1).map((r, i) => ({
    x: r.x + (i % 2 ? 150 : -150), y: r.y + 30, z: r.z - 320, taken: false, spin: i,
  }));
}

function scatter(count, seed, minDist, maxDist) {
  const out = [];
  let s = seed;
  const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967295; };
  for (let i = 0; i < count; i++) {
    const z = -rand() * 12500 + 600;
    const side = rand() < 0.5 ? -1 : 1;
    const x = valleyCenterX(z) + side * (minDist + rand() * (maxDist - minDist));
    out.push({ x, z, y: terrainHeight(x, z), s: 0.7 + rand() * 0.9, phase: rand() * 6.28 });
  }
  return out;
}

export function buildScenery() {
  return {
    turbines: scatter(26, 1234567, 520, 1300),
    pines: scatter(240, 987654, 150, 1500),
    clouds: scatter(30, 555111, 0, 2600).map((c) => ({
      x: c.x, z: c.z, y: 780 + c.s * 460, s: 110 + c.s * 150, phase: c.phase,
    })),
    hangars: [
      { x: -150, z: -180 }, { x: -170, z: -330 }, { x: 160, z: -260 }, { x: 175, z: -430 },
    ].map((h) => ({ ...h, y: terrainHeight(h.x, h.z) })),
  };
}

export function runwayPoint(along, across) {
  return { x: RUNWAY.x + across, z: RUNWAY.z - along, y: 18 };
}

export function distanceToRunwayThreshold(p) {
  return Math.hypot(p.x - RUNWAY.x, p.z - (RUNWAY.z - RUNWAY.length));
}
