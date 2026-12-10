import { describe, expect, it } from 'vitest';
import {
  breakLines,
  breakLinesByChar,
  phraseUnits,
  wordUnits,
  Camera,
  clampCenter,
  clusters,
  followPath,
  interpolate,
  Light,
  LightField,
  lerpColor,
  NO_START,
  YSortGroup,
  Group,
} from '../src/index.ts';

const view = { x: 0, y: -208, width: 1080, height: 2337 };
const world = { x: 0, y: 0, width: 3240, height: 5760 };

describe('Camera', () => {
  it('世界の端で止まる（見えている範囲が世界の外に出ない）', () => {
    expect(clampCenter(0, 0, 1, world, view)).toEqual([540, 2337 / 2]);
    expect(clampCenter(99999, 99999, 1, world, view)).toEqual([3240 - 540, 5760 - 2337 / 2]);
    expect(clampCenter(1600, 2900, 1, world, view)).toEqual([1600, 2900]);
    // 世界がその向きで画面より小さいなら中央
    const narrow = { x: 0, y: 0, width: 800, height: 5760 };
    expect(clampCenter(0, 2900, 1, narrow, view)[0]).toBe(400);
    // ズームすると、端で止まる位置が変わる
    expect(clampCenter(0, 0, 2, world, view)).toEqual([270, 2337 / 4]);
  });

  it('追従は行き過ぎず、刻みの大きさに依存しない', () => {
    const a = new Camera({ world }).lookAt(1000, 2000, view);
    const b = new Camera({ world }).lookAt(1000, 2000, view);
    let maxX = 0;
    for (let i = 0; i < 120; i++) {
      a.follow(2000, 2000, 1000 / 60, view);
      maxX = Math.max(maxX, a.x);
    }
    for (let i = 0; i < 60; i++) b.follow(2000, 2000, 1000 / 30, view);
    expect(maxX).toBeLessThanOrEqual(2000);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.x).toBeGreaterThan(1900);
  });

  it('画面 → 世界 → 画面が戻る。followPath は seek しても同じ', () => {
    const c = new Camera({ world, zoom: 1.3 }).lookAt(1600, 3000, view);
    const [wx, wy] = c.toWorld(300, 700, view);
    const [dx, dy] = c.toDesign(wx, wy, view);
    expect(dx).toBeCloseTo(300);
    expect(dy).toBeCloseTo(700);
    const path = (t: number): [number, number] => [800 + t * 0.2, 1500 + t * 0.1];
    const p1 = followPath(new Camera({ world }), path, 4321, view);
    const p2 = followPath(new Camera({ world }), path, 4321, view);
    expect(p1.x).toBe(p2.x);
    expect(p1.y).toBe(p2.y);
  });
});

describe('YSortGroup と光', () => {
  it('足もとの y の順に並ぶ', () => {
    const g = new YSortGroup();
    const a = g.add(new Group('a').set({ y: 300 }));
    const b = g.add(new Group('b').set({ y: 100 }));
    const c = g.add(new Group('c').set({ y: 200 }));
    expect(g.sortedChildren().map((n) => n.name)).toEqual(['b', 'c', 'a']);
    b.y = 400;
    expect(g.sortedChildren()[2]).toBe(b);
    void a;
    void c;
  });

  it('光から離れるほど暗い。向きは光へ向かう', () => {
    const field = new LightField([new Light({ x: 500, y: 500, radius: 400, flicker: null })]);
    const near = field.sample(520, 500, 0);
    const far = field.sample(800, 500, 0);
    const out = field.sample(2000, 500, 0);
    expect(near.intensity).toBeGreaterThan(far.intensity);
    expect(out.intensity).toBe(0);
    expect(far.dirX).toBeCloseTo(-1);
    expect(far.distance).toBeCloseTo(0.75);
  });

  it('揺らぎは時刻の関数（同じ時刻なら同じ明るさ）', () => {
    const l = new Light({ x: 0, y: 0, radius: 100, flicker: { amount: 0.2, seed: 3 } });
    expect(l.at(1234).intensity).toBe(l.at(1234).intensity);
    expect(l.at(1234).intensity).not.toBe(l.at(1700).intensity);
  });
});

describe('折り返しと禁則', () => {
  // 1 文字 = 10 単位の等幅で測る
  const mono = (s: string) => Array.from(s).length * 10;

  it('行頭に句読点・閉じ括弧・小さい仮名が来ない', () => {
    const text =
      '波の音で目が覚めた。ここがどこか、まだ誰も知らない。「ちょっと」待って。きっと、ゃ。';
    for (const w of [40, 50, 60, 70, 80, 90, 100, 110, 120]) {
      const lines = breakLines(text, w, mono);
      for (const l of lines.slice(1)) {
        expect(NO_START.has(Array.from(l.text)[0] ?? '')).toBe(false);
      }
      expect(lines.map((l) => l.text).join('')).toBe(text);
    }
  });

  it('句点がちょうど行頭に来る幅では、前の文字と一緒に送る（追い出し）', () => {
    const lines = breakLinesByChar('あいうえお。かき', 50, mono).map((l) => l.text);
    expect(lines).toEqual(['あいうえ', 'お。かき']);
  });

  it('行末に開き括弧を置かない', () => {
    const lines = breakLinesByChar('あいう「えお」', 40, mono).map((l) => l.text);
    expect(lines[0]).toBe('あいう');
    expect(lines[1]?.startsWith('「')).toBe(true);
  });

  it('英語は単語で折り返し、行末の空白を落とす', () => {
    const lines = breakLines('the sea woke us up today', 100, mono).map((l) => l.text);
    expect(lines).toEqual(['the sea', 'woke us up', 'today']);
    expect(clusters('hello world')).toEqual(['hello ', 'world']);
  });

  it('幅を越える長い単語は割る。改行文字で改行する', () => {
    const lines = breakLines('abcdefghijkl\nxy', 50, mono).map((l) => l.text);
    expect(lines).toEqual(['abcde', 'fghij', 'kl', 'xy']);
  });

  it('句読点の直後だけで折って全行が収まるなら、そう折る', () => {
    const text = 'ここがどこか、まだ誰も知らない。';
    expect(phraseUnits(text)).toEqual(['ここがどこか、', 'まだ誰も知らない。']);
    expect(breakLines(text, 100, mono).map((l) => l.text)).toEqual([
      'ここがどこか、',
      'まだ誰も知らない。',
    ]);
    // 2 つの句が 1 行に入るなら詰める
    expect(breakLines('はい。いいえ。', 80, mono).map((l) => l.text)).toEqual(['はい。いいえ。']);
    // 閉じ括弧は句読点と一緒に前の句へ
    expect(phraseUnits('「来た。」と言う')).toEqual(['「来た。」', 'と言う']);
  });

  it('句が収まらないときは語で折り、語の途中（誰／も、覚／めた）では折らない', () => {
    const text = '波の音で目が覚めた。ここがどこか、まだ誰も知らない。';
    const lines = breakLines(text, 90, mono).map((l) => l.text);
    expect(lines.join('')).toBe(text);
    for (const l of lines) expect(mono(l)).toBeLessThanOrEqual(90);
    const joined = lines.join('|');
    expect(joined).not.toContain('誰|も');
    expect(joined).not.toContain('覚|め');
    expect(wordUnits('まだ誰も知らない。')).toEqual(['まだ', '誰も', '知らない。']);
  });

  it('語より長いものだけ文字単位＋禁則で割る。改行文字は必ず改行', () => {
    const lines = breakLines('海。あいうえおかきくけこさしすせそ。', 50, mono).map((l) => l.text);
    expect(lines.join('')).toBe('海。あいうえおかきくけこさしすせそ。');
    for (const l of lines.slice(1)) expect(NO_START.has(Array.from(l)[0] ?? '')).toBe(false);
    for (const l of lines) expect(mono(l)).toBeLessThanOrEqual(50);
    expect(breakLines('ひと。\nふた。', 200, mono).map((l) => l.text)).toEqual([
      'ひと。',
      'ふた。',
    ]);
  });

  it('字間は 1 書記素ごとに足す', () => {
    expect(breakLines('あいう', null, mono, 4)[0]?.width).toBe(30 + 8);
  });
});

describe('色の補間', () => {
  it('色と数を入れ子ごと補間する', () => {
    expect(lerpColor('#000000', '#ffffff', 0.5)).toBe('rgb(128, 128, 128)');
    expect(lerpColor('rgba(0,0,0,0)', '#000', 0.5)).toBe('rgba(0, 0, 0, 0.5)');
    const v = interpolate(
      { x: 0, c: '#ff0000', n: { y: 10 } },
      { x: 10, c: '#0000ff', n: { y: 20 } },
      0.25,
    );
    expect(v).toEqual({ x: 2.5, c: 'rgb(191, 0, 64)', n: { y: 12.5 } });
  });
});
