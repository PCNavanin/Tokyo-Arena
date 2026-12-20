export const MQTT_BROKER_URL = 'wss://broker.emqx.io:8084/mqtt';
export const TOPIC_PREFIX = 'kaijutokyo3d-room-v3';

export const KAIJU_ROSTER = [
  { id: 'kaiju',    emoji: '🦖', name: 'Kaiju',           eng: 'KAIJU',           color: 0x3fa34d, accent: 0x38e8ff, hex: '#38e8ff', img: './assets/monsters/kaiju.jpg',    sheet: './assets/sheets/kaiju.jpg',    apexImg: './assets/apex/kaiju.jpg',    apexFlip: false, attackType: 'atomic_beam' },
  { id: 'dragon',   emoji: '🐉', name: 'Dragon',          eng: 'DRAGON',          color: 0xd62828, accent: 0xff4500, hex: '#ff5733', img: './assets/monsters/dragon.jpg',   sheet: './assets/sheets/dragon.jpg',   apexImg: './assets/apex/dragon.jpg',   apexFlip: true,  attackType: 'fire_breath',      flipHit: true },
  { id: 'mecha',    emoji: '🤖', name: 'Mecha Robot',     eng: 'MECHA ROBOT',     color: 0x2563eb, accent: 0xf97316, hex: '#60a5fa', img: './assets/monsters/mecha.jpg',    sheet: './assets/sheets/mecha.jpg',    apexImg: './assets/apex/mecha.jpg',    apexFlip: false, attackType: 'missiles' },
  { id: 'kraken',   emoji: '🐙', name: 'Kraken',          eng: 'KRAKEN',          color: 0x1f8a8a, accent: 0x22d3ee, hex: '#2dd4bf', img: './assets/monsters/kraken.jpg',   sheet: './assets/sheets/kraken.jpg',   apexImg: './assets/apex/kraken.jpg',   apexFlip: false, attackType: 'water_spiral',     flipBack: true },
  { id: 'scorpion', emoji: '🦂', name: 'Giant Scorpion',  eng: 'GIANT SCORPION',  color: 0x5b21b6, accent: 0x4ade80, hex: '#4ade80', img: './assets/monsters/scorpion.jpg', sheet: './assets/sheets/scorpion.jpg', apexImg: './assets/apex/scorpion.jpg', apexFlip: true,  attackType: 'green_venom' },
  { id: 'jelly',    emoji: '🪼', name: 'Jellyfish Alien', eng: 'JELLYFISH ALIEN', color: 0xa855f7, accent: 0xc084fc, hex: '#c084fc', img: './assets/monsters/jelly.jpg',    sheet: './assets/sheets/jelly.jpg',    apexImg: './assets/apex/jelly.jpg',    apexFlip: false, attackType: 'purple_lightning', floating: true, flipHit: true }
];

export const DICE_FACES = [
  { id: 'claw',  icon: '⚔️', label: 'Attack', bg: '#3b0d1e', fg: '#ff477e' },
  { id: 'heart', icon: '❤️', label: 'Heal',   bg: '#083328', fg: '#06d6a0' },
  { id: 'coin',  icon: '🪙', label: 'Coin',   bg: '#382706', fg: '#ffd166' },
  { id: '1',     icon: '1️⃣', label: '1',      bg: '#102447', fg: '#60a5fa' },
  { id: '2',     icon: '2️⃣', label: '2',      bg: '#1c1d4a', fg: '#a78bfa' },
  { id: '3',     icon: '3️⃣', label: '3',      bg: '#321445', fg: '#f472b6' }
];

// ==================== 10-LEVEL EVO GAUGE — 18 SHARED ABILITIES (FIRST COME, FIRST SERVED) ====================
export const EVO_THRESHOLDS = [
  { stage: 1, level: 3,  title: 'STAGE I EVOLUTION',  badge: '★ EVO I',  accent: '#38bdf8' },
  { stage: 2, level: 6,  title: 'STAGE II EVOLUTION', badge: '★★ EVO II', accent: '#c084fc' },
  { stage: 3, level: 10, title: 'APEX AWAKENING',     badge: '👑 APEX',  accent: '#ffd166' }
];

export const EVO_POOLS = {
  1: [
    { id: 'evo_regen',       icon: '❤️', name: 'Regeneration',   accent: '#10e8a8', desc: 'Heal +1 HP at the start of every turn (works anywhere, even inside the City!).' },
    { id: 'evo_reroll',      icon: '🎲', name: 'Extra Reroll',   accent: '#fb923c', desc: 'Permanently gain +1 extra dice reroll every turn.' },
    { id: 'evo_ambush',      icon: '⚔️', name: 'City Ambush',    accent: '#ff4d6d', desc: 'Deal +1 bonus DMG when attacking from the Outer Ring into Tokyo City.' },
    { id: 'evo_underguard',  icon: '🛡️', name: 'Underdog Guard', accent: '#38bdf8', desc: 'Reduce incoming damage by -1 DMG whenever your HP is 5 or lower.' },
    { id: 'evo_hoarder',     icon: '🪙', name: 'Coin Hoarder',   accent: '#fbbf24', desc: 'Gain +1 bonus Coin automatically at the start of every turn.' },
    { id: 'evo_surge',       icon: '🧬', name: 'Evo Surge',      accent: '#e879f9', desc: 'Whenever you roll 3 or more 1s, gain +1 extra Evo Gauge (+3 total instead of +2).' }
  ],
  2: [
    { id: 'evo_barrier',     icon: '🛡️', name: 'Heavy Barrier',   accent: '#38bdf8', desc: 'Once per round, reduce a single hit dealing ≥3 DMG by -2 DMG.' },
    { id: 'evo_vamp',        icon: '🩸', name: 'Vampiric Fangs',  accent: '#f43f5e', desc: 'Whenever your attack deals damage, heal +1 HP (max once/turn, works in City!).' },
    { id: 'evo_spikes',      icon: '🌵', name: 'Spiked Carapace', accent: '#a3e635', desc: 'Whenever an enemy attacks you (even if blocked to 0 DMG), reflect 1 DMG back to the attacker.' },
    { id: 'evo_tyrant',      icon: '👑', name: 'City Tyrant',     accent: '#ffd166', desc: 'Gain +1 extra VP whenever you enter OR start your turn in Tokyo City.' },
    { id: 'evo_discount',    icon: '🏷️', name: 'Black Market',    accent: '#c084fc', desc: 'All Shop items cost 1 fewer Coin (min 1) and your 1st Shop Refresh each turn is FREE.' },
    { id: 'evo_combo',       icon: '💥', name: 'Brutal Combo',    accent: '#fb923c', desc: 'If you do NOT attack on your turn, charge +2 bonus DMG for your next turn\'s attack (does not stack).' }
  ],
  3: [
    { id: 'evo_titan',       icon: '💎', name: 'Apex Titan',      accent: '#38f9ff', desc: 'Instantly gain +4 Max HP and heal +5 HP (works anywhere!).' },
    { id: 'evo_nova',        icon: '☄️', name: 'Cataclysm Nova',  accent: '#ff2a85', desc: 'All your attacks hit EVERY other living monster even outside the City; rolling ≥2 Attacks ignores all armor!' },
    { id: 'evo_overdrive',   icon: '🌪️', name: 'Apex Overdrive',  accent: '#f97316', desc: 'Gain +1 extra dice reroll every turn, and deal +1 bonus DMG whenever you attack!' },
    { id: 'evo_ascension',   icon: '🏆', name: "King's Ascension", accent: '#ffd166', desc: 'Automatically gain +2 VP at the start of every turn, anywhere on the board.' },
    { id: 'evo_sovereign',   icon: '🌊', name: 'Sovereign Aura',  accent: '#2dd4bf', desc: 'Whenever you enter or start your turn in Tokyo City, gain +1 VP AND heal +2 HP!' },
    { id: 'evo_jackpot',     icon: '⚡', name: 'Double Jackpot',  accent: '#facc15', desc: 'All VP earned from matching number dice (1 / 2 / 3 triples+) is DOUBLED!' }
  ]
};

// ==================== 30 UNIQUE SINGLE-COPY SHOP ITEMS (13 PERMANENT + 17 CONSUMABLE) ====================
// kind: 'keep' (Permanent) | 'consumable' (Holdable with [Use] / [Not Yet])
// trigger: 'turn' (Phase 1 or Phase 2 on your turn) | 'dice' (Phase 2 after rolling before resolve) | 'reaction' (Interrupt when attacked)
export const SHOP_ITEMS = [
  // ---- 13 PERMANENT / KEEP ITEMS ----
  { id: 'evoreactor', kind: 'keep',       icon: '⚡', name: 'Evo Reactor',       cost: 3, accent: '#e879f9', desc: 'Roll 3 or more of 1s or 2s to gain +1 bonus Evo Gauge (max once per turn).' },
  { id: 'bioconv',    kind: 'keep',       icon: '🏥', name: 'Bio-Converter',     cost: 3, accent: '#2dd4bf', desc: 'While inside Tokyo City, every Heart die you roll gives +1 Coin instead!' },
  { id: 'underdog',   kind: 'keep',       icon: '🌱', name: 'Underdog Spirit',   cost: 4, accent: '#4ade80', desc: 'Start of your turn: if you have the lowest VP (ties count), gain +1 VP.' },
  { id: 'armor',      kind: 'keep',       icon: '🛡️', name: 'Heavy Guard',       cost: 4, accent: '#38bdf8', desc: 'Reduce incoming damage by -1 DMG ONLY when a single hit deals ≥3 DMG.' },
  { id: 'coingen',    kind: 'keep',       icon: '⚙️', name: 'Coin Generator',    cost: 4, accent: '#fbbf24', desc: 'Gain +1 extra Coin at the end of every dice roll.' },
  { id: 'crown',      kind: 'keep',       icon: '👑', name: "King's Crown",      cost: 4, accent: '#ffd166', desc: 'Gain +1 extra VP when starting your turn in Tokyo City (+3 VP total).' },
  { id: 'boots',      kind: 'keep',       icon: '🚀', name: 'Rocket Boots',      cost: 5, accent: '#fb923c', desc: 'Gain +1 extra dice reroll every turn.' },
  { id: 'kaijuheart', kind: 'keep',       icon: '💎', name: 'Kaiju Heart',       cost: 5, accent: '#c084fc', desc: 'Increase Max HP by +2 and immediately heal +2 HP (works anywhere!).' },
  { id: 'fortress',   kind: 'keep',       icon: '🦾', name: 'City Fortress',     cost: 6, accent: '#60a5fa', desc: 'Gain +3 Max HP, and reduce incoming damage by -1 DMG ONLY while inside Tokyo City.' },
  { id: 'thornplate', kind: 'keep',       icon: '🌵', name: 'Thorn Plate',       cost: 6, accent: '#a3e635', desc: 'Whenever an enemy attacks you (even if blocked to 0 DMG), reflect 1 DMG back to the attacker.' },
  { id: 'meddrone',   kind: 'keep',       icon: '🛸', name: 'Med Drone',         cost: 6, accent: '#10e8a8', desc: 'Automatically heal +1 HP at the start of every turn (works even in City!).' },
  { id: 'phoenix',    kind: 'keep',       icon: '🔥', name: 'Phoenix Rebirth',   cost: 7, accent: '#f97316', desc: 'On death (0 HP): revive at 10 HP, move to Outer Ring, lose all VP (→ 0), then discard.' },
  { id: 'superstone', kind: 'keep',       icon: '💠', name: 'Super Power Stone', cost: 10, accent: '#00f0ff', desc: 'Your attacks hit ALL other living monsters, even from outside the City!' },

  // ---- 17 CONSUMABLE / USE & DISCARD ITEMS (Hold in Bag — Choose [Use] or [Not Yet]) ----
  { id: 'laser',      kind: 'consumable', trigger: 'turn',     icon: '🔮', name: 'Power Stone',      cost: 2, accent: '#ff4d6d', desc: '[Use on Turn] Your Attack roll this turn deals +1 bonus DMG!' },
  { id: 'energydrk',  kind: 'consumable', trigger: 'turn',     icon: '🥤', name: 'Energy Drink',     cost: 2, accent: '#38bdf8', desc: '[Use on Turn] Choose ONE: instantly gain +1 VP OR +1 Evo Gauge!' },
  { id: 'raid',       kind: 'consumable', trigger: 'turn',     icon: '🏴‍☠️', name: 'Treasure Raid',    cost: 2, accent: '#fbbf24', desc: '[Use on Turn] Steal 1 Coin from every other living monster that has Coins!' },
  { id: 'medkit',     kind: 'consumable', trigger: 'turn',     icon: '🧪', name: 'Emergency Medkit', cost: 3, accent: '#10e8a8', desc: '[Use on Turn] Instantly heal +3 HP (works anywhere, even inside the City!).' },
  { id: 'evocat',     kind: 'consumable', trigger: 'turn',     icon: '🧬', name: 'Evo Catalyst',     cost: 3, accent: '#e879f9', desc: '[Use on Turn] Instantly gain +2 Evo Gauge!' },
  { id: 'escape',     kind: 'consumable', trigger: 'reaction', icon: '💨', name: 'Emergency Escape', cost: 3, accent: '#38bdf8', desc: '[Reaction When Hit in City] Negate ALL incoming damage and immediately flee the City!' },
  { id: 'aegis',      kind: 'consumable', trigger: 'reaction', icon: '🛡️', name: 'Aegis Deflect',    cost: 4, accent: '#00f0ff', desc: '[Reaction When Hit] Negate ALL incoming damage from an enemy attack!' },
  { id: 'fateshift',  kind: 'consumable', trigger: 'dice',     icon: '🎲', name: 'Fate Shifter',     cost: 4, accent: '#facc15', desc: '[Use Before Resolve] Change any 1 of your rolled dice to ANY face you choose!' },
  { id: 'evovial',    kind: 'consumable', trigger: 'turn',     icon: '🔮', name: 'Evo Surge Vial',   cost: 4, accent: '#c084fc', desc: '[Use on Turn] Instantly gain +3 Evo Gauge!' },
  { id: 'trophy',     kind: 'consumable', trigger: 'turn',     icon: '🏆', name: 'Golden Trophy',    cost: 4, accent: '#ffd166', desc: '[Use on Turn] Instantly gain +2 VP!' },
  { id: 'empblast',   kind: 'consumable', trigger: 'turn',     icon: '🌩️', name: 'EMP Blast',        cost: 4, accent: '#38f9ff', desc: '[Use on Turn] Deal 1 DMG to ALL other living monsters and gain +1 VP!' },
  { id: 'hyperserum', kind: 'consumable', trigger: 'turn',     icon: '💉', name: 'Hyper Serum',      cost: 5, accent: '#34d399', desc: '[Use on Turn] Instantly heal +6 HP (works anywhere, even inside the City!).' },
  { id: 'overcharge', kind: 'consumable', trigger: 'turn',     icon: '💣', name: 'Overcharge Core',  cost: 5, accent: '#ff2a85', desc: '[Use on Turn] Your Attack roll this turn deals +3 bonus DMG!' },
  { id: 'meteor',     kind: 'consumable', trigger: 'turn',     icon: '☄️', name: 'Meteor Strike',    cost: 5, accent: '#ef4444', desc: '[Use on Turn] Drop a blazing meteor dealing 3 DMG to ALL monsters inside Tokyo City!' },
  { id: 'heromedal',  kind: 'consumable', trigger: 'turn',     icon: '🎖️', name: 'Hero Medal',       cost: 6, accent: '#fbbf24', desc: '[Use on Turn] Instantly gain +3 VP!' },
  { id: 'nukecore',   kind: 'consumable', trigger: 'turn',     icon: '☢️', name: 'Nuclear Core',     cost: 6, accent: '#f97316', desc: '[Use on Turn] Detonate to deal 2 DMG to ALL other living monsters!' },
  { id: 'bloodpact',  kind: 'consumable', trigger: 'turn',     icon: '🏆', name: 'Reckless Glory',   cost: 9, accent: '#ef4444', desc: '[Use on Turn] Instantly gain +7 VP, but suffer -4 HP! (If you die, you cannot win!)' }
];

// Bold comic-book ink vector illustrations for core items + comic-framed emblem generator for all 30 items
export const SHOP_ITEM_ART = {
  laser: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-stone-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#4c1026"/><stop offset="100%" stop-color="#190710"/></radialGradient>
      <linearGradient id="g-stone" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fff3b0"/><stop offset="35%" stop-color="#ff6b35"/><stop offset="75%" stop-color="#ff1e56"/><stop offset="100%" stop-color="#880e4f"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-stone-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#ff4d6d" stroke-width="1.8" opacity="0.8"/>
    <polygon points="32,9 46,23 42,51 32,56 22,51 18,23" fill="url(#g-stone)" stroke="#090b12" stroke-width="3.4" stroke-linejoin="round"/>
    <polygon points="32,9 40,24 32,48 24,24" fill="#ffb3c1" opacity="0.45"/>
    <path d="M27,20 L31,15 L33,24" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,

  superstone: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-sstone-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#14325c"/><stop offset="60%" stop-color="#2b0f47"/><stop offset="100%" stop-color="#090b18"/></radialGradient>
      <linearGradient id="g-sstone" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="28%" stop-color="#38f9ff"/><stop offset="65%" stop-color="#a855f7"/><stop offset="100%" stop-color="#ff2a85"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-sstone-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#00f0ff" stroke-width="2" opacity="0.9"/>
    <circle cx="32" cy="32" r="20" fill="none" stroke="#38f9ff" stroke-width="2.2" stroke-dasharray="6 4"/>
    <polygon points="32,8 48,22 44,48 32,56 20,48 16,22" fill="url(#g-sstone)" stroke="#090b12" stroke-width="3.4" stroke-linejoin="round"/>
    <polygon points="32,20 38,31 32,42 26,31" fill="#ffd166" stroke="#090b12" stroke-width="2"/>
  </svg>`,

  armor: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-arm-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#102b4d"/><stop offset="100%" stop-color="#071326"/></radialGradient>
      <linearGradient id="g-shield" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="42%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-arm-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#38bdf8" stroke-width="1.8" opacity="0.8"/>
    <path d="M32 10 L51 17 V33 C51 44 42 52 32 56 C22 52 13 44 13 33 V17 Z" fill="url(#g-shield)" stroke="#090b12" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M32 16 V49" stroke="#090b12" stroke-width="2.5"/>
    <path d="M22 23 L29 20" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  coingen: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-cg-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#3d2807"/><stop offset="100%" stop-color="#180f02"/></radialGradient>
      <linearGradient id="g-gear" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fff3b0"/><stop offset="50%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#b45309"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-cg-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#fbbf24" stroke-width="1.8" opacity="0.8"/>
    <circle cx="32" cy="32" r="19" fill="url(#g-gear)" stroke="#090b12" stroke-width="3.5"/>
    <circle cx="32" cy="32" r="13" fill="#f59e0b" stroke="#090b12" stroke-width="2.5"/>
    <path d="M34 21 L25 33 H32 L29 43 L39 30 H32 Z" fill="#fffbeb" stroke="#090b12" stroke-width="2.2" stroke-linejoin="round"/>
  </svg>`,

  medkit: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-med-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#0a3b2c"/><stop offset="100%" stop-color="#051a13"/></radialGradient>
      <linearGradient id="g-vial" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#6ee7b7"/><stop offset="50%" stop-color="#10e8a8"/><stop offset="100%" stop-color="#047857"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-med-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#10e8a8" stroke-width="1.8" opacity="0.8"/>
    <rect x="25" y="9" width="14" height="7" rx="2.5" fill="#fbbf24" stroke="#090b12" stroke-width="3"/>
    <path d="M27 16 V24 L15 44 C13 48 16 54 21 54 H43 C48 54 51 48 49 44 L37 24 V16 Z" fill="#1e293b" stroke="#090b12" stroke-width="3.4" stroke-linejoin="round"/>
    <path d="M19 38 L16 44 C14.5 47.5 17 52 21 52 H43 C47 52 49.5 47.5 48 44 L45 38 Z" fill="url(#g-vial)" stroke="#090b12" stroke-width="2.4"/>
    <rect x="29.5" y="39" width="5" height="11" rx="1.5" fill="#ffffff"/>
    <rect x="26.5" y="42" width="11" height="5" rx="1.5" fill="#ffffff"/>
  </svg>`,

  boots: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-bt-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#451c0a"/><stop offset="100%" stop-color="#1b0903"/></radialGradient>
      <linearGradient id="g-boot" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fef08a"/><stop offset="40%" stop-color="#fb923c"/><stop offset="100%" stop-color="#dc2626"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-bt-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#fb923c" stroke-width="1.8" opacity="0.8"/>
    <path d="M18 46 L11 56 L22 52 L24 58 L30 48 Z" fill="#fef08a" stroke="#ef4444" stroke-width="2"/>
    <path d="M22 13 H39 L37 33 L50 37 C54 38 55 44 51 47 H20 L17 41 Z" fill="url(#g-boot)" stroke="#090b12" stroke-width="3.4" stroke-linejoin="round"/>
    <rect x="19" y="13" width="22" height="7" rx="3" fill="#38bdf8" stroke="#090b12" stroke-width="2.6"/>
  </svg>`,

  crown: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-cr-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#452c07"/><stop offset="100%" stop-color="#1a1002"/></radialGradient>
      <linearGradient id="g-crown" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#fff8c5"/><stop offset="45%" stop-color="#ffd166"/><stop offset="100%" stop-color="#d97706"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-cr-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#ffd166" stroke-width="1.8" opacity="0.85"/>
    <path d="M11 45 L14 21 L25 32 L32 14 L39 32 L50 21 L53 45 Z" fill="url(#g-crown)" stroke="#090b12" stroke-width="3.5" stroke-linejoin="round"/>
    <rect x="11" y="44" width="42" height="9" rx="3.5" fill="#f59e0b" stroke="#090b12" stroke-width="3.2"/>
    <circle cx="32" cy="13" r="4" fill="#38f9ff" stroke="#090b12" stroke-width="2.2"/>
  </svg>`,

  kaijuheart: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-kh-bg" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#341259"/><stop offset="100%" stop-color="#130624"/></radialGradient>
      <linearGradient id="g-heartgem" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#a5f3fc"/><stop offset="35%" stop-color="#e879f9"/><stop offset="75%" stop-color="#a855f7"/><stop offset="100%" stop-color="#581c87"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-kh-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#c084fc" stroke-width="1.8" opacity="0.85"/>
    <path d="M32 54 L13 33 L16 17 L26 14 L32 22 L38 14 L48 17 L51 33 Z" fill="url(#g-heartgem)" stroke="#090b12" stroke-width="3.5" stroke-linejoin="round"/>
    <polygon points="32,22 41,28 32,48 23,28" fill="#ffffff" opacity="0.32"/>
  </svg>`,

  bloodpact: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="g-rg-bg" cx="50%" cy="48%" r="56%"><stop offset="0%" stop-color="#5c0d19"/><stop offset="100%" stop-color="#1c050a"/></radialGradient>
      <linearGradient id="g-rg-cup" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#fff8c5"/><stop offset="45%" stop-color="#ffd166"/><stop offset="100%" stop-color="#ea580c"/></linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#g-rg-bg)" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#ef4444" stroke-width="2"/>
    <path d="M14 48 C10 34 15 21 22 14 C22 22 26 24 32 10 C38 24 42 22 42 14 C49 21 54 34 50 48 Z" fill="#ef4444" opacity="0.85" stroke="#090b12" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M21 19 H43 V31 C43 38 38 43 32 43 C26 43 21 38 21 31 Z" fill="url(#g-rg-cup)" stroke="#090b12" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M21 22 H14 C14 29 17 33 21 33 M43 22 H50 C50 29 47 33 43 33" fill="none" stroke="#ffd166" stroke-width="3.2" stroke-linecap="round"/>
    <rect x="28" y="42" width="8" height="6" fill="#f59e0b" stroke="#090b12" stroke-width="2.5"/>
    <rect x="22" y="48" width="20" height="6" rx="2.5" fill="#ffd166" stroke="#090b12" stroke-width="2.8"/>
    <polygon points="32,23 34,28 39,28 35,31 36.5,36 32,33 27.5,36 29,31 25,28 30,28" fill="#ffffff" stroke="#090b12" stroke-width="1.5"/>
  </svg>`,

  phoenix: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="3" y="3" width="58" height="58" rx="13" fill="#351306" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#f97316" stroke-width="2"/>
    <path d="M32 12 C38 22 46 18 54 14 C50 28 44 34 38 38 L44 50 L32 44 L20 50 L26 38 C20 34 14 28 10 14 C18 18 26 22 32 12 Z" fill="#fb923c" stroke="#090b12" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M32 20 C36 28 40 32 32 44 C24 32 28 28 32 20 Z" fill="#fef08a"/>
  </svg>`,

  aegis: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="3" y="3" width="58" height="58" rx="13" fill="#092136" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#00f0ff" stroke-width="2"/>
    <polygon points="32,9 52,20 52,44 32,55 12,44 12,20" fill="#0ea5e9" fill-opacity="0.35" stroke="#38f9ff" stroke-width="3.4"/>
    <polygon points="32,16 45,24 45,40 32,48 19,40 19,24" fill="#38f9ff" fill-opacity="0.55" stroke="#090b12" stroke-width="2.5"/>
    <path d="M24 27 L32 22 L40 27" stroke="#ffffff" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`,

  escape: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="3" y="3" width="58" height="58" rx="13" fill="#10253c" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#38bdf8" stroke-width="2"/>
    <circle cx="26" cy="36" r="13" fill="#e0f2fe" stroke="#090b12" stroke-width="3"/>
    <circle cx="40" cy="34" r="11" fill="#bae6fd" stroke="#090b12" stroke-width="3"/>
    <circle cx="33" cy="24" r="12" fill="#ffffff" stroke="#090b12" stroke-width="3"/>
    <path d="M12 20 H22 M10 28 H17" stroke="#38f9ff" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  fateshift: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="3" y="3" width="58" height="58" rx="13" fill="#2e2308" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="#facc15" stroke-width="2"/>
    <rect x="16" y="16" width="32" height="32" rx="8" fill="#161926" stroke="#facc15" stroke-width="3.2"/>
    <circle cx="25" cy="25" r="3.2" fill="#fef08a"/><circle cx="39" cy="25" r="3.2" fill="#fef08a"/>
    <circle cx="32" cy="32" r="3.6" fill="#38f9ff"/>
    <circle cx="25" cy="39" r="3.2" fill="#fef08a"/><circle cx="39" cy="39" r="3.2" fill="#fef08a"/>
  </svg>`
};

export function getShopItemArt(item) {
  if (!item) return '';
  if (SHOP_ITEM_ART[item.id]) return SHOP_ITEM_ART[item.id];
  const acc = item.accent || '#ffd166';
  return `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="3" y="3" width="58" height="58" rx="13" fill="#13192e" stroke="#090b12" stroke-width="3.5"/>
    <rect x="6" y="6" width="52" height="52" rx="10" fill="${acc}" fill-opacity="0.16" stroke="${acc}" stroke-width="2"/>
    <circle cx="32" cy="32" r="19" fill="${acc}" fill-opacity="0.22" stroke="#090b12" stroke-width="2.5"/>
    <text x="32" y="42" text-anchor="middle" font-size="28">${item.icon || '⭐'}</text>
  </svg>`;
}
