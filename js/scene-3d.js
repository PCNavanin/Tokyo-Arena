import { KAIJU_ROSTER } from './constants.js';

let stageWorld = null;
let monstersLayer = null;
let fxCanvas = null;
let fctx = null;
let rafId = null;

let cameraMode = 'overview'; // 'overview' | 'player'
let mouseParX = 0;
let mouseParY = 0;
let lastActiveId = null;

const standeeEls = {};
const standeeState = {}; // playerId -> { kaijuId, poses, apexUrl, evoStage, slotX, slotY, naturalFlip, facingLeft, pose, lockUntil, walkTimer, resetTimer }
const poseSheetCache = {};
const apexSpriteCache = {};
let activeEffects = [];
let particles = [];
let embers = [];

let bridge = {
  getGame: () => null,
  sfx: {},
  onShowVictory: () => {}
};

export function registerWorldBridge(handlers) {
  bridge = { ...bridge, ...handlers };
}

export function setCameraMode(mode) {
  cameraMode = mode;
  updateCameraTransform();
}

export function getCameraMode() {
  return cameraMode;
}

// ==================== AUTO 2x2 SPRITE SHEET & APEX SPRITE PROCESSOR ====================
function stripWhiteBg(ctx, w, h, clearInteriorWhite = false) {
  const idata = ctx.getImageData(0, 0, w, h);
  const d = idata.data;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0, qTail = 0;

  const isNearWhite = (idx) => {
    const p = idx * 4;
    const r = d[p], g = d[p + 1], b = d[p + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    return minC > 224 && (maxC - minC) < 28;
  };

  const enqueue = (x, y) => {
    const idx = y * w + x;
    if (!visited[idx] && isNearWhite(idx)) {
      visited[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) { enqueue(x, 0); enqueue(x, h - 1); }
  for (let y = 0; y < h; y++) { enqueue(0, y); enqueue(w - 1, y); }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    d[idx * 4 + 3] = 0;
    const x = idx % w, y = (idx / w) | 0;
    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  if (clearInteriorWhite) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        if (d[p + 3] === 0) continue;
        const minC = Math.min(d[p], d[p + 1], d[p + 2]);
        const maxC = Math.max(d[p], d[p + 1], d[p + 2]);
        if (minC > 236 && (maxC - minC) < 18) d[p + 3] = 0;
      }
    }
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (d[idx * 4 + 3] === 0) continue;
      const touchesBg =
        d[(idx - 1) * 4 + 3] === 0 || d[(idx + 1) * 4 + 3] === 0 ||
        d[(idx - w) * 4 + 3] === 0 || d[(idx + w) * 4 + 3] === 0;
      if (touchesBg) {
        const p = idx * 4;
        const lum = (d[p] + d[p + 1] + d[p + 2]) / 3;
        if (lum > 188) d[p + 3] = Math.max(0, Math.round((255 - lum) * 3.2));
      }
    }
  }

  ctx.putImageData(idata, 0, 0);
  return d;
}

function findCleanestRowSplit(d, w, h, minFrac, maxFrac) {
  const y0 = Math.floor(h * minFrac), y1 = Math.floor(h * maxFrac);
  let bestY = Math.floor(h * 0.5), bestCount = Infinity;
  for (let y = y0; y <= y1; y++) {
    let count = 0;
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) { if (d[rowOff + x * 4 + 3] > 24) count++; }
    if (count < bestCount) { bestCount = count; bestY = y; }
  }
  return bestY;
}

function findCleanestColSplit(d, w, yStart, yEnd, minFrac, maxFrac) {
  const x0 = Math.floor(w * minFrac), x1 = Math.floor(w * maxFrac);
  let bestX = Math.floor(w * 0.5), bestCount = Infinity;
  for (let x = x0; x <= x1; x++) {
    let count = 0;
    for (let y = yStart; y < yEnd; y++) { if (d[(y * w + x) * 4 + 3] > 24) count++; }
    if (count < bestCount) { bestCount = count; bestX = x; }
  }
  return bestX;
}

function cropRegionToDataURL(srcCanvas, d, w, rx0, ry0, rx1, ry1, flipH = false) {
  let minX = rx1, minY = ry1, maxX = rx0, maxY = ry0;
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      if (d[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null;
  const cw = maxX - minX + 1, ch = maxY - minY + 1;
  const out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  const octx = out.getContext('2d');
  if (flipH) { octx.translate(cw, 0); octx.scale(-1, 1); }
  octx.drawImage(srcCanvas, minX, minY, cw, ch, 0, 0, cw, ch);
  return out.toDataURL('image/png');
}

function loadMonsterPoseSheet(k) {
  if (poseSheetCache[k.id]) return poseSheetCache[k.id];
  poseSheetCache[k.id] = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = stripWhiteBg(ctx, w, h, k.id === 'jelly');

      const splitY = findCleanestRowSplit(d, w, h, 0.44, 0.56);
      const topSplitX = findCleanestColSplit(d, w, 0, splitY, 0.44, 0.56);
      const botSplitX = findCleanestColSplit(d, w, splitY, h, 0.44, 0.58);

      const idle = cropRegionToDataURL(c, d, w, 0, 0, topSplitX, splitY, false) || k.img;
      const back = cropRegionToDataURL(c, d, w, topSplitX, 0, w, splitY, Boolean(k.flipBack)) || idle;
      const attack = cropRegionToDataURL(c, d, w, 0, splitY, botSplitX, h, false) || idle;
      const hit = cropRegionToDataURL(c, d, w, botSplitX, splitY, w, h, Boolean(k.flipHit)) || idle;
      resolve({ idle, back, attack, hit });
    };
    img.onerror = () => resolve({ idle: k.img, back: k.img, attack: k.img, hit: k.img });
    img.src = k.sheet || k.img;
  });
  return poseSheetCache[k.id];
}

function loadApexSprite(k) {
  if (!k.apexImg) return Promise.resolve(null);
  if (apexSpriteCache[k.id]) return apexSpriteCache[k.id];
  apexSpriteCache[k.id] = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = stripWhiteBg(ctx, w, h, k.id === 'jelly' || k.id === 'kraken');
      resolve(cropRegionToDataURL(c, d, w, 0, 0, w, h, Boolean(k.apexFlip)) || k.apexImg);
    };
    img.onerror = () => resolve(null);
    img.src = k.apexImg;
  });
  return apexSpriteCache[k.id];
}

// ==================== RESPONSIVE 2.5D ARCH & DUAL CITY LAYOUT ====================
function getResponsiveSlots() {
  const w = window.innerWidth, h = window.innerHeight;
  if (w <= 860 && h > w) {
    return {
      citySingle: { x: 50, y: 64, scale: 0.84, z: 14, flip: false },
      cityDual: [
        { x: 32, y: 66, scale: 0.72, z: 14, flip: false },
        { x: 68, y: 68, scale: 0.72, z: 14, flip: true  }
      ],
      outer: [
        { x: 16, y: 49, scale: 0.64, z: 12, flip: false },
        { x: 26, y: 34, scale: 0.58, z: 8,  flip: false },
        { x: 50, y: 29, scale: 0.56, z: 6,  flip: false },
        { x: 74, y: 34, scale: 0.58, z: 8,  flip: true  },
        { x: 84, y: 49, scale: 0.64, z: 12, flip: true  }
      ],
      baseH: Math.min(132, Math.max(92, h * 0.148))
    };
  }
  if (h <= 540 && w > h) {
    // Full-width landscape mobile arena (Roster & Log collapse into floating drawers!)
    return {
      citySingle: { x: 50, y: 56, scale: 0.86, z: 14, flip: false },
      cityDual: [
        { x: 40, y: 56, scale: 0.78, z: 14, flip: false },
        { x: 60, y: 56, scale: 0.78, z: 14, flip: true  }
      ],
      outer: [
        { x: 14, y: 55, scale: 0.70, z: 12, flip: false },
        { x: 26, y: 39, scale: 0.62, z: 8,  flip: false },
        { x: 50, y: 32, scale: 0.58, z: 6,  flip: false },
        { x: 74, y: 39, scale: 0.62, z: 8,  flip: true  },
        { x: 86, y: 55, scale: 0.70, z: 12, flip: true  }
      ],
      baseH: Math.min(116, Math.max(78, h * 0.24))
    };
  }

  const leftSafePct = Math.min(31, Math.max(24, ((215 + 105) / w) * 100));
  const rightSafePct = Math.max(69, Math.min(76, 100 - ((235 + 105) / w) * 100));
  const midLeftPct = leftSafePct + (50 - leftSafePct) * 0.44;
  const midRightPct = 50 + (rightSafePct - 50) * 0.56;

  return {
    citySingle: { x: 50, y: 60, scale: 1.00, z: 14, flip: false },
    cityDual: [
      { x: 40.5, y: 61, scale: 0.82, z: 14, flip: false }, // City 1
      { x: 59.5, y: 61, scale: 0.82, z: 14, flip: true  }  // Bay 2
    ],
    outer: [
      { x: leftSafePct,  y: 56, scale: 0.74, z: 12, flip: false },
      { x: midLeftPct,   y: 40, scale: 0.69, z: 8,  flip: false },
      { x: 50,           y: 34, scale: 0.65, z: 6,  flip: false },
      { x: midRightPct,  y: 40, scale: 0.69, z: 8,  flip: true  },
      { x: rightSafePct, y: 56, scale: 0.74, z: 12, flip: true  }
    ],
    baseH: Math.min(170, Math.max(118, h * 0.195))
  };
}

// ==================== INITIALIZATION ====================
let pointerBound = false;

export function init3DWorld() {
  stageWorld = document.getElementById('stage-world');
  monstersLayer = document.getElementById('monsters-layer');
  fxCanvas = document.getElementById('fx-canvas');
  if (!stageWorld || !monstersLayer || !fxCanvas) return;
  fctx = fxCanvas.getContext('2d');

  monstersLayer.innerHTML = '';
  Object.keys(standeeEls).forEach(k => delete standeeEls[k]);
  Object.values(standeeState).forEach(st => {
    if (st.walkTimer) clearTimeout(st.walkTimer);
    if (st.resetTimer) clearTimeout(st.resetTimer);
  });
  Object.keys(standeeState).forEach(k => delete standeeState[k]);
  lastActiveId = null;
  activeEffects = [];
  particles = [];

  if (!embers.length) {
    embers = Array.from({ length: 24 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vy: 0.35 + Math.random() * 0.85,
      vx: (Math.random() - 0.5) * 0.45,
      r: 1.4 + Math.random() * 2.2,
      a: 0.3 + Math.random() * 0.5
    }));
  }

  if (!pointerBound) {
    pointerBound = true;
    window.addEventListener('pointermove', (e) => {
      mouseParX = (e.clientX / window.innerWidth - 0.5) * -12;
      mouseParY = (e.clientY / window.innerHeight - 0.5) * -8;
      updateCameraTransform();
    });
  }

  createAllStandees();
  resizeWorld3D();

  if (!rafId) loopFX();
}

function escapeStr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function getEffectiveSpriteSrc(st, pose) {
  if (!st) return null;
  if (st.evoStage >= 3 && st.apexUrl) return st.apexUrl;
  if (st.poses && st.poses[pose]) return st.poses[pose];
  return st.poses?.idle || null;
}

function setStandeePose(playerId, pose, facingLeft, animateTurn = false) {
  const el = standeeEls[playerId];
  const st = standeeState[playerId];
  if (!el || !st) return;

  const changedDir = st.facingLeft !== facingLeft || ((st.pose === 'back') !== (pose === 'back'));
  st.pose = pose;
  st.facingLeft = facingLeft;

  el.classList.toggle('flip', Boolean(facingLeft));
  el.dataset.flip = facingLeft ? '1' : '0';
  el.dataset.pose = pose;

  const src = getEffectiveSpriteSrc(st, pose);
  if (src) {
    const img = el.querySelector('.standee-img');
    if (img && img.src !== src) img.src = src;
  }

  if (animateTurn && changedDir) {
    triggerClassAnim(el, 'turn-pop', 240);
  }
}

function createAllStandees() {
  const game = bridge.getGame();
  if (!game || !monstersLayer) return;

  game.players.forEach((p, idx) => {
    const k = KAIJU_ROSTER[p.kaijuIdx];
    const el = document.createElement('div');
    el.className = `standee ${k.floating ? 'float-idle' : ''}`;
    el.dataset.playerId = p.id;
    el.style.setProperty('--ring-color', k.hex);
    el.innerHTML = `
      <div class="standee-ring" style="--ring-color:${k.hex};"></div>
      <div class="standee-shadow"></div>
      <div class="standee-sprite-wrap" style="animation-delay:${(idx * 0.35).toFixed(2)}s;">
        <img class="standee-img" src="${k.img}" alt="${escapeStr(p.name)}" />
      </div>
      <div class="standee-plate">
        <span class="plate-name">${p.emoji} ${escapeStr(p.name)}</span>
        <span class="plate-hp">❤️${p.hp}/${p.maxHp}</span>
        <span class="plate-vp">🏆${p.vp}</span>
      </div>
    `;
    monstersLayer.appendChild(el);
    standeeEls[p.id] = el;
    standeeState[p.id] = {
      kaijuId: k.id,
      accentHex: k.hex,
      poses: null,
      apexUrl: null,
      evoStage: p.evoStage || 0,
      slotX: null,
      slotY: null,
      naturalFlip: false,
      facingLeft: false,
      pose: 'idle',
      lockUntil: 0,
      walkTimer: null,
      resetTimer: null
    };

    loadMonsterPoseSheet(k).then(poses => {
      if (!standeeState[p.id]) return;
      standeeState[p.id].poses = poses;
      const src = getEffectiveSpriteSrc(standeeState[p.id], standeeState[p.id].pose || 'idle');
      const img = el.querySelector('.standee-img');
      if (img && src) img.src = src;
    });

    loadApexSprite(k).then(apexUrl => {
      if (!standeeState[p.id]) return;
      standeeState[p.id].apexUrl = apexUrl;
      if (standeeState[p.id].evoStage >= 3 && apexUrl) {
        const img = el.querySelector('.standee-img');
        if (img) img.src = apexUrl;
      }
    });
  });

  sync3DSceneToState();
}

// ==================== SYNC STATE, DUAL CITY, HYBRID EVO & DIRECTIONAL WALK ====================
function pickSymmetricOuterSlots(outerSlots, outerCount) {
  if (outerCount >= 6) {
    // 6-slot balanced horseshoe arch when City Center is temporarily empty in a 6-player match
    const left = outerSlots[0];
    const midL = outerSlots[1];
    const midR = outerSlots[3];
    const right = outerSlots[4];
    return [
      { ...left },
      { ...midL, x: (left.x + midL.x) * 0.5 + 2, y: midL.y + 3 },
      { x: 43, y: outerSlots[2].y, scale: outerSlots[2].scale, z: outerSlots[2].z, flip: false },
      { x: 57, y: outerSlots[2].y, scale: outerSlots[2].scale, z: outerSlots[2].z, flip: true },
      { ...midR, x: (right.x + midR.x) * 0.5 - 2, y: midR.y + 3 },
      { ...right }
    ];
  }
  const patterns = {
    1: [2],
    2: [0, 4],
    3: [0, 2, 4],
    4: [0, 1, 3, 4],
    5: [0, 1, 2, 3, 4]
  };
  const indices = patterns[outerCount] || [0, 1, 2, 3, 4];
  return indices.map(idx => outerSlots[idx]);
}

export function sync3DSceneToState() {
  const game = bridge.getGame();
  if (!game || !monstersLayer) return;

  const activeId = game.players[game.activeIdx].id;
  const turnJustChanged = lastActiveId !== null && lastActiveId !== activeId;
  lastActiveId = activeId;

  const slots = getResponsiveSlots();
  const cityOccupants = game.players.filter(p => p.inCity && p.alive);
  const outerCount = game.players.length - cityOccupants.length;
  const activeOuterSlots = pickSymmetricOuterSlots(slots.outer, outerCount);
  let outerIdx = 0;
  let cityIdx = 0;
  const nowMs = performance.now();

  game.players.forEach(p => {
    const el = standeeEls[p.id];
    const st = standeeState[p.id];
    if (!el || !st) return;

    const isCity = p.inCity && p.alive;
    const isAct = p.id === activeId && p.alive && !game.winner;
    const isWin = Boolean(game.winner && game.winner.id === p.id);
    const evoStage = p.evoStage || 0;
    const stageChanged = st.evoStage !== evoStage;
    st.evoStage = evoStage;

    let slot;
    if (isCity) {
      if (cityOccupants.length >= 2) {
        const cSlotIdx = (p.citySlot === 2) ? 1 : (p.citySlot === 1 ? 0 : cityIdx);
        slot = slots.cityDual[cSlotIdx % 2];
      } else {
        slot = slots.citySingle;
      }
      cityIdx++;
    } else {
      slot = activeOuterSlots[outerIdx++ % activeOuterSlots.length];
    }

    const prevX = st.slotX;
    const prevY = st.slotY;
    const moved = prevX !== null && Math.hypot(slot.x - prevX, slot.y - prevY) > 3;

    st.slotX = slot.x;
    st.slotY = slot.y;
    st.naturalFlip = Boolean(slot.flip);

    el.style.left = `${slot.x}%`;
    el.style.top = `${slot.y}%`;
    el.style.zIndex = slot.z;
    el.dataset.slotX = slot.x;
    el.dataset.slotY = slot.y;

    el.classList.toggle('in-city', isCity);
    el.classList.toggle('active-turn', isAct);
    el.classList.toggle('dead', !p.alive);
    el.classList.toggle('winner', isWin);
    el.classList.toggle('evo-1', p.alive && evoStage === 1);
    el.classList.toggle('evo-2', p.alive && evoStage === 2);
    el.classList.toggle('evo-3', p.alive && evoStage >= 3);

    // Hybrid size growth across Evo stages (Base 1.0 -> Lv3 1.07 -> Lv6 1.13 -> Apex 1.20)
    const evoSizeBoost = evoStage >= 3 ? 1.20 : evoStage === 2 ? 1.13 : evoStage === 1 ? 1.07 : 1.0;
    const img = el.querySelector('.standee-img');
    if (img) {
      img.style.height = `${Math.round(slots.baseH * slot.scale * evoSizeBoost)}px`;
      if (stageChanged) {
        const src = getEffectiveSpriteSrc(st, st.pose || 'idle');
        if (src) img.src = src;
      }
    }

    if (moved && p.alive) {
      const dx = slot.x - prevX;
      const dy = slot.y - prevY;
      const walkLeft = dx < -1;
      const walkPose = dy < -3 ? 'back' : 'idle';
      st.lockUntil = nowMs + 720;

      setStandeePose(p.id, walkPose, walkLeft, true);
      triggerClassAnim(el, 'walking', 680);
      bridge.sfx.walk?.();

      for (let step = 0; step < 3; step++) {
        setTimeout(() => {
          const foot = getMonsterAnchor(p.id, 'feet');
          spawnBurst(foot.x, foot.y, ['rgba(226,232,240,0.75)', 'rgba(255,215,150,0.6)'], 5, -0.06, 2.4);
        }, step * 210);
      }

      if (st.walkTimer) clearTimeout(st.walkTimer);
      st.walkTimer = setTimeout(() => {
        if (!standeeState[p.id] || !p.alive) return;
        setStandeePose(p.id, 'idle', st.naturalFlip, true);
      }, 690);
    } else if (nowMs >= st.lockUntil) {
      if (!p.alive) {
        setStandeePose(p.id, 'hit', st.facingLeft, false);
      } else if (isWin) {
        setStandeePose(p.id, 'attack', false, true);
      } else if (isAct && turnJustChanged) {
        const glanceLeft = isCity ? !st.facingLeft : st.naturalFlip;
        setStandeePose(p.id, 'idle', glanceLeft, true);
      } else {
        setStandeePose(p.id, 'idle', st.naturalFlip, false);
      }
    }

    const plate = el.querySelector('.standee-plate');
    if (plate) {
      const evoTag = evoStage >= 3 ? `<span class="plate-evo s3">👑 APEX</span>`
        : evoStage === 2 ? `<span class="plate-evo s2">★★</span>`
        : evoStage === 1 ? `<span class="plate-evo s1">★</span>` : '';
      const cityIcon = isCity ? (p.citySlot === 2 ? '🌊 ' : '👑 ') : '';
      if (!p.alive) {
        plate.innerHTML = `<span class="plate-name">${p.emoji} ${escapeStr(p.name)}</span><span class="plate-ko">💀 KO!</span>`;
      } else {
        plate.innerHTML = `
          <span class="plate-name">${cityIcon}${p.emoji} ${escapeStr(p.name)}</span>
          ${evoTag}
          <span class="plate-hp">❤️${p.hp}/${p.maxHp}</span>
          <span class="plate-vp">🏆${p.vp}</span>
        `;
      }
    }
  });

  updateCameraTransform();
}

function updateCameraTransform() {
  if (!stageWorld) return;
  const game = bridge.getGame();
  if (cameraMode === 'player' && game) {
    const act = game.players[game.activeIdx];
    const el = act ? standeeEls[act.id] : null;
    if (el) {
      const sx = Number(el.dataset.slotX || 50);
      const sy = Number(el.dataset.slotY || 56);
      const panX = (50 - sx) * 0.16 + mouseParX * 0.4;
      const panY = (54 - sy) * 0.14 + mouseParY * 0.4;
      stageWorld.style.transform = `scale(1.06) translate3d(${panX.toFixed(1)}%, ${panY.toFixed(1)}%, 0)`;
      return;
    }
  }
  stageWorld.style.transform = `translate3d(${mouseParX.toFixed(1)}px, ${mouseParY.toFixed(1)}px, 0)`;
}

// ==================== COORDINATE & POPUP HELPERS ====================
function getMonsterAnchor(playerId, part = 'center') {
  const el = standeeEls[playerId];
  if (!el || !fxCanvas) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  const img = el.querySelector('.standee-img');
  const rect = img.getBoundingClientRect();
  const cRect = fxCanvas.getBoundingClientRect();
  const flip = el.dataset.flip === '1';
  const cx = rect.left - cRect.left + rect.width * 0.5;
  const cy = rect.top - cRect.top + rect.height * 0.45;

  if (part === 'mouth') {
    return {
      x: rect.left - cRect.left + rect.width * (flip ? 0.24 : 0.76),
      y: rect.top - cRect.top + rect.height * 0.30
    };
  }
  if (part === 'shoulders') return { x: cx, y: rect.top - cRect.top + rect.height * 0.16 };
  if (part === 'stinger') {
    return {
      x: rect.left - cRect.left + rect.width * (flip ? 0.42 : 0.58),
      y: rect.top - cRect.top + rect.height * 0.14
    };
  }
  if (part === 'feet') return { x: cx, y: rect.bottom - cRect.top - 8 };
  return { x: cx, y: cy };
}

function triggerClassAnim(el, cls, duration = 560) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), duration);
}

function triggerScreenShake() {
  if (!stageWorld) return;
  stageWorld.classList.remove('shake');
  void stageWorld.offsetWidth;
  stageWorld.classList.add('shake');
  setTimeout(() => stageWorld.classList.remove('shake'), 400);
}

let evoBannerTimer = null;
function showEvoBanner(text) {
  const el = document.getElementById('evo-banner');
  if (!el) return;
  if (evoBannerTimer) { clearTimeout(evoBannerTimer); evoBannerTimer = null; }
  el.textContent = text;
  el.classList.add('hidden');
  void el.offsetWidth;
  el.classList.remove('hidden');
  evoBannerTimer = setTimeout(() => {
    el.classList.add('hidden');
    evoBannerTimer = null;
  }, 1950);
}

function spawnWorldPopup(playerId, text, style = 'dmg') {
  const el = standeeEls[playerId];
  if (!el) return;
  const rect = el.querySelector('.standee-img').getBoundingClientRect();
  const div = document.createElement('div');
  div.className = `world-popup ${style}`;
  div.style.left = `${rect.left + rect.width * 0.5}px`;
  div.style.top = `${rect.top + rect.height * 0.20}px`;
  div.textContent = text;
  document.getElementById('world-popups').appendChild(div);
  setTimeout(() => div.remove(), 1300);
}

function spawnBurst(x, y, colors, count = 20, gravity = 0.22, speed = 6.5) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 1.8 + Math.random() * speed;
    particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 1.8,
      r: 3 + Math.random() * 6,
      color: colors[i % colors.length],
      gravity,
      life: 1.0,
      decay: 0.024 + Math.random() * 0.02
    });
  }
}

// ==================== 6 SIGNATURE ATTACKS (SCALED BY EVO STAGE!) ====================
function launchSignatureAttack(attackerId, targetId, kaijuId, evoStage, onImpact) {
  const attEl = standeeEls[attackerId];
  const attSt = standeeState[attackerId];
  const attCenter = getMonsterAnchor(attackerId, 'center');
  const tgt = getMonsterAnchor(targetId, 'center');

  const dx = tgt.x - attCenter.x;
  const dy = tgt.y - attCenter.y;
  const dist = Math.hypot(dx, dy) || 1;
  const faceLeft = dx < 0;
  const powerScale = 1 + (evoStage || 0) * 0.16; // Lv3 +16%, Lv6 +32%, Apex +48% thicker/grander VFX!

  if (attSt && attEl) {
    attSt.lockUntil = performance.now() + 920;
    setStandeePose(attackerId, 'attack', faceLeft, true);
    const dashMag = Math.min(46, Math.max(24, dist * 0.14));
    attEl.style.setProperty('--dash-x', `${(dx / dist * dashMag).toFixed(1)}px`);
    attEl.style.setProperty('--dash-y', `${(dy / dist * dashMag).toFixed(1)}px`);
    triggerClassAnim(attEl, 'lunge', 640);

    if (attSt.resetTimer) clearTimeout(attSt.resetTimer);
    attSt.resetTimer = setTimeout(() => {
      const g = bridge.getGame();
      const pl = g?.players[attackerId];
      if (!standeeState[attackerId] || !pl || !pl.alive) return;
      if (g.winner && g.winner.id === attackerId) return;
      setStandeePose(attackerId, 'idle', standeeState[attackerId].naturalFlip, true);
    }, 860);
  }

  const impactWithStar = (starColor = '#ffd166') => {
    activeEffects.push({ type: 'impact_star', x: tgt.x, y: tgt.y, color: starColor, scale: powerScale, t: 0, dur: 0.34 });
    onImpact(dx);
  };

  if (kaijuId === 'kaiju') {
    const src = getMonsterAnchor(attackerId, 'mouth');
    activeEffects.push({ type: 'atomic_beam', x1: src.x, y1: src.y, x2: tgt.x, y2: tgt.y, scale: powerScale, t: 0, dur: 0.72 });
    setTimeout(() => {
      activeEffects.push({ type: 'shockwave', x: tgt.x, y: tgt.y, color: '#38f9ff', t: 0, dur: 0.42 });
      spawnBurst(tgt.x, tgt.y, ['#38f9ff', '#0ea5e9', '#bae6fd', '#ffffff'], Math.round(30 * powerScale), 0.08, 8.5);
      impactWithStar('#38f9ff');
    }, 200);
  }
  else if (kaijuId === 'dragon') {
    const src = getMonsterAnchor(attackerId, 'mouth');
    activeEffects.push({ type: 'fire_breath', x1: src.x, y1: src.y, x2: tgt.x, y2: tgt.y, scale: powerScale, t: 0, dur: 0.74 });
    setTimeout(() => {
      activeEffects.push({ type: 'shockwave', x: tgt.x, y: tgt.y, color: '#f97316', t: 0, dur: 0.44 });
      spawnBurst(tgt.x, tgt.y, ['#dc2626', '#ef4444', '#f97316', '#fef08a'], Math.round(34 * powerScale), -0.10, 7.6);
      impactWithStar('#f97316');
    }, 220);
  }
  else if (kaijuId === 'mecha') {
    const src = getMonsterAnchor(attackerId, 'shoulders');
    const podOffsets = evoStage >= 3 ? [-28, 28, -20, 20, -12, 12] : [-22, 22, -16, 16];
    const missiles = podOffsets.map((ox, i) => {
      const side = ox < 0 ? -1 : 1;
      return {
        x0: src.x + ox, y0: src.y + 4,
        cx: src.x + side * (105 + (i % 2) * 35) + (tgt.x - src.x) * 0.32,
        cy: Math.min(src.y, tgt.y) - 165 - i * 18,
        x2: tgt.x + (Math.random() - 0.5) * 34, y2: tgt.y + (Math.random() - 0.5) * 26,
        delay: i * 0.065, launchFlashDone: false, hitDone: false
      };
    });
    activeEffects.push({ type: 'missiles', missiles, t: 0, dur: 0.96, tgt, impactCalled: false, onImpact: () => impactWithStar('#f97316') });
  }
  else if (kaijuId === 'kraken') {
    const src = getMonsterAnchor(attackerId, 'mouth');
    activeEffects.push({ type: 'water_spiral', x1: src.x, y1: src.y, x2: tgt.x, y2: tgt.y, scale: powerScale, t: 0, dur: 0.78 });
    setTimeout(() => {
      activeEffects.push({ type: 'water_splash', x: tgt.x, y: tgt.y, t: 0, dur: 0.52 });
      spawnBurst(tgt.x, tgt.y, ['#0284c7', '#06b6d4', '#67e8f9', '#e0f2fe', '#ffffff'], Math.round(34 * powerScale), 0.34, 8.2);
      impactWithStar('#22d3ee');
    }, 250);
  }
  else if (kaijuId === 'jelly') {
    const src = getMonsterAnchor(attackerId, 'center');
    activeEffects.push({ type: 'purple_lightning', x1: src.x, y1: src.y, x2: tgt.x, y2: tgt.y, scale: powerScale, t: 0, dur: 0.64 });
    setTimeout(() => {
      activeEffects.push({ type: 'shockwave', x: tgt.x, y: tgt.y, color: '#c084fc', t: 0, dur: 0.42 });
      spawnBurst(tgt.x, tgt.y, ['#7e22ce', '#a855f7', '#e879f9', '#ffffff'], Math.round(30 * powerScale), 0.04, 9.0);
      impactWithStar('#d946ef');
    }, 150);
  }
  else {
    const src = getMonsterAnchor(attackerId, 'stinger');
    const count = evoStage >= 3 ? 20 : 14;
    const globs = Array.from({ length: count }, (_, i) => ({
      x0: src.x, y0: src.y,
      cx: (src.x + tgt.x) * 0.5 + (Math.random() - 0.5) * 65,
      cy: Math.min(src.y, tgt.y) - 75 - Math.random() * 65,
      x2: tgt.x + (Math.random() - 0.5) * 38, y2: tgt.y + (Math.random() - 0.5) * 30,
      delay: i * 0.024, size: (7 + Math.random() * 6) * (evoStage >= 3 ? 1.2 : 1.0)
    }));
    activeEffects.push({ type: 'green_venom', src, globs, t: 0, dur: 0.78, tgt, impactCalled: false, onImpact: () => impactWithStar('#4ade80') });
  }
}

// ==================== WORLD FX BRIDGE (EVO + ALL ITEM/SKILL EFFECTS!) ====================
export function playWorldFX(ev) {
  const game = bridge.getGame();
  const sfx = bridge.sfx;

  if (ev.kind === 'popup') {
    spawnWorldPopup(ev.playerId, ev.text, ev.style || 'vp');
  }
  else if (ev.kind === 'heal') {
    sfx.heal?.();
    const el = standeeEls[ev.playerId];
    triggerClassAnim(el, 'heal', 620);
    const pt = getMonsterAnchor(ev.playerId, 'center');
    activeEffects.push({ type: 'heal_crosses', x: pt.x, y: pt.y, t: 0, dur: 0.85 });
    spawnBurst(pt.x, pt.y, ['#06d6a0', '#34d399', '#a7f3d0'], 18, -0.14, 4.5);
    spawnWorldPopup(ev.playerId, ev.text, 'heal');
  }
  else if (ev.kind === 'evo_boost') {
    sfx.evoBoost?.();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    activeEffects.push({ type: 'dna_spiral', x: pt.x, y: pt.y, t: 0, dur: 0.85 });
    spawnWorldPopup(ev.playerId, ev.text || '+Evo 🧬', 'vp');
  }
  else if (ev.kind === 'evo_transform') {
    sfx.evo?.(ev.stage || 1);
    const pt = getMonsterAnchor(ev.playerId, 'center');
    const col = ev.stage >= 3 ? '#ffd166' : ev.stage === 2 ? '#c084fc' : '#38f9ff';
    activeEffects.push({ type: 'evo_pillar', x: pt.x, y: pt.y, color: col, stage: ev.stage || 1, t: 0, dur: 1.15 });
    spawnBurst(pt.x, pt.y, [col, '#ffffff', '#ffd166'], ev.stage >= 3 ? 52 : 34, -0.12, 8.8);
    triggerScreenShake();
    showEvoBanner(ev.banner || `⚡ EVO STAGE ${ev.stage}!`);
    sync3DSceneToState();
  }
  else if (ev.kind === 'shield_block') {
    sfx.shield?.();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    activeEffects.push({ type: 'hex_shield', x: pt.x, y: pt.y, color: ev.color || '#00f0ff', t: 0, dur: 0.72 });
    spawnBurst(pt.x, pt.y, ['#38f9ff', '#ffffff', '#ffd166'], 20, 0.08, 6.2);
    spawnWorldPopup(ev.playerId, ev.text || '🛡️ BLOCKED!', 'block');
  }
  else if (ev.kind === 'smoke_escape') {
    sfx.smoke?.();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    activeEffects.push({ type: 'hex_shield', x: pt.x, y: pt.y, color: '#38bdf8', t: 0, dur: 0.45 });
    activeEffects.push({ type: 'smoke_cloud', x: pt.x, y: pt.y, t: 0, dur: 0.85 });
    spawnBurst(pt.x, pt.y, ['#e0f2fe', '#bae6fd', '#ffffff', '#94a3b8'], 28, -0.06, 5.8);
    spawnWorldPopup(ev.playerId, '💨 ESCAPED!', 'block');
  }
  else if (ev.kind === 'blood_pact') {
    sfx.blood?.();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    triggerScreenShake();
    triggerClassAnim(standeeEls[ev.playerId], 'hit', 520);
    activeEffects.push({ type: 'blood_pillar', x: pt.x, y: pt.y, t: 0, dur: 0.85 });
    spawnBurst(pt.x, pt.y, ['#ef4444', '#991b1b', '#ffd166', '#fef08a'], 38, -0.15, 7.6);
    spawnWorldPopup(ev.playerId, '🏆🔥 +7 🏆 | -4 ❤️!', 'vp');
  }
  else if (ev.kind === 'phoenix_rebirth') {
    sfx.phoenix?.();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    triggerScreenShake();
    triggerClassAnim(standeeEls[ev.playerId], 'heal', 850);
    activeEffects.push({ type: 'phoenix_wings', x: pt.x, y: pt.y, t: 0, dur: 1.15 });
    spawnBurst(pt.x, pt.y, ['#fef08a', '#fb923c', '#ef4444', '#ffffff'], 48, -0.14, 8.6);
    showEvoBanner('🔥 PHOENIX REBIRTH! 10 HP RESTORED!');
    spawnWorldPopup(ev.playerId, '🔥 REBORN (10 HP)!', 'heal');
  }
  else if (ev.kind === 'vamp_drain') {
    const a = getMonsterAnchor(ev.fromId, 'center');
    const b = getMonsterAnchor(ev.toId, 'center');
    activeEffects.push({ type: 'orb_arc', x1: a.x, y1: a.y, x2: b.x, y2: b.y, color: '#f43f5e', t: 0, dur: 0.55 });
    setTimeout(() => {
      sfx.heal?.();
      spawnWorldPopup(ev.toId, '+1 ❤️ VAMP', 'heal');
    }, 320);
  }
  else if (ev.kind === 'thorns_reflect') {
    sfx.thorns?.();
    const a = getMonsterAnchor(ev.fromId, 'center');
    const b = getMonsterAnchor(ev.toId, 'center');
    activeEffects.push({ type: 'thorns_flash', x: a.x, y: a.y, t: 0, dur: 0.45 });
    activeEffects.push({ type: 'orb_arc', x1: a.x, y1: a.y, x2: b.x, y2: b.y, color: '#a3e635', t: 0, dur: 0.36 });
    setTimeout(() => {
      triggerClassAnim(standeeEls[ev.toId], 'hit', 420);
      spawnWorldPopup(ev.toId, `🌵 -${ev.dmg || 1} REFLECT`, 'dmg');
    }, 220);
  }
  else if (ev.kind === 'nuke_blast') {
    sfx.nuke?.();
    triggerScreenShake();
    const cx = fxCanvas ? fxCanvas.width * 0.5 : 640, cy = fxCanvas ? fxCanvas.height * 0.52 : 380;
    activeEffects.push({ type: 'nuke_blast', x: cx, y: cy, t: 0, dur: 0.95 });
    spawnBurst(cx, cy, ['#ffffff', '#fef08a', '#f97316', '#ef4444'], 56, 0.08, 10.5);
    (ev.targetIds || []).forEach(tid => {
      triggerClassAnim(standeeEls[tid], 'hit', 520);
      spawnWorldPopup(tid, `☢️ -${ev.dmg || 2} 💥`, 'dmg');
    });
  }
  else if (ev.kind === 'meteor_strike') {
    sfx.nuke?.();
    const cx = fxCanvas ? fxCanvas.width * 0.5 : 640, cy = fxCanvas ? fxCanvas.height * 0.58 : 420;
    activeEffects.push({ type: 'meteor_drop', x2: cx, y2: cy, t: 0, dur: 0.65 });
    setTimeout(() => {
      triggerScreenShake();
      activeEffects.push({ type: 'missile_boom', x: cx, y: cy, t: 0, dur: 0.5 });
      spawnBurst(cx, cy, ['#ef4444', '#f97316', '#fef08a', '#ffffff'], 44, 0.14, 9.2);
      (ev.targetIds || []).forEach(tid => {
        triggerClassAnim(standeeEls[tid], 'hit', 540);
        spawnWorldPopup(tid, `☄️ -${ev.dmg || 3} 💥`, 'dmg');
      });
    }, 340);
  }
  else if (ev.kind === 'emp_wave') {
    sfx.emp?.();
    triggerScreenShake();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    activeEffects.push({ type: 'emp_wave', x: pt.x, y: pt.y, t: 0, dur: 0.78 });
    (ev.targetIds || []).forEach(tid => {
      triggerClassAnim(standeeEls[tid], 'hit', 460);
      spawnWorldPopup(tid, `🌩️ -${ev.dmg || 1} ⚡`, 'dmg');
    });
  }
  else if (ev.kind === 'coin_steal') {
    sfx.steal?.();
    const toPt = getMonsterAnchor(ev.toId, 'center');
    (ev.fromIds || []).forEach(fid => {
      const fr = getMonsterAnchor(fid, 'center');
      activeEffects.push({ type: 'orb_arc', x1: fr.x, y1: fr.y, x2: toPt.x, y2: toPt.y, color: '#ffd166', t: 0, dur: 0.58 });
      spawnWorldPopup(fid, '-1 🪙', 'dmg');
    });
    setTimeout(() => spawnWorldPopup(ev.toId, `+${(ev.fromIds || []).length} 🪙 RAID!`, 'vp'), 360);
  }
  else if (ev.kind === 'power_buff') {
    sfx.buy?.();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    activeEffects.push({ type: 'shockwave', x: pt.x, y: pt.y, color: ev.color || '#ff2a85', t: 0, dur: 0.55 });
    spawnBurst(pt.x, pt.y, [ev.color || '#ff2a85', '#ffd166', '#ffffff'], 24, -0.1, 6.2);
    spawnWorldPopup(ev.playerId, ev.text || '💣 POWER UP!', 'vp');
  }
  else if (ev.kind === 'fate_shift') {
    sfx.fate?.();
    const pt = getMonsterAnchor(ev.playerId, 'center');
    spawnBurst(pt.x, pt.y, ['#facc15', '#38f9ff', '#ffffff'], 22, -0.12, 5.5);
    spawnWorldPopup(ev.playerId, '🎲 FATE SHIFTED!', 'vp');
  }
  else if (ev.kind === 'attack') {
    if (!game) return;
    const attPlayer = game.players[ev.attackerId];
    const kaijuId = KAIJU_ROSTER[attPlayer.kaijuIdx]?.id || 'kaiju';
    const tgtEl = standeeEls[ev.targetId];
    const tgtSt = standeeState[ev.targetId];

    if (sfx.attack) sfx.attack(kaijuId); else sfx.hit?.();
    launchSignatureAttack(ev.attackerId, ev.targetId, kaijuId, attPlayer.evoStage || 0, (dx) => {
      triggerScreenShake();
      const recoilPushX = dx >= 0 ? 18 : -18;

      if (ev.shielded) {
        sfx.shield?.();
        const tPt = getMonsterAnchor(ev.targetId, 'center');
        activeEffects.push({ type: 'hex_shield', x: tPt.x, y: tPt.y, color: '#38bdf8', t: 0, dur: 0.62 });
      }

      if (tgtEl && tgtSt) {
        tgtEl.style.setProperty('--recoil-x', `${recoilPushX}px`);
        tgtSt.lockUntil = performance.now() + 850;
        setStandeePose(ev.targetId, 'hit', dx > 0, false);

        if (ev.killed) {
          sfx.kill?.();
          triggerClassAnim(tgtEl, 'ko-dissolve', 860);
          const pt = getMonsterAnchor(ev.targetId, 'center');
          spawnBurst(pt.x, pt.y, ['#ff4757', '#fde047', '#ffffff', '#ff7b47'], 38, -0.12, 7.2);
          spawnWorldPopup(ev.targetId, `💀 -${ev.dmg} KO!`, 'kill');
        } else {
          triggerClassAnim(tgtEl, 'hit', 580);
          if (ev.dmg > 0) {
            spawnWorldPopup(ev.targetId, ev.shielded ? `🛡️ -${ev.dmg}` : `-${ev.dmg} 💥`, 'dmg');
          } else {
            sfx.block?.();
            spawnWorldPopup(ev.targetId, `🛡️ Blocked 0`, 'block');
          }

          if (tgtSt.resetTimer) clearTimeout(tgtSt.resetTimer);
          tgtSt.resetTimer = setTimeout(() => {
            const g = bridge.getGame();
            const tp = g?.players[ev.targetId];
            if (!standeeState[ev.targetId] || !tp || !tp.alive) return;
            setStandeePose(ev.targetId, 'idle', standeeState[ev.targetId].naturalFlip, true);
          }, 760);
        }
      }
    });
  }
  else if (ev.kind === 'shockwave') {
    if (!fxCanvas) return;
    const cx = fxCanvas.width * 0.5, cy = fxCanvas.height * 0.58;
    activeEffects.push({ type: 'shockwave', x: cx, y: cy, color: '#ff2a85', t: 0, dur: 0.6 });
    spawnBurst(cx, cy, ['#ffd166', '#ff2a85', '#ff7b47'], 24, 0.1, 7.0);
  }
  else if (ev.kind === 'win') {
    sfx.win?.();
    setStandeePose(ev.winnerId, 'attack', false, true);
    const pt = getMonsterAnchor(ev.winnerId, 'center');
    spawnBurst(pt.x, pt.y, ['#ffd166', '#fde047', '#38f9ff', '#ff2a85'], 45, 0.14, 8.5);
    setTimeout(() => bridge.onShowVictory(), 900);
  }
}

// ==================== CANVAS 2D VFX RENDER LOOP ====================
function drawLightningBolt(ctx, x1, y1, x2, y2, disp, depth) {
  if (depth === 0) { ctx.lineTo(x2, y2); return; }
  const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * disp;
  const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * disp;
  drawLightningBolt(ctx, x1, y1, mx, my, disp * 0.55, depth - 1);
  drawLightningBolt(ctx, mx, my, x2, y2, disp * 0.55, depth - 1);
}

function loopFX() {
  rafId = requestAnimationFrame(loopFX);
  if (!fctx || !fxCanvas) return;
  const w = fxCanvas.width, h = fxCanvas.height;
  fctx.clearRect(0, 0, w, h);

  const now = performance.now() * 0.001;
  const dt = 0.016;

  // Ambient floating sunset embers
  for (let i = 0; i < embers.length; i++) {
    const em = embers[i];
    em.y -= em.vy;
    em.x += em.vx + Math.sin(now + em.y * 0.02) * 0.25;
    if (em.y < -10) { em.y = h + 10; em.x = Math.random() * w; }
    fctx.fillStyle = `rgba(255, 195, 95, ${em.a * (0.6 + 0.4 * Math.sin(now * 4 + em.x))})`;
    fctx.beginPath();
    fctx.arc(em.x, em.y, em.r, 0, Math.PI * 2);
    fctx.fill();
  }

  // Persistent Stage 2 & Stage 3 (Apex) ambient elemental auras around evolved monsters!
  const g = bridge.getGame();
  if (g) {
    g.players.forEach(p => {
      if (!p.alive || (p.evoStage || 0) < 2) return;
      const st = standeeState[p.id];
      if (!st) return;
      const pt = getMonsterAnchor(p.id, 'center');
      if (p.evoStage >= 3) {
        // Orbiting radiant Apex golden-elemental halo wisps
        fctx.save();
        for (let k = 0; k < 3; k++) {
          const a = now * 2.6 + (k * Math.PI * 2) / 3;
          const ox = pt.x + Math.cos(a) * 58;
          const oy = pt.y + Math.sin(a) * 24 - 8;
          fctx.fillStyle = k === 0 ? '#ffd166' : st.accentHex;
          fctx.shadowColor = '#ffd166';
          fctx.shadowBlur = 14;
          fctx.beginPath(); fctx.arc(ox, oy, 4.5, 0, Math.PI * 2); fctx.fill();
        }
        fctx.restore();
      }
      if (Math.random() > (p.evoStage >= 3 ? 0.68 : 0.84)) {
        particles.push({
          x: pt.x + (Math.random() - 0.5) * 68,
          y: pt.y + 28 + (Math.random() - 0.5) * 26,
          vx: (Math.random() - 0.5) * 0.7,
          vy: -1.2 - Math.random() * 1.4,
          r: 2.5 + Math.random() * 2.8,
          color: p.evoStage >= 3 && Math.random() > 0.5 ? '#ffd166' : st.accentHex,
          gravity: -0.02,
          life: 0.72,
          decay: 0.032
        });
      }
    });
  }

  for (let i = activeEffects.length - 1; i >= 0; i--) {
    const fx = activeEffects[i];
    fx.t += dt;
    const p = Math.min(1, fx.t / fx.dur);
    if (p >= 1) { activeEffects.splice(i, 1); continue; }
    const sc = fx.scale || 1;

    if (fx.type === 'impact_star') {
      const alpha = 1 - p;
      const spikes = 12;
      const outerR = (30 + p * 54) * sc, innerR = (12 + p * 16) * sc;
      fctx.save();
      fctx.translate(fx.x, fx.y);
      fctx.rotate(p * 0.9);
      fctx.globalAlpha = alpha;
      fctx.fillStyle = '#fffbeb';
      fctx.strokeStyle = fx.color || '#ffd166';
      fctx.lineWidth = 4;
      fctx.shadowColor = fx.color || '#ffd166';
      fctx.shadowBlur = 28;
      fctx.beginPath();
      for (let s = 0; s < spikes * 2; s++) {
        const r = s % 2 === 0 ? outerR : innerR;
        const a = (s * Math.PI) / spikes;
        if (s === 0) fctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else fctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      fctx.closePath(); fctx.fill(); fctx.stroke();
      fctx.restore();
    }
    else if (fx.type === 'hex_shield') {
      // Translucent Hexagonal Energy Barrier Dome blocking an attack!
      const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      const rad = 54 + Math.sin(p * Math.PI) * 14;
      fctx.save();
      fctx.translate(fx.x, fx.y);
      fctx.globalAlpha = Math.max(0, alpha);
      fctx.shadowColor = fx.color;
      fctx.shadowBlur = 26;
      fctx.fillStyle = fx.color;
      fctx.globalAlpha = Math.max(0, alpha * 0.28);
      fctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 - Math.PI / 6;
        if (k === 0) fctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else fctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      fctx.closePath(); fctx.fill();
      fctx.globalAlpha = Math.max(0, alpha);
      fctx.strokeStyle = '#ffffff';
      fctx.lineWidth = 4.5;
      fctx.stroke();
      fctx.strokeStyle = fx.color;
      fctx.lineWidth = 9;
      fctx.globalAlpha = Math.max(0, alpha * 0.65);
      fctx.stroke();
      fctx.restore();
    }
    else if (fx.type === 'smoke_cloud') {
      // Comic Emergency Escape Smoke Bomb Cloud
      const alpha = 1 - p;
      fctx.save();
      fctx.translate(fx.x, fx.y);
      fctx.globalAlpha = Math.max(0, alpha);
      for (let k = 0; k < 7; k++) {
        const a = (k * Math.PI * 2) / 7 + p * 0.5;
        const d = p * 46;
        const r = 24 + (k % 3) * 8 + p * 18;
        fctx.fillStyle = k % 2 === 0 ? '#f1f5f9' : '#bae6fd';
        fctx.strokeStyle = '#334155';
        fctx.lineWidth = 3;
        fctx.beginPath();
        fctx.arc(Math.cos(a) * d, Math.sin(a) * d * 0.7, r, 0, Math.PI * 2);
        fctx.fill(); fctx.stroke();
      }
      fctx.restore();
    }
    else if (fx.type === 'evo_pillar') {
      // Vertical Evolution Pillar Beam + Contracting Rings
      const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      const bw = (38 + fx.stage * 14) * (1 - p * 0.25);
      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha);
      const pg = fctx.createLinearGradient(fx.x - bw, 0, fx.x + bw, 0);
      pg.addColorStop(0, 'rgba(255,255,255,0)');
      pg.addColorStop(0.3, fx.color);
      pg.addColorStop(0.5, '#ffffff');
      pg.addColorStop(0.7, fx.color);
      pg.addColorStop(1, 'rgba(255,255,255,0)');
      fctx.fillStyle = pg;
      fctx.fillRect(fx.x - bw, 0, bw * 2, fx.y + 65);

      for (let r = 0; r < 3; r++) {
        const rp = (p * 2.2 + r * 0.33) % 1;
        fctx.strokeStyle = r === 0 ? '#ffffff' : fx.color;
        fctx.lineWidth = 5 * (1 - rp);
        fctx.beginPath();
        fctx.ellipse(fx.x, fx.y + 40 - rp * 180, 75 * (1 - rp * 0.4), 24 * (1 - rp * 0.4), 0, 0, Math.PI * 2);
        fctx.stroke();
      }
      fctx.restore();
    }
    else if (fx.type === 'dna_spiral') {
      // Rising Double-Helix DNA Evo Gauge Spiral
      const alpha = 1 - p;
      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha);
      for (let strand = 0; strand < 2; strand++) {
        fctx.strokeStyle = strand === 0 ? '#38f9ff' : '#e879f9';
        fctx.lineWidth = 4.5;
        fctx.beginPath();
        for (let s = 0; s <= 24; s++) {
          const sp = s / 24;
          const yy = fx.y + 48 - sp * 140 - p * 35;
          const xx = fx.x + Math.sin(sp * 10 + now * 12 + strand * Math.PI) * 36;
          if (s === 0) fctx.moveTo(xx, yy); else fctx.lineTo(xx, yy);
        }
        fctx.stroke();
      }
      fctx.restore();
    }
    else if (fx.type === 'blood_pillar') {
      const alpha = 1 - p;
      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha);
      fctx.fillStyle = 'rgba(220, 38, 38, 0.55)';
      fctx.fillRect(fx.x - 32 * (1 - p * 0.4), 0, 64 * (1 - p * 0.4), fx.y + 50);
      fctx.strokeStyle = '#ffd166';
      fctx.lineWidth = 4;
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + p * 4;
        const r = 18 + p * 75;
        const sx = fx.x + Math.cos(a) * r, sy = fx.y - p * 85 + Math.sin(a) * r * 0.4;
        fctx.fillStyle = '#fef08a';
        fctx.beginPath(); fctx.arc(sx, sy, 6 * alpha + 2, 0, Math.PI * 2); fctx.fill();
      }
      fctx.restore();
    }
    else if (fx.type === 'phoenix_wings') {
      // Massive Blazing Golden-Orange Phoenix Wings!
      const alpha = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
      const spread = 45 + p * 95;
      fctx.save();
      fctx.translate(fx.x, fx.y - 10);
      fctx.globalAlpha = Math.max(0, alpha);
      fctx.shadowColor = '#f97316';
      fctx.shadowBlur = 30;
      [-1, 1].forEach(side => {
        fctx.fillStyle = '#fb923c';
        fctx.strokeStyle = '#fef08a';
        fctx.lineWidth = 4;
        fctx.beginPath();
        fctx.moveTo(0, 12);
        fctx.quadraticCurveTo(side * spread * 0.65, -75 - p * 30, side * spread * 1.25, -45 - p * 20);
        fctx.quadraticCurveTo(side * spread * 0.85, 5, side * spread * 0.9, 32);
        fctx.quadraticCurveTo(side * spread * 0.4, 24, 0, 12);
        fctx.closePath();
        fctx.fill(); fctx.stroke();
      });
      fctx.restore();
    }
    else if (fx.type === 'heal_crosses') {
      const alpha = 1 - p;
      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha);
      for (let k = 0; k < 5; k++) {
        const ox = (k - 2) * 24;
        const oy = 20 - p * 90 - (k % 2) * 18;
        fctx.fillStyle = '#34d399';
        fctx.strokeStyle = '#064e3b';
        fctx.lineWidth = 2;
        fctx.fillRect(fx.x + ox - 3, fx.y + oy - 9, 6, 18);
        fctx.fillRect(fx.x + ox - 9, fx.y + oy - 3, 18, 6);
      }
      fctx.restore();
    }
    else if (fx.type === 'orb_arc') {
      const cx = (fx.x1 + fx.x2) * 0.5;
      const cy = Math.min(fx.y1, fx.y2) - 90;
      const inv = 1 - p;
      const ox = inv * inv * fx.x1 + 2 * inv * p * cx + p * p * fx.x2;
      const oy = inv * inv * fx.y1 + 2 * inv * p * cy + p * p * fx.y2;
      fctx.save();
      fctx.shadowColor = fx.color;
      fctx.shadowBlur = 18;
      fctx.fillStyle = fx.color;
      fctx.strokeStyle = '#ffffff';
      fctx.lineWidth = 2.5;
      fctx.beginPath(); fctx.arc(ox, oy, 11, 0, Math.PI * 2); fctx.fill(); fctx.stroke();
      fctx.restore();
    }
    else if (fx.type === 'thorns_flash') {
      const alpha = 1 - p;
      fctx.save();
      fctx.translate(fx.x, fx.y);
      fctx.globalAlpha = Math.max(0, alpha);
      fctx.fillStyle = '#a3e635';
      fctx.strokeStyle = '#14532d';
      fctx.lineWidth = 2.5;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        fctx.save();
        fctx.rotate(a);
        fctx.beginPath();
        fctx.moveTo(28, -7); fctx.lineTo(54 + p * 26, 0); fctx.lineTo(28, 7); fctx.closePath();
        fctx.fill(); fctx.stroke();
        fctx.restore();
      }
      fctx.restore();
    }
    else if (fx.type === 'nuke_blast') {
      const alpha = 1 - p;
      const r = 30 + p * Math.max(w, h) * 0.45;
      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha * 0.75);
      const ng = fctx.createRadialGradient(fx.x, fx.y, 8, fx.x, fx.y, r);
      ng.addColorStop(0, '#ffffff');
      ng.addColorStop(0.25, '#fef08a');
      ng.addColorStop(0.6, 'rgba(249, 115, 22, 0.75)');
      ng.addColorStop(1, 'rgba(220, 38, 38, 0)');
      fctx.fillStyle = ng;
      fctx.beginPath(); fctx.arc(fx.x, fx.y, r, 0, Math.PI * 2); fctx.fill();
      fctx.restore();
    }
    else if (fx.type === 'meteor_drop') {
      const x1 = fx.x2 - 220, y1 = -60;
      const mx = x1 + (fx.x2 - x1) * p;
      const my = y1 + (fx.y2 - y1) * p;
      fctx.save();
      fctx.shadowColor = '#f97316';
      fctx.shadowBlur = 28;
      fctx.strokeStyle = '#fb923c';
      fctx.lineWidth = 24;
      fctx.lineCap = 'round';
      fctx.beginPath(); fctx.moveTo(mx - 65, my - 115); fctx.lineTo(mx, my); fctx.stroke();
      fctx.fillStyle = '#7f1d1d';
      fctx.strokeStyle = '#fef08a';
      fctx.lineWidth = 4;
      fctx.beginPath(); fctx.arc(mx, my, 24, 0, Math.PI * 2); fctx.fill(); fctx.stroke();
      fctx.restore();
    }
    else if (fx.type === 'emp_wave') {
      const alpha = 1 - p;
      const r = 24 + p * Math.max(w, h) * 0.55;
      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha);
      fctx.strokeStyle = '#38f9ff';
      fctx.shadowColor = '#0ea5e9';
      fctx.shadowBlur = 24;
      fctx.lineWidth = 10 * alpha + 2;
      fctx.beginPath(); fctx.arc(fx.x, fx.y, r, 0, Math.PI * 2); fctx.stroke();
      fctx.strokeStyle = '#ffffff';
      fctx.lineWidth = 3;
      fctx.beginPath(); fctx.arc(fx.x, fx.y, r * 0.78, 0, Math.PI * 2); fctx.stroke();
      fctx.restore();
    }
    else if (fx.type === 'atomic_beam') {
      const alpha = p < 0.16 ? p / 0.16 : p > 0.72 ? (1 - p) / 0.28 : 1;
      const reach = Math.min(1, Math.max(0, (p - 0.08) * 4.2));
      const dx = fx.x2 - fx.x1, dy = fx.y2 - fx.y1;
      const len = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      const ex = fx.x1 + dx * reach, ey = fx.y1 + dy * reach;

      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha);
      const orbR = (18 + Math.sin(now * 45) * 5) * sc * (p < 0.2 ? 1.35 : 0.95);
      const og = fctx.createRadialGradient(fx.x1, fx.y1, 2, fx.x1, fx.y1, orbR * 1.8);
      og.addColorStop(0, '#ffffff'); og.addColorStop(0.4, '#38f9ff');
      og.addColorStop(0.8, 'rgba(14,165,233,0.45)'); og.addColorStop(1, 'rgba(14,165,233,0)');
      fctx.fillStyle = og;
      fctx.beginPath(); fctx.arc(fx.x1, fx.y1, orbR * 1.8, 0, Math.PI * 2); fctx.fill();

      if (reach > 0.02) {
        const beamLen = len * reach;
        const pulse = (0.86 + 0.14 * Math.sin(now * 52)) * sc;
        fctx.save();
        fctx.translate(fx.x1, fx.y1);
        fctx.rotate(ang);
        fctx.shadowColor = '#00d4ff'; fctx.shadowBlur = 32;
        const coneG = fctx.createLinearGradient(0, -24 * sc, 0, 24 * sc);
        coneG.addColorStop(0, 'rgba(37, 99, 235, 0.2)'); coneG.addColorStop(0.3, '#0ea5e9');
        coneG.addColorStop(0.5, '#67e8f9'); coneG.addColorStop(0.7, '#0ea5e9'); coneG.addColorStop(1, 'rgba(37, 99, 235, 0.2)');
        fctx.fillStyle = coneG;
        fctx.beginPath(); fctx.moveTo(0, -9 * pulse); fctx.lineTo(beamLen, -24 * pulse); fctx.lineTo(beamLen, 24 * pulse); fctx.lineTo(0, 9 * pulse); fctx.closePath(); fctx.fill();
        fctx.fillStyle = '#a5f3fc';
        fctx.beginPath(); fctx.moveTo(0, -5 * pulse); fctx.lineTo(beamLen, -13 * pulse); fctx.lineTo(beamLen, 13 * pulse); fctx.lineTo(0, 5 * pulse); fctx.closePath(); fctx.fill();
        fctx.fillStyle = '#ffffff';
        fctx.beginPath(); fctx.moveTo(0, -2.5 * sc); fctx.lineTo(beamLen, -6 * pulse); fctx.lineTo(beamLen, 6 * pulse); fctx.lineTo(0, 2.5 * sc); fctx.closePath(); fctx.fill();

        fctx.strokeStyle = '#e0f2fe'; fctx.lineWidth = 2.6;
        fctx.beginPath();
        for (let s = 0; s <= 24; s++) {
          const t = s / 24, bx = t * beamLen, by = Math.sin(t * 20 - now * 32) * (8 + t * 18) * sc;
          if (s === 0) fctx.moveTo(bx, by); else fctx.lineTo(bx, by);
        }
        fctx.stroke();

        for (let r = 0; r < 5; r++) {
          const rp = ((p * 2.8 + r * 0.2) % 1) * reach, rx = rp * len, rr = (12 + rp * 22) * sc;
          fctx.strokeStyle = 'rgba(186, 230, 253, 0.9)'; fctx.lineWidth = 3.2;
          fctx.beginPath(); fctx.ellipse(rx, 0, rr * 0.36, rr, 0, 0, Math.PI * 2); fctx.stroke();
        }
        fctx.restore();

        const eg = fctx.createRadialGradient(ex, ey, 4, ex, ey, 38 * sc);
        eg.addColorStop(0, '#ffffff'); eg.addColorStop(0.4, '#38f9ff'); eg.addColorStop(1, 'rgba(14,165,233,0)');
        fctx.fillStyle = eg; fctx.beginPath(); fctx.arc(ex, ey, 38 * sc, 0, Math.PI * 2); fctx.fill();
      }
      fctx.restore();
    }
    else if (fx.type === 'fire_breath') {
      const dx = fx.x2 - fx.x1, dy = fx.y2 - fx.y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const alpha = p > 0.72 ? (1 - p) / 0.28 : 1;

      fctx.save();
      fctx.globalAlpha = Math.max(0, alpha);
      for (let k = 0; k < 28; k++) {
        const kp = (p * 1.48 - k * 0.028);
        if (kp < 0 || kp > 1.05) continue;
        const clamped = Math.min(1, kp);
        const spread = Math.sin(k * 5.7 + now * 22) * (10 + clamped * 38) * sc;
        const px = fx.x1 + dx * clamped + nx * spread, py = fx.y1 + dy * clamped + ny * spread;
        const rad = (11 + clamped * 32) * sc * (1 - Math.max(0, p - 0.6) * 0.8);
        fctx.fillStyle = 'rgba(185, 28, 28, 0.72)'; fctx.strokeStyle = 'rgba(69, 10, 10, 0.55)'; fctx.lineWidth = 2.5;
        fctx.beginPath(); fctx.arc(px, py, rad * 1.15, 0, Math.PI * 2); fctx.fill(); fctx.stroke();
      }
      fctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 28; k++) {
        const kp = (p * 1.48 - k * 0.028);
        if (kp < 0 || kp > 1.05) continue;
        const clamped = Math.min(1, kp);
        const spread = Math.sin(k * 5.7 + now * 22) * (7 + clamped * 26) * sc;
        const px = fx.x1 + dx * clamped + nx * spread, py = fx.y1 + dy * clamped + ny * spread;
        const rad = (9 + clamped * 25) * sc * (1 - Math.max(0, p - 0.6) * 0.8);
        const grad = fctx.createRadialGradient(px, py, 2, px, py, rad);
        grad.addColorStop(0.0, 'rgba(255, 253, 210, 0.96)'); grad.addColorStop(0.35, 'rgba(255, 130, 20, 0.88)');
        grad.addColorStop(0.75, 'rgba(220, 38, 38, 0.62)'); grad.addColorStop(1.0, 'rgba(153, 27, 27, 0)');
        fctx.fillStyle = grad; fctx.beginPath(); fctx.arc(px, py, rad, 0, Math.PI * 2); fctx.fill();
      }
      fctx.restore();
    }
    else if (fx.type === 'missiles') {
      fx.missiles.forEach(ms => {
        const mp = (fx.t - ms.delay) / 0.56;
        if (mp < 0) return;
        if (!ms.launchFlashDone) {
          ms.launchFlashDone = true;
          spawnBurst(ms.x0, ms.y0, ['#fef08a', '#fb923c', '#ffffff', '#cbd5e1'], 10, -0.06, 3.6);
        }
        if (mp >= 1) {
          if (!ms.hitDone) {
            ms.hitDone = true;
            activeEffects.push({ type: 'missile_boom', x: ms.x2, y: ms.y2, t: 0, dur: 0.42 });
            spawnBurst(ms.x2, ms.y2, ['#f97316', '#ef4444', '#fde047', '#ffffff', '#64748b'], 18, 0.16, 7.8);
            if (!fx.impactCalled) { fx.impactCalled = true; fx.onImpact(); }
          }
          return;
        }
        const inv = 1 - mp;
        const mx = inv * inv * ms.x0 + 2 * inv * mp * ms.cx + mp * mp * ms.x2;
        const my = inv * inv * ms.y0 + 2 * inv * mp * ms.cy + mp * mp * ms.y2;
        const tx = 2 * inv * (ms.cx - ms.x0) + 2 * mp * (ms.x2 - ms.cx);
        const ty = 2 * inv * (ms.cy - ms.y0) + 2 * mp * (ms.y2 - ms.cy);
        const ang = Math.atan2(ty, tx);

        particles.push({
          x: mx - Math.cos(ang) * 20, y: my - Math.sin(ang) * 20,
          vx: (Math.random() - 0.5) * 1.1, vy: -0.5 - Math.random() * 0.8,
          r: 6 + Math.random() * 6, color: Math.random() > 0.30 ? 'rgba(241, 245, 249, 0.78)' : '#fb923c',
          gravity: -0.025, life: 0.72, decay: 0.036
        });

        fctx.save();
        fctx.translate(mx, my); fctx.rotate(ang);
        const flameLen = 26 + Math.random() * 12;
        fctx.fillStyle = '#f97316'; fctx.strokeStyle = '#9a3412'; fctx.lineWidth = 1.8;
        fctx.beginPath(); fctx.moveTo(-16, -6); fctx.lineTo(-16 - flameLen, 0); fctx.lineTo(-16, 6); fctx.closePath(); fctx.fill(); fctx.stroke();
        fctx.fillStyle = '#fef9c3';
        fctx.beginPath(); fctx.moveTo(-16, -3.5); fctx.lineTo(-16 - flameLen * 0.58, 0); fctx.lineTo(-16, 3.5); fctx.closePath(); fctx.fill();
        fctx.fillStyle = '#475569'; fctx.strokeStyle = '#090b12'; fctx.lineWidth = 2.4;
        fctx.beginPath(); fctx.roundRect(-17, -6.5, 6, 13, 2); fctx.fill(); fctx.stroke();
        fctx.fillStyle = '#2563eb';
        fctx.beginPath(); fctx.moveTo(-12, -7); fctx.lineTo(-17, -12); fctx.lineTo(-5, -7); fctx.closePath();
        fctx.moveTo(-12, 7); fctx.lineTo(-17, 12); fctx.lineTo(-5, 7); fctx.closePath(); fctx.fill(); fctx.stroke();
        const bodyG = fctx.createLinearGradient(0, -7, 0, 7);
        bodyG.addColorStop(0, '#ffffff'); bodyG.addColorStop(0.55, '#e2e8f0'); bodyG.addColorStop(1, '#94a3b8');
        fctx.fillStyle = bodyG; fctx.beginPath(); fctx.roundRect(-12, -7.5, 22, 15, 3); fctx.fill(); fctx.stroke();
        fctx.fillStyle = '#64748b'; fctx.fillRect(-3, -7.2, 4, 14.4); fctx.strokeRect(-3, -7.2, 4, 14.4);
        const coneG = fctx.createLinearGradient(8, -7, 22, 7);
        coneG.addColorStop(0, '#fb923c'); coneG.addColorStop(0.45, '#ef4444'); coneG.addColorStop(1, '#991b1b');
        fctx.fillStyle = coneG;
        fctx.beginPath(); fctx.moveTo(9, -7.6); fctx.quadraticCurveTo(22, -7.2, 26, 0); fctx.quadraticCurveTo(22, 7.2, 9, 7.6); fctx.closePath(); fctx.fill(); fctx.stroke();
        fctx.fillStyle = 'rgba(255,255,255,0.72)'; fctx.beginPath(); fctx.ellipse(15, -3, 4.5, 1.8, 0.2, 0, Math.PI * 2); fctx.fill();
        fctx.restore();
      });
    }
    else if (fx.type === 'missile_boom') {
      const alpha = 1 - p, r = 18 + p * 54;
      fctx.save(); fctx.translate(fx.x, fx.y); fctx.globalAlpha = Math.max(0, alpha);
      const bg = fctx.createRadialGradient(0, 0, 4, 0, 0, r);
      bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.3, '#fef08a'); bg.addColorStop(0.65, '#f97316'); bg.addColorStop(1, 'rgba(220, 38, 38, 0)');
      fctx.fillStyle = bg; fctx.beginPath(); fctx.arc(0, 0, r, 0, Math.PI * 2); fctx.fill();
      fctx.strokeStyle = '#fb923c'; fctx.lineWidth = 6 * alpha; fctx.beginPath(); fctx.arc(0, 0, r * 1.15, 0, Math.PI * 2); fctx.stroke();
      fctx.restore();
    }
    else if (fx.type === 'water_spiral') {
      const dx = fx.x2 - fx.x1, dy = fx.y2 - fx.y1, len = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
      const reach = Math.min(1, p * 2.15), alpha = p > 0.70 ? (1 - p) / 0.30 : 1, streamLen = len * reach, steps = 44;
      fctx.save(); fctx.translate(fx.x1, fx.y1); fctx.rotate(ang); fctx.globalAlpha = Math.max(0, alpha);

      for (let k = 0; k < 11; k++) {
        const kp = ((k / 11) + (now * 2.4)) % 1;
        if (kp > reach) continue;
        const rx = kp * len, rad = (14 + Math.sin(kp * Math.PI) * 28 + kp * 14) * sc;
        fctx.strokeStyle = 'rgba(7, 89, 133, 0.85)'; fctx.lineWidth = 6;
        fctx.beginPath(); fctx.ellipse(rx, 0, rad * 0.34, rad, 0, Math.PI * 0.5, Math.PI * 1.5); fctx.stroke();
      }
      const tunnelG = fctx.createLinearGradient(0, -32 * sc, 0, 32 * sc);
      tunnelG.addColorStop(0, 'rgba(12, 74, 110, 0.85)'); tunnelG.addColorStop(0.3, 'rgba(6, 182, 212, 0.88)');
      tunnelG.addColorStop(0.5, 'rgba(165, 243, 252, 0.92)'); tunnelG.addColorStop(0.7, 'rgba(2, 132, 199, 0.88)'); tunnelG.addColorStop(1, 'rgba(12, 74, 110, 0.85)');
      fctx.fillStyle = tunnelG; fctx.strokeStyle = '#082f49'; fctx.lineWidth = 3.5;
      fctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const sp = (s / steps) * reach, x = sp * len, r = ((9 + sp * 20) + Math.sin(sp * 22 - now * 26) * 7) * sc;
        if (s === 0) fctx.moveTo(x, -r); else fctx.lineTo(x, -r);
      }
      for (let s = steps; s >= 0; s--) {
        const sp = (s / steps) * reach, x = sp * len, r = ((9 + sp * 20) - Math.sin(sp * 22 - now * 26) * 7) * sc;
        fctx.lineTo(x, r);
      }
      fctx.closePath(); fctx.fill(); fctx.stroke();

      [{ phase: 0, color: '#22d3ee', outline: '#0e7490', width: 10 }, { phase: Math.PI, color: '#38bdf8', outline: '#0369a1', width: 8 }, { phase: Math.PI * 0.5, color: '#ffffff', outline: '#38bdf8', width: 4.5 }].forEach(rib => {
        fctx.lineCap = 'round'; fctx.strokeStyle = rib.outline; fctx.lineWidth = rib.width + 4;
        fctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const sp = (s / steps) * reach, x = sp * len, amp = (11 + sp * 26) * sc * Math.min(1, sp * 3.5);
          const y = Math.sin(sp * 20 - now * 28 + rib.phase) * amp;
          if (s === 0) fctx.moveTo(x, y); else fctx.lineTo(x, y);
        }
        fctx.stroke(); fctx.strokeStyle = rib.color; fctx.lineWidth = rib.width; fctx.stroke();
      });
      for (let k = 0; k < 11; k++) {
        const kp = ((k / 11) + (now * 2.4)) % 1;
        if (kp > reach) continue;
        const rx = kp * len, rad = (14 + Math.sin(kp * Math.PI) * 28 + kp * 14) * sc;
        fctx.strokeStyle = 'rgba(224, 242, 254, 0.92)'; fctx.lineWidth = 4;
        fctx.beginPath(); fctx.ellipse(rx, 0, rad * 0.34, rad, 0, -Math.PI * 0.5, Math.PI * 0.5); fctx.stroke();
      }
      if (reach > 0.05) {
        const headR = (16 + reach * 20) * sc;
        const hg = fctx.createRadialGradient(streamLen, 0, 3, streamLen, 0, headR * 1.3);
        hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.5, '#67e8f9'); hg.addColorStop(1, 'rgba(6, 182, 212, 0)');
        fctx.fillStyle = hg; fctx.beginPath(); fctx.arc(streamLen, 0, headR * 1.3, 0, Math.PI * 2); fctx.fill();
      }
      fctx.restore();
    }
    else if (fx.type === 'water_splash') {
      const alpha = 1 - p;
      fctx.save(); fctx.translate(fx.x, fx.y); fctx.globalAlpha = Math.max(0, alpha);
      for (let s = 0; s < 8; s++) {
        const a = (s * Math.PI * 2) / 8 + p * 0.4, dist = 16 + p * 58;
        fctx.fillStyle = s % 2 === 0 ? '#67e8f9' : '#e0f2fe'; fctx.strokeStyle = '#0369a1'; fctx.lineWidth = 2.5;
        fctx.beginPath(); fctx.ellipse(Math.cos(a) * dist, Math.sin(a) * dist * 0.72, 12 * alpha + 4, 6 * alpha + 2, a, 0, Math.PI * 2); fctx.fill(); fctx.stroke();
      }
      fctx.strokeStyle = '#bae6fd'; fctx.lineWidth = 6 * alpha;
      fctx.beginPath(); fctx.ellipse(0, 8, 28 + p * 68, 12 + p * 28, 0, 0, Math.PI * 2); fctx.stroke();
      fctx.restore();
    }
    else if (fx.type === 'purple_lightning') {
      const alpha = p > 0.68 ? (1 - p) / 0.32 : 1, dx = fx.x2 - fx.x1, dy = fx.y2 - fx.y1;
      fctx.save(); fctx.globalAlpha = Math.max(0, alpha); fctx.lineCap = 'round'; fctx.lineJoin = 'round';
      const cg = fctx.createRadialGradient(fx.x1, fx.y1, 4, fx.x1, fx.y1, 46 * sc);
      cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.4, 'rgba(217, 70, 239, 0.75)'); cg.addColorStop(1, 'rgba(126, 34, 206, 0)');
      fctx.fillStyle = cg; fctx.beginPath(); fctx.arc(fx.x1, fx.y1, 46 * sc, 0, Math.PI * 2); fctx.fill();

      for (let b = 0; b < 3; b++) {
        fctx.shadowColor = '#a855f7'; fctx.shadowBlur = 28;
        fctx.strokeStyle = b === 0 ? '#9333ea' : '#e879f9'; fctx.lineWidth = (b === 0 ? 11 : 4.5) * sc;
        fctx.beginPath(); fctx.moveTo(fx.x1, fx.y1);
        drawLightningBolt(fctx, fx.x1, fx.y1, fx.x2, fx.y2, 52 + b * 24, 4); fctx.stroke();
        if (b === 0) { fctx.strokeStyle = '#ffffff'; fctx.lineWidth = 3.2; fctx.stroke(); }
      }
      for (let f = 0; f < 3; f++) {
        const fp = 0.28 + f * 0.24, bx = fx.x1 + dx * fp + (Math.random() - 0.5) * 28, by = fx.y1 + dy * fp + (Math.random() - 0.5) * 28;
        fctx.strokeStyle = '#f0abfc'; fctx.lineWidth = 2.6;
        fctx.beginPath(); fctx.moveTo(bx, by);
        drawLightningBolt(fctx, bx, by, bx + (Math.random() - 0.5) * 95, by + (Math.random() - 0.5) * 95, 28, 3); fctx.stroke();
      }
      fctx.restore();
    }
    else if (fx.type === 'green_venom') {
      if (fx.src && p < 0.35) {
        const sg = fctx.createRadialGradient(fx.src.x, fx.src.y, 2, fx.src.x, fx.src.y, 28);
        sg.addColorStop(0, '#ecfccb'); sg.addColorStop(0.5, 'rgba(74, 222, 128, 0.75)'); sg.addColorStop(1, 'rgba(22, 163, 74, 0)');
        fctx.fillStyle = sg; fctx.beginPath(); fctx.arc(fx.src.x, fx.src.y, 28, 0, Math.PI * 2); fctx.fill();
      }
      let anyHit = false;
      fx.globs.forEach(g => {
        const gp = (fx.t - g.delay) / 0.42;
        if (gp < 0) return;
        if (gp >= 1) { anyHit = true; return; }
        const inv = 1 - gp;
        const gx = inv * inv * g.x0 + 2 * inv * gp * g.cx + gp * gp * g.x2;
        const gy = inv * inv * g.y0 + 2 * inv * gp * g.cy + gp * gp * g.y2;
        const ang = Math.atan2(2 * inv * (g.cy - g.y0) + 2 * gp * (g.y2 - g.cy), 2 * inv * (g.cx - g.x0) + 2 * gp * (g.x2 - g.cx));
        fctx.save(); fctx.translate(gx, gy); fctx.rotate(ang);
        fctx.shadowColor = '#22c55e'; fctx.shadowBlur = 14; fctx.fillStyle = '#4ade80'; fctx.strokeStyle = '#14532d'; fctx.lineWidth = 2.6;
        fctx.beginPath(); fctx.moveTo(g.size * 1.4, 0); fctx.quadraticCurveTo(g.size * 0.4, -g.size * 0.95, -g.size * 1.4, 0); fctx.quadraticCurveTo(g.size * 0.4, g.size * 0.95, g.size * 1.4, 0); fctx.closePath(); fctx.fill(); fctx.stroke();
        fctx.fillStyle = '#ecfccb'; fctx.beginPath(); fctx.ellipse(g.size * 0.35, -g.size * 0.22, g.size * 0.4, g.size * 0.18, 0, 0, Math.PI * 2); fctx.fill();
        fctx.restore();
      });
      if (anyHit && !fx.impactCalled) {
        fx.impactCalled = true;
        activeEffects.push({ type: 'shockwave', x: fx.tgt.x, y: fx.tgt.y, color: '#4ade80', t: 0, dur: 0.44 });
        spawnBurst(fx.tgt.x, fx.tgt.y, ['#16a34a', '#4ade80', '#a3e635', '#ecfccb'], 34, 0.24, 7.2);
        fx.onImpact();
      }
    }
    else if (fx.type === 'shockwave') {
      fctx.save(); fctx.globalAlpha = 1 - p; fctx.strokeStyle = fx.color; fctx.lineWidth = 8 * (1 - p);
      fctx.beginPath(); fctx.ellipse(fx.x, fx.y, 40 + p * 220, 16 + p * 84, 0, 0, Math.PI * 2); fctx.stroke();
      fctx.restore();
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= pt.decay; pt.x += pt.vx; pt.y += pt.vy; pt.vy += pt.gravity;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    fctx.save(); fctx.globalAlpha = Math.max(0, pt.life); fctx.fillStyle = pt.color;
    fctx.beginPath(); fctx.arc(pt.x, pt.y, Math.max(0.5, pt.r * pt.life), 0, Math.PI * 2); fctx.fill();
    fctx.restore();
  }
}

export function resizeWorld3D() {
  if (fxCanvas) {
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
  }
  sync3DSceneToState();
}

window._previewAttackFX = (attackerId, targetId) => {
  playWorldFX({ kind: 'attack', attackerId, targetId, dmg: 3, killed: false });
};
window._previewWorldFX = (ev) => playWorldFX(ev);
