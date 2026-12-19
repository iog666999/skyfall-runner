// render.js — a hand-written 3D projector over Canvas 2D: shaded terrain
// mesh, river, runway, glowing course rings, turbines, pines, clouds and a
// built-looking aircraft in chase view (or a framed cockpit with C).

import { terrainHeight, valleyCenterX, RUNWAY, PALETTES } from './world.js';
import { clamp, lerp } from './physics.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const focal = H * 1.02;
  let cam = null;

  function setupCamera(plane, mode) {
    const pitch = plane.pitch * (mode === 'cockpit' ? 0.85 : 0.45) - (mode === 'cockpit' ? 0.02 : 0.085);
    const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
    const fwd = { x: -sinH * Math.cos(pitch), y: Math.sin(pitch), z: -cosH * Math.cos(pitch) };
    const right = { x: cosH, y: 0, z: -sinH };
    const up = {
      x: right.y * fwd.z - right.z * fwd.y,
      y: right.z * fwd.x - right.x * fwd.z,
      z: right.x * fwd.y - right.y * fwd.x,
    };
    const back = mode === 'cockpit' ? 2 : 47;
    const lift = mode === 'cockpit' ? 3.2 : 17;
    cam = {
      x: plane.x - fwd.x * back, y: plane.y - fwd.y * back + lift, z: plane.z - fwd.z * back,
      fwd, right, up, roll: plane.roll * (mode === 'cockpit' ? 0.92 : 0.55),
      heading: plane.heading, pitch,
    };
  }

  function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
    if (cz < 3) return null;
    const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
    const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
    let sx = cx / cz * focal, sy = -cy / cz * focal;
    const cosR = Math.cos(-cam.roll), sinR = Math.sin(-cam.roll);
    const rx = sx * cosR - sy * sinR, ry = sx * sinR + sy * cosR;
    return { x: W / 2 + rx, y: H * 0.52 + ry, depth: cz, scale: focal / cz };
  }

  function fogMix(rgb, fog, depth) {
    const t = clamp(1 - Math.exp(-depth / 3400), 0, 0.92);
    return `rgb(${Math.round(lerp(rgb[0], fog[0], t))},${Math.round(lerp(rgb[1], fog[1], t))},${Math.round(lerp(rgb[2], fog[2], t))})`;
  }

  function drawSky(palette, time, storm) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, palette.skyTop);
    grad.addColorStop(0.45, palette.skyMid);
    grad.addColorStop(0.72, palette.skyLow);
    grad.addColorStop(1, palette.skyLow);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Sun disc with halo, fixed over the western ridge.
    const sunDir = project(cam.x - 2600, cam.y + 620, cam.z - 5200);
    if (sunDir) {
      const halo = ctx.createRadialGradient(sunDir.x, sunDir.y, 8, sunDir.x, sunDir.y, 300);
      halo.addColorStop(0, 'rgba(255,240,200,0.95)');
      halo.addColorStop(0.18, 'rgba(255,205,130,0.55)');
      halo.addColorStop(1, 'rgba(255,180,110,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(sunDir.x - 300, sunDir.y - 300, 600, 600);
      ctx.fillStyle = palette.sun;
      ctx.beginPath(); ctx.arc(sunDir.x, sunDir.y, 34, 0, 6.29); ctx.fill();
    }
    if (storm && Math.sin(time * 0.7) > 0.996) {
      ctx.fillStyle = 'rgba(230,240,255,0.35)'; ctx.fillRect(0, 0, W, H);
    }
    drawFarRidges(palette);
  }

  function drawFarRidges(palette) {
    for (let layer = 0; layer < 2; layer++) {
      const base = H * (0.56 + layer * 0.045);
      const amp = 90 - layer * 34;
      ctx.beginPath();
      ctx.moveTo(-40, H);
      for (let sx = -40; sx <= W + 40; sx += 36) {
        const worldAngle = cam.heading + (sx - W / 2) / focal;
        const n = Math.sin(worldAngle * 7.3 + layer * 2.1) * 0.55 +
                  Math.sin(worldAngle * 17.7 + layer) * 0.3 +
                  Math.sin(worldAngle * 41.0) * 0.15;
        ctx.lineTo(sx, base - Math.abs(n) * amp - cam.pitch * 260);
      }
      ctx.lineTo(W + 40, H);
      ctx.closePath();
      ctx.fillStyle = layer === 0 ? 'rgba(70,80,120,0.55)' : 'rgba(52,64,92,0.75)';
      ctx.fill();
    }
  }

  function terrainColor(x, z, h, palette) {
    const slope = Math.abs(terrainHeight(x + 55, z) - h) + Math.abs(terrainHeight(x, z + 55) - h);
    if (Math.abs(x - valleyCenterX(z)) < 82 && h < 17) return palette.water;
    let rgb;
    if (h > 500) rgb = palette.snow;
    else if (slope > 64 || h > 390) rgb = palette.rock;
    else {
      const t = clamp((h - 20) / 340, 0, 1);
      rgb = [0, 1, 2].map((i) => lerp(palette.groundLow[i], palette.groundHigh[i], t));
    }
    const patch = 0.92 + 0.14 * Math.abs(Math.sin(x * 0.004 + z * 0.003));
    const shade = clamp(1.1 - slope / 210, 0.58, 1.12) * patch;
    return rgb.map((v) => Math.min(255, v * shade));
  }

  function drawTerrain(plane, palette) {
    const rows = 36, cols = 42;
    const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
    const fwdX = -sinH, fwdZ = -cosH, rightX = cosH, rightZ = -sinH;
    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const depth = 40 + Math.pow(r / rows, 1.85) * 5600;
      const row = [];
      for (let c = 0; c <= cols; c++) {
        const lat = (c / cols - 0.5) * 2 * depth * 1.25;
        const x = plane.x + fwdX * depth + rightX * lat;
        const z = plane.z + fwdZ * depth + rightZ * lat;
        const y = terrainHeight(x, z);
        row.push({ x, y, z, p: project(x, y, z) });
      }
      grid.push(row);
    }
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = 0; c < cols; c++) {
        const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c + 1], e = grid[r + 1][c];
        if (!a.p || !b.p || !d.p || !e.p) continue;
        const midX = (a.x + d.x) / 2, midZ = (a.z + d.z) / 2, midH = (a.y + d.y) / 2;
        ctx.fillStyle = fogMix(terrainColor(midX, midZ, midH, palette), palette.fog, a.p.depth);
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
        ctx.lineTo(d.p.x, d.p.y); ctx.lineTo(e.p.x, e.p.y);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  function poly(points, fill, stroke, width) {
    if (points.some((p) => !p)) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width || 2; ctx.stroke(); }
  }

  function drawRunway(plane, time) {
    const hw = RUNWAY.width / 2;
    const corners = [
      project(RUNWAY.x - hw, 18.4, RUNWAY.z + 40), project(RUNWAY.x + hw, 18.4, RUNWAY.z + 40),
      project(RUNWAY.x + hw, 18.4, RUNWAY.z - RUNWAY.length), project(RUNWAY.x - hw, 18.4, RUNWAY.z - RUNWAY.length),
    ];
    poly(corners, '#33383f', 'rgba(255,255,255,0.85)', 2);
    // Threshold piano keys, centreline dashes and edge lights.
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const x = RUNWAY.x + i * 5.4;
      poly([project(x - 1.6, 18.7, RUNWAY.z - 30), project(x + 1.6, 18.7, RUNWAY.z - 30),
            project(x + 1.6, 18.7, RUNWAY.z - 95), project(x - 1.6, 18.7, RUNWAY.z - 95)], '#e8edf2');
    }
    for (let d = 140; d < RUNWAY.length - 60; d += 90) {
      poly([project(RUNWAY.x - 1.1, 18.7, RUNWAY.z - d), project(RUNWAY.x + 1.1, 18.7, RUNWAY.z - d),
            project(RUNWAY.x + 1.1, 18.7, RUNWAY.z - d - 42), project(RUNWAY.x - 1.1, 18.7, RUNWAY.z - d - 42)], '#f4f7fa');
    }
    const blink = Math.sin(time * 4) > 0;
    for (let d = 0; d <= RUNWAY.length; d += 75) {
      for (const side of [-1, 1]) {
        const p = project(RUNWAY.x + side * (hw + 3), 20, RUNWAY.z - d);
        if (!p) continue;
        ctx.fillStyle = blink ? '#ffe9a8' : '#ffb84d';
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.4, 1.2, 5), 0, 6.29); ctx.fill();
      }
    }
    const num = project(RUNWAY.x, 19, RUNWAY.z - 150);
    if (num && num.depth < 1600) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = `700 ${clamp(num.scale * 26, 8, 54)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('36', num.x, num.y);
    }
  }

  function drawHangars(scenery) {
    for (const h of scenery.hangars) {
      const w = 34, d = 46, tall = 17;
      const front = [project(h.x - w, h.y, h.z), project(h.x + w, h.y, h.z),
                     project(h.x + w, h.y + tall, h.z), project(h.x - w, h.y + tall, h.z)];
      const roof = [front[3], front[2], project(h.x + w, h.y + tall + 7, h.z - d),
                    project(h.x - w, h.y + tall + 7, h.z - d)];
      poly(roof, '#7a4a3a');
      poly(front, '#9aa4ae', 'rgba(30,36,44,0.6)', 1);
    }
  }

  function drawTurbines(scenery, time) {
    for (const t of scenery.turbines) {
      const base = project(t.x, t.y, t.z);
      const hub = project(t.x, t.y + 92 * t.s, t.z);
      if (!base || !hub || base.depth > 5200) continue;
      ctx.strokeStyle = 'rgba(238,244,248,0.92)';
      ctx.lineWidth = clamp(hub.scale * 2.4, 1, 5);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
      const blade = clamp(hub.scale * 44 * t.s, 3, 90);
      ctx.lineWidth = clamp(hub.scale * 1.5, 1, 3.4);
      for (let i = 0; i < 3; i++) {
        const a = time * 1.5 + t.phase + i * 2.094;
        ctx.beginPath(); ctx.moveTo(hub.x, hub.y);
        ctx.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade); ctx.stroke();
      }
    }
  }

  function drawPines(scenery, palette) {
    const sorted = [...scenery.pines].sort((a, b) =>
      Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
    for (const t of sorted) {
      const base = project(t.x, t.y, t.z);
      if (!base || base.depth > 2600 || base.depth < 60) continue;
      const h = clamp(base.scale * 26 * t.s, 2, 64);
      const w = h * 0.34;
      ctx.fillStyle = fogMix([34, 74, 44], palette.fog, base.depth);
      for (let layer = 0; layer < 3; layer++) {
        const ly = base.y - h * layer * 0.3, lw = w * (1 - layer * 0.26);
        ctx.beginPath();
        ctx.moveTo(base.x - lw, ly); ctx.lineTo(base.x + lw, ly);
        ctx.lineTo(base.x, ly - h * 0.52); ctx.closePath(); ctx.fill();
      }
    }
  }

  function drawClouds(scenery, time) {
    for (const c of scenery.clouds) {
      const drift = Math.sin(time * 0.02 + c.phase) * 60;
      const p = project(c.x + drift, c.y, c.z);
      if (!p || p.depth > 7000) continue;
      const w = clamp(p.scale * c.s, 12, 420);
      ctx.fillStyle = 'rgba(255,252,248,0.46)';
      for (let i = 0; i < 5; i++) {
        const ox = (i - 2) * w * 0.34, oy = Math.sin(i * 2.3 + c.phase) * w * 0.07;
        ctx.beginPath();
        ctx.ellipse(p.x + ox, p.y + oy, w * (0.42 - Math.abs(i - 2) * 0.07), w * 0.17, 0, 0, 6.29);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(210,190,205,0.35)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y + w * 0.1, w * 0.72, w * 0.13, 0, 0, 6.29); ctx.fill();
    }
  }

  function drawRing(ring, state, time) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = i / 40 * Math.PI * 2;
      const p = project(ring.x + Math.cos(a) * ring.radius, ring.y + Math.sin(a) * ring.radius, ring.z);
      if (!p) return;
      pts.push(p);
    }
    const depth = pts[0].depth;
    if (depth > 6500) return;
    const isNext = state === 'next';
    const color = ring.taken ? 'rgba(90,255,170,0.35)' : isNext ? '#ffd34d' : 'rgba(90,220,255,0.85)';
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = isNext ? 26 + Math.sin(time * 5) * 8 : 12;
    ctx.strokeStyle = color;
    ctx.lineWidth = clamp(pts[0].scale * (isNext ? 4.6 : 3), 1.6, 13);
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.stroke();
    ctx.restore();
    if (isNext) {
      // Light column so the target reads from kilometres away.
      const top = project(ring.x, ring.y + 420, ring.z);
      const centre = project(ring.x, ring.y, ring.z);
      if (top && centre) {
        const grad = ctx.createLinearGradient(0, top.y, 0, centre.y);
        grad.addColorStop(0, 'rgba(255,211,77,0)');
        grad.addColorStop(1, 'rgba(255,211,77,0.4)');
        ctx.fillStyle = grad;
        const w = clamp(centre.scale * 9, 2, 26);
        ctx.fillRect(centre.x - w / 2, top.y, w, centre.y - top.y);
      }
      const label = project(ring.x, ring.y + ring.radius + 26, ring.z);
      if (label && depth < 2600) {
        ctx.fillStyle = '#ffe9a8';
        ctx.font = `800 ${clamp(label.scale * 17, 11, 30)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`RING ${ring.index + 1}`, label.x, label.y);
      }
    }
  }

  function drawCores(cores, time) {
    for (const core of cores) {
      if (core.taken) continue;
      const bob = Math.sin(time * 2.2 + core.spin * 2) * 7;
      const p = project(core.x, core.y + bob, core.z);
      if (!p || p.depth > 4200) continue;
      const r = clamp(p.scale * 13, 3, 34);
      ctx.save();
      ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 22;
      ctx.fillStyle = '#ffcf6e';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r * 0.62, p.y);
      ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r * 0.62, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff6dd';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.3, 0, 6.29); ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles(particles) {
    for (const pt of particles) {
      const p = project(pt.x, pt.y, pt.z);
      if (!p) continue;
      ctx.globalAlpha = clamp(pt.life, 0, 1) * 0.85;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * pt.size, 1, 22), 0, 6.29);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // The aircraft, drawn large in chase view: swept wings, twin tails,
  // glazed canopy, engine glow and blinking nav lights.
  function drawAircraft(plane, time) {
    const cx = W / 2, cy = H * 0.635 - plane.pitch * 80;
    const s = 1.06;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.roll * 0.82);
    ctx.scale(s, s * (1 - Math.abs(plane.pitch) * 0.12));

    const wingGrad = ctx.createLinearGradient(-190, 0, 190, 0);
    wingGrad.addColorStop(0, '#8c2f39'); wingGrad.addColorStop(0.5, '#e8edf2');
    wingGrad.addColorStop(1, '#8c2f39');
    // Main swept wings with red tips.
    for (const side of [-1, 1]) {
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(side * 16, -6); ctx.lineTo(side * 188, 44); ctx.lineTo(side * 196, 58);
      ctx.lineTo(side * 30, 34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c73e4a';
      ctx.beginPath();
      ctx.moveTo(side * 158, 34); ctx.lineTo(side * 188, 44); ctx.lineTo(side * 196, 58);
      ctx.lineTo(side * 164, 50); ctx.closePath(); ctx.fill();
      // Engine nacelle + exhaust glow.
      ctx.fillStyle = '#39424e';
      ctx.beginPath(); ctx.ellipse(side * 62, 26, 13, 19, 0, 0, 6.29); ctx.fill();
      const glow = ctx.createRadialGradient(side * 62, 46, 1, side * 62, 46, 26);
      glow.addColorStop(0, `rgba(255,214,140,${0.55 + plane.throttle * 0.45})`);
      glow.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(side * 62, 48, 26, 0, 6.29); ctx.fill();
      // Twin tail fins.
      ctx.fillStyle = '#a93440';
      ctx.beginPath();
      ctx.moveTo(side * 34, 26); ctx.lineTo(side * 44, -34); ctx.lineTo(side * 56, -30);
      ctx.lineTo(side * 52, 30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2f5f8';
      ctx.fillRect(side > 0 ? 44 : -52, -30, 8, 9);
    }
    // Fuselage with spine shading.
    const bodyGrad = ctx.createLinearGradient(-30, 0, 30, 0);
    bodyGrad.addColorStop(0, '#9aa7b4'); bodyGrad.addColorStop(0.42, '#f4f7fa');
    bodyGrad.addColorStop(0.72, '#c9d3dd'); bodyGrad.addColorStop(1, '#7e8b98');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -118);
    ctx.bezierCurveTo(24, -92, 30, -30, 27, 34);
    ctx.bezierCurveTo(25, 62, 13, 76, 0, 78);
    ctx.bezierCurveTo(-13, 76, -25, 62, -27, 34);
    ctx.bezierCurveTo(-30, -30, -24, -92, 0, -118);
    ctx.fill();
    // Cheatline stripe and canopy glass.
    ctx.fillStyle = '#c73e4a';
    ctx.beginPath(); ctx.ellipse(0, 30, 27.5, 7, 0, 0, 6.29); ctx.fill();
    const glass = ctx.createLinearGradient(-14, -96, 14, -40);
    glass.addColorStop(0, '#bfe9ff'); glass.addColorStop(0.5, '#2e6ea8'); glass.addColorStop(1, '#173d5e');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -66, 14.5, 34, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-5, -82, 4.5, 15, -0.25, 0, 6.29); ctx.fill();
    // Nav lights: red left, green right, white strobe.
    const blink = Math.sin(time * 6) > 0.55;
    ctx.fillStyle = '#ff4d4d'; ctx.beginPath(); ctx.arc(-194, 52, 4.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#4dff88'; ctx.beginPath(); ctx.arc(194, 52, 4.5, 0, 6.29); ctx.fill();
    if (blink) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 76, 5, 0, 6.29); ctx.fill(); }
    ctx.restore();
  }

  function drawCockpitFrame(plane) {
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(plane.roll * 0.06);
    ctx.translate(-W / 2, -H / 2);
    ctx.fillStyle = '#141a22';
    ctx.beginPath();
    ctx.moveTo(0, H); ctx.lineTo(0, H * 0.78); ctx.lineTo(W * 0.2, H * 0.70);
    ctx.lineTo(W * 0.8, H * 0.70); ctx.lineTo(W, H * 0.78); ctx.lineTo(W, H);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1e2733';
    ctx.fillRect(0, H * 0.735, W, 10);
    for (const side of [0, 1]) {
      ctx.fillStyle = '#10151d';
      ctx.beginPath();
      const x = side ? W : 0, dir = side ? -1 : 1;
      ctx.moveTo(x, 0); ctx.lineTo(x + dir * 44, 0);
      ctx.lineTo(x + dir * W * 0.105, H * 0.72); ctx.lineTo(x, H * 0.8);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(160,220,255,0.10)';
    ctx.beginPath();
    ctx.moveTo(W * 0.18, 0); ctx.lineTo(W * 0.42, 0); ctx.lineTo(W * 0.2, H * 0.7);
    ctx.lineTo(W * 0.08, H * 0.7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawScene(game) {
    const palette = PALETTES[game.mission.palette];
    setupCamera(game.plane, game.cameraMode);
    drawSky(palette, game.time, game.mission.palette === 'storm');
    drawTerrain(game.plane, palette);
    drawRunway(game.plane, game.time);
    drawHangars(game.scenery);
    drawTurbines(game.scenery, game.time);
    drawPines(game.scenery, palette);
    const farFirst = [...game.rings].sort((a, b) =>
      Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
    for (const ring of farFirst)
      drawRing(ring, ring.index === game.nextRing ? 'next' : 'later', game.time);
    drawCores(game.cores, game.time);
    drawClouds(game.scenery, game.time);
    drawParticles(game.particles);
    if (game.cameraMode === 'cockpit') drawCockpitFrame(game.plane);
    else if (game.state !== 'menu') drawAircraft(game.plane, game.time);
    // Vignette for depth.
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(4,8,20,0.42)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
  }

  return { drawScene, ctx, W, H };
}
