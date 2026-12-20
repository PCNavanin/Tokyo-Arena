# QA & Verification Checklist — v3 (สำหรับ Agent: Tase)

## 1. ตรวจสอบโค้ดและโครงสร้าง (Code Integrity)
- [ ] `node --check` ผ่านทุกไฟล์ ES Module (`constants.js`, `net.js`, `audio.js`, `dice-3d.js`, `scene-3d.js`, `game-engine.js`)
- [ ] ไม่มี Console Error หรือ Failed Network Request (รวมถึงโหลด `assets/apex/*.jpg` ครบทั้ง 6 ตัว)
- [ ] ฟังก์ชัน `window.*` ครบทุกปุ่มและ Modal (`chooseEvoAbility`, `sendOrExecReaction`, `openFateModal`, `confirmFateShift`, `openUseItemModal`, `confirmUseConsumable`)

## 2. ตรวจสอบกติกา v3 (Targeted Rules Verification)
- [ ] **Dual City (5–6 คน) vs Single City (3–4 คน):**
  - [ ] เริ่มเกม 3–4 คน มี 1 ตัวในใจกลางเมือง; เริ่มเกม 5–6 คน มี 2 ตัวในใจกลางเมือง (City 1 + Bay 2) ยืนคู่กันไม่เกยกัน
  - [ ] เมื่อผู้เล่นที่รอดลดลงเหลือ ≤ 4 คน ช่อง Bay 2 ปิดอัตโนมัติและส่งตัวละครกลับ Outer Ring
- [ ] **City VP & Healing Rule:**
  - [ ] เข้าเมืองรับ +1 VP; เริ่มเทิร์นในเมืองรับ +2 VP (+1 จาก King's Crown)
  - [ ] ลูกเต๋าหน้า `❤️` ฮีลไม่ได้ในเมือง แต่ไอเทมฮีล (`Emergency Medkit`, `Hyper Serum`, `Kaiju Heart`) และสกิล (`Regeneration`, `Med Drone`, `Vampiric Fangs`) ฮีลได้แม้ในเมือง
- [ ] **ลูกเต๋า 6 ลูก & คะแนนหน้าซ้ำ & ไม่มี KO VP:**
  - [ ] จำนวนลูกเต๋าคงที่ 6 ลูกเสมอ; 1×3=+1 VP, 2×3=+2 VP, 3×3=+3 VP (+1 ต่อหน้าซ้ำเพิ่ม)
  - [ ] กำจัดศัตรูไม่ได้รับโบนัส KO VP
- [ ] **Evo Gauge 10 ขั้น & Shared Draft & Hybrid Visuals:**
  - [ ] หน้า 1 ครบ 3+ ได้ +2 Evo (+3 กับ Evo Surge), หน้า 2 ครบ 3+ ได้ +1 Evo
  - [ ] ถึง Lv.3 / Lv.6 / Lv.10 เด้ง `#evo-modal` และเมื่อเลือกแล้วความสามารถนั้นหายไปจาก Pool ของทุกคน
  - [ ] Lv.10 เปลี่ยนรูปเป็นร่างสุดยอด `assets/apex/<id>.jpg` พร้อมออร่าทองและป้าย `👑 APEX`
- [ ] **30-Card Shared Shop (13 Permanent + 17 Consumable + Auto-Restock):**
  - [ ] แสดงป้าย `Permanent` / `Consumable`, ราคาใหม่ที่ปรับสมดุลครบทั้ง 30 ชิ้น และจำนวนการ์ดที่เหลือในสำรับ
  - [ ] เมื่อซื้อจนสำรับหมด (`shopDeck.length === 0`) ระบบสับไอเทมที่เคยขายแล้วกลับมาเติมอัตโนมัติ (ไม่เกิดร้านว่าง) และป้องกันการซื้อไอเทมถาวรซ้ำชิ้นที่ถืออยู่
  - [ ] `🔮 Power Stone (2 🪙)` เป็นไอเทมใช้แล้วทิ้ง กดใช้เพิ่ม `+1 DMG` ในตานั้นได้
  - [ ] `🥤 Energy Drink (2 🪙)` เปิดปุ่มให้เลือกอย่างใดอย่างหนึ่ง (`🏆 +1 VP` / `🧬 +1 Evo` / `⏳ Not Yet`)
  - [ ] `⚡ Evo Reactor (3 🪙)` ให้ +1 Evo เฉพาะเมื่อทอย `1` หรือ `2` ครบ **3 ลูกขึ้นไป** (สูงสุด 1 ครั้ง/เทิร์น)
  - [ ] `💥 Brutal Combo`: ตานี้ไม่โจมตี → ชาร์จ `+2 DMG` รอบหน้า (ไม่ทบซ้อน)
  - [ ] `🌪️ Apex Overdrive`: ทอยใหม่เพิ่ม +1 ครั้ง และเพิ่ม DMG +1 ทุกครั้งที่โจมตี
  - [ ] `🌵 Spiked Carapace` & `🌵 Thorn Plate (6 🪙)`: สะท้อน 1 DMG ทุกครั้งที่ถูกโจมตีแม้บล็อกจนเหลือ 0 DMG (มีคู่กันสะท้อน 2 DMG)
  - [ ] `Reckless Glory` (9🪙) ใช้ได้ทุก HP และหากตายจะไม่ชนะแม้ VP ≥ 20
  - [ ] `Super Power Stone` (10🪙) โจมตีโดนทุกคนแม้ไม่ได้อยู่ในเมือง
  - [ ] `Phoenix Rebirth` (7🪙) ฟื้นคืนชีพ 10 HP ออกนอกเมืองและรีเซ็ต VP เป็น 0
  - [ ] `Underdog Spirit` (4🪙) ทำงานเมื่อ VP น้อยสุดรวมกรณีเสมอ
  - [ ] `Fate Shifter` (4🪙) เปลี่ยนหน้าลูกเต๋า 1 ลูกได้ก่อนสรุปผล
  - [ ] `Aegis Deflect` (4🪙) & `Emergency Escape` (3🪙 — เฉพาะในเมือง) เปิด `#reaction-modal` และรันอนิเมชั่น Hex Shield / Smoke Escape ได้ถูกต้อง
- [ ] **Effect Animations:**
  - [ ] อนิเมชั่น `evo_transform`, `shield_block`, `smoke_escape`, `phoenix_rebirth`, `blood_pact`, `meteor_strike`, `nuke_blast`, `thorns_reflect`, `vamp_drain` ทำงานครบถ้วนไม่มีค้าง
