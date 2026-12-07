window.Nexus = window.Nexus || {};

Nexus.Sound = (function () {
  const STORAGE_KEY = 'nexus_cet_sound';
  let ctx = null;

  function readPref() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === null ? true : v !== 'false';
    } catch (_) {
      return true;
    }
  }

  let enabled = readPref();

  function getContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch (_) {
      ctx = null;
    }
    return ctx;
  }

  function playTone(freq, startOffset, duration, type, volume) {
    const audioCtx = getContext();
    if (!audioCtx) return;
    try {
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime + (startOffset || 0);
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume || 0.08, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    } catch (_) {
      // Graceful no-op when Web Audio playback is blocked or unsupported
    }
  }

  return {
    isEnabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      try {
        localStorage.setItem(STORAGE_KEY, String(enabled));
      } catch (_) {}
      if (enabled) this.hit();
      return enabled;
    },
    hit() {
      if (!enabled) return;
      playTone(523.25, 0, 0.08, 'sine', 0.07);
      playTone(659.25, 0.06, 0.11, 'sine', 0.08);
    },
    miss() {
      if (!enabled) return;
      playTone(210, 0, 0.09, 'triangle', 0.07);
      playTone(155, 0.07, 0.13, 'triangle', 0.06);
    },
    combo() {
      if (!enabled) return;
      playTone(523.25, 0, 0.07, 'sine', 0.07);
      playTone(659.25, 0.055, 0.07, 'sine', 0.07);
      playTone(783.99, 0.11, 0.08, 'sine', 0.08);
      playTone(1046.5, 0.165, 0.14, 'triangle', 0.08);
    }
  };
})();
