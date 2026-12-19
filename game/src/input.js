// input.js — keyboard, mouse-drag stick and touch buttons, merged into one
// control sample the physics step consumes.

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    keys, mouseStick: null, touch: { roll: 0, pitch: 0, throttle: 0 },
    pressed: new Set(),
    sample() {
      let roll = 0, pitch = 0, throttle = 0;
      if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
      if (keys.has('arrowright') || keys.has('d')) roll += 1;
      if (keys.has('arrowup') || keys.has('w')) pitch -= 1;
      if (keys.has('arrowdown') || keys.has('s')) pitch += 1;
      if (keys.has('shift')) throttle += 1;
      if (keys.has('control') || keys.has(' ')) throttle -= 1;
      if (this.mouseStick) { roll += this.mouseStick.x; pitch += this.mouseStick.y; }
      roll += this.touch.roll; pitch += this.touch.pitch; throttle += this.touch.throttle;
      return {
        roll: Math.max(-1, Math.min(1, roll)),
        pitch: Math.max(-1, Math.min(1, -pitch)),
        throttle,
      };
    },
    takePress(name) {
      if (!this.pressed.has(name)) return false;
      this.pressed.delete(name);
      return true;
    },
  };

  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!keys.has(k)) input.pressed.add(k);
    keys.add(k);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  let dragging = null;
  canvas.addEventListener('pointerdown', (e) => { dragging = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    input.mouseStick = {
      x: Math.max(-1, Math.min(1, (e.clientX - dragging.x) / 130)),
      y: Math.max(-1, Math.min(1, (e.clientY - dragging.y) / 130)),
    };
  });
  addEventListener('pointerup', () => { dragging = null; input.mouseStick = null; });
  canvas.addEventListener('wheel', (e) => {
    input.touch.throttle = e.deltaY < 0 ? 1 : -1;
    setTimeout(() => { input.touch.throttle = 0; }, 160);
  }, { passive: true });

  const bind = (id, on, off) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); on(); });
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
  };
  bind('btn-left', () => input.touch.roll = -1, () => input.touch.roll = 0);
  bind('btn-right', () => input.touch.roll = 1, () => input.touch.roll = 0);
  bind('btn-up', () => input.touch.pitch = -1, () => input.touch.pitch = 0);
  bind('btn-down', () => input.touch.pitch = 1, () => input.touch.pitch = 0);
  bind('btn-throttle', () => input.touch.throttle = 1, () => input.touch.throttle = 0);
  return input;
}
