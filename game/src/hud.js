// hud.js — lit instruments: heading tape, airspeed and altitude tapes,
// artificial horizon, throttle/fuel/hull bars, a moving-map radar, mission
// panel, warning banners, and the menu / pause / debrief screens.

import { headingDegrees, knots, feet, clamp } from './physics.js';
import { terrainHeight, valleyCenterX } from './world.js';
import { MISSIONS, scoreSortie, medalFor } from './missions.js';

const INK = '#d9f2ff', DIM = 'rgba(160,210,240,0.75)', GOLD = '#ffd34d';
const PANEL = 'rgba(8,20,38,0.62)', EDGE = 'rgba(120,205,255,0.55)';

export function createHud(ctx, W, H) {
  function panel(x, y, w, h, r = 10) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = PANEL; ctx.fill();
    ctx.strokeStyle = EDGE; ctx.lineWidth = 1.4; ctx.stroke();
  }
  function text(str, x, y, size, color = INK, align = 'left', weight = 700) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
  }
  function bar(x, y, w, label, value, color) {
    text(label, x, y + 4, 12, DIM);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(x + 52, y - 7, w, 12, 6); ctx.fill();
    ctx.fillStyle = value < 22 ? '#ff5c5c' : color;
    ctx.beginPath(); ctx.roundRect(x + 52, y - 7, w * clamp(value, 0, 100) / 100, 12, 6); ctx.fill();
    text(`${Math.round(value)}`, x + 58 + w, y + 4, 12, INK);
  }

  function drawCompass(plane) {
    const cx = W / 2, y = 16, w = 460;
    panel(cx - w / 2, y, w, 44);
    const hdg = headingDegrees(plane);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(cx - w / 2 + 4, y + 3, w - 8, 38, 8); ctx.clip();
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = -70; d <= 70; d += 5) {
      const deg = ((Math.round((hdg + d) / 5) * 5) % 360 + 360) % 360;
      const x = cx + (deg - hdg + ((deg - hdg + 540) % 360) - (deg - hdg)) * 0 +
        (((deg - hdg + 540) % 360) - 180) * 3.1;
      if (deg % 45 === 0) text(names[deg], x, y + 30, 17, deg === 0 ? GOLD : INK, 'center', 800);
      else if (deg % 30 === 0) text(`${deg / 10}`, x, y + 28, 12, DIM, 'center');
      else { ctx.fillStyle = DIM; ctx.fillRect(x - 1, y + 30, 2, 7); }
    }
    ctx.restore();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(cx - 8, y + 44); ctx.lineTo(cx + 8, y + 44); ctx.lineTo(cx, y + 56);
    ctx.closePath(); ctx.fill();
    text(`${String(Math.round(hdg)).padStart(3, '0')}°`, cx, y + 76, 19, GOLD, 'center', 800);
  }

  function drawTape(x, label, value, unit, step, color) {
    const y = 166, h = 300, cy = y + h / 2;
    panel(x, y, 92, h);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, 86, h - 6, 8); ctx.clip();
    const base = Math.round(value / step) * step;
    for (let i = -6; i <= 6; i++) {
      const v = base + i * step;
      const ty = cy - (v - value) / step * 26;
      if (ty < y + 16 || ty > y + h - 8) continue;
      ctx.fillStyle = DIM; ctx.fillRect(x + 8, ty - 1, 14, 2);
      text(`${v}`, x + 82, ty + 5, 14, INK, 'right');
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(6,16,30,0.92)';
    ctx.beginPath(); ctx.roundRect(x - 4, cy - 21, 100, 42, 8); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    text(`${Math.round(value)}`, x + 46, cy + 8, 25, color, 'center', 800);
    text(label, x + 46, y - 12, 13, DIM, 'center', 800);
    text(unit, x + 46, y + h + 24, 12, DIM, 'center');
  }

  function drawHorizon(plane, cx, cy, r) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll);
    const pitchPx = plane.pitch * r * 1.5;
    ctx.fillStyle = '#3d7dc4'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = '#8a6238'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * 1.6, pitchPx - 1.5, r * 3.2, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
    for (const deg of [-20, -10, 10, 20]) {
      const ly = pitchPx + deg * r / 28, lw = deg % 20 === 0 ? r * 0.42 : r * 0.26;
      ctx.beginPath(); ctx.moveTo(-lw, ly); ctx.lineTo(lw, ly); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = EDGE; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx, cy + 8);
    ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.62, cy); ctx.stroke();
    text('ATT', cx, cy + r + 20, 11, DIM, 'center', 800);
  }

  function drawRadar(game, cx, cy, r) {
    panel(cx - r - 8, cy - r - 8, (r + 8) * 2, (r + 8) * 2, 14);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.clip();
    ctx.fillStyle = 'rgba(6,26,34,0.9)'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const scale = r / 2600;
    // River and valley walls as a moving map.
    ctx.strokeStyle = 'rgba(90,190,255,0.85)'; ctx.lineWidth = 5;
    ctx.beginPath();
    for (let dz = -2600; dz <= 900; dz += 160) {
      const wx = valleyCenterX(game.plane.z + dz);
      const px = cx + (wx - game.plane.x) * scale, py = cy + dz * scale;
      dz === -2600 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,205,255,0.25)'; ctx.lineWidth = 1;
    for (const rr of [0.4, 0.7, 1]) { ctx.beginPath(); ctx.arc(cx, cy, r * rr, 0, 6.29); ctx.stroke(); }
    // Runway, rings and cores.
    ctx.fillStyle = '#e8edf2';
    ctx.fillRect(cx + (0 - game.plane.x) * scale - 2, cy + (0 - game.plane.z) * scale - 12, 4, 24);
    for (const ring of game.rings) {
      const px = cx + (ring.x - game.plane.x) * scale, py = cy + (ring.z - game.plane.z) * scale;
      if (Math.hypot(px - cx, py - cy) > r - 4) continue;
      ctx.fillStyle = ring.taken ? 'rgba(90,255,170,0.5)' : ring.index === game.nextRing ? GOLD : '#5adcff';
      ctx.beginPath(); ctx.arc(px, py, ring.index === game.nextRing ? 5 : 3.4, 0, 6.29); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = EDGE; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.stroke();
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(game.plane.heading);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 9); ctx.lineTo(0, 4); ctx.lineTo(-7, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text('MAP · N UP', cx, cy + r + 24, 11, DIM, 'center', 800);
  }

  function drawMissionPanel(game) {
    const x = 24, y = 16;
    panel(x, y, 300, 118);
    text(game.mission.name, x + 16, y + 30, 18, GOLD, 'left', 800);
    const left = Math.max(0, game.mission.timeLimit - game.elapsed);
    const mm = Math.floor(left / 60), ss = String(Math.floor(left % 60)).padStart(2, '0');
    text(`RINGS  ${game.ringsTaken} / ${game.rings.length}`, x + 16, y + 58, 16);
    text(`TIME   ${mm}:${ss}`, x + 16, y + 82, 16, left < 30 ? '#ff8a8a' : INK);
    text(`SCORE  ${game.score}`, x + 16, y + 106, 16, '#9fe8ff');
    if (game.combo > 1) text(`COMBO x${game.combo}`, x + 176, y + 58, 16, GOLD, 'left', 800);
    const ring = game.rings[game.nextRing];
    if (ring) {
      const dist = Math.round(Math.hypot(ring.x - game.plane.x, ring.y - game.plane.y, ring.z - game.plane.z));
      text(`NEXT RING ${dist} m`, x + 176, y + 82, 14, DIM);
    } else {
      text('LAND ON RWY 36', x + 176, y + 82, 14, GOLD, 'left', 800);
    }
  }

  function drawFlightHud(game) {
    const plane = game.plane;
    drawCompass(plane);
    drawMissionPanel(game);
    drawTape(24, 'AIRSPEED', knots(plane), 'KNOTS', 20, plane.stalled ? '#ff5c5c' : '#9fe8ff');
    drawTape(W - 116, 'ALTITUDE', feet(plane.y), 'FEET', 200, '#b8ffc9');
    const agl = Math.max(0, Math.round(feet(plane.y - terrainHeight(plane.x, plane.z))));


    panel(W / 2 - 268, H - 108, 536, 92, 14);
    drawHorizon(plane, W / 2 - 196, H - 62, 38);
    bar(W / 2 - 128, H - 84, 158, 'THR', plane.throttle * 100, '#ffb84d');
    bar(W / 2 - 128, H - 56, 158, 'FUEL', plane.fuel, '#5adcff');
    bar(W / 2 - 128, H - 28, 158, 'HULL', plane.hull, '#7dff9a');
    text(game.cameraMode === 'cockpit' ? 'CAM COCKPIT' : 'CAM CHASE', W / 2 + 196, H - 80, 13, DIM, 'center', 800);
    text('C camera · P pause', W / 2 + 196, H - 56, 12, DIM, 'center');
    text(`AGL ${agl}ft · VS ${Math.round(plane.verticalSpeed * 197)}`, W / 2 + 198, H - 36, 11.5, agl < 300 ? '#ffb84d' : DIM, 'center', 800);

    drawRadar(game, W - 118, H - 128, 82);

    // Target direction arrow toward the next ring.
    const ring = game.rings[game.nextRing];
    if (ring) {
      const bearing = Math.atan2(-(ring.x - plane.x), -(ring.z - plane.z));
      let rel = bearing - plane.heading;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      ctx.save();
      ctx.translate(W / 2, 128); ctx.rotate(rel);
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(10, 10); ctx.lineTo(0, 3); ctx.lineTo(-10, 10);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (plane.stalled) banner('STALL — NOSE DOWN, ADD POWER', '#ff5c5c', game.time);
    else if (plane.fuel < 18 && plane.fuel > 0) banner('LOW FUEL', '#ffb84d', game.time);
    else if (plane.fuel <= 0) banner('ENGINE OUT — GLIDE HOME', '#ff5c5c', game.time);
    if (game.message && game.time < game.messageUntil)
      text(game.message, W / 2, 196, 30, GOLD, 'center', 800);
  }

  function banner(msg, color, time) {
    if (Math.sin(time * 7) < -0.25) return;
    panel(W / 2 - 230, 150, 460, 42);
    text(msg, W / 2, 179, 20, color, 'center', 800);
  }

  function drawMenu(game) {
    ctx.fillStyle = 'rgba(6,10,26,0.38)'; ctx.fillRect(0, 0, W, H);
    text('SKYFALL RUNNER', W / 2, 118, 64, '#ffffff', 'center', 900);
    text('C A N Y O N   C I R C U I T', W / 2, 156, 21, GOLD, 'center', 800);
    text('Thread the rings down Ember Canyon. Mind your fuel, your hull and the stall — then land her home.',
      W / 2, 190, 16, INK, 'center', 600);
    MISSIONS.forEach((m, i) => {
      const x = W / 2 - 470 + i * 320, y = 238;
      const selected = i === game.missionIndex;
      panel(x, y, 300, 196, 16);
      if (selected) {
        ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.roundRect(x, y, 300, 196, 16); ctx.stroke();
      }
      text(m.name, x + 150, y + 42, 20, selected ? GOLD : INK, 'center', 800);
      wrapText(m.brief, x + 24, y + 76, 252, 15, DIM);
      text(`${m.rings} rings · fuel ${m.fuel}%`, x + 150, y + 150, 14, INK, 'center');
      text(m.wind ? `wind ${m.wind} kt` : 'calm air', x + 150, y + 174, 14, DIM, 'center');
      if (game.best[i]) text(`BEST ${game.best[i]}`, x + 150, y + 196 - 4, 12, '#9fe8ff', 'center');
    });
    text('◀ ▶ choose sortie      ENTER / CLICK take off', W / 2, 492, 20, '#ffffff', 'center', 800);
    panel(W / 2 - 470, 522, 940, 128, 14);
    text('FLY', W / 2 - 430, 556, 15, GOLD, 'left', 800);
    text('Arrows / WASD or drag mouse — bank and pitch      SHIFT / CTRL or wheel — throttle', W / 2 - 430, 584, 15);
    text('C — chase / cockpit camera      P — pause      R — restart sortie      M — menu', W / 2 - 430, 612, 15);
    text('Slow flight stalls. Full throttle drinks fuel. Terrain is unforgiving. A greased landing pays best.', W / 2 - 430, 640, 15, DIM);
  }

  function wrapText(str, x, y, maxWidth, size, color) {
    ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
    const words = str.split(' ');
    let line = '', ly = y;
    for (const word of words) {
      if (ctx.measureText(line + word).width > maxWidth) {
        text(line.trim(), x, ly, size, color, 'left', 600);
        line = ''; ly += size + 7;
      }
      line += word + ' ';
    }
    if (line.trim()) text(line.trim(), x, ly, size, color, 'left', 600);
  }

  function drawPause() {
    ctx.fillStyle = 'rgba(6,10,26,0.55)'; ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 220, H / 2 - 130, 440, 260, 18);
    text('PAUSED', W / 2, H / 2 - 66, 40, '#ffffff', 'center', 900);
    text('P / ESC — resume', W / 2, H / 2 - 6, 18);
    text('R — restart sortie', W / 2, H / 2 + 32, 18);
    text('M — back to menu', W / 2, H / 2 + 70, 18);
  }

  function drawDebrief(game) {
    ctx.fillStyle = 'rgba(6,10,26,0.5)'; ctx.fillRect(0, 0, W, H);
    const s = scoreSortie(game);
    panel(W / 2 - 300, 92, 600, 520, 20);
    text(game.outcomeTitle, W / 2, 158, 38, game.won ? GOLD : '#ff8a8a', 'center', 900);
    text(medalFor(s.total, game.mission), W / 2, 194, 19, INK, 'center', 800);
    const rows = [
      [`Rings ${game.ringsTaken}/${game.rings.length}`, s.ringPoints],
      [`Energy cores ${game.coresTaken}`, s.corePoints],
      ['Time bonus', s.timeBonus],
      ['Fuel remaining', s.fuelBonus],
      ['Hull intact', s.hullBonus],
      [game.landing ? game.landing.label : 'No landing', s.landing],
    ];
    rows.forEach(([label, pts], i) => {
      text(label, W / 2 - 240, 248 + i * 44, 19);
      text(`${pts}`, W / 2 + 240, 248 + i * 44, 19, '#9fe8ff', 'right', 800);
    });
    ctx.fillStyle = EDGE; ctx.fillRect(W / 2 - 240, 512, 480, 2);
    text('TOTAL', W / 2 - 240, 556, 24, '#ffffff', 'left', 900);
    text(`${s.total}`, W / 2 + 240, 556, 30, GOLD, 'right', 900);
    text('ENTER — fly again      M — menu', W / 2, 660, 18, INK, 'center', 800);
  }

  return { drawFlightHud, drawMenu, drawPause, drawDebrief };
}
