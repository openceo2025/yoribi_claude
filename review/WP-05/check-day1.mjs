import { chromium } from 'playwright';

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));
const cdp = await context.newCDPSession(page);
await page.goto('http://localhost:5180/lab/day1', { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, {
  timeout: 60000,
});
const state = () => page.evaluate(() => window.__day1.state());
const snap = () => page.evaluate(() => window.__day1.today());
const scale = 390 / 1080;
const offY = (844 - 1920 * scale) / 2;
const css = (dx, dy) => [dx * scale, dy * scale + offY];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function swipe(dyDesign, ms = 110) {
  const [x, y0] = css(540, dyDesign < 0 ? 1500 : 900);
  const dy = dyDesign * scale;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: y0, id: 1 }],
  });
  const n = 6;
  for (let i = 1; i <= n; i++) {
    await sleep(ms / n);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y0 + (dy * i) / n, id: 1 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function swipeUntil(expected, dy, label) {
  for (let k = 0; k < 5; k++) {
    await sleep(1200);
    const st = await state();
    if (Math.abs(st.progress - expected) < 1e-3 && st.target === expected) {
      if (label) console.log(label, 'progress', st.progress, 'target', st.target);
      return st;
    }
    await swipe(dy, 95);
  }
  const st = await state();
  if (label) console.log(label, 'progress', st.progress, 'target', st.target);
  return st;
}

async function tapDesign(dx, dy) {
  // 紙芝居が止まってから触る
  for (let k = 0; k < 40; k++) {
    const st = await state();
    if (Math.abs(st.progress - Math.round(st.progress)) < 1e-3) break;
    await sleep(150);
  }
  const [x, y] = css(dx, dy);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, id: 1 }],
  });
  await sleep(30);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

console.log('initial', JSON.stringify(await state()));
await sleep(7500);
console.log('after sim', 'simPosts', (await state()).sim, 'B01', (await snap()).beats[0].posts.length, 'canAdv', JSON.stringify((await state()).canAdvance));

// flick while insufficient -> blocked
await swipe(-600, 120);
await sleep(1600);
console.log('flick blocked progress', (await state()).progress);

// tap slot 2 of B01
await tapDesign(935, 835);
await sleep(300);
console.log('picker open', (await state()).ui.open, 'input', await page.locator('input[type=text]').count());
const input = page.locator('input[type=text]');
await input.fill('あ'.repeat(45));
console.log('typed 45 -> length', [...(await input.inputValue())].length);
await input.fill('画面');
console.log('ui count', (await state()).ui.count);
await page.screenshot({ path: 'review/WP-05/b01-picker-typed.png' });
await tapDesign(270, 740); // option 0
await sleep(150);
await tapDesign(710, 1360); // place
await sleep(500);
console.log('after self post: B01 count', (await snap()).beats[0].posts.length, 'canAdv', JSON.stringify((await state()).canAdvance), 'posts', JSON.stringify((await snap()).beats[0].posts.map((p) => [p.seatId, p.photo, p.caption])));

// quick swipe up to B02
await swipe(-520, 110);
await sleep(1600);
console.log('after swipe to B02 progress', (await state()).progress, 'target', (await state()).target);

// B02: teammate may or may not have filled yet; check
let b02 = (await snap()).beats[1];
console.log('B02 posts on arrival', JSON.stringify(b02.posts.map((p) => [p.seatId, p.photo, p.caption])));

// B02: 仲間が満たしていても（0 枚でも）、枠を触って本人が後から置ける
await tapDesign(770, 745);
await sleep(300);
console.log('B02 picker open (filled or empty)', (await state()).ui.open);
await page.locator('input[type=text]').fill('鍵');
await tapDesign(270, 920); // option 3
await sleep(120);
await tapDesign(710, 1360);
await sleep(500);
b02 = (await snap()).beats[1];
console.log('B02 after self post', JSON.stringify(b02.posts.map((p) => [p.seatId, p.photo, p.caption])), 'canAdv', JSON.stringify((await state()).canAdvance));

// swipe to B03
await swipe(-560, 100);
await swipeUntil(2, -560, 'after swipe to B03');
// wait for sim on B03 (2 posts)
await sleep(5500);
let b03 = (await snap()).beats[2];
console.log('B03 posts after wait', JSON.stringify(b03.posts.map((p) => [p.seatId, p.photo, p.caption])), 'canAdv', JSON.stringify((await state()).canAdvance));
// tap an already-filled frame (later post) if self hasn't posted to B03
if (b03.posts.length < 3) {
  await tapDesign(565, 870);
  await sleep(300);
  console.log('B03 later-post picker', (await state()).ui.open);
  await page.locator('input[type=text]').fill('ペン');
  await tapDesign(810, 740); // option 5? index 5 is (810, 740)
  await sleep(120);
  await tapDesign(710, 1360);
  await sleep(500);
  b03 = (await snap()).beats[2];
  console.log('B03 after self later post', JSON.stringify(b03.posts.map((p) => [p.seatId, p.photo, p.caption])), 'canAdv', JSON.stringify((await state()).canAdvance));
}
// swipe to today page
await swipe(-560, 100);
const last = await swipeUntil(3, -560, 'after swipe to today');
console.log('snap ended', (await snap()).ended);
// swipe again -> cannot go past last
await swipe(-520, 110);
await sleep(1200);
console.log('after extra swipe progress', (await state()).progress);
// swipe back down to B03 and B02 (revisit)
await swipe(560, 100);
await swipeUntil(2, 560, 'back down to B03');
await swipe(560, 100);
await swipeUntil(1, 560, 'back down to B02');
console.log('errors', JSON.stringify(errors));
await browser.close();
