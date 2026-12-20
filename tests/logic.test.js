'use strict';
// Çalıştırma: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');

const T0 = 1_700_000_000_000;

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function near(a, b, eps = 1e-6) {
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b} bekleniyordu`);
}

test('yeni oyun boş başlar, sadece cevher açıktır', () => {
  const s = G.createState(T0);
  assert.equal(s.money, 0);
  assert.equal(G.isUnlocked(s, 'ore'), true);
  for (const id of ['ingot', 'wire', 'circuit', 'robot']) assert.equal(G.isUnlocked(s, id), false);
});

test('satış fiyatları zincir boyunca artar', () => {
  for (let i = 1; i < G.PRODUCTS.length; i++) {
    assert.ok(G.PRODUCTS[i].price > G.PRODUCTS[i - 1].price);
  }
  assert.deepEqual(G.PRODUCTS.map((p) => p.id), ['ore', 'ingot', 'wire', 'circuit', 'robot']);
});

test('elle tıklama cevher verir, satınca para gelir', () => {
  const s = G.createState(T0);
  for (let i = 0; i < 12; i++) G.clickOre(s);
  assert.equal(s.products.ore.stock, 12);
  assert.equal(s.products.ore.total, 12);
  assert.equal(G.sell(s, 'ore'), 12);
  assert.equal(s.money, 12);
  assert.equal(s.products.ore.stock, 0);
  assert.equal(G.sell(s, 'ore'), 0, 'boş stok satılamaz');
});

test('satış sadece tam adetleri satar', () => {
  const s = G.createState(T0);
  s.products.ore.stock = 3.7;
  assert.equal(G.sell(s, 'ore'), 3);
  near(s.products.ore.stock, 0.7);
});

test('makine alımı: para yetmezse olmaz, alınca fiyat artar', () => {
  const s = G.createState(T0);
  s.money = 9;
  assert.equal(G.buyMachine(s, 'ore'), false);
  assert.equal(s.products.ore.machines, 0);
  s.money = 100;
  const c1 = G.machineCost(s, 'ore');
  assert.equal(c1, 10);
  assert.equal(G.buyMachine(s, 'ore'), true);
  assert.equal(s.money, 90);
  assert.equal(s.products.ore.machines, 1);
  const c2 = G.machineCost(s, 'ore');
  assert.ok(c2 > c1, 'fiyat artmalı');
  assert.equal(c2, Math.ceil(10 * G.MACHINE_COST_GROWTH));
});

test('kilitli ürünün makinesi alınamaz', () => {
  const s = G.createState(T0);
  s.money = 1e9;
  assert.equal(G.buyMachine(s, 'ingot'), false);
  assert.equal(s.money, 1e9);
});

test('hız yükseltmesi: makine gerekir, üretimi katlar, fiyat artar', () => {
  const s = G.createState(T0);
  s.money = 10000;
  assert.equal(G.buySpeed(s, 'ore'), false, 'makine yokken alınamaz');
  G.buyMachine(s, 'ore');
  const r0 = G.productionRate(s, 'ore');
  const c0 = G.speedCost(s, 'ore');
  assert.equal(G.buySpeed(s, 'ore'), true);
  near(G.productionRate(s, 'ore'), r0 * G.SPEED_MULT);
  assert.ok(G.speedCost(s, 'ore') > c0);
  s.money = 0;
  assert.equal(G.buySpeed(s, 'ore'), false, 'para yetmezse alınamaz');
});

test('makine kendi kendine üretir', () => {
  const s = G.createState(T0);
  s.products.ore.machines = 3;
  G.advance(s, 10);
  near(s.products.ore.stock, 30);
  near(s.products.ore.total, 30);
});

test('zincir: üst makine alttaki ürünü tüketir, girdi yoksa üretmez', () => {
  const s = G.createState(T0);
  s.products.ore.total = 50; // külçeyi aç
  s.products.ingot.machines = 1; // 0.5 külçe/sn, 2 cevher/külçe
  G.tick(s, 10);
  assert.equal(s.products.ingot.stock, 0, 'cevher yokken külçe olmaz');

  s.products.ore.stock = 100;
  G.tick(s, 10); // 5 külçe, 10 cevher
  near(s.products.ingot.stock, 5);
  near(s.products.ore.stock, 90);

  s.products.ore.stock = 3; // sadece 1,5 külçelik cevher
  G.tick(s, 10);
  near(s.products.ingot.stock, 6.5);
  near(s.products.ore.stock, 0);
});

test('yeni ürünler önceki ürün yeterince üretilince açılır', () => {
  const s = G.createState(T0);
  for (let i = 0; i < 49; i++) G.clickOre(s);
  assert.equal(G.isUnlocked(s, 'ingot'), false);
  G.clickOre(s);
  assert.equal(G.isUnlocked(s, 'ingot'), true);
  // satış açılmayı geri almaz (toplam üretime bakılır)
  G.sell(s, 'ore');
  assert.equal(G.isUnlocked(s, 'ingot'), true);
  assert.equal(G.isUnlocked(s, 'wire'), false);
  s.products.ingot.total = G.getProduct('wire').unlockAt;
  assert.equal(G.isUnlocked(s, 'wire'), true);
});

test('tam zincir uzun sürede robot üretir', () => {
  const s = G.createState(T0);
  for (const id of ['ore', 'ingot', 'wire', 'circuit', 'robot']) s.products[id].machines = 1;
  s.products.ore.machines = 200;
  s.products.ingot.machines = 100;
  s.products.wire.machines = 50;
  s.products.circuit.machines = 20;
  G.advance(s, 3600);
  for (const p of G.PRODUCTS) assert.ok(s.products[p.id].total > 0, p.id + ' üretilmeli');
  assert.ok(s.products.robot.stock >= 1);
  for (const p of G.PRODUCTS) assert.ok(s.products[p.id].stock >= 0, 'stok eksiye düşmemeli');
});

test('kaydet ve yükle durumu korur', () => {
  const st = memStorage();
  const s = G.createState(T0);
  s.money = 1234.5;
  s.products.ore.machines = 4;
  s.products.ore.speedLvl = 2;
  s.products.ore.stock = 17;
  s.products.ore.total = 80;
  assert.equal(G.saveGame(s, st, T0 + 5000), true);
  const l = G.loadGame(st, T0 + 5000);
  assert.equal(l.money, 1234.5);
  assert.deepEqual(l.products.ore, { stock: 17, total: 80, machines: 4, speedLvl: 2 });
  assert.equal(l.lastTime, T0 + 5000);
  assert.equal(G.isUnlocked(l, 'ingot'), true);
});

test('kayıt yoksa ya da bozuksa yeni oyun başlar', () => {
  const st = memStorage();
  assert.equal(G.loadGame(st, T0).money, 0);
  st.setItem(G.SAVE_KEY, '{bozuk json');
  assert.equal(G.loadGame(st, T0).money, 0);
  st.setItem(G.SAVE_KEY, JSON.stringify({ money: -5, products: { ore: { machines: 'x' } } }));
  const l = G.loadGame(st, T0);
  assert.equal(l.money, 0);
  assert.equal(l.products.ore.machines, 0);
});

test('çevrimdışı ilerleme: geçen süre kadar üretim eklenir', () => {
  const st = memStorage();
  const s = G.createState(T0);
  s.products.ore.machines = 2;
  G.saveGame(s, st, T0);
  const l = G.loadGame(st, T0 + 60 * 60 * 1000); // 1 saat sonra açıldı
  const r = G.applyOffline(l, T0 + 60 * 60 * 1000);
  near(r.seconds, 3600);
  near(l.products.ore.stock, 7200, 1e-3);
  near(r.gains.ore, 7200, 1e-3);
  assert.equal(l.lastTime, T0 + 60 * 60 * 1000);
});

test('çevrimdışı: saat geriye gitmişse kazanç olmaz', () => {
  const st = memStorage();
  const s = G.createState(T0);
  s.products.ore.machines = 2;
  G.saveGame(s, st, T0);
  const l = G.loadGame(st, T0 - 10000);
  const r = G.applyOffline(l, T0 - 10000);
  assert.equal(r.seconds, 0);
  assert.equal(l.products.ore.stock, 0);
});

test('büyük sayı biçimi', () => {
  assert.equal(G.formatNumber(0), '0');
  assert.equal(G.formatNumber(999), '999');
  assert.equal(G.formatNumber(999.9), '999');
  assert.equal(G.formatNumber(1000), '1K');
  assert.equal(G.formatNumber(1234), '1,2K');
  assert.equal(G.formatNumber(3_400_000), '3,4M');
  assert.equal(G.formatNumber(999_999), '999,9K');
  assert.equal(G.formatNumber(2.5e9), '2,5B');
  assert.equal(G.formatNumber(7.1e12), '7,1T');
  assert.equal(G.formatNumber(0.5, 2), '0,5');
  assert.equal(G.formatNumber(-1500), '-1,5K');
});
