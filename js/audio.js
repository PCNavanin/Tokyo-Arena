// ==================== KAIJU TOKYO — DYNAMIC WEB AUDIO & BGM ENGINE ====================
// Supports:
// - Normal Kaiju Tokyo Battle BGM + subtle urban wind/rumble ambience
// - Dynamic Low-HP Dramatic Strategy BGM (HP <= 3):
//     1) Auto-loads ./assets/audio/strategy-dramatic.mp3 if the user places the file there
//     2) Built-in high-tension orchestral Strategy Dramatic synthesizer fallback (no external files required!)
// - 6 custom signature monster attack SFX + realistic dice clatter, monster footsteps, armor block, and heavy KO explosion

let ctx = null;
let noiseBuffer = null;
let isSfxMuted = false;
let isBgmMuted = false;

// BGM State
let activeBgmMode = 'off'; // 'off' | 'normal' | 'lowhp'
let bgmSchedulerId = null;
let bgmStep = 0;
let bgmMasterGain = null;
let ambientSource = null;
let ambientGain = null;

// Optional custom MP3 for Low-HP Strategy Dramatic Music (Vanoss Gaming style)
let customLowHpAudio = null;
let customLowHpAvailable = null; // null = unchecked, true/false after probe

function ensureCtx() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    bgmMasterGain = ctx.createGain();
    bgmMasterGain.gain.value = isBgmMuted ? 0 : 0.24;
    bgmMasterGain.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (!noiseBuffer && ctx) {
    const len = ctx.sampleRate * 2;
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

// Unlock audio cleanly on first user interaction
let unlocked = false;
function unlockOnGesture() {
  if (unlocked) return;
  unlocked = true;
  ensureCtx();
  if (activeBgmMode !== 'off' && !bgmSchedulerId) startBgmLoop();
}
window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
window.addEventListener('keydown', unlockOnGesture, { passive: true });

// Probe optional user-provided MP3 once (never throws if absent)
async function checkCustomLowHpTrack() {
  if (customLowHpAvailable !== null) return customLowHpAvailable;
  try {
    const res = await fetch('./assets/audio/strategy-dramatic.mp3', { method: 'HEAD' });
    customLowHpAvailable = res.ok;
    if (res.ok) {
      customLowHpAudio = new Audio('./assets/audio/strategy-dramatic.mp3');
      customLowHpAudio.loop = true;
      customLowHpAudio.volume = isBgmMuted ? 0 : 0.42;
    }
  } catch (e) {
    customLowHpAvailable = false;
  }
  return customLowHpAvailable;
}

// ==================== LOW-LEVEL SYNTH HELPERS ====================
function playOsc({ freq, endFreq = null, dur = 0.12, type = 'sine', vol = 0.08, delay = 0, dest = null }) {
  const c = ensureCtx();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), t);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(dest || c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function playNoise({ dur = 0.2, filterType = 'bandpass', freq = 1000, endFreq = null, q = 1.2, vol = 0.08, delay = 0, dest = null }) {
  const c = ensureCtx();
  if (!c || !noiseBuffer) return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(Math.max(40, freq), t);
  if (endFreq !== null) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
  }

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.18));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest || c.destination);
  src.start(t);
  src.stop(t + dur + 0.03);
}

// ==================== AMBIENT TOKYO SOUNDSCAPE + DYNAMIC BGM ====================
function startAmbientBed() {
  const c = ensureCtx();
  if (!c || !noiseBuffer || ambientSource) return;

  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;

  const lpf = c.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.value = 175;

  const g = c.createGain();
  g.gain.value = 0.09;

  src.connect(lpf);
  lpf.connect(g);
  g.connect(bgmMasterGain);
  src.start();

  ambientSource = src;
  ambientGain = g;
}

function stopAmbientBed() {
  if (ambientSource) {
    try { ambientSource.stop(); } catch (e) {}
    ambientSource = null;
    ambientGain = null;
  }
}

// Note frequency helper (MIDI -> Hz)
function mtof(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

// 1) Normal Tokyo Kaiju Arena Groove (116 BPM heroic minor-pentatonic stomp)
const NORMAL_BASS = [40, 0, 40, 43, 45, 0, 43, 40, 38, 0, 38, 40, 43, 0, 47, 45]; // E2 groove
const NORMAL_LEAD = [64, 0, 67, 0, 69, 67, 64, 0, 62, 0, 64, 67, 71, 0, 69, 0];

// 2) Low-HP Dramatic Strategy Music (138 BPM Vanoss-style orchestral tension: D minor staccato strings, timpani, snare & brass!)
const STRAT_STRINGS = [
  50, 53, 57, 58, 57, 53, 50, 57, // Dm suspense arpeggio
  50, 53, 58, 61, 58, 53, 50, 58, // Bb / A7 tension
  50, 53, 57, 62, 60, 58, 57, 53, // Escalating climb
  52, 55, 58, 61, 64, 61, 58, 55  // Diminished dramatic turn-around
];
const STRAT_BRASS = [
  50, 0, 0, 0, 0, 0, 57, 0,
  58, 0, 0, 0, 0, 0, 55, 0,
  53, 0, 0, 0, 57, 0, 0, 0,
  52, 0, 0, 0, 57, 0, 61, 0
];

function tickBgmStep() {
  const c = ensureCtx();
  if (!c || isBgmMuted || activeBgmMode === 'off') return;

  if (activeBgmMode === 'lowhp') {
    // If custom MP3 is playing, let it carry the melody!
    if (customLowHpAvailable && customLowHpAudio && !customLowHpAudio.paused) return;

    const s = bgmStep % 32;
    // Urgent 16th-note staccato orchestral strings ostinato
    const strNote = STRAT_STRINGS[s];
    if (strNote) {
      playOsc({ freq: mtof(strNote), dur: 0.11, type: 'sawtooth', vol: 0.085, dest: bgmMasterGain });
      playOsc({ freq: mtof(strNote + 12), dur: 0.08, type: 'triangle', vol: 0.045, dest: bgmMasterGain });
    }
    // Deep dramatic timpani hits on beats 0, 6, 8, 14, 16, 22, 24, 28, 30
    if (s % 8 === 0 || s % 8 === 6 || s === 28) {
      const timpFreq = (s % 16 === 8) ? 73.4 : 82.4;
      playOsc({ freq: timpFreq * 1.4, endFreq: timpFreq * 0.72, dur: 0.28, type: 'sine', vol: 0.24, dest: bgmMasterGain });
    }
    // Crisp military strategy snare ticks
    if (s % 4 === 2 || s === 30 || s === 31) {
      playNoise({ dur: 0.06, filterType: 'highpass', freq: 1800, vol: 0.07, dest: bgmMasterGain });
    }
    // Dramatic ominous brass stabs & swells
    const brNote = STRAT_BRASS[s];
    if (brNote) {
      playOsc({ freq: mtof(brNote - 12), dur: 0.42, type: 'sawtooth', vol: 0.11, dest: bgmMasterGain });
      playOsc({ freq: mtof(brNote), dur: 0.36, type: 'sawtooth', vol: 0.07, dest: bgmMasterGain });
    }
  } else if (activeBgmMode === 'normal') {
    const s = bgmStep % 16;
    const bNote = NORMAL_BASS[s];
    if (bNote) {
      playOsc({ freq: mtof(bNote), dur: 0.18, type: 'triangle', vol: 0.14, dest: bgmMasterGain });
      playOsc({ freq: mtof(bNote), dur: 0.12, type: 'sawtooth', vol: 0.04, dest: bgmMasterGain });
    }
    const lNote = NORMAL_LEAD[s];
    if (lNote && bgmStep % 32 >= 16) {
      playOsc({ freq: mtof(lNote), dur: 0.14, type: 'square', vol: 0.032, dest: bgmMasterGain });
    }
    // Kaiju taiko stomp pulse
    if (s % 4 === 0) {
      playOsc({ freq: 95, endFreq: 42, dur: 0.18, type: 'sine', vol: 0.18, dest: bgmMasterGain });
    }
    if (s % 4 === 2) {
      playNoise({ dur: 0.05, filterType: 'bandpass', freq: 1400, vol: 0.04, dest: bgmMasterGain });
    }
  }
  bgmStep++;
}

function startBgmLoop() {
  stopBgmLoop();
  if (activeBgmMode === 'off') return;
  ensureCtx();
  startAmbientBed();

  if (activeBgmMode === 'lowhp') {
    checkCustomLowHpTrack().then(hasMp3 => {
      if (hasMp3 && customLowHpAudio && activeBgmMode === 'lowhp' && !isBgmMuted) {
        customLowHpAudio.currentTime = 0;
        customLowHpAudio.play().catch(() => {});
      }
    });
  } else if (customLowHpAudio && !customLowHpAudio.paused) {
    customLowHpAudio.pause();
  }

  const intervalMs = activeBgmMode === 'lowhp' ? 112 : 255; // 134 BPM 16ths for dramatic strategy vs 118 BPM 8ths normal
  bgmSchedulerId = setInterval(tickBgmStep, intervalMs);
}

function stopBgmLoop() {
  if (bgmSchedulerId) {
    clearInterval(bgmSchedulerId);
    bgmSchedulerId = null;
  }
  if (customLowHpAudio && !customLowHpAudio.paused) {
    customLowHpAudio.pause();
  }
}

export function setBgmMode(mode) {
  if (mode === activeBgmMode) return;
  activeBgmMode = mode;
  bgmStep = 0;
  if (mode === 'off') {
    stopBgmLoop();
    stopAmbientBed();
    return;
  }
  startBgmLoop();
}

export function updateMusicState(game) {
  if (!game || game.winner) {
    setBgmMode('off');
    return;
  }
  const activePlayer = game.players[game.activeIdx];
  const isActiveLowHp = Boolean(activePlayer && activePlayer.alive && activePlayer.hp <= 3);
  setBgmMode(isActiveLowHp ? 'lowhp' : 'normal');
}

export function getBgmMode() { return activeBgmMode; }
export function isSfxEnabled() { return !isSfxMuted; }
export function isBgmEnabled() { return !isBgmMuted; }

export function toggleSfxMute() {
  isSfxMuted = !isSfxMuted;
  return isSfxMuted;
}

export function toggleBgmMute() {
  isBgmMuted = !isBgmMuted;
  if (bgmMasterGain && ctx) {
    bgmMasterGain.gain.setTargetAtTime(isBgmMuted ? 0 : 0.24, ctx.currentTime, 0.06);
  }
  if (customLowHpAudio) {
    customLowHpAudio.volume = isBgmMuted ? 0 : 0.42;
    if (isBgmMuted && !customLowHpAudio.paused) customLowHpAudio.pause();
    else if (!isBgmMuted && activeBgmMode === 'lowhp') customLowHpAudio.play().catch(() => {});
  }
  return isBgmMuted;
}

let lastAttackSfxAt = 0;
let lastHitSfxAt = 0;
let lastWalkSfxAt = 0;

// ==================== UPGRADED GAME & SIGNATURE MONSTER SFX ====================
export const sfx = {
  // Realistic multi-tap acrylic/wood dice clatter on board tray
  roll: () => {
    if (isSfxMuted) return;
    [0, 0.055, 0.105, 0.165, 0.23, 0.30, 0.38].forEach((d, i) => {
      playNoise({ dur: 0.042, filterType: 'bandpass', freq: 1400 + i * 210, q: 3.2, vol: 0.09, delay: d });
      playOsc({ freq: 290 + (i % 3) * 110, endFreq: 180, dur: 0.035, type: 'triangle', vol: 0.045, delay: d });
    });
  },

  // Tactile mechanical lock click + crisp chime
  lock: () => {
    if (isSfxMuted) return;
    playNoise({ dur: 0.025, filterType: 'highpass', freq: 2400, vol: 0.07 });
    playOsc({ freq: 740, endFreq: 980, dur: 0.07, type: 'sine', vol: 0.065 });
  },

  // Shop purchase / coin chime
  buy: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 587, dur: 0.08, type: 'triangle', vol: 0.08 });
    playOsc({ freq: 880, dur: 0.14, type: 'triangle', vol: 0.085, delay: 0.07 });
    playOsc({ freq: 1174, dur: 0.18, type: 'sine', vol: 0.065, delay: 0.14 });
  },

  // Shop refresh shuffle whoosh
  refresh: () => {
    if (isSfxMuted) return;
    playNoise({ dur: 0.16, filterType: 'bandpass', freq: 600, endFreq: 2200, q: 1.5, vol: 0.08 });
    playOsc({ freq: 440, endFreq: 660, dur: 0.1, type: 'sine', vol: 0.05, delay: 0.05 });
  },

  // 3 heavy giant-monster footsteps when walking into/out of City Center
  walk: () => {
    if (isSfxMuted) return;
    const now = performance.now();
    if (now - lastWalkSfxAt < 350) return;
    lastWalkSfxAt = now;
    [0, 0.21, 0.42].forEach(d => {
      playOsc({ freq: 105, endFreq: 34, dur: 0.16, type: 'sine', vol: 0.16, delay: d });
      playNoise({ dur: 0.12, filterType: 'lowpass', freq: 260, vol: 0.09, delay: d });
    });
  },

  // Armor metallic deflection clang
  block: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 920, endFreq: 620, dur: 0.18, type: 'triangle', vol: 0.09 });
    playOsc({ freq: 1380, endFreq: 1100, dur: 0.14, type: 'square', vol: 0.04 });
  },

  // City hold VP bonus fanfare
  cityBonus: () => {
    if (isSfxMuted) return;
    [523, 659, 784].forEach((f, i) => playOsc({ freq: f, dur: 0.16, type: 'triangle', vol: 0.075, delay: i * 0.08 }));
  },

  // 6 HIGHLY DISTINCT SIGNATURE MONSTER ATTACK SOUNDS!
  attack: (kaijuId) => {
    if (isSfxMuted) return;
    const now = performance.now();
    if (now - lastAttackSfxAt < 220) return;
    lastAttackSfxAt = now;
    const c = ensureCtx();
    if (!c) return;

    if (kaijuId === 'kaiju') {
      // 🦖 KAIJU: Iconic Atomic Charge-Up Whine -> Deep Godzilla Blue Plasma Laser Beam!
      // 1) Rising sci-fi charge resonance (0.00 - 0.18s)
      playOsc({ freq: 140, endFreq: 1320, dur: 0.19, type: 'sine', vol: 0.085 });
      playOsc({ freq: 280, endFreq: 1980, dur: 0.18, type: 'triangle', vol: 0.045 });
      // 2) Roaring plasma heat-ray beam with detuned harmonics + sizzling plasma air (0.14 - 0.68s)
      playOsc({ freq: 82,  endFreq: 68,  dur: 0.56, type: 'sawtooth', vol: 0.13, delay: 0.14 });
      playOsc({ freq: 165, endFreq: 138, dur: 0.54, type: 'sawtooth', vol: 0.09, delay: 0.14 });
      playOsc({ freq: 620, endFreq: 420, dur: 0.50, type: 'sine',     vol: 0.075, delay: 0.14 });
      playNoise({ dur: 0.54, filterType: 'bandpass', freq: 2100, endFreq: 950, q: 2.4, vol: 0.12, delay: 0.14 });
    } else if (kaijuId === 'dragon') {
      // 🐉 DRAGON: Guttural Monster Roar -> Huge Billowing Red Flamethrower Inferno + Ember Crackles!
      // 1) Organic dragon throat growl (low FM-like dual sawtooth)
      playOsc({ freq: 118, endFreq: 54, dur: 0.28, type: 'sawtooth', vol: 0.11 });
      playOsc({ freq: 123, endFreq: 58, dur: 0.28, type: 'sawtooth', vol: 0.08 });
      // 2) Billowing warm roaring fire stream (deep rushing lowpass/bandpass flames)
      playNoise({ dur: 0.66, filterType: 'lowpass',  freq: 260, endFreq: 780, q: 0.8, vol: 0.22, delay: 0.04 });
      playNoise({ dur: 0.58, filterType: 'bandpass', freq: 520, endFreq: 1250, q: 0.7, vol: 0.16, delay: 0.10 });
      // 3) Crisp fiery ember crackle pops
      [0.16, 0.24, 0.31, 0.39, 0.48, 0.55].forEach(d => {
        playNoise({ dur: 0.025, filterType: 'highpass', freq: 4200, vol: 0.09, delay: d });
      });
    } else if (kaijuId === 'mecha') {
      // 🤖 MECHA ROBOT: Target Lock-On Radar Chirps -> 4 Shoulder Rocket Launches -> Heavy Bomb Detonations!
      // 1) Crisp digital targeting lock-on beep-beep
      playOsc({ freq: 1560, dur: 0.045, type: 'square', vol: 0.055, delay: 0.0 });
      playOsc({ freq: 2080, dur: 0.055, type: 'square', vol: 0.06,  delay: 0.055 });
      // 2) 4 Staggered shoulder pod pneumatic pops + ascending rocket thruster whooshes
      [0.09, 0.165, 0.24, 0.315].forEach(d => {
        playOsc({ freq: 210, endFreq: 75, dur: 0.06, type: 'triangle', vol: 0.09, delay: d });
        playNoise({ dur: 0.26, filterType: 'bandpass', freq: 1100, endFreq: 3600, q: 1.8, vol: 0.095, delay: d });
      });
      // 3) Heavy layered comic bomb impacts on target
      [0.52, 0.60, 0.68].forEach((d, idx) => {
        playOsc({ freq: 115 - idx * 12, endFreq: 26, dur: 0.32, type: 'sine', vol: 0.20, delay: d });
        playNoise({ dur: 0.34, filterType: 'lowpass', freq: 720, endFreq: 110, vol: 0.18, delay: d });
      });
    } else if (kaijuId === 'kraken') {
      // 🐙 KRAKEN: Swirling 3D Hydro-Whirlpool Vortex (LFO-Modulated Water Filter) + Underwater Bubbles + Ocean Crash!
      const t = c.currentTime;
      if (noiseBuffer) {
        const src = c.createBufferSource();
        src.buffer = noiseBuffer;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 4.2;
        bp.frequency.setValueAtTime(520, t);

        // Spinning vortex LFO wobbling filter frequency back & forth like a rotating water drill!
        const lfo = c.createOscillator();
        const lfoGain = c.createGain();
        lfo.frequency.setValueAtTime(9.5, t);
        lfoGain.gain.setValueAtTime(340, t);
        lfo.connect(lfoGain);
        lfoGain.connect(bp.frequency);

        const g = c.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.24, t + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.68);

        src.connect(bp); bp.connect(g); g.connect(c.destination);
        src.start(t); lfo.start(t);
        src.stop(t + 0.70); lfo.stop(t + 0.70);
      }
      // Playful rising underwater vortex bubbles
      [0.04, 0.11, 0.18, 0.27, 0.35].forEach((d, i) => {
        playOsc({ freq: 240 + i * 75, endFreq: 640 + i * 110, dur: 0.065, type: 'sine', vol: 0.08, delay: d });
      });
      // Big crashing seafoam wave splash on impact
      playNoise({ dur: 0.38, filterType: 'bandpass', freq: 1800, endFreq: 520, q: 0.8, vol: 0.17, delay: 0.24 });
    } else if (kaijuId === 'jelly') {
      // 🪼 JELLYFISH ALIEN: Eerie Alien Synth Shimmer -> High-Voltage Purple Thunderclap & Tesla Arc Zaps!
      // 1) Alien sci-fi dome charge shimmer
      playOsc({ freq: 720, endFreq: 1580, dur: 0.12, type: 'sine', vol: 0.07 });
      playOsc({ freq: 738, endFreq: 1615, dur: 0.12, type: 'sine', vol: 0.06 });
      // 2) Sharp thunderbolt whip-cracks + buzzing 120Hz high-voltage arc
      playOsc({ freq: 118, endFreq: 95, dur: 0.42, type: 'sawtooth', vol: 0.09, delay: 0.06 });
      [0.05, 0.12, 0.19, 0.27, 0.36].forEach((d, i) => {
        playNoise({ dur: 0.055, filterType: 'highpass', freq: 3400, vol: 0.16, delay: d });
        playOsc({ freq: 2600 - i * 320, endFreq: 190, dur: 0.075, type: 'square', vol: 0.085, delay: d });
      });
    } else {
      // 🦂 GIANT SCORPION: Whip-Tail Snap -> Wet Squelchy Venom Globs -> Sizzling Bubbling Green Acid!
      // 1) Sharp tail whip-snap
      playOsc({ freq: 1700, endFreq: 280, dur: 0.08, type: 'triangle', vol: 0.095 });
      // 2) Wet pressurized venom glob squirts (high-Q resonant downward filter drops)
      [0.04, 0.10, 0.16, 0.22].forEach((d, i) => {
        playNoise({ dur: 0.10, filterType: 'bandpass', freq: 1950 - i * 180, endFreq: 340, q: 7.5, vol: 0.16, delay: d });
        playOsc({ freq: 520 - i * 40, endFreq: 160, dur: 0.075, type: 'sine', vol: 0.07, delay: d });
      });
      // 3) Sizzling acid hiss + bubbling corrosive pops on target
      playNoise({ dur: 0.46, filterType: 'highpass', freq: 4400, vol: 0.13, delay: 0.26 });
      [0.28, 0.34, 0.40, 0.47, 0.54, 0.61].forEach((d, i) => {
        playOsc({ freq: 310 + (i % 3) * 140, endFreq: 860 + (i % 2) * 200, dur: 0.045, type: 'sine', vol: 0.075, delay: d });
      });
    }
  },

  // Generic hit impact thud
  hit: () => {
    if (isSfxMuted) return;
    const now = performance.now();
    if (now - lastHitSfxAt < 120) return;
    lastHitSfxAt = now;
    playOsc({ freq: 135, endFreq: 48, dur: 0.16, type: 'sawtooth', vol: 0.11 });
    playNoise({ dur: 0.14, filterType: 'lowpass', freq: 480, vol: 0.10 });
  },

  // Heavy Dramatic KO Explosion + Doom Brass Drop
  kill: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 170, endFreq: 28, dur: 0.58, type: 'sine', vol: 0.24 });
    playOsc({ freq: 130, endFreq: 42, dur: 0.48, type: 'sawtooth', vol: 0.13 });
    playNoise({ dur: 0.62, filterType: 'lowpass', freq: 950, endFreq: 120, vol: 0.20 });
    playOsc({ freq: 196, endFreq: 146, dur: 0.55, type: 'sawtooth', vol: 0.08, delay: 0.16 });
  },

  // Healing chime sparkle
  heal: () => {
    if (isSfxMuted) return;
    [440, 554, 659, 880].forEach((f, i) => playOsc({ freq: f, dur: 0.14, type: 'sine', vol: 0.07, delay: i * 0.065 }));
  },

  // Grand Victory Fanfare
  win: () => {
    if (isSfxMuted) return;
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => {
      playOsc({ freq: f, dur: i === 5 ? 0.45 : 0.16, type: 'triangle', vol: 0.10, delay: i * 0.11 });
      playOsc({ freq: f * 0.5, dur: i === 5 ? 0.45 : 0.16, type: 'sine', vol: 0.08, delay: i * 0.11 });
    });
  },

  // Evolution Transformation Power-Up Fanfare (Stage 1 / 2 / Apex!)
  evo: (stage = 1) => {
    if (isSfxMuted) return;
    const notes = stage >= 3 ? [392, 523, 659, 784, 1046, 1318] : [392, 523, 659, 784];
    playNoise({ dur: 0.45, filterType: 'bandpass', freq: 400, endFreq: 2600, q: 2.2, vol: 0.11 });
    notes.forEach((f, i) => {
      playOsc({ freq: f, dur: 0.24, type: 'triangle', vol: 0.095, delay: i * 0.085 });
      playOsc({ freq: f * 1.5, dur: 0.18, type: 'sine', vol: 0.045, delay: i * 0.085 });
    });
  },

  // Evo Gauge charge chime
  evoBoost: () => {
    if (isSfxMuted) return;
    [520, 740, 1040].forEach((f, i) => playOsc({ freq: f, dur: 0.12, type: 'sine', vol: 0.065, delay: i * 0.055 }));
  },

  // Energy Shield / Aegis Deflect crystalline clang
  shield: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 1180, endFreq: 760, dur: 0.24, type: 'triangle', vol: 0.11 });
    playOsc({ freq: 1760, endFreq: 1420, dur: 0.22, type: 'sine', vol: 0.08, delay: 0.03 });
    playNoise({ dur: 0.12, filterType: 'highpass', freq: 3200, vol: 0.08 });
  },

  // Emergency Escape smoke bomb poof + dash
  smoke: () => {
    if (isSfxMuted) return;
    playNoise({ dur: 0.34, filterType: 'lowpass', freq: 1800, endFreq: 280, vol: 0.18 });
    playOsc({ freq: 620, endFreq: 140, dur: 0.18, type: 'sine', vol: 0.09 });
  },

  // Phoenix Rebirth fiery soaring chord
  phoenix: () => {
    if (isSfxMuted) return;
    playNoise({ dur: 0.55, filterType: 'bandpass', freq: 350, endFreq: 1900, q: 1.2, vol: 0.16 });
    [293, 440, 587, 880, 1174].forEach((f, i) => {
      playOsc({ freq: f, dur: 0.38, type: 'sawtooth', vol: 0.065, delay: i * 0.07 });
      playOsc({ freq: f, dur: 0.42, type: 'triangle', vol: 0.085, delay: i * 0.07 });
    });
  },

  // Reckless Glory dark pulse + golden VP chime
  blood: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 140, endFreq: 48, dur: 0.32, type: 'sawtooth', vol: 0.14 });
    [659, 880, 1174, 1318].forEach((f, i) => playOsc({ freq: f, dur: 0.18, type: 'triangle', vol: 0.08, delay: 0.16 + i * 0.07 }));
  },

  // Fate Shifter crystalline dice flip chime
  fate: () => {
    if (isSfxMuted) return;
    [880, 1108, 1318, 1760].forEach((f, i) => playOsc({ freq: f, dur: 0.14, type: 'sine', vol: 0.075, delay: i * 0.05 }));
  },

  // Nuclear Core / Meteor Strike massive explosion
  nuke: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 140, endFreq: 24, dur: 0.72, type: 'sine', vol: 0.26 });
    playNoise({ dur: 0.78, filterType: 'lowpass', freq: 1200, endFreq: 95, vol: 0.24 });
  },

  // EMP Blast electric pulse
  emp: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 1800, endFreq: 90, dur: 0.42, type: 'sawtooth', vol: 0.11 });
    playNoise({ dur: 0.34, filterType: 'highpass', freq: 2400, vol: 0.13 });
  },

  // Treasure Raid coin steal jingle
  steal: () => {
    if (isSfxMuted) return;
    [987, 1318, 1568, 1975].forEach((f, i) => playOsc({ freq: f, dur: 0.10, type: 'triangle', vol: 0.08, delay: i * 0.06 }));
  },

  // Thorns reflection snap
  thorns: () => {
    if (isSfxMuted) return;
    playOsc({ freq: 760, endFreq: 260, dur: 0.14, type: 'sawtooth', vol: 0.09 });
    playNoise({ dur: 0.10, filterType: 'highpass', freq: 2600, vol: 0.09 });
  }
};
