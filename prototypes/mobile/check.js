// Playwright check of the Mobil prototype: screenshots + "does the loop stop" measurements.
const { chromium } = require('playwright');
const OUT = process.argv[2];
const URL = 'http://127.0.0.1:8765/index.html';

async function page(browser, { scheme, reduced, dpr = 2 }) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: dpr,
    hasTouch: true,
    isMobile: true,
    colorScheme: scheme,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const requests = [];
  p.on('request', (r) => requests.push(r.url()));
  await p.goto(URL);
  await p.evaluate(() => document.fonts.ready);
  return { p, ctx, errors, requests };
}

// A touch drag through the CDP so it is a real touch sequence.
async function swipe(p, from, to, steps = 12, ms = 160) {
  const cdp = await p.context().newCDPSession(p);
  const pt = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.x, from.y) });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x, y) });
    await p.waitForTimeout(ms / steps);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function longPress(p, at, ms = 700) {
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y, id: 1 }] });
  await p.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function waitRest(p, timeout = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await p.evaluate(() => ({ ...window.__mobile }));
    if (!s.running) return { ...s, waitedMs: Date.now() - t0 };
    await p.waitForTimeout(50);
  }
  return { ...(await p.evaluate(() => ({ ...window.__mobile }))), timedOut: true };
}

async function pieceCenter(p, index) {
  return p.evaluate((i) => {
    const g = document.querySelectorAll('.piece')[i];
    const r = g.querySelector('path').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: g.getAttribute('aria-label') };
  }, index);
}

(async () => {
  const browser = await chromium.launch();
  const report = {};
  for (const scheme of ['light', 'dark']) {
    for (const reduced of [false, true]) {
      const tag = `${scheme}${reduced ? '-reduced' : ''}`;
      const { p, ctx, errors, requests } = await page(browser, { scheme, reduced });
      const r = (report[tag] = {});
      r.initial = await p.evaluate(() => ({ ...window.__mobile }));
      await p.screenshot({ path: `${OUT}/${tag}-1-rest.png` });

      // Swirl through the mobile.
      const stage = await p.locator('#svg').boundingBox();
      const b0 = await pieceCenter(p, 0);
      await swipe(p, { x: stage.x + 10, y: b0.y - 30 }, { x: stage.x + stage.width - 10, y: b0.y + 40 }, 16, 450);
      await p.waitForTimeout(120);
      if (!reduced) await p.screenshot({ path: `${OUT}/${tag}-2-swaying.png` });
      r.afterSwirl = await waitRest(p);
      // Frames keep not counting once still?
      const f0 = await p.evaluate(() => window.__mobile.frames);
      await p.waitForTimeout(600);
      r.framesWhileIdle = (await p.evaluate(() => window.__mobile.frames)) - f0;

      // Tap the largest piece: the sheet.
      const big = await pieceCenter(p, 0);
      await p.touchscreen.tap(big.x, big.y);
      await p.waitForTimeout(400);
      r.sheet = await p.evaluate(() => [document.getElementById('sheet-title').textContent, document.getElementById('sheet-amount').textContent, document.getElementById('sheet-meta').textContent]);
      await p.screenshot({ path: `${OUT}/${tag}-3-sheet.png` });
      await p.click('#sheet-close');
      await p.waitForTimeout(300);

      // Long press the second piece: snip.
      const second = await pieceCenter(p, 1);
      await longPress(p, second);
      await p.waitForTimeout(reduced ? 50 : 60);
      if (!reduced) await p.screenshot({ path: `${OUT}/${tag}-4-snipping.png` });
      r.afterSnip = await waitRest(p);
      r.whatif = await p.evaluate(() => ['total-label', 'total', 'compare'].map((id) => document.getElementById(id).textContent));
      await p.screenshot({ path: `${OUT}/${tag}-5-snipped.png` });

      // List view.
      await p.click('#view-list');
      await p.waitForTimeout(100);
      await p.screenshot({ path: `${OUT}/${tag}-6-list.png`, fullPage: true });
      await p.click('#view-mobile');

      r.overflowX = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      // Previous month: the mobile rebuilds at rest.
      await p.click('#prev');
      r.prevMonth = await p.evaluate(() => [document.getElementById('month-title').textContent, document.getElementById('total').textContent, window.__mobile.running]);
      r.errors = errors;
      r.thirdParty = requests.filter((u) => !u.startsWith('http://127.0.0.1:8765/'));
      await ctx.close();
    }
  }
  // Desktop with a mouse: drag moves it, then it stops; keyboard focus on a piece.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(URL);
  const box = await p.locator('#svg').boundingBox();
  const b0 = await pieceCenter(p, 0);
  await p.mouse.move(box.x + 5, b0.y);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width - 5, b0.y + 20, { steps: 15 });
  await p.mouse.up();
  report.desktop = { moving: await p.evaluate(() => window.__mobile.running), rest: await waitRest(p) };
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
  report.desktop.focused = await p.evaluate(() => document.activeElement.getAttribute('aria-label'));
  await p.screenshot({ path: `${OUT}/desktop-keyboard-focus.png` });
  await browser.close();
  console.log(JSON.stringify(report, null, 1));
})();
