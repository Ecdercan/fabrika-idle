'use strict';
// Gerçek tarayıcıda (Playwright + Chromium) duman testi. Çalıştırma: node --test tests/
// Playwright kurulu değilse bu test atlanır.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* yok */ }

const url = 'file://' + path.resolve(__dirname, '..', 'index.html');

test('tarayıcıda tıklama, satış, makine alma ve kayıt çalışır', { skip: !playwright && 'playwright yok' }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);

    for (let i = 0; i < 15; i++) await page.click('#click-btn');
    await page.click('.card[data-id="ore"] [data-act="sell"]');
    assert.equal(await page.textContent('#money'), '15 ₺');

    await page.click('.card[data-id="ore"] [data-act="machine"]');
    assert.equal(await page.textContent('#money'), '5 ₺');
    assert.equal(await page.textContent('.card[data-id="ore"] [data-f="machines"]'), '1');

    // Külçe kartı kilitli görünür, tel kartı gizlidir
    assert.equal(await page.isVisible('.card[data-id="ingot"] .locked-part'), true);
    assert.equal(await page.isVisible('.card[data-id="wire"]'), false);

    // Sayfayı kapatırken kaydedilmeli
    await page.close({ runBeforeUnload: true });
    const page2 = await ctx.newPage();
    page2.on('pageerror', (e) => errors.push(e.message));
    await page2.goto(url);
    const st = await page2.evaluate(() => window.__game.state);
    assert.equal(st.products.ore.machines, 1);
    assert.equal(st.money, 5);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('fabrika sahnesi çizilir, hareket eder ve cevher yığınına dokunmak cevher verir', { skip: !playwright && 'playwright yok' }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Makineli bir kayıtla aç ki sahnede üretim olsun
    await page.addInitScript(() => {
      if (sessionStorage.getItem('kuruldu')) return;
      sessionStorage.setItem('kuruldu', '1');
      localStorage.setItem('fabrikaIdleKayit', JSON.stringify({ money: 0, lastTime: Date.now(), products: {
        ore: { stock: 0, total: 100, machines: 5, speedLvl: 0 }, ingot: { stock: 0, total: 0, machines: 2, speedLvl: 0 } } }));
    });
    await page.goto(url);
    await page.waitForTimeout(500);

    const snap = () => page.evaluate(() => {
      const c = document.getElementById('scene');
      return c.toDataURL();
    });
    const a = await snap();
    await page.waitForTimeout(700);
    const b = await snap();
    assert.notEqual(a, b, 'sahne canlı olmalı (kareler değişmeli)');

    // Sahnede renkli piksel var mı (boş değil)
    const colorful = await page.evaluate(() => {
      const c = document.getElementById('scene');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4 * 50) if (Math.abs(d[i] - d[i + 2]) > 40) n++;
      return n;
    });
    assert.ok(colorful > 50, 'sahnede makineler çizilmiş olmalı');

    // Kazıcılar varken cevher yığını istasyonun solundadır; yığına dokun
    const pos = await page.evaluate(() => {
      const [x, y] = window.__game.scene.screenOf(1.5 - 1.85 + 0.25, 1.5 + 0.45 + 0.25, 0);
      const r = document.getElementById('scene').getBoundingClientRect();
      return { x: x + r.left, y: y + r.top + window.scrollY };
    });
    const before = await page.evaluate(() => window.__game.state.products.ore.total);
    await page.mouse.click(pos.x, pos.y - (await page.evaluate(() => window.scrollY)));
    const after = await page.evaluate(() => window.__game.state.products.ore.total);
    assert.ok(after - before >= 1 && after - before < 2, `dokunuş 1 cevher eklemeli (${before} -> ${after})`);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
