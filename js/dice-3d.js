import * as THREE from 'three';

let dScene, dCamera, dRenderer, dieObjects = [];
let dRaycaster = new THREE.Raycaster();
let diceFaceMaterials = [];
let diceLayout = { dieSize: 1.55 };

let diceBridge = {
  getGame: () => null,
  canControl: () => false,
  onToggleLock: () => {}
};

const COMIC_FACES = [
  { id: 'claw',  bg1: '#3b0d1f', bg2: '#1a0710', border: '#ff3b6b' },
  { id: 'heart', bg1: '#0a3a2c', bg2: '#051a14', border: '#10e8a8' },
  { id: 'coin',  bg1: '#3f2a08', bg2: '#1b1103', border: '#ffd166' },
  { id: '1',     bg1: '#0f2b52', bg2: '#08152b', border: '#38bdf8' },
  { id: '2',     bg1: '#2e1659', bg2: '#140929', border: '#c084fc' },
  { id: '3',     bg1: '#4a1b0d', bg2: '#210b05', border: '#ff9233' }
];

const FACE_TARGET_ROT = {
  'claw':  { x: 0, y: -Math.PI / 2, z: 0 },
  'heart': { x: 0, y: Math.PI / 2, z: 0 },
  'coin':  { x: Math.PI / 2, y: 0, z: 0 },
  '1':     { x: -Math.PI / 2, y: 0, z: 0 },
  '2':     { x: 0, y: 0, z: 0 },
  '3':     { x: 0, y: Math.PI, z: 0 }
};

export function registerDiceBridge(handlers) {
  diceBridge = { ...diceBridge, ...handlers };
}

// ==================== COMIC-BOOK VECTOR DICE FACE ART ====================
function drawFaceSymbol(ctx, id, S) {
  const cx = S / 2, cy = S / 2;

  if (id === 'claw') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.18);
    const slashes = [
      { ox: -78, oy: -10, scale: 0.90 },
      { ox: 0,   oy: -18, scale: 1.08 },
      { ox: 78,  oy: 4,   scale: 0.88 }
    ];
    slashes.forEach(sl => {
      ctx.save();
      ctx.translate(sl.ox, sl.oy);
      ctx.scale(sl.scale, sl.scale);
      ctx.fillStyle = '#090b12';
      ctx.beginPath();
      ctx.moveTo(18, -148);
      ctx.quadraticCurveTo(48, -20, 20, 148);
      ctx.quadraticCurveTo(-8, 40, -28, -95);
      ctx.quadraticCurveTo(-12, -135, 18, -148);
      ctx.closePath();
      ctx.fill();

      const g = ctx.createLinearGradient(0, -140, 0, 140);
      g.addColorStop(0, '#fff1a8');
      g.addColorStop(0.28, '#ff7b47');
      g.addColorStop(0.7, '#ff2a6d');
      g.addColorStop(1, '#9d174d');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#090b12';
      ctx.lineWidth = 14;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(8, -142);
      ctx.quadraticCurveTo(36, -18, 6, 138);
      ctx.quadraticCurveTo(-18, 30, -34, -90);
      ctx.quadraticCurveTo(-20, -130, 8, -142);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath();
      ctx.ellipse(-6, -65, 7, 36, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }
  else if (id === 'heart') {
    ctx.save();
    ctx.translate(cx, cy + 16);
    const drawHeartPath = (sc, ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(ox, oy + 126 * sc);
      ctx.bezierCurveTo(ox - 165 * sc, oy + 32 * sc, ox - 175 * sc, oy - 115 * sc, ox - 82 * sc, oy - 130 * sc);
      ctx.bezierCurveTo(ox - 24 * sc, oy - 138 * sc, ox, oy - 75 * sc, ox, oy - 62 * sc);
      ctx.bezierCurveTo(ox, oy - 75 * sc, ox + 24 * sc, oy - 138 * sc, ox + 82 * sc, oy - 130 * sc);
      ctx.bezierCurveTo(ox + 175 * sc, oy - 115 * sc, ox + 165 * sc, oy + 32 * sc, ox, oy + 126 * sc);
      ctx.closePath();
    };

    drawHeartPath(1.03, 10, 14);
    ctx.fillStyle = '#070a12';
    ctx.fill();

    const g = ctx.createLinearGradient(0, -135, 0, 130);
    g.addColorStop(0, '#6ee7b7');
    g.addColorStop(0.42, '#10e8a8');
    g.addColorStop(1, '#047857');
    drawHeartPath(1.0, 0, 0);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#090b12';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090b12';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(-20, -60, 40, 112, 10);
    ctx.roundRect(-56, -24, 112, 40, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-16, -54, 32, 100);
    ctx.fillRect(-50, -18, 100, 32);

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-74, -76, 26, 14, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  else if (id === 'coin') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#090b12';
    ctx.beginPath(); ctx.arc(10, 14, 146, 0, Math.PI * 2); ctx.fill();

    const rimG = ctx.createLinearGradient(-120, -120, 120, 120);
    rimG.addColorStop(0, '#fff3b0');
    rimG.addColorStop(0.45, '#ffd166');
    rimG.addColorStop(1, '#d97706');
    ctx.fillStyle = rimG;
    ctx.strokeStyle = '#090b12';
    ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(0, 0, 142, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    const inG = ctx.createLinearGradient(0, -108, 0, 108);
    inG.addColorStop(0, '#f59e0b');
    inG.addColorStop(0.5, '#fbbf24');
    inG.addColorStop(1, '#b45309');
    ctx.fillStyle = inG;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(0, 0, 106, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#090b12';
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(18, -82);
    ctx.lineTo(-44, 10);
    ctx.lineTo(4, 10);
    ctx.lineTo(-20, 84);
    ctx.lineTo(48, -12);
    ctx.lineTo(0, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(-52, -74, 34, 14, -0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  else {
    const palettes = {
      '1': { top: '#e0f2fe', mid: '#38bdf8', bot: '#0369a1', ext: '#0c4a6e' },
      '2': { top: '#f3e8ff', mid: '#c084fc', bot: '#7e22ce', ext: '#3b0764' },
      '3': { top: '#fef08a', mid: '#fb923c', bot: '#dc2626', ext: '#7c2d12' }
    };
    const pal = palettes[id];
    ctx.save();
    ctx.translate(cx, cy + 16);
    ctx.font = '900 285px Orbitron, Kanit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    for (let step = 18; step >= 2; step -= 4) {
      ctx.fillStyle = step > 10 ? '#090b12' : pal.ext;
      ctx.strokeStyle = '#090b12';
      ctx.lineWidth = 22;
      ctx.strokeText(id, step * 0.7, step);
      ctx.fillText(id, step * 0.7, step);
    }

    const ng = ctx.createLinearGradient(0, -125, 0, 125);
    ng.addColorStop(0, pal.top);
    ng.addColorStop(0.42, pal.mid);
    ng.addColorStop(1, pal.bot);
    ctx.lineWidth = 22;
    ctx.strokeStyle = '#090b12';
    ctx.strokeText(id, 0, 0);
    ctx.fillStyle = ng;
    ctx.fillText(id, 0, 0);

    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.strokeText(id, -3, -5);

    if (id === '3') {
      [[-120, -108], [122, -96], [116, 98]].forEach(([sx, sy]) => {
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#090b12';
        ctx.lineWidth = 6;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? 22 : 9;
          const a = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
          else ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    }
    ctx.restore();
  }
}

function createDieFaceMaterial(face) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#151824';
  ctx.fillRect(0, 0, S, S);

  const pad = 28, r = 56;
  const bgGrad = ctx.createRadialGradient(S * 0.5, S * 0.42, 24, S * 0.5, S * 0.5, S * 0.56);
  bgGrad.addColorStop(0, face.bg1);
  bgGrad.addColorStop(1, face.bg2);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, S - pad * 2, S - pad * 2, r);
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.clip();

  // Comic Halftone dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
  for (let y = pad + 12; y < S - pad; y += 22) {
    for (let x = pad + 12; x < S - pad; x += 22) {
      const dist = Math.hypot(x - S / 2, y - S / 2) / (S * 0.5);
      const dotR = Math.max(1.2, (1 - dist) * 5.2);
      ctx.beginPath();
      ctx.arc(x + ((y / 22) % 2) * 11, y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sunburst comic rays
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-18, -280);
    ctx.lineTo(18, -280);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  drawFaceSymbol(ctx, face.id, S);

  const shineGrad = ctx.createLinearGradient(0, pad, 0, pad + 130);
  shineGrad.addColorStop(0, 'rgba(255,255,255,0.16)');
  shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shineGrad;
  ctx.fillRect(pad, pad, S - pad * 2, 110);
  ctx.restore();

  // Bold black ink outline + colored inner rim + corner rivets
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#090b12';
  ctx.beginPath();
  ctx.roundRect(pad, pad, S - pad * 2, S - pad * 2, r);
  ctx.stroke();

  ctx.lineWidth = 8;
  ctx.strokeStyle = face.border;
  ctx.beginPath();
  ctx.roundRect(pad + 10, pad + 10, S - (pad + 10) * 2, S - (pad + 10) * 2, r - 8);
  ctx.stroke();

  const rv = pad + 38;
  [[rv, rv], [S - rv, rv], [rv, S - rv], [S - rv, S - rv]].forEach(([rx, ry]) => {
    ctx.fillStyle = '#090b12';
    ctx.beginPath(); ctx.arc(rx, ry, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = face.border;
    ctx.beginPath(); ctx.arc(rx - 1, ry - 1, 5.5, 0, Math.PI * 2); ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.08 });
}

// ==================== ROUNDED BEVELED OBSIDIAN DIE BUILDER ====================
function createRoundedDieMesh(faceMaterials) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x161926, roughness: 0.34, metalness: 0.25 });

  const s = 0.84, r = 0.11, h = s / 2;
  group.add(
    new THREE.Mesh(new THREE.BoxGeometry(s + r * 2, s, s), bodyMat),
    new THREE.Mesh(new THREE.BoxGeometry(s, s + r * 2, s), bodyMat),
    new THREE.Mesh(new THREE.BoxGeometry(s, s, s + r * 2), bodyMat)
  );

  const cornerGeo = new THREE.SphereGeometry(r, 8, 8);
  const edgeGeo = new THREE.CylinderGeometry(r, r, s, 8);
  [-h, h].forEach(x => [-h, h].forEach(y => [-h, h].forEach(z => {
    const sp = new THREE.Mesh(cornerGeo, bodyMat);
    sp.position.set(x, y, z);
    group.add(sp);
  })));
  [-h, h].forEach(a => [-h, h].forEach(b => {
    const ex = new THREE.Mesh(edgeGeo, bodyMat); ex.rotation.z = Math.PI / 2; ex.position.set(0, a, b); group.add(ex);
    const ey = new THREE.Mesh(edgeGeo, bodyMat); ey.position.set(a, 0, b); group.add(ey);
    const ez = new THREE.Mesh(edgeGeo, bodyMat); ez.rotation.x = Math.PI / 2; ez.position.set(a, b, 0); group.add(ez);
  }));

  const pGeo = new THREE.PlaneGeometry(0.88, 0.88);
  const dist = h + r + 0.004;
  const placements = [
    { pos: [dist, 0, 0],  rot: [0, Math.PI / 2, 0] },
    { pos: [-dist, 0, 0], rot: [0, -Math.PI / 2, 0] },
    { pos: [0, dist, 0],  rot: [-Math.PI / 2, 0, 0] },
    { pos: [0, -dist, 0], rot: [Math.PI / 2, 0, 0] },
    { pos: [0, 0, dist],  rot: [0, 0, 0] },
    { pos: [0, 0, -dist], rot: [0, Math.PI, 0] }
  ];
  placements.forEach((fp, i) => {
    const plane = new THREE.Mesh(pGeo, faceMaterials[i]);
    plane.position.set(...fp.pos);
    plane.rotation.set(...fp.rot);
    group.add(plane);
  });

  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.08, 1.08, 1.08),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  group.add(hitBox);
  return { group, hitBox };
}

// ==================== 3D DICE TRAY LIFECYCLE ====================
export function init3DDiceTray() {
  if (dRenderer) return;
  dScene = new THREE.Scene();
  dCamera = new THREE.PerspectiveCamera(14.5, 5, 0.1, 100);
  dCamera.position.set(0, 0.75, 16);
  dCamera.lookAt(0, 0.1, 0);

  dRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  dRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  dRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  dRenderer.toneMappingExposure = 1.15;

  dScene.add(new THREE.HemisphereLight(0xfff1e0, 0x1e293b, 1.3));
  const key = new THREE.DirectionalLight(0xffeed6, 1.45);
  key.position.set(4, 8, 12);
  dScene.add(key);
  const rim = new THREE.DirectionalLight(0x38e8ff, 0.72);
  rim.position.set(-8, 4, -6);
  dScene.add(rim);

  diceFaceMaterials = COMIC_FACES.map(f => createDieFaceMaterial(f));
  const ringGeo = new THREE.RingGeometry(0.64, 0.78, 28);

  for (let i = 0; i < 6; i++) {
    const { group, hitBox } = createRoundedDieMesh(diceFaceMaterials);
    dScene.add(group);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xffd166, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    ring.rotation.x = -Math.PI / 2;
    dScene.add(ring);
    dieObjects.push({ group, hitBox, ring, spinTimer: 0 });
  }
  animate3DDice();
}

export function attachDiceCanvasToDOM() {
  const canvasEl = document.getElementById('dice-3d-canvas');
  if (!canvasEl || !dRenderer) return;
  if (dRenderer.domElement.parentNode !== canvasEl.parentNode) {
    canvasEl.replaceWith(dRenderer.domElement);
    dRenderer.domElement.id = 'dice-3d-canvas';
    dRenderer.domElement.addEventListener('pointerdown', onDiceCanvasPointerDown);
  }
  resizeDiceRenderer();
  requestAnimationFrame(() => resizeDiceRenderer());
}

export function resizeDiceRenderer() {
  if (!dRenderer) return;
  const dom = dRenderer.domElement;
  const parent = dom.parentElement;
  if (!parent) return;
  const w = parent.clientWidth || 720, h = parent.clientHeight || 158;
  dRenderer.setSize(w, h, false);

  const aspect = w / h;
  const fovDeg = 14.5, camZ = 16;
  dCamera.aspect = aspect;
  dCamera.fov = fovDeg;
  dCamera.position.set(0, 0.75, camZ);
  dCamera.lookAt(0, 0.1, 0);
  dCamera.updateProjectionMatrix();

  const visH = 2 * camZ * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
  const visW = visH * aspect;
  const colW = visW / 6;
  const dieSize = Math.min(1.66, colW * 0.62);
  diceLayout = { dieSize };

  dieObjects.forEach((dc, i) => {
    const xPos = ((i + 0.5) / 6 - 0.5) * visW;
    dc.group.position.x = xPos;
    dc.ring.position.x = xPos;
    dc.ring.position.y = -dieSize * 0.52;
    dc.ring.scale.setScalar(dieSize * 1.1);
  });
}

function onDiceCanvasPointerDown(e) {
  const game = diceBridge.getGame();
  if (!game || game.phase !== 2 || !game.hasRolledOnce || !diceBridge.canControl()) return;
  const rect = dRenderer.domElement.getBoundingClientRect();
  const mouse = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
  dRaycaster.setFromCamera(mouse, dCamera);
  const hits = dRaycaster.intersectObjects(dieObjects.map(d => d.hitBox));
  if (hits.length > 0) {
    const idx = dieObjects.findIndex(d => d.hitBox === hits[0].object);
    if (idx !== -1) diceBridge.onToggleLock(idx);
  }
}

export function trigger3DDiceSpin(indices) {
  indices.forEach(i => { if (dieObjects[i]) dieObjects[i].spinTimer = 0.55; });
}

function animate3DDice() {
  requestAnimationFrame(animate3DDice);
  const game = diceBridge.getGame();
  if (!dRenderer || !game || game.phase !== 2) return;
  const dt = 0.016, sz = diceLayout.dieSize, baseY = 0.28;
  const t = performance.now() * 0.001;

  game.dice.forEach((d, i) => {
    const dc = dieObjects[i];
    if (!dc) return;
    const tRot = FACE_TARGET_ROT[d.face] || { x: 0, y: 0, z: 0 };

    if (!game.hasRolledOnce) {
      dc.group.rotation.x += 0.015;
      dc.group.rotation.y += 0.02;
      dc.group.position.y = baseY;
    } else if (dc.spinTimer > 0) {
      dc.spinTimer -= dt;
      dc.group.rotation.x += 0.42;
      dc.group.rotation.y += 0.36;
      dc.group.position.y = baseY + Math.abs(Math.sin(dc.spinTimer * 12)) * 0.48;
    } else {
      const tiltX = tRot.x + 0.12;
      const tiltY = tRot.y + Math.sin(t * 1.5 + i * 0.7) * 0.07;
      dc.group.rotation.x += (tiltX - dc.group.rotation.x) * 0.22;
      dc.group.rotation.y += (tiltY - dc.group.rotation.y) * 0.22;
      dc.group.rotation.z += (tRot.z - dc.group.rotation.z) * 0.22;
      dc.group.position.y += ((d.locked ? baseY + 0.18 : baseY) - dc.group.position.y) * 0.2;
    }

    const isLocked = d.locked && game.hasRolledOnce;
    dc.ring.material.opacity = isLocked ? (0.75 + 0.25 * Math.sin(t * 6)) : 0;
    dc.group.scale.setScalar(sz * (isLocked ? 1.08 : 1.0));
  });
  dRenderer.render(dScene, dCamera);
}
