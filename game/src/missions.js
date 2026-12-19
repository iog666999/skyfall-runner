// missions.js — three sorties with different goals, so a flight is a set of
// decisions (throttle, fuel, hull) rather than a screensaver.

export const MISSIONS = [
  {
    id: 'circuit', name: '1 · RING CIRCUIT', palette: 'dawn', rings: 12,
    brief: 'Thread every ring down Ember Canyon, then land back on runway 36.',
    fuel: 100, wind: 0, timeLimit: 240, cores: false, landAtEnd: true,
  },
  {
    id: 'slalom', name: '2 · DUSK SLALOM', palette: 'dusk', rings: 16,
    brief: 'Tighter rings at dusk. Grab the amber energy cores to refuel mid-flight.',
    fuel: 78, wind: 6, timeLimit: 270, cores: true, landAtEnd: true,
  },
  {
    id: 'storm', name: '3 · STORM RUN', palette: 'storm', rings: 18,
    brief: 'Crosswind, turbulence and low cloud. Bring her home in one piece.',
    fuel: 92, wind: 16, timeLimit: 300, cores: true, landAtEnd: true,
  },
];

export function gradeLanding(sinkRate, lateralOffset, speedKnots) {
  if (sinkRate > 7 || Math.abs(lateralOffset) > 30) return { label: 'HARD ARRIVAL', points: 150 };
  if (sinkRate < 2.2 && Math.abs(lateralOffset) < 8 && speedKnots < 95)
    return { label: 'GREASED IT', points: 1200 };
  if (sinkRate < 4 && Math.abs(lateralOffset) < 16) return { label: 'SMOOTH TOUCHDOWN', points: 750 };
  return { label: 'FIRM BUT FAIR', points: 420 };
}

export function scoreSortie(state) {
  const ringPoints = state.ringsTaken * 500;
  const corePoints = state.coresTaken * 250;
  const timeBonus = Math.max(0, Math.round((state.mission.timeLimit - state.elapsed) * 4));
  const fuelBonus = Math.round(state.plane.fuel * 6);
  const hullBonus = Math.round(state.plane.hull * 5);
  const landing = state.landing ? state.landing.points : 0;
  return {
    ringPoints, corePoints, timeBonus, fuelBonus, hullBonus, landing,
    total: ringPoints + corePoints + timeBonus + fuelBonus + hullBonus + landing,
  };
}

export function medalFor(score, mission) {
  const gold = mission.rings * 500 + 2600;
  if (score >= gold) return 'GOLD WINGS';
  if (score >= gold * 0.72) return 'SILVER WINGS';
  if (score >= gold * 0.45) return 'BRONZE WINGS';
  return 'TRAINEE';
}
