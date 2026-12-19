// main.js — game state machine and loop: menu, three sorties, pause and
// debrief, plus an autopilot that flies the menu backdrop and the
// screenshot poses (?shot=cover|cockpit|menu|landing).

import { buildRingCourse, buildEnergyCores, buildScenery, terrainHeight, RUNWAY } from './world.js';
import { MISSIONS, gradeLanding, scoreSortie } from './missions.js';
import { createPlane, stepFlight, resolveGroundContact, clamp, knots } from './physics.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';

const canvas = document.getElementById('sky');
const renderer = createRenderer(canvas);
const hud = createHud(renderer.ctx, renderer.W, renderer.H);
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const game = {
  state: 'menu', time: 0, missionIndex: 0, mission: MISSIONS[0],
  plane: createPlane(), rings: [], cores: [], scenery: buildScenery(),
  nextRing: 0, ringsTaken: 0, coresTaken: 0, score: 0, combo: 0, comboTimer: 0,
  elapsed: 0, particles: [], cameraMode: 'chase', message: '', messageUntil: 0,
  landing: null, won: false, outcomeTitle: '', best: [0, 0, 0], autopilot: false,
  stallBeepAt: 0, landedFor: 0,
};
try { game.best = JSON.parse(localStorage.getItem('skyfall-best') || '[0,0,0]'); } catch { /* fresh pilot */ }

function say(message, seconds = 2.2) {
  game.message = message;
  game.messageUntil = game.time + seconds;
}

function startSortie(index, pose = null) {
  game.missionIndex = index;
  game.mission = MISSIONS[index];
  game.plane = createPlane();
  game.plane.fuel = game.mission.fuel;
  game.rings = buildRingCourse(game.mission.rings, index * 18);
  game.cores = game.mission.cores ? buildEnergyCores(game.rings) : [];
  game.nextRing = 0; game.ringsTaken = 0; game.coresTaken = 0; game.onFinal = false;
  game.score = 0; game.combo = 0; game.elapsed = 0;
  game.particles = []; game.landing = null; game.landedFor = 0;
  game.state = 'flying';
  say(game.mission.name, 2.6);
  if (pose) pose();
}

// Steers toward the next ring (or the runway) — menu backdrop, demo and
// screenshot poses. A human taking the stick always overrides it.
function autopilotControls() {
  const plane = game.plane;
  const ring = game.rings[game.nextRing];
  const target = ring || (plane.z < 850 && !game.onFinal
    ? { x: RUNWAY.x, y: 175, z: 1650 }
    : { x: RUNWAY.x, y: 14, z: RUNWAY.z - 1150 });
  if (!ring && plane.z > 850) game.onFinal = true;
  const desiredHeading = Math.atan2(-(target.x - plane.x), -(target.z - plane.z));
  let headingError = desiredHeading - plane.heading;
  headingError = Math.atan2(Math.sin(headingError), Math.cos(headingError));
  const dist = Math.hypot(target.x - plane.x, target.z - plane.z);
  const aheadX = plane.x - Math.sin(plane.heading) * 420;
  const aheadZ = plane.z - Math.cos(plane.heading) * 420;
  const safeY = !ring && game.onFinal ? target.y : Math.max(target.y, terrainHeight(aheadX, aheadZ) + 130);
  const desiredPitch = clamp(Math.atan2(safeY - plane.y, Math.max(dist, 1)), -0.34, 0.38);
  return {
    roll: clamp(headingError * 2.2, -1, 1),
    pitch: clamp(desiredPitch / 0.52, -1, 1),
    throttle: plane.speed < (ring ? 98 : 58) ? 1 : plane.speed > (ring ? 122 : 74) ? -1 : 0,
  };
}

function burst(x, y, z, color, count = 26) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * 6.28, sp = 14 + Math.random() * 42;
    game.particles.push({
      x, y, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (Math.random() - 0.5) * 30,
      life: 1, size: 2.4 + Math.random() * 2.6, color,
    });
  }
}

function finishSortie(won, title) {
  game.won = won;
  game.outcomeTitle = title;
  game.state = 'debrief';
  const total = scoreSortie(game).total;
  if (total > game.best[game.missionIndex]) {
    game.best[game.missionIndex] = total;
    try { localStorage.setItem('skyfall-best', JSON.stringify(game.best)); } catch { /* private mode */ }
  }
  if (won) audio.fanfare();
}

function updateFlight(dt) {
  const plane = game.plane;
  const human = input.sample();
  const humanActive = Math.abs(human.roll) + Math.abs(human.pitch) + Math.abs(human.throttle) > 0.05;
  const controls = game.autopilot && !humanActive ? autopilotControls() : human;
  stepFlight(plane, controls, dt, game.mission, game.time);
  game.elapsed += dt;
  game.comboTimer -= dt;
  if (game.comboTimer <= 0) game.combo = 0;

  // Exhaust trail particles.
  if (Math.random() < 0.85) {
    game.particles.push({
      x: plane.x + Math.sin(plane.heading) * 16, y: plane.y - 2,
      z: plane.z + Math.cos(plane.heading) * 16,
      vx: 0, vy: -3, vz: 0, life: 0.55, size: 1.7, color: 'rgba(255,240,220,0.9)',
    });
  }
  for (const pt of game.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.life -= dt * 0.9;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0).slice(-420);

  const ring = game.rings[game.nextRing];
  if (ring) {
    const dist = Math.hypot(ring.x - plane.x, ring.y - plane.y, ring.z - plane.z);
    if (dist < ring.radius * 0.94) {
      ring.taken = true;
      game.nextRing++; game.ringsTaken++;
      game.combo = Math.min(game.combo + 1, 8);
      game.comboTimer = 9;
      const points = 500 + (game.combo - 1) * 60;
      game.score += points;
      burst(ring.x, ring.y, ring.z, '#ffd34d', 34);
      audio.ringChime(game.combo);
      say(game.nextRing >= game.rings.length ? 'COURSE CLEAR — LAND ON RUNWAY 36' : `RING ${ring.index + 1}  +${points}`);
    }
  }
  for (const core of game.cores) {
    if (!core.taken && Math.hypot(core.x - plane.x, core.y - plane.y, core.z - plane.z) < 46) {
      core.taken = true; game.coresTaken++;
      plane.fuel = clamp(plane.fuel + 20, 0, 100);
      game.score += 250;
      burst(core.x, core.y, core.z, '#ffb84d', 22);
      audio.corePickup();
      say('ENERGY CORE  +250 · FUEL +20');
    }
  }

  const contact = resolveGroundContact(plane);
  if (game.state === 'menu' && contact !== 'none') { setupMenuBackdrop(); return; }
  if (contact === 'landed') {
    game.landedFor += dt;
    plane.speed = Math.max(0, plane.speed - dt * 26);
    plane.throttle = Math.max(0, plane.throttle - dt * 0.8);
    if (!game.landing)
      game.landing = gradeLanding(Math.abs(plane.verticalSpeed), plane.x - RUNWAY.x, knots(plane));
    if (game.nextRing >= game.rings.length && (plane.speed < 34 || game.landedFor > 2.4))
      finishSortie(true, 'SORTIE COMPLETE');
    else if (game.nextRing < game.rings.length && plane.speed < 20)
      say('ON THE GROUND — THROTTLE UP TO TAKE OFF AGAIN');
  } else if (contact === 'scraped') {
    say('SCRAPED THE TERRAIN — HULL -12');
    audio.thud();
    plane.y += 14; plane.pitch = Math.max(plane.pitch, 0.12);
  } else if (contact === 'crashed') {
    audio.thud();
    burst(plane.x, plane.y + 6, plane.z, '#ff8a5c', 44);
    if (plane.hull <= 0) finishSortie(false, 'AIRCRAFT DOWN');
    else { say('HARD IMPACT — HULL CRITICAL'); plane.y += 26; plane.speed *= 0.72; }
  }
  if (plane.stalled && game.time > game.stallBeepAt) {
    audio.stallWarning();
    game.stallBeepAt = game.time + 1.1;
  }
  if (game.state === 'flying' && game.elapsed > game.mission.timeLimit)
    finishSortie(false, 'OUT OF TIME');
  audio.setFlight(plane.throttle, plane.speed, game.state === 'flying');
}

function handleKeys() {
  if (input.takePress('c') && game.state === 'flying')
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
  if ((input.takePress('p') || input.takePress('escape')) &&
      (game.state === 'flying' || game.state === 'paused'))
    game.state = game.state === 'flying' ? 'paused' : 'flying';
  if (input.takePress('r') && game.state !== 'menu') startSortie(game.missionIndex);
  if (input.takePress('m')) { game.state = 'menu'; setupMenuBackdrop(); }
  if (game.state === 'menu') {
    if (input.takePress('arrowleft')) selectMission(game.missionIndex - 1);
    if (input.takePress('arrowright')) selectMission(game.missionIndex + 1);
    if (input.takePress('enter')) { audio.unlock(); startSortie(game.missionIndex); }
  } else if (game.state === 'debrief' && input.takePress('enter')) {
    startSortie(game.missionIndex);
  }
}

function selectMission(index) {
  game.missionIndex = (index + MISSIONS.length) % MISSIONS.length;
  setupMenuBackdrop();
  audio.uiClick();
}

function setupMenuBackdrop() {
  game.mission = MISSIONS[game.missionIndex];
  game.rings = buildRingCourse(game.mission.rings, game.missionIndex * 18);
  game.cores = game.mission.cores ? buildEnergyCores(game.rings) : [];
  game.nextRing = 2; game.ringsTaken = 2;
  game.rings[0].taken = true; game.rings[1].taken = true;
  const ring = game.rings[3];
  game.plane = createPlane();
  Object.assign(game.plane, {
    x: ring.x + 60, y: ring.y + 26, z: ring.z + 980,
    heading: 0.06, speed: 104, throttle: 0.8, fuel: game.mission.fuel,
  });
  game.autopilot = true;
}

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (game.state !== 'menu') return;
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width * renderer.W;
  const y = (e.clientY - rect.top) / rect.height * renderer.H;
  for (let i = 0; i < 3; i++) {
    const cardX = renderer.W / 2 - 470 + i * 320;
    if (x > cardX && x < cardX + 300 && y > 238 && y < 434) {
      if (i === game.missionIndex) startSortie(i);
      else selectMission(i);
      return;
    }
  }
  startSortie(game.missionIndex);
});
addEventListener('keydown', () => audio.unlock());

// Screenshot poses: real gameplay states the maker captures for the dossier.
function applyShotPose() {
  game.autopilot = true;
  if (shotMode === 'menu') { game.state = 'menu'; setupMenuBackdrop(); return; }
  if (shotMode === 'cockpit') {
    startSortie(1, () => {
      const ring = game.rings[5];
      game.rings.slice(0, 5).forEach((r) => r.taken = true);
      game.nextRing = 5; game.ringsTaken = 5; game.score = 2870; game.combo = 4;
      Object.assign(game.plane, { x: ring.x - 120, y: ring.y + 44, z: ring.z + 720, heading: -0.1, speed: 104, throttle: 0.82, fuel: 64 });
      game.messageUntil = 0;
      game.cameraMode = 'cockpit';
    });
  } else if (shotMode === 'landing') {
    startSortie(0, () => {
      game.rings.forEach((r) => r.taken = true);
      game.nextRing = game.rings.length; game.ringsTaken = game.rings.length;
      game.score = 6420;
      Object.assign(game.plane, { x: -150, y: 112, z: 560, heading: -0.17, pitch: -0.06, speed: 58, throttle: 0.32, fuel: 41 });
      say('FINAL APPROACH — RUNWAY 36', 30);
    });
  } else if (shotMode === 'cover') {
    startSortie(0, () => {
      const ring = game.rings[3];
      game.rings.slice(0, 3).forEach((r) => r.taken = true);
      game.nextRing = 3; game.ringsTaken = 3; game.score = 1740; game.combo = 3;
      Object.assign(game.plane, { x: ring.x - 270, y: ring.y + 34, z: ring.z + 760, heading: -0.3, roll: -0.34, speed: 104, throttle: 0.84, fuel: 82 });
      game.messageUntil = 0;
    });
  }
}

setupMenuBackdrop();
if (shotMode) applyShotPose();

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  game.time += dt;
  handleKeys();
  if (game.state === 'flying' || game.state === 'menu') updateFlight(dt);
  if (game.state === 'menu') game.elapsed = 0;
  renderer.drawScene(game);
  if (game.state === 'menu') hud.drawMenu(game);
  else {
    hud.drawFlightHud(game);
    if (game.state === 'paused') hud.drawPause();
    if (game.state === 'debrief') hud.drawDebrief(game);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__skyfall = game;
