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
