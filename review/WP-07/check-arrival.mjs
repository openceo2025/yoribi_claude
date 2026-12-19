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
const scale = 390 / 1080;
const offY = (844 - 1920 * scale) / 2;
const css = (dx, dy) => [dx * scale, dy * scale + offY];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const astate = () => page.evaluate(() => window.__arrival.state());
async function clickDesign(dx, dy) {
  const [x, y] = css(dx, dy);
  await page.mouse.click(x, y);
}
async function ready() {
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, {
    timeout: 60000,
  });
}
async function waitPhase(ph, timeout = 15000) {
  await page.waitForFunction(
    (p) => window.__arrival?.state?.().phase === p,
    ph,
    { timeout },
  );
}
async function runPath(mode) {
  await page.goto('http://localhost:5180/lab/arrival?reset=1', { waitUntil: 'load' });
  await ready();
  console.log(`[${mode}] initial`, JSON.stringify((await astate()).phase));
  await waitPhase('strand');
  console.log(`[${mode}] strand reached`, JSON.stringify((await astate()).phase));
  await sleep(400);
  // tap the white figure area to reveal
  await clickDesign(470, 1700);
  await waitPhase('reveal', 3000);
  console.log(`[${mode}] touch -> reveal`);
  await waitPhase('name', 8000);
  const input = page.locator('input[type=text]');
  console.log(`[${mode}] name panel input count`, await input.count());
  await input.fill('あ'.repeat(15));
  console.log(`[${mode}] typed 15 -> length`, [...(await input.inputValue())].length);
  await input.fill('しお');
  await page.screenshot({ path: `review/WP-07/arrival-name-${mode}.png` });
  await clickDesign(540, 1120); // これで いい
  await waitPhase('region', 4000);
  const input2 = page.locator('input[type=text]');
  if (mode === 'hide') {
    console.log(`[${mode}] region panel input count`, await input2.count());
    await clickDesign(300, 1120); // 見せない
  } else {
    await input2.fill('北海道');
    await page.screenshot({ path: `review/WP-07/arrival-region-${mode}.png` });
    await clickDesign(660, 1120); // 見せる
  }
  await waitPhase('shore', 4000);
  const st1 = await astate();
  const me1 = st1.seats.find((s) => s.id === 'seat-2');
  console.log(
    `[${mode}] shore profile`,
    JSON.stringify({
      name: st1.profile.name,
      hidden: st1.profile.hiddenRegion,
      publicRegion: st1.profile.publicRegion ?? null,
    }),
  );
  console.log(
    `[${mode}] seats`,
    JSON.stringify(
      st1.seats.map((s) => ({
        id: s.id,
        name: s.name,
        self: s.self,
        publicRegion: s.publicRegion,
      })),
    ),
  );
  console.log(
    `[${mode}] self has look & self flag`,
    JSON.stringify({ selfFlag: me1?.self, lookSelf: me1?.look?.self, skin: me1?.look?.skin }),
  );
  const lookBefore = JSON.stringify(me1?.look);
  await page.screenshot({ path: `review/WP-07/arrival-shore-${mode}.png` });
  // reload (without reset) -> saved record -> same look/name/region
  await page.goto('http://localhost:5180/lab/arrival', { waitUntil: 'load' });
  await ready();
  const st2 = await astate();
  const me2 = st2.seats.find((s) => s.id === 'seat-2');
  console.log(
    `[${mode}] reload phase`,
    st2.phase,
    'same look',
    JSON.stringify(me2?.look) === lookBefore,
    'name',
    st2.profile.name,
    'publicRegion',
    me2?.publicRegion ?? null,
    'lookSelf',
    me2?.look?.self,
  );
  return st2;
}
const hideState = await runPath('hide');
// hidden path must not leak any region text in seats JSON
console.log('hide seats JSON has no 北海道:', !JSON.stringify(hideState.seats).includes('北海道'));
const showState = await runPath('show');
// after show path reload -> click 1日目へ -> day1 handoff
await clickDesign(560, 1810);
await sleep(1500);
const handoff = await page.evaluate(() => ({
  hasDay1: typeof window.__day1 !== 'undefined',
  day1: typeof window.__day1 !== 'undefined' ? window.__day1.state() : null,
  today: typeof window.__day1 !== 'undefined' ? window.__day1.today() : null,
}));
console.log('handoff to day1', JSON.stringify({ hasDay1: handoff.hasDay1, state: handoff.day1 }));
if (handoff.today) {
  console.log(
    'day1 today beats opened',
    JSON.stringify(handoff.today.beats.map((b) => [b.id, b.opened, b.posts.length])),
  );
}
await page.screenshot({ path: 'review/WP-07/arrival-to-b01.png' });
console.log('errors', JSON.stringify(errors));
await browser.close();
