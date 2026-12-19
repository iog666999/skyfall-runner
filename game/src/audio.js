// audio.js — every sound is synthesised with WebAudio: engine hum that
// follows the throttle, wind rush, ring chimes, stall warning and a soft
// pad chord under the menu. No audio files, nothing to download.

export function createAudio() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null, master = null;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);

    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource(); wind.buffer = noise; wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 900;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();
  }

  function tone(freq, dur, type, vol, when = 0, slideTo = null) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  return {
    unlock: ensureStarted,
    setFlight(throttle, speed, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + throttle * 118, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.035 + throttle * 0.075 : 0, t, 0.1);
      windGain.gain.setTargetAtTime(flying ? Math.min(speed / 160, 1) * 0.11 : 0, t, 0.15);
    },
    ringChime(combo) { tone(660 + combo * 40, 0.35, 'sine', 0.22); tone(990 + combo * 40, 0.5, 'sine', 0.16, 0.07); },
    corePickup() { tone(520, 0.25, 'triangle', 0.2, 0, 1040); },
    stallWarning() { tone(880, 0.16, 'square', 0.07); tone(880, 0.16, 'square', 0.07, 0.2); },
    thud() { tone(70, 0.4, 'sine', 0.5, 0, 34); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.55, 'triangle', 0.2, i * 0.13)); },
    uiClick() { tone(740, 0.08, 'sine', 0.12); },
  };
}
