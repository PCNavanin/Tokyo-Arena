import { KAIJU_ROSTER, DICE_FACES, EVO_THRESHOLDS, EVO_POOLS, SHOP_ITEMS, getShopItemArt } from './constants.js';
import { net, makeRandomId, publishJSON, clearNetTimers, disconnectMQTT, hostConnectMQTT, guestConnectMQTT } from './net.js';
import { init3DWorld, sync3DSceneToState, playWorldFX, resizeWorld3D, setCameraMode, getCameraMode, registerWorldBridge } from './scene-3d.js';
import { init3DDiceTray, attachDiceCanvasToDOM, resizeDiceRenderer, trigger3DDiceSpin, registerDiceBridge } from './dice-3d.js';
import { sfx, updateMusicState, getBgmMode, isBgmEnabled, toggleSfxMute, toggleBgmMute } from './audio.js';

// ==================== STATE ====================
let setupCount = 3;
let setupPlayers = Array.from({ length: 6 }, (_, i) => ({ name: `Player ${i + 1}`, kaijuIdx: i }));
let hostKaijuIdx = 0;
let joinKaijuIdx = 1;
let game = null;
let botTimer = null;
let finalRollTimer = null;
let cityControlAutoTimer = null;
let pendingUseBagIdx = null;
let fateSelDie = 0;
let fateSelFace = 'claw';
let mobileDockCollapsed = false;
let lastSeenLogSeq = 0;
let lastDockPhaseKey = '';

// Register Bridges to 2.5D Arena & 3D Dice
registerWorldBridge({
  getGame: () => game,
  sfx,
  onShowVictory: () => showVictoryModal()
});

registerDiceBridge({
  getGame: () => game,
  canControl: () => canMyDeviceControlActive() && !game?.awaitingFateChoice && (game?.rollsUsed ?? 0) < (game?.maxRolls ?? 3),
  onToggleLock: (idx) => dispatchAction('TOGGLE_LOCK', { idx })
});

// ==================== SETUP UI ====================
function initSetup() {
  renderPassCountBtns();
  renderPassPlayers();
  renderSingleKaijuPicker('host-kaiju-picker', 'host-kaiju-label', () => hostKaijuIdx);
  renderSingleKaijuPicker('join-kaiju-picker', 'join-kaiju-label', () => joinKaijuIdx);
}

window.switchMode = (mode) => {
  document.getElementById('tab-pass').classList.toggle('active', mode === 'passplay');
  document.getElementById('tab-host').classList.toggle('active', mode === 'host');
  document.getElementById('tab-join').classList.toggle('active', mode === 'join');
  document.getElementById('panel-passplay').classList.toggle('hidden', mode !== 'passplay');
  document.getElementById('panel-host').classList.toggle('hidden', mode !== 'host');
  document.getElementById('panel-join').classList.toggle('hidden', mode !== 'join');
};

function renderPassCountBtns() {
  document.querySelectorAll('#player-count-buttons .count-btn').forEach(btn => {
    const c = Number(btn.dataset.count);
    btn.classList.toggle('active', c === setupCount);
    btn.onclick = () => { setupCount = c; renderPassCountBtns(); renderPassPlayers(); };
  });
}

function renderPassPlayers() {
  const grid = document.getElementById('players-setup-grid');
  grid.innerHTML = '';
  for (let i = 0; i < setupCount; i++) {
    const sp = setupPlayers[i], k = KAIJU_ROSTER[sp.kaijuIdx];
    const div = document.createElement('div');
    div.className = 'player-setup-box';
    div.innerHTML = `
      <div style="display:flex; justify-content:space-between; font-size:0.86rem; color:var(--neon-gold); font-weight:600;">
        <span>Player ${i + 1}</span><span>${k.emoji} ${k.name}</span>
      </div>
      <input class="setup-input" value="${escapeHtml(sp.name)}" maxlength="16" oninput="window._setPassName(${i}, this.value)" />
      <div class="kaiju-picker">
        ${KAIJU_ROSTER.map((item, idx) => `<button type="button" class="kaiju-opt ${sp.kaijuIdx === idx ? 'selected' : ''}" onclick="window._setPassKaiju(${i}, ${idx})">${item.emoji}</button>`).join('')}
      </div>
    `;
    grid.appendChild(div);
  }
}
window._setPassName = (i, v) => { setupPlayers[i].name = v; };
window._setPassKaiju = (i, k) => { setupPlayers[i].kaijuIdx = k; renderPassPlayers(); };

function renderSingleKaijuPicker(pickerId, labelId, getIdx) {
  const el = document.getElementById(pickerId), lbl = document.getElementById(labelId), cur = getIdx(), k = KAIJU_ROSTER[cur];
  lbl.textContent = `${k.emoji} ${k.name}`;
  el.innerHTML = KAIJU_ROSTER.map((item, idx) => `<button type="button" class="kaiju-opt ${cur === idx ? 'selected' : ''}" onclick="window._pickSingle('${pickerId}','${labelId}',${idx})">${item.emoji}</button>`).join('');
}
window._pickSingle = (pId, lId, idx) => {
  if (pId === 'host-kaiju-picker') hostKaijuIdx = idx; else joinKaijuIdx = idx;
  renderSingleKaijuPicker(pId, lId, () => idx);
};

// ==================== ONLINE ROOM HANDLERS ====================
window.createOnlineRoom = () => {
  if (typeof mqtt === 'undefined') return showToast('Failed to load online module. Please check your connection.');
  const btn = document.getElementById('host-create-btn');
  btn.disabled = true; btn.textContent = '⏳ Creating room...';

  const hostName = (document.getElementById('host-name-input').value || '').trim() || 'Room Host';
  const code = String(Math.floor(1000 + Math.random() * 9000));
  const myId = makeRandomId('HOST');
  net.lobbyPlayers = [{ peerId: myId, name: hostName, kaijuIdx: hostKaijuIdx, isBot: false }];

  hostConnectMQTT({
    code, myId,
    onConnected: (err) => {
      btn.disabled = false; btn.textContent = '🌐 Create Room & Get 4-Digit Code';
      if (err) return showToast('Could not subscribe to room channel.');
      document.getElementById('host-create-step').classList.add('hidden');
      document.getElementById('host-lobby-step').classList.remove('hidden');
      document.getElementById('host-room-code-display').textContent = code;
      document.getElementById('host-net-status').innerHTML = '🟢 Online & Ready';
      renderLobby();
      showToast(`Room ${code} created!`);
      if (game) broadcastGameState([]);
    },
    onReconnect: () => { const el = document.getElementById('host-net-status'); if (el) el.innerHTML = '🟡 Reconnecting...'; },
    onError: () => { btn.disabled = false; btn.textContent = '🌐 Create Room & Get 4-Digit Code'; },
    onMessage: (msg) => handleHostMessage(msg)
  });
};

function handleHostMessage(msg) {
  if (!msg || !msg.type) return;
  if (msg.type === 'JOIN') {
    const senderId = msg.senderId;
    if (!senderId) return;
    if (game) {
      if (game.players.find(p => p.peerId === senderId)) broadcastGameState([]);
      else publishJSON(net.stateTopic, { type: 'JOIN_REJECT', targetId: senderId, text: 'Game has already started!' });
      return;
    }
    if (!net.lobbyPlayers.find(p => p.peerId === senderId)) {
      if (net.lobbyPlayers.length >= 6) {
        publishJSON(net.stateTopic, { type: 'JOIN_REJECT', targetId: senderId, text: 'Room is full (max 6 players).' });
        return;
      }
      net.lobbyPlayers.push({ peerId: senderId, name: String(msg.name || 'Player').slice(0, 16), kaijuIdx: Number(msg.kaijuIdx) || 0, isBot: false });
    }
    broadcastLobby(); renderLobby();
  } else if (msg.type === 'RESYNC' && game) {
    broadcastGameState([]);
  } else if (msg.type === 'ACTION' && game) {
    handlePlayerAction(msg.senderId, msg.action, msg.payload || {});
  }
}

function broadcastLobby() { publishJSON(net.stateTopic, { type: 'LOBBY_UPDATE', roomCode: net.roomCode, players: net.lobbyPlayers }); }
function broadcastGameState(fxEvents = []) { if (net.role === 'host') publishJSON(net.stateTopic, { type: 'STATE_SYNC', state: game, fxEvents }); }

window.addBotToLobby = () => {
  if (net.lobbyPlayers.length >= 6) return showToast('Room is full (6/6 players)!');
  const used = net.lobbyPlayers.map(p => p.kaijuIdx);
  let kIdx = KAIJU_ROSTER.findIndex((_, i) => !used.includes(i));
  if (kIdx === -1) kIdx = net.lobbyPlayers.length % KAIJU_ROSTER.length;
  net.lobbyPlayers.push({ peerId: makeRandomId('BOT'), name: `Bot ${KAIJU_ROSTER[kIdx].name}`, kaijuIdx: kIdx, isBot: true });
  broadcastLobby(); renderLobby();
};

window.joinOnlineRoom = () => {
  if (typeof mqtt === 'undefined') return showToast('Failed to load online module. Please check your connection.');
  const code = (document.getElementById('join-code-input').value || '').trim();
  if (code.length < 4) return showToast('Please enter a 4-digit room code.');
  const guestName = (document.getElementById('join-name-input').value || '').trim() || 'Challenger';

  const btn = document.getElementById('join-connect-btn');
  btn.disabled = true; btn.textContent = '⏳ Connecting to server...';

  const myId = makeRandomId('GUEST');
  let joinedConfirmed = false;

  guestConnectMQTT({
    code, myId,
    onSubscribeReady: () => {
      if (game) { publishJSON(net.hostTopic, { type: 'RESYNC', senderId: myId }); return; }
      btn.textContent = `⏳ Joining room ${code}...`;
      const sendJoin = () => { if (!joinedConfirmed) publishJSON(net.hostTopic, { type: 'JOIN', senderId: myId, name: guestName, kaijuIdx: joinKaijuIdx }); };
      sendJoin();
      net.joinRetryTimer = setInterval(sendJoin, 1500);
    },
    onError: () => { if (!joinedConfirmed) { btn.disabled = false; btn.textContent = '🔗 Connect to Room'; showToast('Could not connect to room server.'); } },
    onMessage: (msg) => {
      if (msg.type === 'JOIN_REJECT' && msg.targetId === myId) {
        joinedConfirmed = true; btn.disabled = false; btn.textContent = '🔗 Connect to Room';
        window.leaveOnlineLobby(false); showToast(msg.text || 'Unable to join room.');
      } else if (msg.type === 'LOBBY_UPDATE') {
        if (!joinedConfirmed && msg.players.some(p => p.peerId === myId)) {
          joinedConfirmed = true; clearNetTimers(); btn.disabled = false; btn.textContent = '🔗 Connect to Room';
          document.getElementById('join-form-step').classList.add('hidden');
          document.getElementById('join-waiting-step').classList.remove('hidden');
          document.getElementById('joined-room-code').textContent = code;
          showToast(`Joined room ${code}!`);
        }
        if (joinedConfirmed) { net.lobbyPlayers = msg.players; renderLobby(); }
      } else if (msg.type === 'STATE_SYNC') {
        if (!joinedConfirmed) {
          if (!msg.state?.players?.some(p => p.peerId === myId)) return;
          joinedConfirmed = true; clearNetTimers();
        }
        const wasNull = !game;
        game = msg.state;
        if (wasNull) enterGameScreenUI();
        renderAllHUD(); sync3DSceneToState(); updateMusicState(game); updateBgmBtnUI();
        if (msg.fxEvents && msg.fxEvents.length) playFXEvents(msg.fxEvents);
      }
    }
  });

  net.joinTimeoutTimer = setTimeout(() => {
    if (!joinedConfirmed) {
      btn.disabled = false; btn.textContent = '🔗 Connect to Room';
      window.leaveOnlineLobby(false);
      showToast(`Room ${code} not found. Verify the code or keep the host lobby open.`);
    }
  }, 12000);
};

function renderLobby() {
  const html = net.lobbyPlayers.map((p, idx) => {
    const k = KAIJU_ROSTER[p.kaijuIdx];
    return `
      <div class="lobby-slot">
        <span style="font-size:1.6rem;">${k.emoji}</span>
        <div style="min-width:0;">
          <div style="font-weight:700; font-size:0.9rem;">${escapeHtml(p.name)} ${p.isBot ? '🤖' : ''}</div>
          <div style="font-size:0.74rem; color:var(--text-muted);">${k.name} ${idx === 0 ? '(Host)' : ''}</div>
        </div>
      </div>
    `;
  }).join('');
  document.getElementById('host-lobby-list').innerHTML = html;
  document.getElementById('join-lobby-list').innerHTML = html;
  document.getElementById('lobby-player-count').textContent = net.lobbyPlayers.length;
}

window.copyRoomCode = () => { navigator.clipboard?.writeText(net.roomCode); showToast(`Copied room code ${net.roomCode}!`); };

window.leaveOnlineLobby = (resetRole = true) => {
  disconnectMQTT(resetRole);
  document.getElementById('host-create-step').classList.remove('hidden');
  document.getElementById('host-lobby-step').classList.add('hidden');
  document.getElementById('join-form-step').classList.remove('hidden');
  document.getElementById('join-waiting-step').classList.add('hidden');
};

// ==================== GAME INITIALIZATION (v3) ====================
window.startPassPlayGame = () => {
  window.leaveOnlineLobby(true);
  net.roomCode = '';
  const roster = [];
  for (let i = 0; i < setupCount; i++) {
    const sp = setupPlayers[i];
    roster.push({ peerId: 'LOCAL', name: (sp.name || '').trim() || `Player ${i + 1}`, kaijuIdx: sp.kaijuIdx, isBot: false });
  }
  initAuthoritativeGame(roster);
};

window.startOnlineGame = () => {
  if (net.lobbyPlayers.length < 2) return showToast('Need at least 2 players (recommended 3–6, or add an AI Bot).');
  initAuthoritativeGame(net.lobbyPlayers);
};

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function initAuthoritativeGame(playerInputs) {
  const players = playerInputs.map((inp, idx) => {
    const k = KAIJU_ROSTER[inp.kaijuIdx];
    return {
      id: idx, peerId: inp.peerId, isBot: Boolean(inp.isBot), name: inp.name,
      kaijuIdx: inp.kaijuIdx, emoji: k.emoji, kaijuName: k.name,
      hp: 10, maxHp: 10, baseAtk: 1, vp: 0, coins: 0,
      items: [],          // Permanent Keep items
      consumables: [],    // Holdable Consumable items (Use / Not Yet)
      evoGauge: 0,        // 0..10
      evoStage: 0,        // 0 | 1 | 2 | 3 (Apex)
      evoAbilities: [],   // Claimed Evo abilities
      inCity: false,
      citySlot: 0,        // 0 = Outer, 1 = Tokyo City, 2 = Tokyo Bay (5-6 players)
      isSetupCityOccupant: false,
      barrierUsedThisRound: false,
      freeRefreshUsed: false,
      overchargeDmg: 0,
      brutalCharged: false,
      vampUsedThisTurn: false,
      playedThisRound: false,
      eliminatedTurn: 0,
      alive: true
    };
  });

  // 3-4 players: 1 monster starts in City (Slot 1). 5-6 players: 2 monsters start in City (Slot 1 + Bay 2).
  const startOrder = shuffleArray(players.map((_, i) => i));
  const firstIdx = startOrder[0];
  players[firstIdx].inCity = true;
  players[firstIdx].citySlot = 1;
  players[firstIdx].isSetupCityOccupant = true;

  let secondCityPlayer = null;
  if (players.length >= 5) {
    const secondIdx = startOrder[1];
    players[secondIdx].inCity = true;
    players[secondIdx].citySlot = 2;
    players[secondIdx].isSetupCityOccupant = true;
    secondCityPlayer = players[secondIdx];
  }

  // Single-copy 30-card Shared Shop Deck (once bought, permanently removed!)
  const fullDeck = shuffleArray(SHOP_ITEMS.map(it => ({ ...it })));
  const initialShop = fullDeck.splice(0, 3);

  // Shared First-Come-First-Served Evo Ability Pools
  const evoPools = {
    1: EVO_POOLS[1].map(a => ({ ...a })),
    2: EVO_POOLS[2].map(a => ({ ...a })),
    3: EVO_POOLS[3].map(a => ({ ...a }))
  };

  game = {
    round: 1, activeIdx: firstIdx, phase: 1, players,
    shopDeck: fullDeck,
    shopOffers: initialShop,
    evoPools,
    dice: Array.from({ length: 6 }, () => ({ face: 'claw', locked: false })),
    hasRolledOnce: false, rollsUsed: 0, maxRolls: 3, isRollingWait: false,
    awaitingFateChoice: false,
    lastResolution: null,
    pendingCombat: null,
    pendingReaction: null,
    pendingEvoDrafts: [],
    pendingCityDecisions: [],
    pendingCityDecision: null,
    arenaCaption: secondCityPlayer
      ? `🏙️ ${players[firstIdx].emoji} ${players[firstIdx].name} & ${secondCityPlayer.emoji} ${secondCityPlayer.name} hold Dual Tokyo City!`
      : `🏙️ ${players[firstIdx].emoji} ${players[firstIdx].name} starts in Tokyo City Center!`,
    logs: [], logSeq: 0, winner: null, isDraw: false, coWinnerIds: [], winReason: '', turnCounter: 1
  };

  pushLog(`🎮 Battle for Tokyo (v3) begins! ${players.length} monsters (${players.length >= 5 ? 'Dual City: 2 Slots' : 'Single City: 1 Slot'})`, 'turn');
  pushLog(`🏙️ ${players[firstIdx].emoji} <strong>${escapeHtml(players[firstIdx].name)}</strong> enters City Slot 1 and goes first!`, 'city');
  if (secondCityPlayer) {
    pushLog(`🏙️ ${secondCityPlayer.emoji} <strong>${escapeHtml(secondCityPlayer.name)}</strong> enters Tokyo Bay (City Slot 2)!`, 'city');
  }

  enterGameScreenUI();
  beginPlayerTurn();
}

function enterGameScreenUI() {
  document.getElementById('setup-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');
  const badge = document.getElementById('hud-room-badge');
  if (net.roomCode) { badge.textContent = `Room: ${net.roomCode}`; badge.classList.remove('hidden'); }
  else badge.classList.add('hidden');
  init3DWorld();
  init3DDiceTray();
  resizeAll();
}

// ==================== CORE RULES HELPERS (v3) ====================
function getActivePlayer() { return game.players[game.activeIdx]; }
function getLivingPlayers() { return game.players.filter(p => p.alive); }
function getCityOccupants() { return game.players.filter(p => p.alive && p.inCity).sort((a, b) => a.citySlot - b.citySlot); }
function maxCitySlots() { return getLivingPlayers().length >= 5 ? 2 : 1; }
function countKeep(p, id) { return p.items.filter(it => it.id === id).length; }
function hasEvo(p, id) { return p.evoAbilities.some(a => a.id === id); }
function getEffectiveCost(p, offer) { return Math.max(1, offer.cost - (hasEvo(p, 'evo_discount') ? 1 : 0)); }
function getRefreshCost(p) { return (hasEvo(p, 'evo_discount') && !p.freeRefreshUsed) ? 0 : 1; }

function canUseConsumableNow(p, item) {
  if (!item) return false;
  if (item.trigger === 'turn') {
    if (game.phase !== 1 && !(game.phase === 2 && !game.isRollingWait)) return false;
    if ((item.id === 'medkit' || item.id === 'hyperserum') && p.hp >= p.maxHp) return false;
    if ((item.id === 'evocat' || item.id === 'evovial') && p.evoGauge >= 10) return false;
    if (item.id === 'meteor' && getCityOccupants().length === 0) return false;
    if (item.id === 'raid' && !game.players.some(o => o.alive && o.id !== p.id && o.coins > 0)) return false;
    return true;
  }
  if (item.trigger === 'dice') {
    return game.phase === 2 && game.hasRolledOnce && !game.isRollingWait;
  }
  return false;
}

function hasUsableTurnConsumable(p) {
  return p.consumables.some(c => c.trigger === 'turn' && canUseConsumableNow(p, c));
}

function canBuyOffer(p, offer) {
  if (!offer) return false;
  if (offer.kind === 'keep' && countKeep(p, offer.id) > 0) return false;
  return p.coins >= getEffectiveCost(p, offer);
}

function canRefreshShop(p) {
  return p.coins >= getRefreshCost(p);
}

function restockShopDeck(excludeIds = [], fx = null) {
  const fresh = shuffleArray(SHOP_ITEMS.filter(it => !excludeIds.includes(it.id)).map(it => ({ ...it })));
  game.shopDeck = fresh;
  pushLog(`♻️ <strong>Shared Shop deck ran dry</strong> — reshuffling sold items back into the Shop (${fresh.length} cards)!`, 'shop');
  if (fx) fx.push({ kind: 'sfx', name: 'refresh' });
}

function canDoAnythingInShop(p) {
  if (game.shopOffers.some(it => canBuyOffer(p, it))) return true;
  if (hasUsableTurnConsumable(p)) return true;
  if (canRefreshShop(p)) {
    const rCost = getRefreshCost(p);
    if (rCost === 0) return true;
    const pool = game.shopDeck.length > 0 ? game.shopDeck : SHOP_ITEMS;
    const eligible = pool.filter(it => !(it.kind === 'keep' && countKeep(p, it.id) > 0));
    if (eligible.length > 0) {
      const minDeckCost = Math.min(...eligible.map(it => getEffectiveCost(p, it)));
      if (p.coins >= rCost + minDeckCost) return true;
    }
  }
  return false;
}

function isBlockingInterrupt() {
  if (!game) return false;
  return Boolean(game.pendingReaction || (game.pendingEvoDrafts && game.pendingEvoDrafts.length > 0));
}

function canMyDeviceControlActive() {
  if (!game || game.winner || game.isRollingWait || isBlockingInterrupt()) return false;
  const p = getActivePlayer();
  if (p.isBot) return false;
  if (net.role === 'local') return true;
  return p.peerId === net.myPeerId;
}

function canMyDeviceDecideCity() {
  if (!game || !game.pendingCityDecision || isBlockingInterrupt()) return false;
  const def = game.players[game.pendingCityDecision.defenderId];
  if (def.isBot) return false;
  if (net.role === 'local') return true;
  return def.peerId === net.myPeerId;
}

function canMyDeviceReact() {
  if (!game || !game.pendingReaction) return false;
  const tgt = game.players[game.pendingReaction.targetId];
  if (tgt.isBot) return false;
  if (net.role === 'local') return true;
  return tgt.peerId === net.myPeerId;
}

function canMyDeviceDraftEvo() {
  if (!game || !game.pendingEvoDrafts || game.pendingEvoDrafts.length === 0) return false;
  const p = game.players[game.pendingEvoDrafts[0].playerId];
  if (p.isBot) return false;
  if (net.role === 'local') return true;
  return p.peerId === net.myPeerId;
}

function pushLog(html, category = '') {
  game.logs.unshift({ html, category });
  game.logSeq = (game.logSeq || 0) + 1;
  if (game.logs.length > 75) game.logs.pop();
}

function healPlayer(p, amount, fx, sourceLabel = '') {
  if (!p.alive || amount <= 0) return 0;
  const before = p.hp;
  p.hp = Math.min(p.maxHp, p.hp + amount);
  const gained = p.hp - before;
  if (gained > 0 && fx) {
    fx.push({ kind: 'heal', playerId: p.id, text: `+${gained} ❤️${sourceLabel ? ` (${sourceLabel})` : ''}` });
  }
  return gained;
}

function normalizeCitySlots() {
  const remaining = getCityOccupants();
  if (remaining.length === 1 && remaining[0].citySlot !== 1) {
    remaining[0].citySlot = 1;
    pushLog(`🏙️ ${remaining[0].emoji} <strong>${escapeHtml(remaining[0].name)}</strong> shifts into Tokyo City (Slot 1)!`, 'city');
  }
}

function enforceCityCapacity(fx) {
  if (maxCitySlots() === 1) {
    const occs = getCityOccupants();
    if (occs.length > 1) {
      const slot2 = occs.find(p => p.citySlot === 2) || occs[occs.length - 1];
      slot2.inCity = false;
      slot2.citySlot = 0;
      slot2.isSetupCityOccupant = false;
      pushLog(`🏙️ ≤4 monsters left — Tokyo Bay (Slot 2) closes! ${slot2.emoji} <strong>${escapeHtml(slot2.name)}</strong> returns to Outer Ring.`, 'city');
      if (fx) fx.push({ kind: 'popup', playerId: slot2.id, text: 'Bay Closed → Outer', style: 'block' });
    }
  }
  normalizeCitySlots();
}

function enterCity(p, fx, isSetup = false) {
  if (!p.alive || p.inCity) return false;
  const cap = maxCitySlots();
  const occs = getCityOccupants();
  if (occs.length >= cap) return false;

  const usedSlots = occs.map(o => o.citySlot);
  const slot = !usedSlots.includes(1) ? 1 : 2;
  p.inCity = true;
  p.citySlot = slot;
  p.isSetupCityOccupant = isSetup;

  if (!isSetup) {
    let vpGain = 1;
    if (hasEvo(p, 'evo_tyrant')) vpGain += 1;
    if (hasEvo(p, 'evo_sovereign')) {
      vpGain += 1;
      const h = healPlayer(p, 2, fx, 'Sovereign');
      if (h > 0) pushLog(`🌊 ${p.emoji} triggered Sovereign Aura (+${h} HP)!`, 'heal');
    }
    p.vp += vpGain;
    pushLog(`🏙️ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> entered ${slot === 2 ? 'Tokyo Bay (Slot 2)' : 'Tokyo City (Slot 1)'} for <strong>+${vpGain} VP</strong>!`, 'city');
    fx.push({ kind: 'sfx', name: 'cityBonus' }, { kind: 'popup', playerId: p.id, text: `+${vpGain} 🏆 ENTER`, style: 'vp' });
  }
  return true;
}

function addEvoGauge(p, amount, fx, sourceLabel = '') {
  if (!p.alive || amount <= 0 || p.evoGauge >= 10) return 0;
  const prev = p.evoGauge;
  p.evoGauge = Math.min(10, p.evoGauge + amount);
  const gained = p.evoGauge - prev;
  if (gained > 0) {
    pushLog(`🧬 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> gained <strong>+${gained} Evo</strong> (${p.evoGauge}/10)${sourceLabel ? ` via ${sourceLabel}` : ''}!`, 'vp');
    fx.push({ kind: 'evo_boost', playerId: p.id, text: `+${gained} 🧬 EVO` });

    EVO_THRESHOLDS.forEach(th => {
      if (prev < th.level && p.evoGauge >= th.level) {
        if ((game.evoPools[th.stage] || []).length > 0) {
          game.pendingEvoDrafts.push({ playerId: p.id, stage: th.stage });
        } else {
          p.evoStage = Math.max(p.evoStage, th.stage);
          fx.push({ kind: 'evo_transform', playerId: p.id, stage: th.stage, banner: `⚡ ${p.name.toUpperCase()} — ${th.title}!` });
        }
      }
    });
  }
  return gained;
}

function handleMonsterZeroHp(target, fx, killerPlayer = null) {
  if (!target || target.hp > 0 || !target.alive) return { revived: false, killed: false, wasInCity: false };
  const wasInCity = target.inCity;

  // Check Phoenix Rebirth (Keep item, 7 Coins): revive at 10 HP, move to Outer Ring, VP -> 0, discard!
  const phoenixIdx = target.items.findIndex(it => it.id === 'phoenix');
  if (phoenixIdx !== -1) {
    target.items.splice(phoenixIdx, 1);
    target.hp = Math.min(target.maxHp, 10);
    target.vp = 0;
    target.inCity = false;
    target.citySlot = 0;
    target.isSetupCityOccupant = false;
    pushLog(`🔥 ${target.emoji} <strong>${escapeHtml(target.name)}</strong> triggered <strong>Phoenix Rebirth</strong>! Revived at 10 HP in Outer Ring (VP reset to 0)!`, 'heal');
    fx.push({ kind: 'phoenix_rebirth', playerId: target.id });
    normalizeCitySlots();
    return { revived: true, killed: false, wasInCity };
  }

  // True KO (NO KO VP Bonus in v3!)
  target.alive = false;
  target.eliminatedTurn = game.turnCounter || 1;
  target.inCity = false;
  target.citySlot = 0;
  target.isSetupCityOccupant = false;
  // Remove any queued Evo Drafts for a monster that just died
  if (game.pendingEvoDrafts && game.pendingEvoDrafts.length) {
    game.pendingEvoDrafts = game.pendingEvoDrafts.filter(d => d.playerId !== target.id);
  }
  enforceCityCapacity(fx);
  return { revived: false, killed: true, wasInCity };
}

// ==================== TURN LIFECYCLE ====================
function beginPlayerTurn() {
  if (cityControlAutoTimer) { clearTimeout(cityControlAutoTimer); cityControlAutoTimer = null; }
  if (finalRollTimer) { clearTimeout(finalRollTimer); finalRollTimer = null; }

  const p = getActivePlayer();
  p.playedThisRound = true;
  p.barrierUsedThisRound = false;
  p.freeRefreshUsed = false;
  p.overchargeDmg = 0;
  p.vampUsedThisTurn = false;

  game.phase = 1;
  game.hasRolledOnce = false;
  game.rollsUsed = 0;
  game.isRollingWait = false;
  game.awaitingFateChoice = false;
  game.maxRolls = 3 + countKeep(p, 'boots') + (hasEvo(p, 'evo_reroll') ? 1 : 0) + (hasEvo(p, 'evo_overdrive') ? 1 : 0);
  game.lastResolution = null;
  game.pendingCombat = null;
  game.pendingReaction = null;
  game.pendingCityDecisions = [];
  game.pendingCityDecision = null;
  game.dice = Array.from({ length: 6 }, () => ({ face: 'claw', locked: false }));

  pushLog(`━━ ${p.emoji} <strong>${escapeHtml(p.name)}</strong>'s Turn (Round ${game.round}) ━━`, 'turn');

  const fx = [];
  enforceCityCapacity(fx);

  // 1. City Hold VP (+2 base, +1 King's Crown, +1 City Tyrant, +1 VP & +2 HP Sovereign Aura)
  if (p.inCity) {
    if (p.isSetupCityOccupant) {
      p.isSetupCityOccupant = false;
      game.arenaCaption = `🎯 ${p.emoji} ${p.name}'s Turn (No City Hold VP on Turn 1)`;
    } else {
      let bonus = 2;
      if (countKeep(p, 'crown') > 0) bonus += 1;
      if (hasEvo(p, 'evo_tyrant')) bonus += 1;
      if (hasEvo(p, 'evo_sovereign')) {
        bonus += 1;
        const h = healPlayer(p, 2, fx, 'Sovereign');
        if (h > 0) pushLog(`🌊 ${p.emoji} healed +${h} HP from Sovereign Aura!`, 'heal');
      }
      p.vp += bonus;
      game.arenaCaption = `👑 ${p.emoji} ${p.name} held Tokyo City! +${bonus} 🏆`;
      pushLog(`👑 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> held Tokyo City for <strong>+${bonus} VP</strong>!`, 'vp');
      fx.push({ kind: 'sfx', name: 'cityBonus' }, { kind: 'popup', playerId: p.id, text: `+${bonus} 🏆 HOLD`, style: 'vp' });
    }
  } else {
    game.arenaCaption = `🎯 ${p.emoji} ${p.name}'s Turn (Outer Ring)`;
  }

  // 2. Start-of-turn passives (Regeneration, Med Drone, Coin Hoarder, King's Ascension, Underdog Spirit)
  const turnHeal = (hasEvo(p, 'evo_regen') ? 1 : 0) + countKeep(p, 'meddrone');
  if (turnHeal > 0) {
    const h = healPlayer(p, turnHeal, fx, 'Regen');
    if (h > 0) pushLog(`❤️ ${p.emoji} regenerated +${h} HP at turn start!`, 'heal');
  }
  if (hasEvo(p, 'evo_hoarder')) {
    p.coins += 1;
    pushLog(`🪙 ${p.emoji} gained +1 Coin (Coin Hoarder)`, 'shop');
    fx.push({ kind: 'popup', playerId: p.id, text: '+1 🪙', style: 'vp' });
  }
  if (hasEvo(p, 'evo_ascension')) {
    p.vp += 2;
    pushLog(`🏆 ${p.emoji} gained +2 VP (King's Ascension)!`, 'vp');
    fx.push({ kind: 'popup', playerId: p.id, text: '+2 🏆 ASCEND', style: 'vp' });
  }
  if (countKeep(p, 'underdog') > 0) {
    const minVp = Math.min(...getLivingPlayers().map(x => x.vp));
    if (p.vp <= minVp) { // Ties for lowest STILL trigger +1 VP!
      p.vp += 1;
      pushLog(`🌱 ${p.emoji} triggered <strong>Underdog Spirit</strong> (lowest/tied VP) for <strong>+1 VP</strong>!`, 'vp');
      fx.push({ kind: 'popup', playerId: p.id, text: '+1 🏆 UNDERDOG', style: 'vp' });
    }
  }

  if (checkWinConditions(fx)) { syncAndRender(fx); return; }

  if (!canDoAnythingInShop(p)) {
    game.phase = 2;
    pushLog(`💸 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> skips Shop — ready to roll 6 Dice!`, 'shop');
    game.arenaCaption = `🎲 ${p.emoji} ${p.name} — Roll the 3D Dice!`;
  }

  syncAndRender(fx);
  scheduleBotIfNeeded();
}

function advanceTurn() {
  if (!game) return;
  if (checkWinConditions([])) { syncAndRender([]); return; }
  const total = game.players.length;
  let nextIdx = game.activeIdx;
  for (let s = 1; s <= total; s++) {
    const cand = (game.activeIdx + s) % total;
    if (game.players[cand].alive) { nextIdx = cand; break; }
  }
  if (game.players[nextIdx].playedThisRound) {
    game.round++;
    game.players.forEach(p => { p.playedThisRound = false; });
  }
  game.activeIdx = nextIdx;
  game.turnCounter = (game.turnCounter || 1) + 1;
  beginPlayerTurn();
}

// ==================== ACTION HANDLER ====================
function handlePlayerAction(senderPeerId, action, payload) {
  if (!game || game.winner) return;

  // 1. Evolution Draft Choice (highest priority)
  if (action === 'CHOOSE_EVO') {
    if (!game.pendingEvoDrafts.length) return;
    const draft = game.pendingEvoDrafts[0];
    const dp = game.players[draft.playerId];
    if (net.role === 'host' && !dp.isBot && senderPeerId !== dp.peerId) return;
    executeEvoChoice(payload.abilityId);
    return;
  }

  // 2. Reactive Defense Interrupt (Aegis Deflect / Emergency Escape / Not Yet)
  if (action === 'REACTION_DECISION') {
    if (!game.pendingReaction) return;
    const tgt = game.players[game.pendingReaction.targetId];
    if (net.role === 'host' && !tgt.isBot && senderPeerId !== tgt.peerId) return;
    executeReactionDecision(payload.choice || 'none');
    return;
  }

  // 3. Phase 4 City Control Decision
  if (action === 'CITY_DECISION') {
    if (game.phase !== 4 || !game.pendingCityDecision || isBlockingInterrupt()) return;
    const def = game.players[game.pendingCityDecision.defenderId];
    if (net.role === 'host' && !def.isBot && senderPeerId !== def.peerId) return;
    executeCityDecision(Boolean(payload.flee));
    return;
  }

  if (isBlockingInterrupt()) return;

  const p = getActivePlayer();
  if (net.role === 'host' && !p.isBot && senderPeerId !== p.peerId) return;
  if (game.isRollingWait) return;

  // 4. Shared Single-Copy Shop Actions (Phase 1)
  if (action === 'BUY_ITEM' && game.phase === 1) {
    const idx = payload.slotIdx, offer = game.shopOffers[idx];
    if (!canBuyOffer(p, offer)) return;

    const cost = getEffectiveCost(p, offer);
    p.coins -= cost;
    const fx = [{ kind: 'sfx', name: 'buy' }];

    if (offer.kind === 'keep') {
      p.items.push({ id: offer.id, name: offer.name, icon: offer.icon, desc: offer.desc, accent: offer.accent });
      if (offer.id === 'kaijuheart') {
        p.maxHp += 2;
        const h = healPlayer(p, 2, fx, 'Kaiju Heart');
        pushLog(`💎 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> bought Kaiju Heart (+2 Max HP${h ? `, +${h} HP` : ''})`, 'shop');
      } else if (offer.id === 'fortress') {
        p.maxHp += 3;
        fx.push({ kind: 'power_buff', playerId: p.id, color: '#60a5fa', text: '🦾 +3 MAX HP!' });
        pushLog(`🦾 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> bought City Fortress (+3 Max HP, -1 DMG in City)`, 'shop');
      } else if (offer.id === 'boots') {
        game.maxRolls += 1;
        pushLog(`🚀 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> bought Rocket Boots (+1 Reroll/turn)`, 'shop');
      } else {
        pushLog(`🛒 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> bought Permanent ${offer.icon} <strong>${offer.name}</strong> (${cost}🪙)`, 'shop');
      }
    } else {
      // Consumables go into player's bag (choose [Use] or [Not Yet]!)
      p.consumables.push({ ...offer });
      pushLog(`🎒 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> bought Consumable ${offer.icon} <strong>${offer.name}</strong> → stored in Bag!`, 'shop');
    }

    // Single-copy cycle: draw next card; if deck ran dry in a long match, reshuffle sold items back in!
    if (game.shopDeck.length === 0) {
      const otherIds = game.shopOffers.filter((_, i) => i !== idx).map(o => o.id);
      restockShopDeck([...otherIds, offer.id], fx);
      game.shopOffers[idx] = game.shopDeck.shift();
      // Put the just-bought item back into the shuffled restock pile for future draws
      game.shopDeck.push({ ...offer });
      game.shopDeck = shuffleArray(game.shopDeck);
    } else {
      game.shopOffers[idx] = game.shopDeck.shift();
    }

    if (!canDoAnythingInShop(p)) {
      game.phase = 2;
      game.arenaCaption = `🎲 ${p.emoji} ${p.name} — Ready to Roll 3D Dice!`;
    }
    syncAndRender(fx);
  }
  else if (action === 'REFRESH_SHOP' && game.phase === 1) {
    if (!canRefreshShop(p)) return;
    const cost = getRefreshCost(p);
    p.coins -= cost;
    if (cost === 0) p.freeRefreshUsed = true;

    const fx = [{ kind: 'sfx', name: 'refresh' }];
    const oldOffers = game.shopOffers;
    if (game.shopDeck.length < 3) {
      // Restock sold items if fewer than 3 cards remain in deck so refresh always supplies 3 fresh items
      const offerIds = oldOffers.map(o => o.id);
      const deckIds = game.shopDeck.map(o => o.id);
      const soldBack = SHOP_ITEMS.filter(it => !offerIds.includes(it.id) && !deckIds.includes(it.id)).map(it => ({ ...it }));
      if (soldBack.length > 0) {
        game.shopDeck = shuffleArray([...game.shopDeck, ...soldBack]);
        pushLog(`♻️ <strong>Shared Shop restocked</strong> — sold items reshuffled back into the deck!`, 'shop');
      }
    }

    game.shopOffers = game.shopDeck.splice(0, 3);
    game.shopDeck = shuffleArray([...game.shopDeck, ...oldOffers]);
    pushLog(`🔄 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> refreshed the Shop (${cost === 0 ? 'FREE via Black Market!' : '1🪙'})`, 'shop');

    if (!canDoAnythingInShop(p)) {
      game.phase = 2;
      pushLog(`💸 ${p.emoji} Skipping to Roll Dice after refresh!`, 'shop');
      game.arenaCaption = `🎲 ${p.emoji} ${p.name} — Roll the 3D Dice!`;
    }
    syncAndRender(fx);
  }
  else if (action === 'FINISH_SHOP' && game.phase === 1) {
    game.phase = 2;
    game.arenaCaption = `🎲 ${p.emoji} ${p.name} — Rolling 6 Dice!`;
    syncAndRender([]);
  }
  // 5. Use Holdable Turn Consumable from Bag (Phase 1 or Phase 2 before resolve)
  else if (action === 'USE_CONSUMABLE') {
    const bagIdx = payload.bagIdx;
    const item = p.consumables[bagIdx];
    if (!item || item.trigger !== 'turn' || !canUseConsumableNow(p, item)) return;
    executeTurnConsumable(p, bagIdx, payload.choice || null);
  }
  // 6. Use Fate Shifter (Phase 2 after rolling, before resolve)
  else if (action === 'USE_FATE_SHIFT' && game.phase === 2 && game.hasRolledOnce) {
    const bagIdx = p.consumables.findIndex(c => c.id === 'fateshift');
    const dieIdx = Number(payload.dieIdx);
    const newFace = payload.newFace;
    if (bagIdx === -1 || dieIdx < 0 || dieIdx >= 6 || !DICE_FACES.some(f => f.id === newFace)) return;

    p.consumables.splice(bagIdx, 1);
    const oldFace = game.dice[dieIdx].face;
    game.dice[dieIdx].face = newFace;
    game.dice[dieIdx].locked = true;
    game.awaitingFateChoice = false;

    const oldLbl = DICE_FACES.find(f => f.id === oldFace)?.icon || oldFace;
    const newLbl = DICE_FACES.find(f => f.id === newFace)?.icon || newFace;
    pushLog(`🎲✨ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> used <strong>Fate Shifter</strong>: Die #${dieIdx + 1} (${oldLbl} → ${newLbl})!`, 'shop');
    game.arenaCaption = `🎲✨ ${p.emoji} ${p.name} shifted Die #${dieIdx + 1} to ${newLbl}!`;
    syncAndRender([{ kind: 'diceRoll', indices: [dieIdx] }, { kind: 'fate_shift', playerId: p.id }]);
  }
  // 7. Phase 2 Dice Rolling (Strict 6 Dice!)
  else if (action === 'ROLL_DICE' && game.phase === 2 && !game.awaitingFateChoice) {
    if (game.rollsUsed >= game.maxRolls) return;
    if (game.hasRolledOnce && !game.dice.some(d => !d.locked)) return;

    const wasFirst = !game.hasRolledOnce;
    game.rollsUsed++;
    game.hasRolledOnce = true;

    const rolledIndices = [];
    game.dice = game.dice.map((d, i) => {
      if (wasFirst || !d.locked) {
        rolledIndices.push(i);
        return { face: DICE_FACES[Math.floor(Math.random() * 6)].id, locked: d.locked && !wasFirst };
      }
      return d;
    });

    const isFinalRoll = game.rollsUsed >= game.maxRolls;
    const hasFate = !p.isBot && p.consumables.some(c => c.id === 'fateshift');

    if (isFinalRoll && !hasFate) {
      game.isRollingWait = true;
    } else if (isFinalRoll && hasFate) {
      game.awaitingFateChoice = true;
      game.arenaCaption = `🎲 ${p.emoji} ${p.name} — Use Fate Shifter or Resolve Dice!`;
    }

    syncAndRender([{ kind: 'diceRoll', indices: rolledIndices }, { kind: 'sfx', name: 'roll' }]);

    if (isFinalRoll && !hasFate) {
      if (finalRollTimer) clearTimeout(finalRollTimer);
      finalRollTimer = setTimeout(() => {
        if (!game || game.winner || game.phase !== 2) return;
        game.isRollingWait = false;
        executeDiceResolution();
      }, 2720);
    }
  }
  else if (action === 'TOGGLE_LOCK' && game.phase === 2 && game.hasRolledOnce && !game.awaitingFateChoice && game.rollsUsed < game.maxRolls) {
    const i = payload.idx;
    if (i >= 0 && i < 6) {
      game.dice[i].locked = !game.dice[i].locked;
      syncAndRender([{ kind: 'sfx', name: 'lock' }]);
    }
  }
  else if (action === 'CONFIRM_DICE' && game.phase === 2 && game.hasRolledOnce) {
    game.awaitingFateChoice = false;
    executeDiceResolution();
  }
  else if (action === 'PROCEED_RESOLVE' && game.phase === 3) {
    const res = game.lastResolution;
    if (res && res.cityDefendersHit && res.cityDefendersHit.length > 0) {
      startPhase4CityDecisions();
    } else {
      advanceTurn();
    }
  }
}

// ==================== CONSUMABLE EXECUTION (ALL 14 TURN ITEMS) ====================
function executeTurnConsumable(p, bagIdx, choice = null) {
  const item = p.consumables[bagIdx];
  p.consumables.splice(bagIdx, 1);
  const fx = [];

  if (item.id === 'laser') {
    p.overchargeDmg += 1;
    fx.push({ kind: 'power_buff', playerId: p.id, color: '#ff4d6d', text: '🔮 +1 NEXT ATK!' });
    pushLog(`🔮 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> activated <strong>Power Stone</strong> (+1 DMG on this turn's Attack)!`, 'combat');
  }
  else if (item.id === 'bloodpact') {
    // USER RULE #1: Usable at ANY HP; if -4 HP kills you (without Phoenix Rebirth), you CANNOT win even at >=20 VP!
    p.vp += 7;
    p.hp = Math.max(0, p.hp - 4);
    fx.push({ kind: 'blood_pact', playerId: p.id });
    pushLog(`🏆🔥 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> used <strong>Reckless Glory</strong>: +7 VP, -4 HP (${p.hp}/${p.maxHp} HP)!`, 'combat');
    game.arenaCaption = `🏆🔥 ${p.emoji} ${p.name} unleashed Reckless Glory (+7🏆, -4❤️)!`;

    if (p.hp === 0) {
      const res = handleMonsterZeroHp(p, fx, null);
      if (res.killed) {
        pushLog(`☠️ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> perished from Reckless Glory! Even at ${p.vp} VP, the dead cannot win!`, 'combat');
      }
    }
  }
  else if (item.id === 'medkit') {
    const h = healPlayer(p, 3, fx, 'Medkit');
    pushLog(`🧪 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> used Emergency Medkit (+${h} HP)`, 'heal');
  }
  else if (item.id === 'hyperserum') {
    const h = healPlayer(p, 6, fx, 'Hyper Serum');
    pushLog(`💉 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> used Hyper Serum (+${h} HP)`, 'heal');
  }
  else if (item.id === 'evocat') {
    addEvoGauge(p, 2, fx, 'Evo Catalyst');
  }
  else if (item.id === 'evovial') {
    addEvoGauge(p, 3, fx, 'Evo Surge Vial');
  }
  else if (item.id === 'energydrk') {
    if (choice === 'evo' && p.evoGauge < 10) {
      addEvoGauge(p, 1, fx, 'Energy Drink');
      pushLog(`🥤 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> drank Energy Drink → chose <strong>+1 Evo Gauge</strong>!`, 'vp');
    } else {
      p.vp += 1;
      fx.push({ kind: 'power_buff', playerId: p.id, color: '#38bdf8', text: '🥤 +1 🏆 VP!' });
      pushLog(`🥤 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> drank Energy Drink → chose <strong>+1 VP</strong>!`, 'vp');
    }
  }
  else if (item.id === 'trophy') {
    p.vp += 2;
    fx.push({ kind: 'power_buff', playerId: p.id, color: '#ffd166', text: '🏆 +2 VP!' });
    pushLog(`🏆 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> claimed Golden Trophy (+2 VP)!`, 'vp');
  }
  else if (item.id === 'heromedal') {
    p.vp += 3;
    fx.push({ kind: 'power_buff', playerId: p.id, color: '#fbbf24', text: '🎖️ +3 VP!' });
    pushLog(`🎖️ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> claimed Hero Medal (+3 VP)!`, 'vp');
  }
  else if (item.id === 'nukecore') {
    const targets = game.players.filter(t => t.alive && t.id !== p.id);
    const tIds = targets.map(t => t.id);
    fx.push({ kind: 'nuke_blast', targetIds: tIds, dmg: 2 });
    pushLog(`☢️ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> detonated <strong>Nuclear Core</strong> — 2 DMG to all enemies!`, 'combat');
    targets.forEach(t => {
      t.hp = Math.max(0, t.hp - 2);
      if (t.hp === 0) handleMonsterZeroHp(t, fx, p);
    });
  }
  else if (item.id === 'meteor') {
    const targets = getCityOccupants();
    const tIds = targets.map(t => t.id);
    fx.push({ kind: 'meteor_strike', targetIds: tIds, dmg: 3 });
    pushLog(`☄️ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> called <strong>Meteor Strike</strong> — 3 DMG to City occupants!`, 'combat');
    targets.forEach(t => {
      t.hp = Math.max(0, t.hp - 3);
      if (t.hp === 0) handleMonsterZeroHp(t, fx, t.id === p.id ? null : p);
    });
  }
  else if (item.id === 'empblast') {
    const targets = game.players.filter(t => t.alive && t.id !== p.id);
    const tIds = targets.map(t => t.id);
    p.vp += 1;
    fx.push({ kind: 'emp_wave', playerId: p.id, targetIds: tIds, dmg: 1 });
    fx.push({ kind: 'popup', playerId: p.id, text: '+1 🏆 EMP', style: 'vp' });
    pushLog(`🌩️ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> fired <strong>EMP Blast</strong> (1 DMG to all enemies, +1 VP)!`, 'combat');
    targets.forEach(t => {
      t.hp = Math.max(0, t.hp - 1);
      if (t.hp === 0) handleMonsterZeroHp(t, fx, p);
    });
  }
  else if (item.id === 'overcharge') {
    p.overchargeDmg += 3;
    fx.push({ kind: 'power_buff', playerId: p.id, color: '#ff2a85', text: '💣 +3 NEXT ATK!' });
    pushLog(`💣 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> armed <strong>Overcharge Core</strong> (+3 DMG on this turn's Attack)!`, 'combat');
  }
  else if (item.id === 'raid') {
    const victims = game.players.filter(t => t.alive && t.id !== p.id && t.coins > 0);
    victims.forEach(v => { v.coins -= 1; p.coins += 1; });
    fx.push({ kind: 'coin_steal', fromIds: victims.map(v => v.id), toId: p.id });
    pushLog(`🏴‍☠️ ${p.emoji} <strong>${escapeHtml(p.name)}</strong> ran <strong>Treasure Raid</strong> — stole ${victims.length} Coin(s)!`, 'shop');
  }

  const won = checkWinConditions(fx);
  if (!won && p.alive && game.phase === 1 && !canDoAnythingInShop(p) && game.pendingEvoDrafts.length === 0) {
    game.phase = 2;
    game.arenaCaption = `🎲 ${p.emoji} ${p.name} — Roll the 3D Dice!`;
  }
  syncAndRender(fx);

  if (!won && !p.alive && net.role !== 'guest') {
    setTimeout(() => advanceTurn(), 1200);
    return;
  }
  if (!won) scheduleBotIfNeeded();
}

// ==================== PHASE 3: DICE RESOLUTION & REACTIVE COMBAT ====================
function executeDiceResolution() {
  game.phase = 3;
  game.isRollingWait = false;
  game.awaitingFateChoice = false;

  const p = getActivePlayer();
  const counts = { claw: 0, heart: 0, coin: 0, '1': 0, '2': 0, '3': 0 };
  game.dice.forEach(d => counts[d.face]++);

  // 1. Matching Number Dice VP: 1x3+=1+(n-3), 2x3+=2+(n-3), 3x3+=3+(n-3); Double Jackpot x2!
  let diceVp = 0;
  const vpBreak = [];
  if (counts['1'] >= 3) { const pts = 1 + (counts['1'] - 3); diceVp += pts; vpBreak.push(`1x${counts['1']}(+${pts})`); }
  if (counts['2'] >= 3) { const pts = 2 + (counts['2'] - 3); diceVp += pts; vpBreak.push(`2x${counts['2']}(+${pts})`); }
  if (counts['3'] >= 3) { const pts = 3 + (counts['3'] - 3); diceVp += pts; vpBreak.push(`3x${counts['3']}(+${pts})`); }
  if (diceVp > 0 && hasEvo(p, 'evo_jackpot')) {
    diceVp *= 2;
    vpBreak.push('⚡x2 JACKPOT');
  }
  p.vp += diceVp;

  // 2. Evo Gauge Charging: 3+ of 1s -> +2 (+3 with Evo Surge); 3+ of 2s -> +1; Evo Reactor (3+ of 1s or 2s) -> +1 (max once/turn)
  let evoToAdd = 0;
  if (counts['1'] >= 3) evoToAdd += hasEvo(p, 'evo_surge') ? 3 : 2;
  if (counts['2'] >= 3) evoToAdd += 1;
  if (countKeep(p, 'evoreactor') > 0 && (counts['1'] >= 3 || counts['2'] >= 3)) evoToAdd += 1;

  const fx = [];
  const evoGain = addEvoGauge(p, evoToAdd, fx, 'Dice');

  // 3. Coins (+ Coin Generator + Bio-Converter if Heart rolled in City)
  const genBonus = countKeep(p, 'coingen');
  const bioBonus = (p.inCity && countKeep(p, 'bioconv') > 0) ? counts.heart : 0;
  const coinsGained = counts.coin + genBonus + bioBonus;
  p.coins += coinsGained;

  // 4. Heart Dice Heal (ONLY Heart dice are blocked inside Tokyo City!)
  let hpHealed = 0, healBlocked = false;
  if (counts.heart > 0) {
    if (p.inCity) {
      healBlocked = true;
      if (bioBonus > 0) {
        fx.push({ kind: 'popup', playerId: p.id, text: `🏥 +${bioBonus} 🪙 BIO`, style: 'vp' });
      } else {
        fx.push({ kind: 'popup', playerId: p.id, text: '🚫 No ❤️ Dice in City', style: 'dmg' });
      }
    } else {
      hpHealed = healPlayer(p, counts.heart, fx);
    }
  }

  pushLog(`🎲 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> rolled: ${game.dice.map(d => DICE_FACES.find(f => f.id === d.face).icon).join(' ')}`);
  if (diceVp > 0) {
    pushLog(`🏆 ${p.emoji} gained +${diceVp} VP (${vpBreak.join(', ')})`, 'vp');
    fx.push({ kind: 'popup', playerId: p.id, text: `+${diceVp} 🏆`, style: 'vp' });
  }
  if (coinsGained > 0) pushLog(`🪙 ${p.emoji} gained +${coinsGained} Coins${bioBonus > 0 ? ` (incl. +${bioBonus} Bio-Converter)` : ''}`, 'shop');
  if (hpHealed > 0) pushLog(`❤️ ${p.emoji} healed +${hpHealed} HP`, 'heal');

  // 5. Conditional Attack Damage Calculation (ZERO unconditional flat +ATK!)
  let rawDmg = 0;
  let ignoreArmor = false;
  let autoEnteredCity = false;
  const plannedHits = [];

  if (counts.claw > 0) {
    rawDmg = counts.claw + p.overchargeDmg;
    if (p.brutalCharged) {
      rawDmg += 2;
      p.brutalCharged = false;
      pushLog(`💥 ${p.emoji} unleashed charged <strong>Brutal Combo (+2 DMG)</strong>!`, 'combat');
    }
    if (hasEvo(p, 'evo_overdrive')) rawDmg += 1;                          // Apex Overdrive: +1 DMG whenever attacking
    ignoreArmor = hasEvo(p, 'evo_nova') && counts.claw >= 2;              // Cataclysm Nova: >=2 Claws pierces armor

    const isAoEAll = countKeep(p, 'superstone') > 0 || hasEvo(p, 'evo_nova');
    const cityOccs = getCityOccupants();

    let targets = [];
    if (isAoEAll) {
      targets = game.players.filter(t => t.alive && t.id !== p.id);
      if (!p.inCity) pushLog(`💠 ${p.emoji} triggered AoE Strike — targeting ALL enemies!`, 'combat');
    } else if (p.inCity) {
      // City monsters attack ALL OUTER monsters (do NOT hit the co-occupant in Tokyo Bay!)
      targets = game.players.filter(t => t.alive && !t.inCity);
    } else {
      // Outer monster attacks ALL monsters currently inside City (1 in 3-4p, up to 2 in 5-6p)
      targets = cityOccs;
    }

    // Official 2nd Ed order: resolve all hits FIRST, then Enter Tokyo step runs in finalizeDiceResolution()!
    const attackerWasOuter = !p.inCity;

    targets.forEach(t => {
      const ambushBonus = (attackerWasOuter && t.inCity && hasEvo(p, 'evo_ambush')) ? 1 : 0;
      plannedHits.push({
        attackerId: p.id,
        targetId: t.id,
        rawDmg: rawDmg + ambushBonus,
        ignoreArmor,
        attackerWasOuter
      });
    });
  } else if (hasEvo(p, 'evo_combo')) {
    // Brutal Combo: if you did NOT attack this turn, charge +2 DMG for next turn (does not stack!)
    if (!p.brutalCharged) {
      p.brutalCharged = true;
      fx.push({ kind: 'power_buff', playerId: p.id, color: '#fb923c', text: '💥 +2 NEXT ATK!' });
      pushLog(`💥 ${p.emoji} did not attack — <strong>Brutal Combo</strong> charged (+2 DMG on next attack)!`, 'combat');
    }
  }

  game.pendingCombat = {
    attackerId: p.id,
    hits: plannedHits,
    index: 0,
    combatEvents: [],
    cityDefendersHit: [],
    autoEnteredCity,
    counts,
    diceVp,
    vpBreak,
    evoGain,
    coinsGained,
    hpHealed,
    healBlocked,
    rawDmg
  };

  processCombatQueue(fx);
}

function calcConditionalMitigation(target, rawDmg, ignoreArmor) {
  if (ignoreArmor) return { total: 0, usedBarrier: false };
  let total = 0;
  let usedBarrier = false;
  if (countKeep(target, 'armor') > 0 && rawDmg >= 3) total += 1;                     // Heavy Guard: >=3 DMG
  if (countKeep(target, 'fortress') > 0 && target.inCity) total += 1;                // City Fortress: in City
  if (hasEvo(target, 'evo_underguard') && target.hp <= 5) total += 1;                // Underdog Guard: HP <= 5
  if (hasEvo(target, 'evo_barrier') && rawDmg >= 3 && !target.barrierUsedThisRound) { // Heavy Barrier: >=3 DMG once/round
    total += 2;
    usedBarrier = true;
  }
  return { total, usedBarrier };
}

function processCombatQueue(fx = []) {
  const combat = game.pendingCombat;
  if (!combat) return;

  while (combat.index < combat.hits.length) {
    if (getLivingPlayers().length <= 1) break;
    const hit = combat.hits[combat.index];
    const att = game.players[hit.attackerId];
    const tgt = game.players[hit.targetId];
    if (!tgt || !tgt.alive) {
      combat.index++;
      continue;
    }

    const mit = calcConditionalMitigation(tgt, hit.rawDmg, hit.ignoreArmor);
    const previewDmg = Math.max(0, hit.rawDmg - mit.total);

    // Check Reactive Defense Consumables (Aegis Deflect / Emergency Escape in City only!)
    const hasAegis = previewDmg > 0 && tgt.consumables.some(c => c.id === 'aegis');
    const hasEscape = previewDmg > 0 && tgt.inCity && tgt.consumables.some(c => c.id === 'escape');

    if (hasAegis || hasEscape) {
      game.pendingReaction = {
        attackerId: att.id,
        targetId: tgt.id,
        previewDmg,
        hasAegis,
        hasEscape
      };
      game.arenaCaption = `🛡️⚡ ${tgt.emoji} ${tgt.name} — React to ${previewDmg} incoming DMG?`;
      syncAndRender(fx);
      scheduleBotIfNeeded();
      return; // Pause combat until defender decides!
    }

    applyCombatHit(hit, 'none', fx);
    combat.index++;
  }

  // All hits complete!
  finalizeDiceResolution(fx);
}

function executeReactionDecision(choice) {
  if (!game.pendingReaction || !game.pendingCombat) return;
  const hit = game.pendingCombat.hits[game.pendingCombat.index];
  game.pendingReaction = null;

  const fx = [];
  applyCombatHit(hit, choice, fx);
  game.pendingCombat.index++;
  processCombatQueue(fx);
}

function triggerThornsReflection(att, tgt, fx) {
  const thorns = (hasEvo(tgt, 'evo_spikes') ? 1 : 0) + countKeep(tgt, 'thornplate');
  if (thorns > 0 && att.alive) {
    att.hp = Math.max(0, att.hp - thorns);
    fx.push({ kind: 'thorns_reflect', fromId: tgt.id, toId: att.id, dmg: thorns });
    pushLog(`🌵 ${tgt.emoji} reflected <strong>${thorns} DMG</strong> back at ${att.emoji}!`, 'combat');
    if (att.hp === 0) {
      handleMonsterZeroHp(att, fx, tgt);
    }
  }
}

function applyCombatHit(hit, reactionChoice, fx) {
  const combat = game.pendingCombat;
  const att = game.players[hit.attackerId];
  const tgt = game.players[hit.targetId];

  if (reactionChoice === 'aegis') {
    const idx = tgt.consumables.findIndex(c => c.id === 'aegis');
    if (idx !== -1) tgt.consumables.splice(idx, 1);
    combat.combatEvents.push({ targetId: tgt.id, targetName: tgt.name, targetEmoji: tgt.emoji, dmg: 0, remainingHp: tgt.hp, killed: false, blocked: true });
    fx.push({ kind: 'attack', attackerId: att.id, targetId: tgt.id, dmg: 0, killed: false, shielded: true });
    fx.push({ kind: 'shield_block', playerId: tgt.id, color: '#00f0ff', text: '🛡️ AEGIS DEFLECT!' });
    pushLog(`🛡️ ${tgt.emoji} <strong>${escapeHtml(tgt.name)}</strong> used <strong>Aegis Deflect</strong> — negated ALL damage!`, 'heal');
    triggerThornsReflection(att, tgt, fx);
    return;
  }

  if (reactionChoice === 'escape' && tgt.inCity) {
    const idx = tgt.consumables.findIndex(c => c.id === 'escape');
    if (idx !== -1) tgt.consumables.splice(idx, 1);
    tgt.inCity = false;
    tgt.citySlot = 0;
    tgt.isSetupCityOccupant = false;
    combat.combatEvents.push({ targetId: tgt.id, targetName: tgt.name, targetEmoji: tgt.emoji, dmg: 0, remainingHp: tgt.hp, killed: false, escaped: true });
    fx.push({ kind: 'smoke_escape', playerId: tgt.id });
    pushLog(`💨 ${tgt.emoji} <strong>${escapeHtml(tgt.name)}</strong> used <strong>Emergency Escape</strong> — negated damage & fled Tokyo City!`, 'city');
    normalizeCitySlots();
    triggerThornsReflection(att, tgt, fx);
    // Attacker enters vacated City slot in finalizeDiceResolution() AFTER all hits & Thorns resolve!
    return;
  }

  // Normal hit with conditional mitigation
  const mit = calcConditionalMitigation(tgt, hit.rawDmg, hit.ignoreArmor);
  if (mit.usedBarrier) tgt.barrierUsedThisRound = true;
  const dmg = Math.max(0, hit.rawDmg - mit.total);
  const shielded = mit.total > 0;

  tgt.hp = Math.max(0, tgt.hp - dmg);
  const zeroRes = tgt.hp === 0 ? handleMonsterZeroHp(tgt, fx, att) : { revived: false, killed: false, wasInCity: tgt.inCity };

  combat.combatEvents.push({
    targetId: tgt.id, targetName: tgt.name, targetEmoji: tgt.emoji,
    dmg, blocked: mit.total, remainingHp: tgt.hp, killed: zeroRes.killed, revived: zeroRes.revived
  });
  fx.push({ kind: 'attack', attackerId: att.id, targetId: tgt.id, dmg, killed: zeroRes.killed, shielded });
  pushLog(`⚔️ ${att.emoji} hit ${tgt.emoji} <strong>${escapeHtml(tgt.name)}</strong> for ${dmg} DMG${shielded ? ` (🛡️-${mit.total})` : ''} ${zeroRes.killed ? '💀 KO!' : zeroRes.revived ? '🔥 REBORN!' : `(${tgt.hp} HP left)`}`, 'combat');

  // Vampiric Fangs (heal +1 HP once/turn when dealing damage, works even in City!)
  if (dmg > 0 && hasEvo(att, 'evo_vamp') && !att.vampUsedThisTurn && att.alive) {
    att.vampUsedThisTurn = true;
    const before = att.hp;
    att.hp = Math.min(att.maxHp, att.hp + 1);
    if (att.hp > before) {
      fx.push({ kind: 'vamp_drain', fromId: tgt.id, toId: att.id });
      pushLog(`🩸 ${att.emoji} drained +1 HP via Vampiric Fangs!`, 'heal');
    }
  }

  // Thorns Reflection (Spiked Carapace / Thorn Plate: triggers on EVERY attack even if blocked to 0 DMG!)
  triggerThornsReflection(att, tgt, fx);

  // Queue Phase 4 Stay/Flee decision if outer attacker damaged a surviving City defender!
  if (hit.attackerWasOuter && dmg > 0 && tgt.alive && tgt.inCity) {
    combat.cityDefendersHit.push({ attackerId: att.id, defenderId: tgt.id, damage: dmg });
  }
}

function finalizeDiceResolution(fx) {
  const combat = game.pendingCombat;
  const p = getActivePlayer();
  game.pendingCombat = null;

  // Official King of Tokyo 2nd Edition "Enter Tokyo" step:
  // After ALL dice effects, attacks, reactions, and Thorns resolve, if any City slot is empty
  // and the active player is alive in the Outer Ring, they MUST enter Tokyo (+1 VP) — even with 0 Attacks!
  if (p.alive && !p.inCity && getCityOccupants().length < maxCitySlots()) {
    combat.autoEnteredCity = enterCity(p, fx, false);
  }

  if (combat.combatEvents.length > 0) {
    game.arenaCaption = `⚔️ ${p.emoji} ${p.name} attacked ${combat.combatEvents.map(e => `${e.targetEmoji}${e.targetName}`).join(', ')}!`;
  } else if (combat.autoEnteredCity) {
    game.arenaCaption = `🏙️ ${p.emoji} ${p.name} entered an open Tokyo City slot (+1🏆)!`;
  } else if (combat.hpHealed > 0) {
    game.arenaCaption = `❤️ ${p.emoji} ${p.name} healed +${combat.hpHealed} HP`;
  } else if (combat.evoGain > 0) {
    game.arenaCaption = `🧬 ${p.emoji} ${p.name} charged +${combat.evoGain} Evo Gauge!`;
  } else {
    game.arenaCaption = `🎲 ${p.emoji} ${p.name} finished rolling`;
  }

  game.lastResolution = {
    counts: combat.counts,
    vpGained: combat.diceVp,
    vpBreak: combat.vpBreak,
    evoGain: combat.evoGain,
    coinsGained: combat.coinsGained,
    hpHealed: combat.hpHealed,
    healBlocked: combat.healBlocked,
    rawDamage: combat.rawDmg,
    combatEvents: combat.combatEvents,
    autoEnteredCity: combat.autoEnteredCity,
    cityDefendersHit: combat.cityDefendersHit.filter(d => game.players[d.defenderId]?.alive && game.players[d.defenderId]?.inCity)
  };

  const won = checkWinConditions(fx);
  syncAndRender(fx);
  if (won) return;

  if (game.pendingEvoDrafts.length > 0) {
    scheduleBotIfNeeded();
  } else {
    continueAfterEvoDraft();
  }
}

// ==================== EVOLUTION DRAFT EXECUTION ====================
function executeEvoChoice(abilityId) {
  if (!game.pendingEvoDrafts.length) return;
  const draft = game.pendingEvoDrafts[0];
  const p = game.players[draft.playerId];
  const pool = game.evoPools[draft.stage] || [];
  const idx = pool.findIndex(a => a.id === abilityId);
  if (idx === -1) return;

  // Permanently remove from shared pool (First come, first served!)
  const [ability] = pool.splice(idx, 1);
  p.evoAbilities.push(ability);
  p.evoStage = Math.max(p.evoStage, draft.stage);
  game.pendingEvoDrafts.shift();

  const th = EVO_THRESHOLDS.find(t => t.stage === draft.stage) || EVO_THRESHOLDS[0];
  const fx = [{
    kind: 'evo_transform',
    playerId: p.id,
    stage: draft.stage,
    banner: draft.stage >= 3 ? `👑 APEX AWAKENING: ${p.name.toUpperCase()}!` : `⚡ ${th.badge}: ${p.name.toUpperCase()}!`
  }];

  // Immediate bonuses on claiming Evo ability
  if (ability.id === 'evo_reroll' && p.id === getActivePlayer().id) game.maxRolls += 1;
  if (ability.id === 'evo_overdrive' && p.id === getActivePlayer().id) game.maxRolls += 1;
  if (ability.id === 'evo_titan') {
    p.maxHp += 4;
    healPlayer(p, 5, fx, 'Apex Titan');
  }

  pushLog(`⚡🧬 ${p.emoji} <strong>${escapeHtml(p.name)}</strong> reached <strong>${th.title}</strong> and claimed <strong>${ability.icon} ${ability.name}</strong>!`, 'vp');
  game.arenaCaption = `⚡🧬 ${p.emoji} ${p.name} evolved (${th.badge}) → ${ability.icon} ${ability.name}!`;

  const won = checkWinConditions(fx);
  syncAndRender(fx);
  if (!won) continueAfterEvoDraft();
}

function continueAfterEvoDraft() {
  if (!game || game.winner) return;
  if (game.pendingEvoDrafts.length > 0) {
    scheduleBotIfNeeded();
    return;
  }

  if (game.phase === 1) {
    const ap = getActivePlayer();
    if (ap && ap.alive && !canDoAnythingInShop(ap)) {
      game.phase = 2;
      game.arenaCaption = `🎲 ${ap.emoji} ${ap.name} — Roll the 3D Dice!`;
      syncAndRender([]);
    }
  } else if (game.phase === 3) {
    const res = game.lastResolution;
    const validCityHits = (res?.cityDefendersHit || []).filter(d => game.players[d.defenderId]?.alive && game.players[d.defenderId]?.inCity);
    if (res) res.cityDefendersHit = validCityHits;

    if (validCityHits.length > 0 && net.role !== 'guest') {
      if (cityControlAutoTimer) clearTimeout(cityControlAutoTimer);
      cityControlAutoTimer = setTimeout(() => {
        cityControlAutoTimer = null;
        if (!game || game.winner || game.phase !== 3) return;
        startPhase4CityDecisions();
      }, 3000);
      return;
    }

    if (!getActivePlayer().alive && net.role !== 'guest') {
      setTimeout(() => advanceTurn(), 1200);
      return;
    }
  }
  scheduleBotIfNeeded();
}

// ==================== PHASE 4: DUAL CITY CONTROL ====================
function startPhase4CityDecisions() {
  const res = game.lastResolution;
  const queue = (res?.cityDefendersHit || []).filter(d => game.players[d.defenderId]?.alive && game.players[d.defenderId]?.inCity);
  if (queue.length === 0) {
    advanceTurn();
    return;
  }
  game.phase = 4;
  game.pendingCityDecisions = queue;
  game.pendingCityDecision = queue[0];
  syncAndRender([]);
  scheduleBotIfNeeded();
}

function executeCityDecision(flee) {
  if (!game.pendingCityDecision) return;
  const { attackerId, defenderId } = game.pendingCityDecision;
  const att = game.players[attackerId], def = game.players[defenderId];
  const fx = [];

  if (flee) {
    def.inCity = false;
    def.citySlot = 0;
    def.isSetupCityOccupant = false;
    pushLog(`🏃 ${def.emoji} <strong>${escapeHtml(def.name)}</strong> fled Tokyo City!`, 'city');
    fx.push({ kind: 'shockwave', color: 0xff2a85 });
    normalizeCitySlots();
    if (att.alive && !att.inCity) {
      enterCity(att, fx, false);
      game.arenaCaption = `🏃 ${def.emoji} fled! ${att.emoji} ${att.name} takes Tokyo City (+1🏆)!`;
    } else {
      game.arenaCaption = `🏃 ${def.emoji} fled to the Outer Ring!`;
    }
  } else {
    pushLog(`🛡️ ${def.emoji} <strong>${escapeHtml(def.name)}</strong> stands firm in Tokyo City!`, 'city');
    game.arenaCaption = `🛡️ ${def.emoji} ${def.name} holds Tokyo City!`;
  }

  game.pendingCityDecisions.shift();
  const won = checkWinConditions(fx);
  if (won) {
    game.pendingCityDecision = null;
    syncAndRender(fx);
    return;
  }

  if (game.pendingCityDecisions.length > 0) {
    game.pendingCityDecision = game.pendingCityDecisions[0];
    syncAndRender(fx);
    scheduleBotIfNeeded();
  } else {
    game.pendingCityDecision = null;
    syncAndRender(fx);
    setTimeout(() => advanceTurn(), 650);
  }
}

// ==================== WIN CONDITIONS ====================
function checkWinConditions(fx) {
  if (game.winner) return true;
  const living = getLivingPlayers();
  if (living.length === 0) {
    // Mutual KO: all remaining finalists fell simultaneously -> Co-Champions (Draw / Tied #1)!
    const maxElimTurn = Math.max(...game.players.map(p => p.eliminatedTurn || 0));
    const finalists = game.players.filter(p => (p.eliminatedTurn || 0) === maxElimTurn);
    game.isDraw = true;
    game.coWinnerIds = finalists.map(p => p.id);
    game.winner = {
      id: -1,
      emoji: finalists.map(p => p.emoji).join('🤝'),
      name: finalists.map(p => p.name).join(' & ')
    };
    game.winReason = 'Mutual KO — Tied #1 Co-Champions!';
    pushLog(`🤝👑 <strong>DRAW! CO-CHAMPIONS: ${finalists.map(p => `${p.emoji} ${escapeHtml(p.name)}`).join(' & ')}!</strong> (${game.winReason})`, 'vp');
    game.arenaCaption = `🤝👑 DRAW! Co-Champions: ${finalists.map(p => `${p.emoji} ${p.name}`).join(' & ')}!`;
    fx.push({ kind: 'win', winnerId: -1 });
    return true;
  }
  if (living.length === 1) {
    game.winner = living[0];
    game.winReason = 'Last Kaiju standing in Tokyo!';
  } else {
    // Only LIVING monsters can win! (Dead from Reckless Glory cannot win even at >=20 VP)
    const vpWin = living.find(p => p.vp >= 20);
    if (vpWin) {
      game.winner = vpWin;
      game.winReason = `Reached ${vpWin.vp} VP first!`;
    }
  }
  if (game.winner) {
    pushLog(`👑🏆 <strong>${game.winner.emoji} ${escapeHtml(game.winner.name)} WINS!</strong> (${game.winReason})`, 'vp');
    game.arenaCaption = `👑🏆 ${game.winner.emoji} ${game.winner.name} is the King of Tokyo!`;
    fx.push({ kind: 'win', winnerId: game.winner.id });
    return true;
  }
  return false;
}

function playFXEvents(events) {
  events.forEach(ev => {
    if (ev.kind === 'sfx') sfx[ev.name]?.();
    else if (ev.kind === 'diceRoll') trigger3DDiceSpin(ev.indices);
    else playWorldFX(ev);
  });
}

function syncAndRender(fxEvents) {
  renderAllHUD();
  sync3DSceneToState();
  updateMusicState(game);
  updateBgmBtnUI();
  if (fxEvents && fxEvents.length) playFXEvents(fxEvents);
  if (net.role === 'host') broadcastGameState(fxEvents);
}

// ==================== AI BOT HANDLER (v3 READY!) ====================
function scheduleBotIfNeeded() {
  if (botTimer) { clearTimeout(botTimer); botTimer = null; }
  if (!game || game.winner || net.role === 'guest') return;

  // 1. Bot Evolution Draft
  if (game.pendingEvoDrafts.length > 0) {
    const draft = game.pendingEvoDrafts[0];
    const dp = game.players[draft.playerId];
    if (dp.isBot) {
      botTimer = setTimeout(() => {
        if (!game || game.winner || !game.pendingEvoDrafts.length) return;
        const pool = game.evoPools[draft.stage] || [];
        if (pool.length > 0) {
          const pick = pool[Math.floor(Math.random() * pool.length)];
          executeEvoChoice(pick.id);
        }
      }, 850);
    }
    return;
  }

  // 2. Bot Reactive Defense Interrupt
  if (game.pendingReaction) {
    const r = game.pendingReaction;
    const tgt = game.players[r.targetId];
    if (tgt.isBot) {
      botTimer = setTimeout(() => {
        if (!game || game.winner || !game.pendingReaction) return;
        let choice = 'none';
        if (r.hasEscape && tgt.hp <= r.previewDmg + 2) choice = 'escape';
        else if (r.hasAegis && (r.previewDmg >= 3 || tgt.hp <= r.previewDmg)) choice = 'aegis';
        executeReactionDecision(choice);
      }, 850);
    }
    return;
  }

  // 3. Bot Phase 4 City Decision
  if (game.phase === 4 && game.pendingCityDecision) {
    const def = game.players[game.pendingCityDecision.defenderId];
    if (def.isBot) {
      botTimer = setTimeout(() => executeCityDecision(def.hp <= 4), 1000);
    }
    return;
  }

  const p = getActivePlayer();
  if (!p.isBot || game.isRollingWait) return;

  botTimer = setTimeout(() => {
    if (!game || game.winner || game.isRollingWait || isBlockingInterrupt()) return;

    if (game.phase === 1) {
      // Bot uses a safe turn consumable if helpful
      const usableBagIdx = p.consumables.findIndex(c => {
        if (!canUseConsumableNow(p, c)) return false;
        if (c.id === 'bloodpact') return p.hp > 5 && p.vp + 7 >= 18;
        if (c.id === 'medkit' || c.id === 'hyperserum') return p.hp <= p.maxHp - 3;
        return true;
      });
      if (usableBagIdx !== -1) {
        const chosenItem = p.consumables[usableBagIdx];
        const botChoice = chosenItem.id === 'energydrk'
          ? (p.evoGauge < 10 && [2, 5, 9].includes(p.evoGauge) ? 'evo' : 'vp')
          : null;
        handlePlayerAction(p.peerId, 'USE_CONSUMABLE', { bagIdx: usableBagIdx, choice: botChoice });
        return;
      }
      const affordable = game.shopOffers.findIndex(o => canBuyOffer(p, o));
      if (affordable !== -1) handlePlayerAction(p.peerId, 'BUY_ITEM', { slotIdx: affordable });
      else handlePlayerAction(p.peerId, 'FINISH_SHOP', {});
      scheduleBotIfNeeded();
    } else if (game.phase === 2) {
      if (!game.hasRolledOnce) {
        handlePlayerAction(p.peerId, 'ROLL_DICE', {});
        if (game.rollsUsed < game.maxRolls) scheduleBotIfNeeded();
      } else if (game.rollsUsed < game.maxRolls) {
        game.dice.forEach(d => {
          if ((d.face === 'claw' || d.face === '1' || (d.face === 'heart' && !p.inCity && p.hp < 7)) && !d.locked) d.locked = true;
        });
        if (game.dice.every(d => d.locked)) handlePlayerAction(p.peerId, 'CONFIRM_DICE', {});
        else {
          handlePlayerAction(p.peerId, 'ROLL_DICE', {});
          if (game.rollsUsed < game.maxRolls) scheduleBotIfNeeded();
        }
      } else {
        handlePlayerAction(p.peerId, 'CONFIRM_DICE', {});
      }
    } else if (game.phase === 3) {
      if (game.lastResolution?.cityDefendersHit?.length > 0) return;
      handlePlayerAction(p.peerId, 'PROCEED_RESOLVE', {});
    }
  }, 900);
}

// ==================== ACTION DISPATCHER & WINDOW BINDINGS ====================
function dispatchAction(action, payload = {}) {
  if (net.role === 'guest') publishJSON(net.hostTopic, { type: 'ACTION', senderId: net.myPeerId, action, payload });
  else handlePlayerAction(net.myPeerId || 'LOCAL', action, payload);
}

window.buyShopItem = (slotIdx) => { if (canMyDeviceControlActive()) dispatchAction('BUY_ITEM', { slotIdx }); };
window.refreshShopAction = () => { if (canMyDeviceControlActive()) dispatchAction('REFRESH_SHOP'); };
window.finishShopPhase = () => { if (canMyDeviceControlActive()) dispatchAction('FINISH_SHOP'); };
window.rollDiceAction = () => { if (canMyDeviceControlActive()) dispatchAction('ROLL_DICE'); };
window.confirmDiceAction = () => { if (canMyDeviceControlActive()) dispatchAction('CONFIRM_DICE'); };
window.proceedResolveAction = () => { if (canMyDeviceControlActive()) dispatchAction('PROCEED_RESOLVE'); };

window.sendOrExecCityDecision = (flee) => {
  document.getElementById('city-modal').classList.add('hidden');
  if (canMyDeviceDecideCity()) dispatchAction('CITY_DECISION', { flee });
};

window.chooseEvoAbility = (abilityId) => {
  document.getElementById('evo-modal').classList.add('hidden');
  if (canMyDeviceDraftEvo()) dispatchAction('CHOOSE_EVO', { abilityId });
};

window.sendOrExecReaction = (choice) => {
  document.getElementById('reaction-modal').classList.add('hidden');
  if (canMyDeviceReact()) dispatchAction('REACTION_DECISION', { choice });
};

window.openUseItemModal = (bagIdx) => {
  if (!canMyDeviceControlActive()) return;
  const p = getActivePlayer();
  const item = p.consumables[bagIdx];
  if (!item) return;
  if (item.trigger === 'dice') { window.openFateModal(); return; }
  if (!canUseConsumableNow(p, item)) return;

  pendingUseBagIdx = bagIdx;
  document.getElementById('use-item-preview').innerHTML = `
    <span class="shop-icon-art">${getShopItemArt(item)}</span>
    <div>
      <div style="font-weight:800; font-size:1.1rem; color:var(--neon-gold);">${escapeHtml(item.name)}</div>
      <span class="shop-kind-badge consumable">Consumable — Use &amp; Discard</span>
    </div>
  `;
  const extraWarn = (item.id === 'bloodpact' && p.hp <= 4)
    ? `<div style="margin-top:8px; color:#ff6b81; font-weight:700;">⚠️ WARNING: Your HP is ${p.hp}. Using Reckless Glory will drop you to 0 HP! ${countKeep(p, 'phoenix') > 0 ? '(Phoenix Rebirth will revive you at 10 HP with 0 VP!)' : '(If you die, you CANNOT win even at 20+ VP!)'}</div>`
    : '';
  document.getElementById('use-item-desc').innerHTML = `${escapeHtml(item.desc)}${extraWarn}`;
  const actionsEl = document.getElementById('use-item-actions');
  if (item.id === 'energydrk') {
    const evoMax = p.evoGauge >= 10;
    actionsEl.innerHTML = `
      <button class="btn btn-gold" onclick="confirmUseConsumable('vp')">🏆 +1 VP</button>
      <button class="btn btn-purple" ${evoMax ? 'disabled' : ''} onclick="confirmUseConsumable('evo')">🧬 +1 Evo${evoMax ? ' (Max)' : ''}</button>
      <button class="btn btn-ghost" onclick="closeUseItemModal()">⏳ Not Yet</button>
    `;
  } else {
    actionsEl.innerHTML = `
      <button class="btn btn-ghost" onclick="closeUseItemModal()">⏳ Not Yet</button>
      <button class="btn btn-gold" onclick="confirmUseConsumable()">✨ Use Now (Discard)</button>
    `;
  }
  document.getElementById('use-item-modal').classList.remove('hidden');
};

window.closeUseItemModal = () => {
  pendingUseBagIdx = null;
  document.getElementById('use-item-modal').classList.add('hidden');
};

window.confirmUseConsumable = (choice = null) => {
  const idx = pendingUseBagIdx;
  window.closeUseItemModal();
  if (idx !== null && canMyDeviceControlActive()) {
    dispatchAction('USE_CONSUMABLE', { bagIdx: idx, choice });
  }
};

window.openFateModal = () => {
  if (!canMyDeviceControlActive() || game.phase !== 2 || !game.hasRolledOnce) return;
  fateSelDie = 0;
  fateSelFace = 'claw';
  renderFateModalUI();
  document.getElementById('fate-modal').classList.remove('hidden');
};

window.closeFateModal = () => {
  document.getElementById('fate-modal').classList.add('hidden');
};

window.selectFateDie = (idx) => { fateSelDie = idx; renderFateModalUI(); };
window.selectFateFace = (faceId) => { fateSelFace = faceId; renderFateModalUI(); };

function renderFateModalUI() {
  document.getElementById('fate-dice-row').innerHTML = game.dice.map((d, idx) => {
    const f = DICE_FACES.find(x => x.id === d.face);
    return `<button type="button" class="fate-btn ${fateSelDie === idx ? 'selected' : ''}" onclick="selectFateDie(${idx})">
      <span style="font-size:1.3rem;">${f.icon}</span><span>Die ${idx + 1}</span>
    </button>`;
  }).join('');

  document.getElementById('fate-faces-row').innerHTML = DICE_FACES.map(f => `
    <button type="button" class="fate-btn ${fateSelFace === f.id ? 'selected' : ''}" onclick="selectFateFace('${f.id}')">
      <span style="font-size:1.3rem;">${f.icon}</span><span>${f.label}</span>
    </button>
  `).join('');
}

window.confirmFateShift = () => {
  window.closeFateModal();
  if (canMyDeviceControlActive()) {
    dispatchAction('USE_FATE_SHIFT', { dieIdx: fateSelDie, newFace: fateSelFace });
  }
};

// ==================== HUD & MODALS RENDERING ====================
function renderConsumableBagBar(p, myTurn) {
  if (!p.consumables.length) return '';
  return `
    <div class="consumable-bar">
      <span class="consumable-bar-lbl">🎒 Bag (${p.consumables.length}):</span>
      ${p.consumables.map((c, idx) => {
        if (c.trigger === 'reaction') {
          const hint = c.id === 'escape' ? 'Ready When Hit in City' : 'Ready When Hit';
          return `<button type="button" class="bag-chip" disabled title="${escapeHtml(c.desc)}">${c.icon} ${escapeHtml(c.name)} <span style="opacity:0.75;font-size:0.66rem;">(${hint})</span></button>`;
        }
        const usable = myTurn && canUseConsumableNow(p, c);
        const onClick = c.trigger === 'dice' ? 'openFateModal()' : `openUseItemModal(${idx})`;
        return `<button type="button" class="bag-chip" ${usable ? '' : 'disabled'} title="${escapeHtml(c.desc)}" onclick="${onClick}">
          ${c.icon} ${escapeHtml(c.name)} <span style="color:var(--neon-gold);font-size:0.68rem;">[Use]</span>
        </button>`;
      }).join('')}
    </div>
  `;
}

function renderAllHUD() {
  if (!game) return;
  document.getElementById('hud-round').textContent = `Round ${game.round}`;
  document.getElementById('arena-caption').textContent = game.arenaCaption;

  // Update Mobile Pill Indicators (living player count & unread Event Log dot)
  const rCount = document.getElementById('mobile-roster-count');
  if (rCount) rCount.textContent = getLivingPlayers().length;
  const logEl = document.getElementById('hud-log');
  const logDot = document.getElementById('mobile-log-dot');
  const curLogSeq = game.logSeq || game.logs.length;
  if (logEl && logEl.classList.contains('mobile-open')) {
    lastSeenLogSeq = curLogSeq;
    logDot?.classList.add('hidden');
  } else if (logDot) {
    logDot.classList.toggle('hidden', curLogSeq <= lastSeenLogSeq);
  }

  document.querySelectorAll('#phase-stepper .phase-step').forEach(el => {
    const ph = Number(el.dataset.phase);
    el.classList.toggle('active', ph === game.phase);
    el.classList.toggle('done', ph < game.phase);
  });

  const actId = getActivePlayer().id;
  document.getElementById('hud-roster').innerHTML = game.players.map(p => {
    const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
    const vpPct = Math.max(0, Math.min(100, (p.vp / 20) * 100));
    const evoPct = Math.max(0, Math.min(100, (p.evoGauge / 10) * 100));
    const badge = !p.alive ? '<span class="mini-badge dead">💀</span>'
      : p.inCity ? `<span class="mini-badge city">${p.citySlot === 2 ? '🏙️ Bay 2' : '🏙️ City'}</span>`
      : '<span class="mini-badge outer">Outer</span>';
    const stageTag = p.evoStage >= 3 ? '👑APEX' : p.evoStage === 2 ? '★★' : p.evoStage === 1 ? '★' : '';

    return `
      <div class="mini-pc ${p.id === actId && p.alive ? 'active' : ''} ${p.inCity && p.alive ? 'in-city' : ''} ${!p.alive ? 'dead' : ''}">
        <div class="mini-pc-head"><span class="mini-pc-name">${p.emoji} ${escapeHtml(p.name)}</span>${badge}</div>
        <div class="mini-bars">
          <div>
            <div style="display:flex;justify-content:space-between;font-size:0.62rem;"><span>❤️</span><span>${p.hp}/${p.maxHp}</span></div>
            <div class="bar-track"><div class="bar-fill fill-hp" style="width:${hpPct}%"></div></div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:0.62rem;"><span>🏆</span><span>${p.vp}/20</span></div>
            <div class="bar-track"><div class="bar-fill fill-vp" style="width:${vpPct}%"></div></div>
          </div>
        </div>
        <div class="mini-evo-row">
          <div style="display:flex;justify-content:space-between;font-size:0.6rem;color:#e879f9;">
            <span>🧬 Evo ${stageTag}</span><span>${p.evoGauge}/10</span>
          </div>
          <div class="bar-track"><div class="bar-fill fill-evo" style="width:${evoPct}%"></div></div>
        </div>
        <div class="mini-stats">
          <span>🪙${p.coins}</span>
          <span>🎒${p.consumables.length}</span>
          ${p.brutalCharged ? `<span style="color:#fb923c;font-weight:700;">💥+2</span>` : ''}
          ${p.evoAbilities.length ? `<span>⚡${p.evoAbilities.map(a => a.icon).join('')}</span>` : ''}
        </div>
        ${p.items.length ? `<div class="mini-items">${p.items.map(it => `<span class="mini-item-tag" title="${escapeHtml(it.name)}: ${escapeHtml(it.desc)}"><span class="mini-item-svg">${getShopItemArt(it)}</span></span>`).join('')}</div>` : ''}
      </div>
    `;
  }).join('');

  document.getElementById('log-feed').innerHTML = game.logs.map(l => `<div class="log-item ${l.category}">${l.html}</div>`).join('');
  renderBottomDock();
  renderInterruptModals();
}

function renderInterruptModals() {
  // 1. Evolution Draft Modal
  const evoModal = document.getElementById('evo-modal');
  if (game.pendingEvoDrafts && game.pendingEvoDrafts.length > 0 && canMyDeviceDraftEvo()) {
    const draft = game.pendingEvoDrafts[0];
    const dp = game.players[draft.playerId];
    const th = EVO_THRESHOLDS.find(t => t.stage === draft.stage) || EVO_THRESHOLDS[0];
    const pool = game.evoPools[draft.stage] || [];
    document.getElementById('evo-modal-badge').textContent = `⚡ ${th.title} (Lv.${th.level})`;
    document.getElementById('evo-modal-title').textContent = `${dp.emoji} ${dp.name.toUpperCase()} — CHOOSE 1 EVOLUTION!`;
    document.getElementById('evo-modal-desc').textContent = `First come, first served! Once claimed, this ability is removed for all other players. (${pool.length} remaining)`;
    document.getElementById('evo-choices-grid').innerHTML = pool.map(a => `
      <button type="button" class="evo-choice-card" style="--evo-acc:${a.accent};" onclick="chooseEvoAbility('${a.id}')">
        <div>
          <div class="evo-choice-head"><span style="font-size:1.35rem;">${a.icon}</span><span>${escapeHtml(a.name)}</span></div>
          <div class="evo-choice-desc" style="margin-top:5px;">${escapeHtml(a.desc)}</div>
        </div>
        <span class="btn btn-gold" style="padding:5px 8px; font-size:0.78rem; width:100%;">Claim Ability ⚡</span>
      </button>
    `).join('');
    evoModal.classList.remove('hidden');
  } else {
    evoModal.classList.add('hidden');
  }

  // 2. Reactive Defense Interrupt Modal
  const reactModal = document.getElementById('reaction-modal');
  if (game.pendingReaction && canMyDeviceReact()) {
    const r = game.pendingReaction;
    const att = game.players[r.attackerId], tgt = game.players[r.targetId];
    document.getElementById('reaction-modal-desc').innerHTML = `
      Decision for ${tgt.emoji} <strong>${escapeHtml(tgt.name)}</strong>!<br>
      ${att.emoji} <strong>${escapeHtml(att.name)}</strong> is about to deal <strong>${r.previewDmg} DMG</strong> to you (${tgt.hp}/${tgt.maxHp} HP).
    `;
    const btns = [];
    if (r.hasAegis) {
      btns.push(`<button class="btn btn-primary" onclick="sendOrExecReaction('aegis')">🛡️ Use Aegis Deflect (Negate ${r.previewDmg} DMG)</button>`);
    }
    if (r.hasEscape) {
      btns.push(`<button class="btn btn-gold" onclick="sendOrExecReaction('escape')">💨 Use Emergency Escape (Negate ${r.previewDmg} DMG &amp; Flee City)</button>`);
    }
    btns.push(`<button class="btn btn-ghost" onclick="sendOrExecReaction('none')">⏳ Not Yet — Take ${r.previewDmg} DMG</button>`);
    document.getElementById('reaction-modal-actions').innerHTML = btns.join('');
    reactModal.classList.remove('hidden');
  } else {
    reactModal.classList.add('hidden');
  }

  // 3. Phase 4 City Control Modal
  const cityModal = document.getElementById('city-modal');
  if (game.phase === 4 && game.pendingCityDecision && canMyDeviceDecideCity()) {
    const def = game.players[game.pendingCityDecision.defenderId], att = game.players[game.pendingCityDecision.attackerId];
    document.getElementById('city-modal-desc').innerHTML = `
      Decision for ${def.emoji} <strong>${escapeHtml(def.name)}</strong> (${def.citySlot === 2 ? 'Tokyo Bay' : 'Tokyo City'})!<br>
      ${att.emoji} <strong>${escapeHtml(att.name)}</strong> dealt <strong>${game.pendingCityDecision.damage} DMG</strong> (${def.hp}/${def.maxHp} HP left)
    `;
    cityModal.classList.remove('hidden');
  } else {
    cityModal.classList.add('hidden');
  }
}

function renderBottomDock() {
  const dock = document.getElementById('bottom-dock'), p = getActivePlayer(), myTurn = canMyDeviceControlActive();

  const phaseKey = `${game.round}-${game.activeIdx}-${game.phase}`;
  if (phaseKey !== lastDockPhaseKey) {
    lastDockPhaseKey = phaseKey;
    mobileDockCollapsed = false;
  }
  const canCollapseDock = !game.winner && (game.phase === 1 || game.phase === 3);
  const isCollapsed = canCollapseDock && mobileDockCollapsed;
  dock.classList.toggle('mobile-dock-collapsed', isCollapsed);

  if (game.winner) {
    dock.innerHTML = game.isDraw
      ? `<div style="text-align:center; font-weight:700; color:var(--neon-gold);">🤝👑 DRAW! Co-Champions: ${escapeHtml(game.winner.name)} (${game.winReason})</div>`
      : `<div style="text-align:center; font-weight:700; color:var(--neon-gold);">👑 ${game.winner.emoji} ${escapeHtml(game.winner.name)} WINS! (${game.winReason})</div>`;
    return;
  }

  const waitNote = !myTurn
    ? `<span class="pill" style="border-color:var(--neon-gold); color:var(--neon-gold);">⏳ ${game.pendingReaction ? 'Defender Reacting...' : game.pendingEvoDrafts.length ? 'Choosing Evolution...' : game.isRollingWait ? 'Resolving...' : `Waiting for ${escapeHtml(p.name)}...`}</span>`
    : `<span class="pill">▶ Your Turn!</span>`;
  const collapseBtn = canCollapseDock
    ? `<button class="btn btn-ghost mobile-dock-collapse-btn" onclick="toggleMobileDockCollapse()" title="Minimize / Expand Panel">${isCollapsed ? '▴' : '▾'}</button>`
    : '';

  if (game.phase === 1) {
    const rCost = getRefreshCost(p);
    const canRef = myTurn && canRefreshShop(p);
    dock.innerHTML = `
      <div class="dock-header">
        <div class="dock-turn-who">${p.emoji} ${escapeHtml(p.name)} — 🛒 Shared Shop <span style="color:var(--neon-gold);">(🪙 ${p.coins})</span> <span style="font-size:0.74rem;color:var(--text-muted);">Deck: ${game.shopDeck.length} left</span></div>
        <div style="display:flex; align-items:center; gap:5px;">${waitNote}${collapseBtn}</div>
      </div>
      ${renderConsumableBagBar(p, myTurn)}
      <div class="shop-grid">
        ${game.shopOffers.length === 0
          ? `<div style="grid-column:1/-1; text-align:center; padding:14px; color:var(--text-muted);">All 30 unique items have been purchased this match!</div>`
          : game.shopOffers.map((it, idx) => {
            const effCost = getEffectiveCost(p, it);
            const dupKeep = it.kind === 'keep' && countKeep(p, it.id) > 0;
            const poor = p.coins < effCost;
            const disabled = !myTurn || dupKeep || poor;
            const kindLabel = it.kind === 'keep' ? 'Permanent' : 'Consumable';
            const lbl = dupKeep ? 'Owned' : (poor ? `Need ${effCost} 🪙` : `Buy (${effCost} 🪙)`);
            return `
              <div class="shop-card" style="--item-accent:${it.accent || '#ffd166'};" title="${escapeHtml(it.desc)}">
                <div>
                  <div class="shop-card-top">
                    <span class="shop-icon-art">${getShopItemArt(it)}</span>
                    <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
                      <span class="shop-price">🪙 ${effCost}${effCost < it.cost ? ` <s style="opacity:0.6;">${it.cost}</s>` : ''}</span>
                      <span class="shop-kind-badge ${it.kind}">${kindLabel}</span>
                    </div>
                  </div>
                  <div class="shop-name">${escapeHtml(it.name)}</div>
                  <div class="shop-desc">${escapeHtml(it.desc)}</div>
                </div>
                <button class="btn ${disabled ? 'btn-ghost' : 'btn-gold'}" ${disabled ? 'disabled' : ''} onclick="buyShopItem(${idx})">${lbl}</button>
              </div>
            `;
          }).join('')}
      </div>
      <div class="dock-controls">
        <button class="btn btn-purple" ${!canRef ? 'disabled' : ''} onclick="refreshShopAction()">🔄 Refresh (${rCost === 0 ? 'FREE!' : `${rCost} 🪙`})</button>
        <button class="btn btn-primary" ${!myTurn ? 'disabled' : ''} onclick="finishShopPhase()">Roll 6 Dice 🎲 ➡️</button>
      </div>
    `;
  } else if (game.phase === 2) {
    const left = game.maxRolls - game.rollsUsed;
    const canReroll = myTurn && game.hasRolledOnce && !game.awaitingFateChoice && left > 0 && game.dice.some(d => !d.locked);
    const hasFate = game.hasRolledOnce && p.consumables.some(c => c.id === 'fateshift');
    dock.innerHTML = `
      <div class="dock-header">
        <div class="dock-turn-who">${p.emoji} ${escapeHtml(p.name)} — 🎲 6 Dice (${game.rollsUsed}/${game.maxRolls})${p.overchargeDmg > 0 ? ` <span class="pill pill-gold">💣 +${p.overchargeDmg} ATK</span>` : ''}${p.brutalCharged ? ` <span class="pill pill-gold">💥 +2 BRUTAL</span>` : ''}</div>
        ${waitNote}
      </div>
      ${renderConsumableBagBar(p, myTurn)}
      <div class="dice-3d-wrap">
        <canvas id="dice-3d-canvas"></canvas>
        <div class="dice-labels-overlay">
          ${game.dice.map(d => {
            const f = DICE_FACES.find(x => x.id === d.face);
            return `<div class="die-mini-tag ${d.locked ? 'locked' : ''}">${!game.hasRolledOnce ? '❓' : (d.locked ? '🔒 ' : '') + f.label}</div>`;
          }).join('')}
        </div>
      </div>
      <div class="dock-controls">
        <span class="dock-phase-sub">
          ${game.isRollingWait
            ? '⏳ Final roll complete — resolving soon...'
            : game.awaitingFateChoice
              ? '✨ Final roll done! Use Fate Shifter or Confirm to resolve!'
              : !game.hasRolledOnce
                ? 'Press Roll 6 Dice! (1️⃣x3+ = +2🧬, 2️⃣x3+ = +1🧬)'
                : 'Tap any 3D die to Lock (🔒) before rerolling'}
        </span>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${hasFate ? `<button class="btn btn-gold" ${!myTurn ? 'disabled' : ''} onclick="openFateModal()">🎲 Fate Shifter</button>` : ''}
          ${!game.hasRolledOnce
            ? `<button class="btn btn-primary" ${!myTurn ? 'disabled' : ''} onclick="rollDiceAction()">🎲 Roll 6 Dice!</button>`
            : game.isRollingWait
              ? `<button class="btn btn-success" disabled>⏳ Resolving...</button>`
              : game.awaitingFateChoice
                ? `<button class="btn btn-success" ${!myTurn ? 'disabled' : ''} onclick="confirmDiceAction()">✅ Skip &amp; Resolve</button>`
                : `<button class="btn btn-primary" ${!canReroll ? 'disabled' : ''} onclick="rollDiceAction()">🔄 Reroll (${left})</button>
                   <button class="btn btn-success" ${!myTurn ? 'disabled' : ''} onclick="confirmDiceAction()">✅ Confirm</button>`}
        </div>
      </div>
    `;
    attachDiceCanvasToDOM();
  } else if (game.phase === 3 || game.phase === 4) {
    const res = game.lastResolution;
    if (!res) {
      dock.innerHTML = `<div class="dock-header"><div class="dock-turn-who">${p.emoji} ${escapeHtml(p.name)} — ⚔️ Combat Resolving...</div>${waitNote}</div>`;
      return;
    }
    const cityWait = res.cityDefendersHit && res.cityDefendersHit.length > 0;
    dock.innerHTML = `
      <div class="dock-header">
        <div class="dock-turn-who">${p.emoji} ${escapeHtml(p.name)} — ⚡ Results</div>
        <div style="display:flex; align-items:center; gap:5px;">${waitNote}${collapseBtn}</div>
      </div>
      <div class="resolve-grid">
        <div class="resolve-box"><div class="lbl">🏆 VP / 🧬 Evo</div><div class="val" style="color:var(--neon-gold);">+${res.vpGained} <span style="font-size:0.85rem;color:#e879f9;">+${res.evoGain}🧬</span></div></div>
        <div class="resolve-box"><div class="lbl">🪙 Coins</div><div class="val" style="color:#fbbf24;">+${res.coinsGained}</div></div>
        <div class="resolve-box"><div class="lbl">❤️ Heart Dice</div><div class="val" style="color:${res.healBlocked ? 'var(--neon-red)' : 'var(--neon-green)'};">${res.healBlocked ? 'Blocked' : `+${res.hpHealed}`}</div></div>
        <div class="resolve-box"><div class="lbl">⚔️ Attack</div><div class="val" style="color:var(--neon-pink);">${res.rawDamage}</div></div>
      </div>
      <div class="dock-controls">
        <span class="dock-phase-sub">${game.phase === 4 ? '⏳ Waiting for City Defender(s) to Stay or Flee...' : (res.combatEvents.length ? res.combatEvents.map(e => `${e.targetEmoji}${e.escaped ? '💨' : e.blocked ? '🛡️0' : `-${e.dmg}`}${e.killed ? '💀' : e.revived ? '🔥' : ''}`).join(' ') : 'Roll resolved')}</span>
        ${game.phase === 3
          ? (cityWait
              ? `<span class="pill pill-gold">⏳ Entering City Control in 3s...</span>`
              : `<button class="btn btn-primary" ${!myTurn ? 'disabled' : ''} onclick="proceedResolveAction()">Next Turn ➡️</button>`)
          : ''}
      </div>
    `;
  }
}

function showVictoryModal() {
  if (!game || !game.winner) return;
  const w = game.winner;
  const isDraw = Boolean(game.isDraw);
  const coIds = game.coWinnerIds || [];
  const iconEl = document.getElementById('victory-icon');
  const titleEl = document.getElementById('victory-title');
  if (iconEl) iconEl.textContent = isDraw ? '🤝👑' : '👑🏆';
  if (titleEl) titleEl.textContent = isDraw ? 'DRAW! CO-CHAMPIONS!' : 'VICTORY! KING OF TOKYO!';

  document.getElementById('victory-winner-box').innerHTML = `
    <div style="font-size:2.6rem;">${w.emoji}</div>
    <div style="font-size:1.3rem; font-weight:800;">${escapeHtml(w.name)}</div>
    <div style="color:var(--neon-cyan); font-size:0.9rem;">${game.winReason}</div>
  `;
  const sorted = [...game.players].sort((a, b) => {
    const aWin = isDraw ? coIds.includes(a.id) : a.id === w.id;
    const bWin = isDraw ? coIds.includes(b.id) : b.id === w.id;
    if (aWin !== bWin) return aWin ? -1 : 1;
    if ((b.eliminatedTurn || 0) !== (a.eliminatedTurn || 0)) return (b.eliminatedTurn || 0) - (a.eliminatedTurn || 0);
    return b.vp - a.vp;
  });
  document.getElementById('victory-scoreboard').innerHTML = sorted.map((p, idx) => {
    const isChamp = isDraw ? coIds.includes(p.id) : p.id === w.id;
    const rankLbl = isDraw && isChamp ? '#1 (Tie)' : `#${idx + 1}`;
    return `
      <div style="display:flex; justify-content:space-between; padding:5px 2px; border-bottom:1px solid rgba(255,255,255,0.08); font-size:0.86rem;">
        <span>${rankLbl} ${p.emoji} ${escapeHtml(p.name)} ${isChamp ? '👑' : (!p.alive ? '💀' : '')}</span>
        <span>🏆${p.vp} | ❤️${p.hp} | 🧬${p.evoGauge}/10 | 🪙${p.coins}</span>
      </div>
    `;
  }).join('');
  document.getElementById('victory-modal').classList.remove('hidden');
}

// ==================== GLOBAL HELPERS ====================
function resizeAll() {
  resizeWorld3D();
  resizeDiceRenderer();
}
window.addEventListener('resize', resizeAll);
window.addEventListener('orientationchange', () => setTimeout(resizeAll, 250));

window.toggleCameraMode = () => {
  const next = getCameraMode() === 'overview' ? 'player' : 'overview';
  setCameraMode(next);
  document.getElementById('cam-toggle-btn').textContent = next === 'overview' ? '🌆 Overview' : '🔍 Focus Active';
};
window.closeMobileDrawers = () => {
  ['hud-roster-panel', 'hud-log', 'hud-tools-menu'].forEach(id => {
    document.getElementById(id)?.classList.remove('mobile-open');
  });
  ['mobile-roster-btn', 'mobile-log-btn', 'mobile-tools-btn'].forEach(id => {
    document.getElementById(id)?.classList.remove('active');
  });
};

window.toggleMobileRoster = () => {
  const panel = document.getElementById('hud-roster-panel');
  const willOpen = !panel?.classList.contains('mobile-open');
  window.closeMobileDrawers();
  if (willOpen && panel) {
    panel.classList.add('mobile-open');
    document.getElementById('mobile-roster-btn')?.classList.add('active');
  }
};

window.toggleMobileLog = () => {
  const panel = document.getElementById('hud-log');
  const willOpen = !panel?.classList.contains('mobile-open');
  window.closeMobileDrawers();
  if (willOpen && panel) {
    panel.classList.add('mobile-open');
    document.getElementById('mobile-log-btn')?.classList.add('active');
    if (game) lastSeenLogSeq = game.logSeq || game.logs.length;
    document.getElementById('mobile-log-dot')?.classList.add('hidden');
  }
};

window.toggleMobileTools = () => {
  const menu = document.getElementById('hud-tools-menu');
  const willOpen = !menu?.classList.contains('mobile-open');
  window.closeMobileDrawers();
  if (willOpen && menu) {
    menu.classList.add('mobile-open');
    document.getElementById('mobile-tools-btn')?.classList.add('active');
  }
};

window.toggleMobileDockCollapse = () => {
  if (!game || (game.phase !== 1 && game.phase !== 3)) return;
  mobileDockCollapsed = !mobileDockCollapsed;
  renderBottomDock();
};

document.getElementById('stage-25d')?.addEventListener('pointerdown', () => {
  window.closeMobileDrawers();
});

function updateBgmBtnUI() {
  const btn = document.getElementById('bgm-btn');
  if (!btn) return;
  if (!isBgmEnabled()) {
    btn.textContent = '🔇🎵';
    btn.style.borderColor = '';
  } else if (getBgmMode() === 'lowhp') {
    btn.textContent = '🎵🔥';
    btn.style.borderColor = '#ff4757';
  } else {
    btn.textContent = '🎵';
    btn.style.borderColor = '';
  }
}

window.toggleBgm = () => {
  const muted = toggleBgmMute();
  updateBgmBtnUI();
  showToast(muted ? 'Background music muted' : 'Background music enabled');
};
window.toggleMute = () => {
  const muted = toggleSfxMute();
  document.getElementById('mute-btn').textContent = muted ? '🔇' : '🔊';
  showToast(muted ? 'Sound effects muted' : 'Sound effects enabled');
};
window.openRulesModal = () => document.getElementById('rules-modal').classList.remove('hidden');
window.closeRulesModal = () => document.getElementById('rules-modal').classList.add('hidden');
window.confirmReset = () => { if (confirm('Return to setup and start a new game?')) window.resetToSetup(); };

window.resetToSetup = () => {
  if (botTimer) { clearTimeout(botTimer); botTimer = null; }
  if (finalRollTimer) { clearTimeout(finalRollTimer); finalRollTimer = null; }
  if (cityControlAutoTimer) { clearTimeout(cityControlAutoTimer); cityControlAutoTimer = null; }
  window.closeMobileDrawers();
  mobileDockCollapsed = false;
  lastSeenLogSeq = 0;
  lastDockPhaseKey = '';
  window.leaveOnlineLobby(true);
  ['victory-modal', 'city-modal', 'evo-modal', 'reaction-modal', 'fate-modal', 'use-item-modal', 'game-screen'].forEach(id => {
    document.getElementById(id)?.classList.add('hidden');
  });
  document.getElementById('setup-screen').classList.remove('hidden');
  game = null;
  updateMusicState(null);
};

function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ==================== VFX & EVO PREVIEW SANDBOX (?preview=fx) ====================
if (new URLSearchParams(window.location.search).get('preview') === 'fx') {
  const roster = KAIJU_ROSTER.map((k, idx) => ({ peerId: 'LOCAL', name: k.name, kaijuIdx: idx, isBot: false }));
  initAuthoritativeGame(roster);
  // Showcase Dual City (Kaiju in City 1 + Dragon in Bay 2)
  game.players.forEach((p, idx) => {
    p.inCity = idx === 0 || idx === 1;
    p.citySlot = idx === 0 ? 1 : idx === 1 ? 2 : 0;
    p.isSetupCityOccupant = p.inCity;
    p.coins = 15;
  });
  game.activeIdx = 0;
  renderAllHUD();
  sync3DSceneToState();

  const renderPreviewDock = () => {
    const dock = document.getElementById('bottom-dock');
    if (!dock) return;
    dock.innerHTML = `
      <div class="dock-header">
        <div class="dock-turn-who">⚡ v3 Evo, Apex Forms &amp; Item FX Showcase (Dual City Active)</div>
        <button class="btn btn-gold" style="padding:5px 12px; font-size:0.8rem;" onclick="window.location.href='./'">🎮 Back to Game</button>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:center;">
        <button class="btn btn-gold" onclick="window._previewApexAll()">👑 All 6 Apex Lv.10</button>
        <button class="btn btn-primary" onclick="window._previewEvo(0, 1)">★ Kaiju Evo I</button>
        <button class="btn btn-purple" onclick="window._previewEvo(0, 2)">★★ Kaiju Evo II</button>
        <button class="btn btn-gold" onclick="window._previewEvo(0, 3)">👑 Kaiju Apex</button>
        <button class="btn btn-primary" onclick="window._previewItemFX('shield')">🛡️ Hex Shield</button>
        <button class="btn btn-ghost" onclick="window._previewItemFX('escape')">💨 Smoke Escape</button>
        <button class="btn btn-danger" onclick="window._previewItemFX('phoenix')">🔥 Phoenix Rebirth</button>
        <button class="btn btn-danger" onclick="window._previewItemFX('blood')">🏆 Reckless Glory</button>
        <button class="btn btn-danger" onclick="window._previewItemFX('meteor')">☄️ Meteor Strike</button>
        <button class="btn btn-gold" onclick="window._previewItemFX('nuke')">☢️ Nuclear Core</button>
        <button class="btn btn-success" onclick="window._previewItemFX('thorns')">🌵 Thorns</button>
        <button class="btn btn-primary" onclick="window._previewAttackFX(0, 2)">🦖 Apex Beam</button>
        <button class="btn btn-gold" onclick="window._previewAttackFX(2, 0)">🤖 Apex Missiles</button>
      </div>
    `;
  };

  window._previewEvo = (playerId, stage) => {
    const p = game.players[playerId];
    p.evoStage = stage;
    p.evoGauge = stage === 3 ? 10 : stage === 2 ? 6 : 3;
    renderAllHUD();
    renderPreviewDock();
    playWorldFX({ kind: 'evo_transform', playerId, stage, banner: stage >= 3 ? `👑 APEX AWAKENING: ${p.name.toUpperCase()}!` : `⚡ EVO STAGE ${stage}: ${p.name.toUpperCase()}!` });
  };
  window._previewApexAll = () => {
    game.players.forEach(p => { p.evoStage = 3; p.evoGauge = 10; });
    renderAllHUD();
    renderPreviewDock();
    playWorldFX({ kind: 'evo_transform', playerId: 0, stage: 3, banner: '👑 ALL 6 APEX ULTIMATE FORMS UNLOCKED!' });
  };
  window._previewItemFX = (kind) => {
    if (kind === 'shield') playWorldFX({ kind: 'shield_block', playerId: 0, color: '#00f0ff', text: '🛡️ AEGIS DEFLECT!' });
    else if (kind === 'escape') playWorldFX({ kind: 'smoke_escape', playerId: 1 });
    else if (kind === 'phoenix') playWorldFX({ kind: 'phoenix_rebirth', playerId: 0 });
    else if (kind === 'blood') playWorldFX({ kind: 'blood_pact', playerId: 0 });
    else if (kind === 'meteor') playWorldFX({ kind: 'meteor_strike', targetIds: [0, 1], dmg: 3 });
    else if (kind === 'nuke') playWorldFX({ kind: 'nuke_blast', targetIds: [1, 2, 3, 4, 5], dmg: 2 });
    else if (kind === 'thorns') playWorldFX({ kind: 'thorns_reflect', fromId: 0, toId: 2, dmg: 1 });
    else if (kind === 'vamp') playWorldFX({ kind: 'vamp_drain', fromId: 1, toId: 0 });
  };

  renderPreviewDock();
} else {
  initSetup();
}
