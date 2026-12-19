// physics.js — arcade flight model with real consequences: throttle and
// pitch trade speed for height, slow flight stalls, fuel burns faster at
// full power, and terrain contact costs hull.

import { terrainHeight, RUNWAY } from './world.js';

export const STALL_SPEED = 38; // m/s, below this the wing gives up

export function createPlane() {
  return {
    x: RUNWAY.x, y: 210, z: 700,
    heading: 0, pitch: 0, roll: 0,
    speed: 86, throttle: 0.72, verticalSpeed: 0,
    fuel: 100, hull: 100, stalled: false, grounded: false,
  };
}

export function stepFlight(plane, controls, dt, mission, time) {
  const authority = Math.min(plane.speed / 70, 1.15);
  plane.roll += ((controls.roll * 1.05) - plane.roll) * Math.min(dt * 3.2, 1);
  plane.pitch += ((controls.pitch * 0.52) - plane.pitch) * Math.min(dt * 2.4, 1);
  plane.throttle = clamp(plane.throttle + controls.throttle * dt * 0.55, 0, 1);

  // Turn rate comes from bank, and only while the wing is flying.
  const turnRate = Math.sin(plane.roll) * 0.62 * authority;
  plane.heading += turnRate * dt;

  // Energy: engine pushes, drag and climbing bleed speed, diving gains it.
  const thrust = plane.throttle * 34 * (plane.fuel > 0 ? 1 : 0);
  const drag = 0.0016 * plane.speed * plane.speed + Math.abs(plane.roll) * 3.2;
  plane.speed += (thrust - drag - Math.sin(plane.pitch) * 26) * dt;
  plane.speed = clamp(plane.speed, 12, 168);

  plane.stalled = plane.speed < STALL_SPEED;
  const liftPitch = plane.stalled ? -0.34 : plane.pitch;
  plane.verticalSpeed = Math.sin(liftPitch) * plane.speed - (plane.stalled ? 9 : 0);

  const windX = mission.wind * Math.sin(time * 0.13) + (mission.wind > 10 ? Math.sin(time * 2.7) * 4 : 0);
  const cosH = Math.cos(plane.heading), sinH = Math.sin(plane.heading);
  const forward = Math.cos(liftPitch) * plane.speed;
  plane.x += (-sinH * forward + windX) * dt;
  plane.z += (-cosH * forward) * dt;
  plane.y += plane.verticalSpeed * dt;
  plane.y = Math.min(plane.y, 2400);

  plane.fuel = Math.max(0, plane.fuel - dt * (0.1 + plane.throttle * plane.throttle * 0.52));
  return plane;
}

export function groundClearance(plane) {
  return plane.y - terrainHeight(plane.x, plane.z);
}

// Returns 'none' | 'landed' | 'crashed' | 'scraped' for this frame.
export function resolveGroundContact(plane) {
  const ground = terrainHeight(plane.x, plane.z);
  if (plane.y > ground + 2) { plane.grounded = false; return 'none'; }
  const onRunway = Math.abs(plane.x - RUNWAY.x) < RUNWAY.width / 2 + 6 &&
    plane.z < RUNWAY.z + 60 && plane.z > RUNWAY.z - RUNWAY.length - 60;
  const sink = -plane.verticalSpeed;
  if (onRunway && sink < 9 && Math.abs(plane.roll) < 0.35 && plane.speed > 30) {
    plane.y = ground + 2; plane.grounded = true;
    return 'landed';
  }
  if (sink < 4.5 && plane.speed < 62 && Math.abs(plane.roll) < 0.3) {
    plane.y = ground + 2; plane.grounded = true;
    plane.hull -= 12;
    return 'scraped';
  }
  plane.y = ground + 2;
  plane.hull -= 34 + sink * 2.4;
  return 'crashed';
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function headingDegrees(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}
export function knots(plane) { return plane.speed * 1.944; }
export function feet(metres) { return metres * 3.281; }
