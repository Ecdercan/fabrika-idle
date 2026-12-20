'use strict';

/* ===================== Oyun verisi ===================== */

// Zincir: her ürün (ilki hariç) bir öncekinden "ratio" adet tüketerek üretilir.
// unlockAt: bu ürünün açılması için önceki üründen toplam kaç adet üretilmiş olmalı.
const PRODUCTS = [
  { id: 'ore',     name: 'Demir Cevheri', icon: '🪨', price: 1,   input: null,      ratio: 0, rate: 1,    machineName: 'Maden Kazıcı',       machineCost: 10,     speedCost: 50,      unlockAt: 0 },
  { id: 'ingot',   name: 'Külçe',         icon: '🧱', price: 5,   input: 'ore',     ratio: 2, rate: 0.5,  machineName: 'Ergitme Fırını',     machineCost: 100,    speedCost: 500,     unlockAt: 50 },
  { id: 'wire',    name: 'Tel',           icon: '🧵', price: 20,  input: 'ingot',   ratio: 2, rate: 0.4,  machineName: 'Tel Çekme Makinesi', machineCost: 1500,   speedCost: 7500,    unlockAt: 50 },
  { id: 'circuit', name: 'Devre',         icon: '💾', price: 90,  input: 'wire',    ratio: 3, rate: 0.25, machineName: 'Devre Montaj Hattı', machineCost: 20000,  speedCost: 100000,  unlockAt: 50 },
  { id: 'robot',   name: 'Robot',         icon: '🤖', price: 500, input: 'circuit', ratio: 4, rate: 0.1,  machineName: 'Robot Fabrikası',    machineCost: 250000, speedCost: 1250000, unlockAt: 25 },
];

const MACHINE_COST_GROWTH = 1.15; // her makine alımında fiyat çarpanı
const SPEED_COST_GROWTH = 3;      // her hız yükseltmesinde fiyat çarpanı
const SPEED_MULT = 1.5;           // her hız seviyesi üretimi bu kadar katlar
const SAVE_KEY = 'fabrikaIdleKayit';
const SAVE_VERSION = 1;

function getProduct(id) {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) throw new Error('Bilinmeyen ürün: ' + id);
  return p;
}

/* ===================== Durum ===================== */

function createState(now) {
  const products = {};
  for (const p of PRODUCTS) products[p.id] = { stock: 0, total: 0, machines: 0, speedLvl: 0 };
  return { version: SAVE_VERSION, money: 0, products, lastTime: now == null ? Date.now() : now };
}

/* ===================== Kurallar ===================== */

function isUnlocked(state, id) {
  const i = PRODUCTS.findIndex((p) => p.id === id);
  if (i <= 0) return true;
  return state.products[PRODUCTS[i - 1].id].total >= PRODUCTS[i].unlockAt;
}

function machineCost(state, id) {
  const p = getProduct(id);
  return Math.ceil(p.machineCost * Math.pow(MACHINE_COST_GROWTH, state.products[id].machines));
}

function speedCost(state, id) {
  const p = getProduct(id);
  return Math.ceil(p.speedCost * Math.pow(SPEED_COST_GROWTH, state.products[id].speedLvl));
}

// Saniyede en fazla kaç adet üretilebilir (girdi yeterliyse)
function productionRate(state, id) {
  const p = getProduct(id);
  const s = state.products[id];
  return s.machines * p.rate * Math.pow(SPEED_MULT, s.speedLvl);
}

function clickOre(state) {
  state.products.ore.stock += 1;
  state.products.ore.total += 1;
}

function buyMachine(state, id) {
  if (!isUnlocked(state, id)) return false;
  const cost = machineCost(state, id);
  if (state.money < cost) return false;
  state.money -= cost;
  state.products[id].machines += 1;
  return true;
}

function buySpeed(state, id) {
  if (!isUnlocked(state, id)) return false;
  if (state.products[id].machines < 1) return false; // makine yoksa hızlandırılacak bir şey yok
  const cost = speedCost(state, id);
  if (state.money < cost) return false;
  state.money -= cost;
  state.products[id].speedLvl += 1;
  return true;
}

// Stoktaki tam adetlerin hepsini satar, kazancı döndürür.
function sell(state, id) {
  const p = getProduct(id);
  const s = state.products[id];
  const qty = Math.floor(s.stock + 1e-9);
  if (qty <= 0) return 0;
  s.stock -= qty;
  if (s.stock < 0) s.stock = 0;
  const gain = qty * p.price;
  state.money += gain;
  return gain;
}

// Tek adımlık üretim (dt saniye). Zincir sırayla işlenir.
function tick(state, dt) {
  if (!(dt > 0)) return;
  for (const p of PRODUCTS) {
    if (!isUnlocked(state, p.id)) continue;
    const s = state.products[p.id];
    if (s.machines <= 0) continue;
    let amount = productionRate(state, p.id) * dt;
    if (p.input) {
      const inp = state.products[p.input];
      amount = Math.min(amount, inp.stock / p.ratio);
      if (amount <= 0) continue;
      inp.stock -= amount * p.ratio;
      if (inp.stock < 1e-9) inp.stock = 0;
    }
    s.stock += amount;
    s.total += amount;
  }
}

// Uzun süreleri küçük adımlara bölerek ilerletir (zincirin doğru çalışması için).
function advance(state, seconds) {
  if (!(seconds > 0)) return;
  const steps = Math.min(Math.ceil(seconds), 5000);
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) tick(state, dt);
}

// Oyun kapalıyken geçen süreyi uygular, ne kazanıldığını döndürür.
function applyOffline(state, now) {
  const seconds = Math.max(0, (now - state.lastTime) / 1000);
  const before = {};
  for (const p of PRODUCTS) before[p.id] = state.products[p.id].stock;
  advance(state, seconds);
  state.lastTime = now;
  const gains = {};
  for (const p of PRODUCTS) {
    const d = state.products[p.id].stock - before[p.id];
    if (d >= 1) gains[p.id] = d;
  }
  return { seconds, gains };
}

/* ===================== Kayıt ===================== */

function saveGame(state, storage, now) {
  if (now != null) state.lastTime = now;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

function num(v, def) {
  return typeof v === 'number' && isFinite(v) && v >= 0 ? v : def;
}

// Kaydı okur; yoksa veya bozuksa yeni oyun döndürür.
function loadGame(storage, now) {
  const state = createState(now);
  let raw = null;
  try { raw = storage.getItem(SAVE_KEY); } catch (e) { raw = null; }
  if (!raw) return state;
  let data;
  try { data = JSON.parse(raw); } catch (e) { return state; }
  if (!data || typeof data !== 'object') return state;
  state.money = num(data.money, 0);
  state.lastTime = num(data.lastTime, state.lastTime);
  if (now != null && state.lastTime > now) state.lastTime = now; // saat ileri alınmışsa
  for (const p of PRODUCTS) {
    const src = (data.products && data.products[p.id]) || {};
    const dst = state.products[p.id];
    dst.stock = num(src.stock, 0);
    dst.total = num(src.total, 0);
    dst.machines = Math.floor(num(src.machines, 0));
    dst.speedLvl = Math.floor(num(src.speedLvl, 0));
  }
  return state;
}

/* ===================== Sayı biçimi ===================== */

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

function trimDecimal(v, decimals) {
  let s = v.toFixed(decimals);
  if (decimals > 0) s = s.replace(/\.?0+$/, '');
  return s.replace('.', ',');
}

// 950 -> "950", 1234 -> "1,2K", 3400000 -> "3,4M", 0.5 (decimals=1) -> "0,5"
function formatNumber(n, decimals) {
  decimals = decimals || 0;
  if (typeof n !== 'number' || isNaN(n)) return '0';
  if (!isFinite(n)) return '∞';
  if (n < 0) return '-' + formatNumber(-n, decimals);
  if (n < 1000) {
    const f = Math.pow(10, decimals);
    return trimDecimal(Math.floor(n * f + 1e-9) / f, decimals);
  }
  const tier = Math.floor(Math.log10(n) / 3);
  if (tier >= SUFFIXES.length) return n.toExponential(1).replace('.', ',').replace('e+', 'e');
  let v = n / Math.pow(1000, tier);
  v = Math.floor(v * 10 + 1e-9) / 10;
  return trimDecimal(v, 1) + SUFFIXES[tier];
}

function formatDuration(sec) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return h + ' sa ' + m + ' dk';
  if (m > 0) return m + ' dk ' + s + ' sn';
  return s + ' sn';
}

/* ===================== Arayüz ===================== */

// localStorage kullanılamıyorsa (gizli sekme, kısıtlı çerçeve) bellekte tut.
function safeStorage() {
  try {
    const s = window.localStorage;
    s.setItem('__test', '1');
    s.removeItem('__test');
    return s;
  } catch (e) {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  }
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
}

// Claude sayfası olarak açıldığında kaydı kullanıcıya özel bulut kaydına da yazar.
// GitHub Pages'te window.claude yoktur; o zaman null döner ve sadece localStorage kullanılır.
async function connectCloud() {
  const c = typeof window !== 'undefined' && window.claude;
  if (!c || typeof c.use !== 'function') return null;
  try {
    const both = await withTimeout(Promise.all([c.use('db'), c.use('user')]), 10000);
    if (!both || !both[0] || !both[1]) return null;
    const [db, user] = both;
    const id = await withTimeout(user.id(), 10000);
    if (!id) return null;
    const ref = db.doc('data/users/' + id + '/fabrika');
    const snap = await withTimeout(ref.get(), 10000);
    if (!snap) return null;
    // Önbellekten "yok" cevabı gerçek kaydın olmadığı anlamına gelmez: üzerine yazma riskine girme.
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) return null;
    const raw = snap.exists ? snap.data().save || null : null;
    let busy = false;
    let pending = null;
    async function save(str) {
      if (busy) { pending = str; return; }
      busy = true;
      try { await ref.set({ save: str }); } catch (e) { /* sonraki kayıtta tekrar denenir */ }
      busy = false;
      if (pending) { const p = pending; pending = null; save(p); }
    }
    return { raw, save };
  } catch (e) {
    return null;
  }
}

function savedTime(raw) {
  try { return JSON.parse(raw).lastTime || 0; } catch (e) { return -1; }
}

async function boot() {
  const storage = safeStorage();
  const cloud = await connectCloud();
  if (cloud && cloud.raw) {
    let local = null;
    try { local = storage.getItem(SAVE_KEY); } catch (e) { local = null; }
    if (!local || savedTime(cloud.raw) > savedTime(local)) {
      try { storage.setItem(SAVE_KEY, cloud.raw); } catch (e) { /* yok say */ }
    }
  }
  startUI(storage, cloud);
}

function startUI(storage, cloud) {
  let hadSave = false;
  try { hadSave = !!storage.getItem(SAVE_KEY); } catch (e) { hadSave = false; }
  let state = loadGame(storage, Date.now());
  const offline = applyOffline(state, Date.now());

  const $ = (sel) => document.querySelector(sel);
  const loading = $('#loading');
  if (loading) loading.remove();
  const moneyEl = $('#money');
  const list = $('#products');
  const cards = {};

  // Kartları bir kez oluştur, sonra sadece metinleri güncelle.
  for (const p of PRODUCTS) {
    const el = document.createElement('section');
    el.className = 'card';
    el.dataset.id = p.id;
    const inputText = p.input
      ? `Her ${p.name} için ${p.ratio} ${getProduct(p.input).name} harcar`
      : 'Ham madde';
    el.innerHTML = `
      <div class="card-head">
        <h2><span class="icon">${p.icon}</span> ${p.name}</h2>
        <span class="price">${formatNumber(p.price)} ₺/adet</span>
      </div>
      <div class="unlocked-part">
        <div class="row"><span>Stok</span><b data-f="stock">0</b></div>
        <div class="row"><span>${p.machineName}</span><b data-f="machines">0</b></div>
        <div class="row"><span>Hız seviyesi</span><b data-f="speed">0</b></div>
        <div class="row"><span>Üretim</span><b data-f="rate">0/sn</b></div>
        <div class="hint">${inputText}</div>
        <div class="btns">
          <button class="btn sell" data-act="sell">Sat<small data-f="sellv">+0 ₺</small></button>
          <button class="btn buy" data-act="machine">Makine Al<small data-f="mcost">0 ₺</small></button>
          <button class="btn speed" data-act="speed">Hız +%50<small data-f="scost">0 ₺</small></button>
        </div>
      </div>
      <div class="locked-part">🔒 <span data-f="lock"></span></div>`;
    list.appendChild(el);
    const f = {};
    el.querySelectorAll('[data-f]').forEach((n) => { f[n.dataset.f] = n; });
    const b = {};
    el.querySelectorAll('[data-act]').forEach((n) => { b[n.dataset.act] = n; });
    cards[p.id] = { el, f, b };
  }

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn || btn.disabled) return;
    const id = btn.closest('.card').dataset.id;
    const act = btn.dataset.act;
    if (act === 'sell') sell(state, id);
    else if (act === 'machine') buyMachine(state, id);
    else if (act === 'speed') buySpeed(state, id);
    render();
  });

  $('#click-btn').addEventListener('click', () => {
    clickOre(state);
    render();
  });

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function render() {
    setText(moneyEl, formatNumber(state.money) + ' ₺');
    let shownLocked = false;
    PRODUCTS.forEach((p, i) => {
      const c = cards[p.id];
      const s = state.products[p.id];
      const unlocked = isUnlocked(state, p.id);
      // Sadece açık ürünler ve sıradaki ilk kilitli ürün görünür.
      const visible = unlocked || !shownLocked;
      if (!unlocked) shownLocked = true;
      c.el.hidden = !visible;
      c.el.classList.toggle('locked', !unlocked);
      if (!visible) return;
      if (!unlocked) {
        const prev = PRODUCTS[i - 1];
        const have = Math.min(state.products[prev.id].total, p.unlockAt);
        setText(c.f.lock, `${prev.name} üret: ${formatNumber(have)} / ${formatNumber(p.unlockAt)}`);
        return;
      }
      const qty = Math.floor(s.stock + 1e-9);
      setText(c.f.stock, formatNumber(qty));
      setText(c.f.machines, formatNumber(s.machines));
      setText(c.f.speed, String(s.speedLvl));
      setText(c.f.rate, formatNumber(productionRate(state, p.id), 2) + '/sn');
      setText(c.f.sellv, '+' + formatNumber(qty * p.price) + ' ₺');
      const mc = machineCost(state, p.id);
      const sc = speedCost(state, p.id);
      setText(c.f.mcost, formatNumber(mc) + ' ₺');
      setText(c.f.scost, s.machines < 1 ? 'Önce makine al' : formatNumber(sc) + ' ₺');
      c.b.sell.disabled = qty <= 0;
      c.b.machine.disabled = state.money < mc;
      c.b.speed.disabled = s.machines < 1 || state.money < sc;
    });
  }

  // Oyun döngüsü: gerçek geçen süreye göre ilerler (arka planda yavaşlasa bile doğru kalır).
  setInterval(() => {
    const now = Date.now();
    advance(state, (now - state.lastTime) / 1000);
    state.lastTime = now;
    render();
  }, 100);

  const save = () => {
    saveGame(state, storage, Date.now());
    if (cloud) cloud.save(JSON.stringify(state));
  };
  setInterval(save, 10000);
  window.addEventListener('beforeunload', save);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
  });

  // Çevrimdışı kazanç bildirimi
  const gainIds = Object.keys(offline.gains);
  if (hadSave && offline.seconds >= 10 && gainIds.length) {
    const box = $('#offline');
    const lines = gainIds
      .map((id) => `<li>+${formatNumber(offline.gains[id])} ${getProduct(id).name}</li>`)
      .join('');
    $('#offline-text').innerHTML =
      `Sen yokken ${formatDuration(offline.seconds)} geçti. Fabrikan üretmeye devam etti:<ul>${lines}</ul>`;
    box.hidden = false;
    $('#offline-ok').addEventListener('click', () => { box.hidden = true; });
  }

  render();
  window.__game = { get state() { return state; } }; // hata ayıklama / test için
}

/* ===================== Dışa aktarım ===================== */

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PRODUCTS, SAVE_KEY, MACHINE_COST_GROWTH, SPEED_COST_GROWTH, SPEED_MULT,
    createState, isUnlocked, machineCost, speedCost, productionRate,
    clickOre, buyMachine, buySpeed, sell, tick, advance, applyOffline,
    saveGame, loadGame, formatNumber, formatDuration, getProduct,
  };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
