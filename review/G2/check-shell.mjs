// node review/G2/check-shell.mjs
// 共通入口だけの検査。個別 WP の実画面・投稿規則の検収とは分ける。
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const fixture = `
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Journey } from './g2/Journey.tsx';
import { CAST } from '@yoribi/art';
import { Day as LiveDay } from './g2/Day.tsx';
import './base.css';
const seats = CAST.map((look,i) => ({ look, name: look.name, id: String(i) }));
function Arrival({onArrive}) {
  return <button onClick={() => onArrive(seats,'4')}>到着</button>;
}
function Day(props) {
  const {cast,active,mode,onNight,backToFire,today} = props;
  const [photos,set] = useState([]);
  if (location.search.startsWith('?scroll')) {
    if (mode === 'today') return <LiveDay {...props}/>;
    return <button onClick={()=>{
      for(const beat of ['B01','B02','B03']) {
        const ids = beat === 'B02' ? ['1'] : ['0','1','4'];
        for(const id of ids) today.post(beat,{seatId:id,photo:Number(id),caption:'浜'},0);
      }
      today.endDay(1);
      onNight();
    }}>夜へ</button>;
  }
  if (!active) return null;
  return <section>
    <output>{cast.seats.find(s=>s.look.self).id}/{photos.join(',')}</output>
    <button onClick={()=>set(p=>[...p,mode])}>置く</button>
    {mode==='day' ? <button onClick={onNight}>夜へ</button> : <button onClick={backToFire}>戻る</button>}
  </section>;
}
function Night({cast,active,openToday}) {
  const [note,set] = useState('');
  return active && <section>
    <output>{cast.selfId}</output>
    <input value={note} onChange={e=>set(e.target.value)}/>
    <button onClick={openToday}>絵巻</button>
  </section>;
}
createRoot(document.getElementById('root')).render(<Journey Arrival={Arrival} Day={Day} Night={Night}/>);
`;

let mock = false;
const server = await createServer({
  optimizeDeps: { entries: ['index.html'], include: ['react-dom/client'] },
  root: fileURLToPath(new URL('../../apps/web/', import.meta.url)),
  server: { host: '127.0.0.1', port: 5186, strictPort: true, hmr: false },
  plugins: [{
    name: 'g2-shell-test',
    enforce: 'pre',
    load(id) {
      if (mock && id.endsWith('/src/main.tsx')) return fixture;
    },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(15000);
  const url = 'http://127.0.0.1:5186/lab/g2';
  await page.goto(url);
  await page.locator('#root > *').first().waitFor();
  const pending = page.getByText('G2 接続待ち');
  if (await pending.isVisible()) {
    console.log(await pending.innerText());
    await page.screenshot({ path: fileURLToPath(new URL('pending.png', import.meta.url)) });
  }
  mock = true;
  server.moduleGraph.invalidateAll();
  await page.reload();
  const click = name => page.getByRole('button', {name}).click();
  const output = () => page.locator('output:visible').innerText();
  await click('到着');
  assert.equal(await output(), '4/');
  await click('置く');
  await click('夜へ');
  assert.equal(await output(), '4');
  await page.getByRole('textbox').fill('波');
  await click('絵巻');
  assert.equal(await output(), '4/day');
  await click('置く');
  await click('戻る');
  assert.equal(await page.getByRole('textbox').inputValue(), '波');
  await click('絵巻');
  assert.equal(await output(), '4/day,today');
  await click('戻る');
  assert.deepEqual(errors, []);
  console.log('PASS Journey (fixture only)');
  const bench = process.argv.includes('--bench');
  if (bench) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    page.setDefaultTimeout(120000);
  }
  await page.goto(url + '?scroll' + (bench ? '&bench=60' : ''));
  await click('到着');
  await click('夜へ');
  await click('絵巻');
  await page.waitForFunction(() => document.documentElement.dataset.ready && window.__day1);
  const shot = name => page.screenshot({path: fileURLToPath(new URL(name+'.png', import.meta.url))});
  await page.waitForFunction(() => window.__day1.state().progress === 1);
  if (bench) {
    const report = await page.evaluate(() => window.__captureReport);
    assert.ok(Number.isFinite(report.frameMs.p95));
    console.log(JSON.stringify({ cpu: 4, frames: 60, ...report.frameMs, progress: report.progress }));
  } else {
  await page.waitForTimeout(1300);
  await shot('scroll');
  console.log(await page.evaluate(() => window.__day1.state()));
  await page.mouse.click(278, 345);
  await shot('tap');
  const opened = await page.evaluate(() => window.__day1.state().ui.open);
  await click('火へ戻る');
  await page.getByRole('button',{name:'絵巻'}).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS WP-05 scroll mount and return (fixture night)');
  assert.ok(opened, 'B02 で仲間の投稿後に写真選択が開かない');
  }
} finally {
  await browser?.close();
  await server.close();
}
