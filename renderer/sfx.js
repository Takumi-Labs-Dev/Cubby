/* Cozy sounds. Everything is preloaded once and played through Web Audio, so a click sounds the instant it happens.
   UI sounds get a tiny random pitch change (±5%) so nothing ever sounds exactly the same twice. */
const SFX = (() => {
  const NAMES = ['hover', 'tap', 'select', 'on', 'off', 'open', 'type', 'pop', 'launch', 'error', 'lock', 'unlock', 'remove'];
  const buffers = {};
  let ctx = null;
  let master = null;
  let enabled = true;
  let volume = 0.7;

  function ensure() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function load(name) {
    return new Promise(resolve => {
      const req = new XMLHttpRequest();
      req.open('GET', `assets/sounds/${name}.wav`);
      req.responseType = 'arraybuffer';
      req.onload = () => {
        if (!req.response || !req.response.byteLength) return resolve();
        ensure().decodeAudioData(req.response, buf => { buffers[name] = buf; resolve(); }, () => resolve());
      };
      req.onerror = () => resolve();
      req.send();
    });
  }

  const ready = Promise.all(NAMES.map(load));

  function play(name, { vol = 1, rate = null, jitter = 0.05 } = {}) {
    const buf = buffers[name];
    if (!enabled || !buf || volume <= 0) return;
    ensure();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate ?? 1 + (Math.random() * 2 - 1) * jitter;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(master);
    src.start();
  }

  function configure({ enabled: e, volume: v }) {
    if (typeof e === 'boolean') enabled = e;
    if (typeof v === 'number') { volume = Math.min(1, Math.max(0, v)); if (master) master.gain.value = volume; }
  }

  return { play, configure, ready, unlock: ensure, get enabled() { return enabled; }, get volume() { return volume; } };
})();
