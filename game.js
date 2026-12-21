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
    if (act === 'sell') {
      const gain = sell(state, id);
      if (gain > 0) scene.event('sell', id, gain);
    } else if (act === 'machine') {
      if (buyMachine(state, id)) scene.event('buy', id);
    } else if (act === 'speed') {
      if (buySpeed(state, id)) scene.event('speed', id);
    }
    render();
  });

  function collectOre() {
    clickOre(state);
    render();
  }

  $('#click-btn').addEventListener('click', () => {
    collectOre();
    scene.event('click', 'ore');
  });

  // Sahne: cevher yığınına dokununca cevher toplanır, diğer istasyonlara dokununca kartına gidilir.
  const scene = createScene($('#scene'), () => state, {
    onOre: collectOre,
    onStation: (id) => {
      const card = cards[id].el;
      if (card.hidden) return;
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.remove('flash');
      void card.offsetWidth;
      card.classList.add('flash');
    },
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
  window.__game = { get state() { return state; }, scene }; // hata ayıklama / test için
}

/* ===================== Fabrika sahnesi (izometrik, üstten bakış) ===================== */

// İstasyonlar zikzak bir hat üzerinde: cevher -> külçe -> tel -> devre -> robot.
// Çift sıradaki istasyon ürününü +x yönünde, tek sıradaki +y yönünde bir sonrakine gönderir.
const STATIONS = [
  { id: 'ore', x: 1.5, y: 1.5 },
  { id: 'ingot', x: 5.5, y: 1.5 },
  { id: 'wire', x: 5.5, y: 5.5 },
  { id: 'circuit', x: 9.5, y: 5.5 },
  { id: 'robot', x: 9.5, y: 9.5 },
];
const ITEM_COLORS = { ore: '#7a6a5c', ingot: '#c8d0d8', wire: '#d9823b', circuit: '#2fae5a', robot: '#4a90e2' };
const WORKER_COLORS = ['#e8742c', '#2f7fd0', '#d94a4a', '#3a9d5d', '#8a5cc7'];
const SKINS = ['#f1c27d', '#c68642', '#e0ac69', '#8d5524'];
const WORLD = 12;

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const m = (v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return 'rgb(' + m(n >> 16) + ',' + m((n >> 8) & 255) + ',' + m(n & 255) + ')';
}

function createScene(canvas, getState, opts) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, TW = 64, TH = 32, ZS = 32, ox = 0, oy = 0, S = 1;
  let lastT = 0;
  const lastTotal = {};
  const lastInc = {};
  const workers = {};
  let items = [];
  let parts = [];
  let floats = [];
  let seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  /* ---------- Projeksiyon ---------- */
  function P(x, y, z) {
    return [(x - y) * TW / 2 + ox, (x + y) * TH / 2 - (z || 0) * ZS + oy];
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    TW = Math.min(W / 4.7, H / 6.3);
    TH = TW / 2;
    ZS = TW * 0.5;
    S = TW / 90;
    // Hattın tamamı ekrana sığsın: x-y aralığı [-2.7, 6.3], x+y aralığı [1, 21.2]
    ox = W / 2 - 1.8 * TW / 2;
    const minY = 1 * TH / 2 - 1.1 * ZS - 36 * S - 12;
    const maxY = 21.2 * TH / 2;
    oy = (H - (minY + maxY)) / 2;
  }

  /* ---------- Çizim yardımcıları ---------- */
  function poly(pts, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  function box(x, y, z, w, d, h, color) {
    const a = P(x, y, z + h), b = P(x + w, y, z + h), c = P(x + w, y + d, z + h), e = P(x, y + d, z + h);
    const b0 = P(x + w, y, z), c0 = P(x + w, y + d, z), e0 = P(x, y + d, z);
    poly([e, c, c0, e0], shade(color, -0.18));
    poly([b, c, c0, b0], shade(color, -0.38));
    poly([a, b, c, e], shade(color, 0.12));
  }

  function shadow(x, y, w, d) {
    poly([P(x + 0.08, y + 0.08, 0), P(x + w + 0.12, y + 0.08, 0), P(x + w + 0.12, y + d + 0.12, 0), P(x + 0.08, y + d + 0.12, 0)], 'rgba(0,0,0,0.28)');
  }

  function isoEllipse(x, y, z, r, fill, stroke) {
    const [cx, cy] = P(x, y, z);
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * TW * 0.71, r * TH * 0.71, 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  function dot(px, py, r, color) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function line(x1, y1, x2, y2, color, width) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function rrect(x, y, w, h, r, fill) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /* ---------- Yerleşim ---------- */
  const slots = [[-0.95, -0.95], [0.05, -0.95], [-0.95, 0.05], [0.05, 0.05]];
  const crateSpot = (s) => [s.x - 1.85, s.y + 0.45];
  // Makine yokken cevher yığını alanın ortasında ve büyük durur (ilk dokunuşlar için).
  const pileBig = (st) => st.products.ore.machines === 0;
  const pileSpot = (st) => (pileBig(st) ? [STATIONS[0].x - 0.55, STATIONS[0].y - 0.55] : crateSpot(STATIONS[0]));

  function stationUnlocked(st, i) { return isUnlocked(st, STATIONS[i].id); }

  function beltPath(i) {
    const s = STATIONS[i], n = STATIONS[i + 1];
    if (i % 2 === 0) return [[s.x + 0.9, s.y - 0.15], [n.x - 1.0, n.y - 0.15]];
    return [[s.x - 0.15, s.y + 0.9], [n.x - 0.15, n.y - 1.0]];
  }

  function speedOf(st, id) {
    return Math.min(1 + 0.5 * st.products[id].speedLvl, 4);
  }

  /* ---------- Makineler ---------- */
  function drawMachine(id, x, y, t, on, spd) {
    shadow(x, y, 0.8, 0.8);
    const k = on ? t * spd : 0;
    if (id === 'ore') {
      // Sondaj makinesi: yukarı aşağı vuran piston
      box(x, y, 0, 0.8, 0.8, 0.2, '#c99a1e');
      box(x + 0.2, y + 0.2, 0.2, 0.4, 0.4, 0.14, '#3c4148');
      const bob = on ? (Math.sin(k * 9) * 0.5 + 0.5) * 0.16 : 0.08;
      box(x + 0.33, y + 0.33, 0.34, 0.14, 0.14, 0.4 - bob, '#a7b0ba');
      box(x + 0.18, y + 0.18, 0.74 - bob, 0.44, 0.44, 0.1, '#e5b42a');
      const [lx, ly] = P(x + 0.4, y + 0.4, 0.86 - bob);
      dot(lx, ly, 2.4 * S, on && Math.sin(t * 8) > 0 ? '#ff5a3c' : '#6b2a20');
      if (on && Math.sin(k * 9) > 0.85) {
        const [dx, dy] = P(x + 0.4, y + 0.85, 0.05);
        for (let j = 0; j < 3; j++) dot(dx + (j - 1) * 4 * S, dy - j * S, 1.6 * S, '#9a8a7a');
      }
    } else if (id === 'ingot') {
      // Ergitme fırını: parlayan ağız ve bacadan duman
      box(x, y, 0, 0.8, 0.8, 0.55, '#8c3b2e');
      const glow = on ? 50 + Math.sin(t * 13) * 8 : 22;
      poly([P(x + 0.2, y + 0.8, 0.08), P(x + 0.6, y + 0.8, 0.08), P(x + 0.6, y + 0.8, 0.36), P(x + 0.2, y + 0.8, 0.36)],
        'hsl(' + (28 + Math.sin(t * 7) * 6) + ',100%,' + glow + '%)');
      box(x + 0.52, y + 0.08, 0.55, 0.18, 0.18, 0.45, '#4a4f57');
      if (on) {
        for (let j = 0; j < 3; j++) {
          const ph = (t * 0.45 * spd + j / 3) % 1;
          const [sx, sy] = P(x + 0.61, y + 0.17, 1.0 + ph * 1.1);
          ctx.globalAlpha = 0.55 * (1 - ph);
          dot(sx + Math.sin(ph * 6 + j) * 4 * S, sy, (4 + ph * 9) * S, '#b8bcc2');
          ctx.globalAlpha = 1;
        }
      }
    } else if (id === 'wire') {
      // Tel çekme: dönen bakır makara
      box(x, y, 0, 0.8, 0.8, 0.22, '#5d6b7a');
      box(x + 0.12, y + 0.36, 0.22, 0.08, 0.08, 0.3, '#3c4148');
      box(x + 0.6, y + 0.36, 0.22, 0.08, 0.08, 0.3, '#3c4148');
      const cx = x + 0.4, cy = y + 0.4;
      isoEllipse(cx, cy, 0.42, 0.27, '#8a4a1c');
      const [a1, b1] = P(cx, cy, 0.42), [a2, b2] = P(cx, cy, 0.56);
      const rx = 0.27 * TW * 0.71;
      ctx.fillStyle = '#a85a22';
      ctx.fillRect(a1 - rx, b2, rx * 2, b1 - b2);
      isoEllipse(cx, cy, 0.56, 0.27, '#d9823b', '#7a3e14');
      isoEllipse(cx, cy, 0.56, 0.09, '#5a5f66');
      const ang = k * 5;
      const [mx, my] = P(cx, cy, 0.56);
      for (let j = 0; j < 3; j++) {
        const a = ang + j * 2.094;
        line(mx, my, mx + Math.cos(a) * rx * 0.85, my + Math.sin(a) * 0.27 * TH * 0.71 * 0.85, '#f3b27a', 1.6 * S);
      }
    } else if (id === 'circuit') {
      // Devre montaj: masa, yanıp sönen ledler ve gidip gelen robot kol
      box(x, y, 0, 0.8, 0.8, 0.3, '#3d4a57');
      poly([P(x + 0.1, y + 0.12, 0.301), P(x + 0.7, y + 0.12, 0.301), P(x + 0.7, y + 0.7, 0.301), P(x + 0.1, y + 0.7, 0.301)], '#1f7a45');
      for (let j = 0; j < 3; j++) {
        const [lx, ly] = P(x + 0.2 + j * 0.2, y + 0.6, 0.31);
        dot(lx, ly, 1.8 * S, on && Math.sin(t * 6 + j * 2) > 0 ? '#7dff9a' : '#145a30');
      }
      box(x + 0.02, y + 0.02, 0.3, 0.1, 0.1, 0.5, '#b9c2cc');
      const ax = x + 0.15 + (Math.sin(k * 4) * 0.5 + 0.5) * 0.45;
      const [p1x, p1y] = P(x + 0.07, y + 0.07, 0.8);
      const [p2x, p2y] = P(ax + 0.06, y + 0.38, 0.62);
      line(p1x, p1y, p2x, p2y, '#dfe5eb', 3 * S);
      box(ax, y + 0.32, 0.5, 0.12, 0.12, 0.12, '#f0a030');
    } else if (id === 'robot') {
      // Robot fabrikası: mavi ışıklı kapı ve anten
      box(x, y, 0, 0.8, 0.8, 0.62, '#4d6a8a');
      const pulse = on ? 0.55 + Math.sin(t * 4 * spd) * 0.25 : 0.15;
      poly([P(x + 0.18, y + 0.8, 0.02), P(x + 0.62, y + 0.8, 0.02), P(x + 0.62, y + 0.8, 0.42), P(x + 0.18, y + 0.8, 0.42)],
        'rgba(90,180,255,' + pulse + ')');
      for (let j = 0; j < 3; j++) {
        const [vx, vy] = P(x + 0.8, y + 0.2 + j * 0.2, 0.45);
        const [wx, wy] = P(x + 0.8, y + 0.2 + j * 0.2, 0.15);
        line(vx, vy, wx, wy, '#34485e', 2 * S);
      }
      box(x + 0.36, y + 0.36, 0.62, 0.08, 0.08, 0.3, '#9aa3ad');
      const [lx, ly] = P(x + 0.4, y + 0.4, 0.95);
      dot(lx, ly, 2.6 * S, Math.sin(t * 5) > 0 ? '#ff4040' : '#702020');
    }
  }

  /* ---------- Ürünler ve depo ---------- */
  function drawItem(id, x, y, z) {
    const c = ITEM_COLORS[id];
    if (id === 'ore') {
      const [px, py] = P(x, y, z + 0.08);
      ctx.beginPath();
      ctx.ellipse(px, py, 7 * S, 5 * S, 0, 0, Math.PI * 2);
      ctx.fillStyle = c; ctx.fill();
      dot(px - 2 * S, py - 2 * S, 2 * S, shade(c, 0.25));
    } else if (id === 'ingot') box(x - 0.13, y - 0.07, z, 0.26, 0.14, 0.08, c);
    else if (id === 'wire') {
      isoEllipse(x, y, z + 0.05, 0.1, c, shade(c, -0.4));
      isoEllipse(x, y, z + 0.05, 0.04, '#3a3f46');
    } else if (id === 'circuit') {
      box(x - 0.11, y - 0.11, z, 0.22, 0.22, 0.04, c);
      const [px, py] = P(x, y, z + 0.05);
      dot(px, py, 1.8 * S, '#f0c040');
    } else {
      box(x - 0.08, y - 0.08, z, 0.16, 0.16, 0.16, c);
      box(x - 0.05, y - 0.05, z + 0.16, 0.1, 0.1, 0.09, '#b9c2cc');
      const [px, py] = P(x, y + 0.05, z + 0.21);
      dot(px, py, 1.2 * S, '#7df');
    }
  }

  function crateCount(stock) {
    if (stock < 1) return 0;
    return Math.min(9, 1 + Math.floor(Math.log10(stock + 1) * 1.6));
  }

  function drawStock(i, st, t) {
    const s = STATIONS[i];
    const [x0, y0] = s.id === 'ore' ? pileSpot(st) : crateSpot(s);
    const n = crateCount(st.products[s.id].stock);
    if (s.id === 'ore') {
      const big = pileBig(st) ? 2 : 1;
      // Cevher yığını: her zaman biraz kaya var, dokunulunca toplanır
      const rocks = (pileBig(st) ? 12 : 4) + n * 2;
      const rs = 1234;
      let r = rs;
      const rr = () => { r = (r * 16807) % 2147483647; return (r - 1) / 2147483646; };
      for (let j = 0; j < rocks; j++) {
        const ring = Math.floor(j / 6);
        const a = rr() * Math.PI * 2;
        const dist = (0.1 + rr() * 0.3) * big;
        const [px, py] = P(x0 + 0.25 + Math.cos(a) * dist, y0 + 0.25 + Math.sin(a) * dist, ring * 0.1);
        ctx.beginPath();
        ctx.ellipse(px, py, (6 + rr() * 4) * S * (big > 1 ? 1.4 : 1), (4 + rr() * 3) * S * (big > 1 ? 1.4 : 1), rr(), 0, Math.PI * 2);
        ctx.fillStyle = j % 3 ? '#6e6052' : '#86786a';
        ctx.fill();
        dot(px - 1.5 * S, py - 1.5 * S, 1.6 * S, '#a59684');
      }
      return;
    }
    for (let j = 0; j < n; j++) {
      const col = j % 2, row = Math.floor(j / 2) % 2, lvl = Math.floor(j / 4);
      const bx = x0 + col * 0.26, by = y0 + row * 0.26;
      box(bx, by, lvl * 0.2, 0.24, 0.24, 0.2, '#9c7a4a');
      if (lvl === Math.floor((n - 1) / 4)) {
        const [px, py] = P(bx + 0.12, by + 0.12, lvl * 0.2 + 0.2);
        dot(px, py, 2.4 * S, ITEM_COLORS[s.id]);
      }
    }
  }

  /* ---------- İşçiler ---------- */
  // İşçiler istasyonun çevresindeki dikdörtgen yolda yürür: konum, yol üzerindeki u mesafesiyle tutulur.
  function perimeter(s) {
    const l = s.x - 1.25, r = s.x + 1.05, t = s.y - 1.25, b = s.y + 1.05;
    return { l, r, t, b, w: r - l, h: b - t, L: 2 * (r - l) + 2 * (b - t) };
  }

  function posOn(p, u) {
    u = ((u % p.L) + p.L) % p.L;
    if (u < p.w) return [p.l + u, p.t];
    u -= p.w;
    if (u < p.h) return [p.r, p.t + u];
    u -= p.h;
    if (u < p.w) return [p.r - u, p.b];
    u -= p.w;
    return [p.l, p.b - u];
  }

  function syncWorkers(st) {
    STATIONS.forEach((s, i) => {
      const m = st.products[s.id].machines;
      const want = !stationUnlocked(st, i) ? 0 : Math.min(m === 0 ? (i === 0 ? 1 : 0) : 1 + Math.floor(m / 3), 3);
      const list = workers[s.id] || (workers[s.id] = []);
      const p = perimeter(s);
      while (list.length < want) {
        const u = rnd() * p.L;
        list.push({ u, tu: u, x: 0, y: 0, wait: rnd() * 2, phase: rnd() * 6, seed: rnd() * 10,
          color: WORKER_COLORS[Math.floor(rnd() * WORKER_COLORS.length)], skin: SKINS[Math.floor(rnd() * SKINS.length)],
          moving: false, carry: false });
      }
      list.length = want;
    });
  }

  function updateWorkers(st, dt) {
    STATIONS.forEach((s) => {
      const p = perimeter(s);
      for (const w of workers[s.id] || []) {
        if (w.wait > 0) {
          w.wait -= dt;
          w.moving = false;
          if (w.wait <= 0) {
            w.tu = rnd() * p.L;
            w.carry = rnd() < 0.5;
          }
        } else {
          let diff = (((w.tu - w.u) % p.L) + p.L) % p.L;
          if (diff > p.L / 2) diff -= p.L;
          const step = 0.7 * dt;
          if (Math.abs(diff) <= step) {
            w.u = w.tu;
            w.moving = false;
            w.wait = 1 + rnd() * 2.5;
          } else {
            w.u += Math.sign(diff) * step;
            w.moving = true;
            w.phase += dt * 11;
          }
        }
        [w.x, w.y] = posOn(p, w.u);
      }
    });
  }

  function drawWorker(w, t) {
    const [sx, sy] = P(w.x, w.y, 0);
    const s = S * 0.95;
    const sw = w.moving ? Math.sin(w.phase) * 3 * s : 0;
    const bob = w.moving ? Math.abs(Math.sin(w.phase)) * 1.2 * s : 0;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 6 * s, 3 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fill();
    line(sx - 2 * s, sy - 8 * s, sx - 2 * s + sw, sy - 1 * s, '#2c3440', 2.6 * s);
    line(sx + 2 * s, sy - 8 * s, sx + 2 * s - sw, sy - 1 * s, '#2c3440', 2.6 * s);
    const top = sy - 18 * s - bob;
    rrect(sx - 4.5 * s, top, 9 * s, 11 * s, 2.5 * s, w.color);
    ctx.fillStyle = '#ffe36e';
    ctx.fillRect(sx - 4.5 * s, top + 5 * s, 9 * s, 1.6 * s);
    const working = !w.moving && w.wait > 0;
    const arm = working ? Math.sin(t * 10 + w.seed) * 3.5 * s : -sw * 0.7;
    if (w.carry && w.moving) {
      line(sx - 4.5 * s, top + 2 * s, sx - 2 * s, top - 1 * s, w.color, 2.4 * s);
      line(sx + 4.5 * s, top + 2 * s, sx + 2 * s, top - 1 * s, w.color, 2.4 * s);
      rrect(sx - 4 * s, top - 7 * s, 8 * s, 6 * s, 1 * s, '#9c7a4a');
    } else {
      line(sx - 4.5 * s, top + 2 * s, sx - 6 * s, top + 8 * s + arm, w.color, 2.4 * s);
      line(sx + 4.5 * s, top + 2 * s, sx + 6 * s, top + 8 * s - arm, w.color, 2.4 * s);
    }
    dot(sx, top - 4 * s, 4 * s, w.skin);
    ctx.beginPath();
    ctx.arc(sx, top - 5 * s, 4.6 * s, Math.PI, 0);
    ctx.fillStyle = '#f5c518';
    ctx.fill();
    ctx.fillRect(sx - 5.5 * s, top - 5.4 * s, 11 * s, 1.4 * s);
  }

  /* ---------- Bantlar ---------- */
  function drawBelt(i, t, on, spd) {
    const [[x1, y1], [x2, y2]] = beltPath(i);
    const alongX = i % 2 === 0;
    const w = 0.3;
    if (alongX) box(x1, y1 - w / 2, 0, x2 - x1, w, 0.1, '#30353c');
    else box(x1 - w / 2, y1, 0, w, y2 - y1, 0.1, '#30353c');
    const len = alongX ? x2 - x1 : y2 - y1;
    const off = on ? (t * 0.8 * spd) % 0.25 : 0;
    for (let d = off; d < len; d += 0.25) {
      const a = alongX ? P(x1 + d, y1 - w / 2 + 0.03, 0.101) : P(x1 - w / 2 + 0.03, y1 + d, 0.101);
      const b = alongX ? P(x1 + d, y1 + w / 2 - 0.03, 0.101) : P(x1 + w / 2 - 0.03, y1 + d, 0.101);
      line(a[0], a[1], b[0], b[1], '#4b525b', 1.4 * S);
    }
  }

  /* ---------- Güncelleme ---------- */
  function spawnItem(i, st) {
    if (items.length > 60) return;
    const s = STATIONS[i];
    const next = i + 1 < STATIONS.length && stationUnlocked(st, i + 1);
    if (next) {
      const [[x1, y1], [x2, y2]] = beltPath(i);
      items.push({ id: s.id, i, belt: true, x1, y1, x2, y2, p: 0, len: Math.abs(x2 - x1) + Math.abs(y2 - y1) });
    } else {
      const [cx, cy] = s.id === 'ore' ? pileSpot(st) : crateSpot(s);
      items.push({ id: s.id, i, belt: false, x1: s.x - 0.5, y1: s.y + 0.2, x2: cx + 0.25, y2: cy + 0.25, p: 0, len: 1 });
    }
  }

  function burst(x, y, z, color, n) {
    for (let j = 0; j < n; j++) {
      const a = rnd() * Math.PI * 2;
      parts.push({ x, y, z, vx: Math.cos(a) * (0.5 + rnd()), vy: Math.sin(a) * (0.5 + rnd()), vz: 1.5 + rnd() * 1.5, life: 0.7, color });
    }
  }

  function floatText(x, y, z, text, color) {
    floats.push({ x, y, z, text, color, life: 1.2 });
  }

  function update(st, dt, t) {
    STATIONS.forEach((s, i) => {
      const total = st.products[s.id].total;
      if (lastTotal[s.id] === undefined) { lastTotal[s.id] = total; return; }
      if (total > lastTotal[s.id] + 1e-9 && st.products[s.id].machines > 0) lastInc[s.id] = t;
      const whole = Math.floor(total + 1e-9) - Math.floor(lastTotal[s.id] + 1e-9);
      for (let j = 0; j < Math.min(whole, 3); j++) spawnItem(i, st);
      lastTotal[s.id] = total;
    });
    syncWorkers(st);
    updateWorkers(st, dt);
    for (const it of items) {
      const spd = speedOf(st, it.id);
      it.p += (it.belt ? 0.8 * spd / it.len : 1.6) * dt;
    }
    items = items.filter((it) => it.p < 1);
    for (const p of parts) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 6 * dt; p.life -= dt;
      if (p.z < 0) { p.z = 0; p.vz *= -0.3; }
    }
    parts = parts.filter((p) => p.life > 0);
    for (const f of floats) { f.z += dt * 0.9; f.life -= dt; }
    floats = floats.filter((f) => f.life > 0);
  }

  /* ---------- Sahne çizimi ---------- */
  function draw(st, t) {
    ctx.fillStyle = '#16191e';
    ctx.fillRect(0, 0, W, H);

    // Zemin
    for (let x = 0; x < WORLD; x++) {
      for (let y = 0; y < WORLD; y++) {
        poly([P(x, y, 0), P(x + 1, y, 0), P(x + 1, y + 1, 0), P(x, y + 1, 0)], (x + y) % 2 ? '#3b424b' : '#373e46', 'rgba(0,0,0,0.12)');
      }
    }
    // Arka duvarlar ve pencereler
    poly([P(0, 0, 0), P(WORLD, 0, 0), P(WORLD, 0, 1.4), P(0, 0, 1.4)], '#4a525c');
    poly([P(0, 0, 0), P(0, WORLD, 0), P(0, WORLD, 1.4), P(0, 0, 1.4)], '#414851');
    for (let k = 1; k < WORLD; k += 2) {
      poly([P(k, 0, 0.6), P(k + 0.9, 0, 0.6), P(k + 0.9, 0, 1.1), P(k, 0, 1.1)], '#7fb3d9');
      poly([P(0, k, 0.6), P(0, k + 0.9, 0.6), P(0, k + 0.9, 1.1), P(0, k, 1.1)], '#6fa0c4');
    }

    // İstasyon alanları
    STATIONS.forEach((s, i) => {
      const un = stationUnlocked(st, i);
      const c = [P(s.x - 1.1, s.y - 1.1, 0), P(s.x + 1.0, s.y - 1.1, 0), P(s.x + 1.0, s.y + 1.0, 0), P(s.x - 1.1, s.y + 1.0, 0)];
      ctx.lineWidth = 2 * S;
      ctx.setLineDash(un ? [] : [6 * S, 5 * S]);
      poly(c, un ? '#434b55' : 'rgba(0,0,0,0.15)', un ? '#e5b42a' : '#6c737c');
      ctx.setLineDash([]);
    });

    // Bantlar (zemine yakın, önce çizilir)
    STATIONS.forEach((s, i) => {
      if (i + 1 < STATIONS.length && stationUnlocked(st, i + 1)) {
        const on = st.products[s.id].machines > 0 && t - (lastInc[s.id] || -9) < 1.5;
        drawBelt(i, t, on || items.some((it) => it.i === i && it.belt), speedOf(st, s.id));
      }
    });

    // Derinliğe göre sıralanan nesneler
    const objs = [];
    STATIONS.forEach((s, i) => {
      if (!stationUnlocked(st, i)) return;
      const pr = st.products[s.id];
      const on = pr.machines > 0 && t - (lastInc[s.id] || -9) < 1.5;
      const spd = speedOf(st, s.id);
      const shown = Math.min(pr.machines, 4);
      for (let m = 0; m < shown; m++) {
        const mx = s.x + slots[m][0], my = s.y + slots[m][1];
        objs.push({ d: mx + my + 0.8, f: () => drawMachine(s.id, mx, my, t + m * 0.37, on, spd) });
      }
      const [cx, cy] = s.id === 'ore' ? pileSpot(st) : crateSpot(s);
      objs.push({ d: cx + cy + 0.5, f: () => drawStock(i, st, t) });
      for (const w of workers[s.id] || []) objs.push({ d: w.x + w.y + 0.05, f: () => drawWorker(w, t) });
    });
    for (const it of items) {
      const x = it.x1 + (it.x2 - it.x1) * it.p, y = it.y1 + (it.y2 - it.y1) * it.p;
      const z = it.belt ? 0.1 : 0.3 + Math.sin(it.p * Math.PI) * 0.7;
      objs.push({ d: x + y + 0.01, f: () => drawItem(it.id, x, y, z) });
    }
    objs.sort((a, b) => a.d - b.d);
    for (const o of objs) o.f();

    // Parçacıklar
    for (const p of parts) {
      const [px, py] = P(p.x, p.y, p.z);
      ctx.globalAlpha = Math.min(1, p.life * 2);
      dot(px, py, 2.4 * S, p.color);
    }
    ctx.globalAlpha = 1;

    // Etiketler
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    STATIONS.forEach((s, i) => {
      const p = getProduct(s.id);
      const pr = st.products[s.id];
      const un = stationUnlocked(st, i);
      let text = p.name;
      if (!un) text = '🔒 ' + p.name;
      else if (pr.machines > 4) text += ' ×' + pr.machines;
      else if (pr.machines === 0 && i > 0) text += ' · makine al';
      const [lx, ly] = P(s.x - 1.1, s.y - 1.1, 0);
      ctx.font = '600 ' + Math.round(12 * S * 1.15) + 'px system-ui, sans-serif';
      const tw = ctx.measureText(text).width + 12 * S;
      const yy = ly - 26 * S;
      rrect(lx - tw / 2, yy - 9 * S, tw, 18 * S, 9 * S, un ? 'rgba(20,22,26,0.8)' : 'rgba(20,22,26,0.55)');
      ctx.fillStyle = un ? '#f3efe6' : '#9aa0a8';
      ctx.fillText(text, lx, yy + 0.5);
    });
    // Başlangıç ipucu
    if (st.products.ore.total < 15) {
      const [hx, hy0] = P(pileSpot(st)[0] + 0.95, pileSpot(st)[1] + 0.95, 0);
      const hy = hy0 + 30 * S;
      const b = Math.sin(t * 5) * 3 * S;
      ctx.font = '700 ' + Math.round(14 * S * 1.15) + 'px system-ui, sans-serif';
      rrect(hx - 34 * S, hy - 22 * S + b, 68 * S, 20 * S, 10 * S, '#f0a030');
      ctx.fillStyle = '#1b1f24';
      ctx.fillText('Dokun!', hx, hy - 12 * S + b);
    }

    // Uçan yazılar
    ctx.font = '800 ' + Math.round(15 * S * 1.15) + 'px system-ui, sans-serif';
    for (const f of floats) {
      const [px, py] = P(f.x, f.y, f.z);
      ctx.globalAlpha = Math.min(1, f.life * 1.5);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(f.text, px, py);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, px, py);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Dokunma ---------- */
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    // Önce yerden biraz yüksekte (makinelerin gövdesi) dene, sonra zeminde.
    for (const z of [0.3, 0]) {
      const a = (sx - ox) / (TW / 2), b = (sy - oy + z * ZS) / (TH / 2);
      const wx = (a + b) / 2, wy = (b - a) / 2;
      const ore = STATIONS[0];
      const [cx, cy] = pileSpot(getState());
      const nearPile = Math.abs(wx - (cx + 0.25)) < 0.75 && Math.abs(wy - (cy + 0.25)) < 0.75;
      const nearOre = Math.abs(wx - ore.x) < 1.3 && Math.abs(wy - ore.y) < 1.3;
      if (nearPile || nearOre) {
        if (opts.onOre) opts.onOre();
        event('click', 'ore');
        return;
      }
      for (const s of STATIONS.slice(1)) {
        if (Math.abs(wx - s.x) < 1.3 && Math.abs(wy - s.y) < 1.3) {
          if (opts.onStation) opts.onStation(s.id);
          return;
        }
      }
    }
  });

  function event(type, id, amount) {
    const i = STATIONS.findIndex((s) => s.id === id);
    const s = STATIONS[i];
    if (type === 'click') {
      const [cx, cy] = pileSpot(getState());
      burst(cx + 0.25, cy + 0.25, 0.3, '#9a8a7a', 5);
      floatText(cx + 0.25, cy + 0.25, 0.6, '+1', '#f3efe6');
    } else if (type === 'sell') {
      floatText(s.x - 0.2, s.y - 0.2, 1.1, '+' + formatNumber(amount) + ' ₺', '#ffd166');
    } else if (type === 'buy') {
      const st = getState();
      const m = Math.min(st.products[id].machines, 4) - 1;
      const sl = slots[Math.max(0, m)];
      burst(s.x + sl[0] + 0.4, s.y + sl[1] + 0.4, 0.5, '#f3efe6', 12);
    } else if (type === 'speed') {
      floatText(s.x - 0.2, s.y - 0.2, 1.1, 'Hız +%50', '#ffb067');
      burst(s.x - 0.1, s.y - 0.1, 0.6, '#ffb067', 10);
    }
  }

  function frame(now) {
    const t = now / 1000;
    const dt = Math.min(0.05, Math.max(0, t - lastT));
    lastT = t;
    if (W && H) {
      const st = getState();
      update(st, dt, t);
      draw(st, t);
    }
    requestAnimationFrame(frame);
  }

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
  }
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame((now) => { lastT = now / 1000; frame(now); });

  return { event, screenOf: P };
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
