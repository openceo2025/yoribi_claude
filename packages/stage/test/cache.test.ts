import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  Canvas2DRenderer,
  Group,
  Plane,
  Scene,
  Shape,
  flat,
  material,
  paperPath,
  type RenderView,
} from '../src/index.ts';

// Canvas の無い環境で描画器を動かすための、呼び出しを数えるだけの偽物
const counts = { canvases: 0, drawImage: 0, fill: 0 };

function fakeContext(canvas: { width: number; height: number }) {
  const target: Record<string, unknown> = {
    canvas,
    drawImage: () => counts.drawImage++,
    fill: () => counts.fill++,
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
  };
  return new Proxy(target, {
    get(t, k: string) {
      if (k in t) return t[k];
      return () => undefined;
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  });
}

class FakeCanvas {
  width: number;
  height: number;
  private ctx: unknown;
  constructor(w: number, h: number) {
    this.width = w;
    this.height = h;
    counts.canvases++;
    this.ctx = fakeContext(this);
  }
  getContext() {
    return this.ctx;
  }
}

class FakePath2D {
  moveTo() {}
  lineTo() {}
  closePath() {}
  rect() {}
  addPath() {}
}

beforeAll(() => {
  (globalThis as Record<string, unknown>)['OffscreenCanvas'] = FakeCanvas;
  (globalThis as Record<string, unknown>)['Path2D'] = FakePath2D;
});

afterEach(() => vi.restoreAllMocks());

const W = 400;
const H = 800;

function setup() {
  const screen = new FakeCanvas(W, H);
  const r = new Canvas2DRenderer(screen.getContext() as unknown as CanvasRenderingContext2D);
  const scene = new Scene();
  const plane = scene.add(new Plane('p', { depth: 0.5 }));
  const view = (scale = 1): RenderView => ({
    matrix: [scale, 0, 0, scale, 0, 0],
    clip: { x: 0, y: 0, width: screen.width, height: screen.height },
    paper: '#000',
    background: '#fff',
  });
  let t = 0;
  const frame = (scale = 1) => {
    t += 16;
    scene.update(t);
    r.render(scene, view(scale));
    return { ...r.stats };
  };
  return { screen, r, scene, plane, frame };
}

const square = (s: number) => paperPath([0, 0, s, 0, s, s, 0, s]);

describe('node.cache（焼く）', () => {
  it('コマごとの余白が画素予算を超えるときは実寸で焼く', () => {
    const { r, plane, frame } = setup();
    plane.cache = plane.cacheStepped = true;
    plane.add(new Shape(square(100), flat({ fill: '#f00' })));
    r.cacheLimits = { ...r.cacheLimits, maxPixels: 15_000 };
    const first = frame();
    expect(first.bakes).toBe(1);
    expect(first.cachePixels).toBeLessThanOrEqual(15_000);
    expect(frame().cacheHits).toBe(1);
  });

  it('姿勢が少し変わっても余白に収まるコマは同じ画像を使う', () => {
    const { plane, frame } = setup();
    plane.cache = plane.cacheStepped = true;
    const part = plane.add(new Shape(square(100), flat({ fill: '#f00' })));
    const first = frame();
    const allocated = counts.canvases;
    part.scaleX = 1.04;
    const second = frame();
    expect(second.bakes).toBe(1);
    expect(second.cachePixels).toBe(first.cachePixels);
    expect(counts.canvases).toBe(allocated);
  });

  it('一度だけ焼き、平行移動だけなら焼き直さない', () => {
    const { plane, frame } = setup();
    plane.cache = true;
    plane.add(new Shape(square(100), flat({ fill: '#f00' })));
    plane.add(new Shape(square(50), flat({ fill: '#0f0' }))).set({ x: 120 });
    const a = frame();
    expect(a.bakes).toBe(1);
    expect(a.cacheHits).toBe(1);
    const b = frame();
    expect(b.bakes).toBe(0);
    expect(b.cacheHits).toBe(1);
    expect(b.drawn).toBe(0); // 中の Shape は描かない（画像を置くだけ）
    plane.y = 37.5;
    const c = frame();
    expect(c.bakes).toBe(0);
    expect(c.cacheHits).toBe(1);
  });

  it('invalidate() で焼き直す（変わり続けている間は焼かずに描き、落ち着いてから焼く）', () => {
    const { plane, frame } = setup();
    plane.cache = true;
    const s = plane.add(new Shape(square(100), flat({ fill: '#f00' })));
    frame();
    s.invalidate();
    const a = frame();
    expect(a.bakes).toBe(0);
    expect(a.drawn).toBe(1); // 変わった直後は、ふつうに描く
    let baked = 0;
    for (let i = 0; i < 3; i++) baked += frame().bakes;
    expect(baked).toBe(1);
    expect(frame().bakes).toBe(0);
  });

  it('cacheStepped：変わったらそのフレームのうちに焼き直す（落ち着くのを待たない）', () => {
    const { plane, frame } = setup();
    const g = plane.add(new Group('figure'));
    g.cache = true;
    g.cacheStepped = true;
    const s = g.add(new Shape(square(100), flat({ fill: '#f00' })));
    frame();
    s.rotation = 0.1;
    const a = frame();
    expect(a.bakes).toBe(1);
    expect(a.cacheHits).toBe(1);
    expect(frame().bakes).toBe(0);
  });

  it('cacheStepped の焼く枚数は別枠（ふつうの焼く上限 1 枚に数えない）', () => {
    const { r, plane, frame } = setup();
    r.cacheLimits = { ...r.cacheLimits, bakesPerFrame: 1, steppedBakesPerFrame: 3 };
    const shapes = [0, 1, 2].map((i) => {
      const g = plane.add(new Group(`f${i}`));
      g.cache = true;
      g.cacheStepped = true;
      g.x = i * 120;
      return g.add(new Shape(square(100), flat({ fill: '#f00' })));
    });
    frame();
    shapes.forEach((sh) => (sh.rotation = 0.2));
    const a = frame();
    expect(a.bakes).toBe(3);
    shapes.forEach((sh) => (sh.rotation = 0.3));
    r.cacheLimits = { ...r.cacheLimits, steppedBakesPerFrame: 2 };
    const b = frame();
    expect(b.bakes).toBe(2); // 残りの 1 つは、このフレームはふつうに描く
    expect(b.drawn).toBeGreaterThanOrEqual(1);
  });

  it('中の子が動いたら焼き直す（姿は自動で見る）', () => {
    const { plane, frame } = setup();
    plane.cache = true;
    const s = plane.add(new Shape(square(100), flat({ fill: '#f00' })));
    frame();
    s.x = 30;
    let baked = 0;
    for (let i = 0; i < 4; i++) baked += frame().bakes;
    expect(baked).toBe(1);
  });

  it('画素の細かさ（拡大）や画面の大きさが変わったら焼き直す', () => {
    const { screen, plane, frame } = setup();
    plane.cache = true;
    plane.add(new Shape(square(100), flat({ fill: '#f00' })));
    frame(1);
    let baked = 0;
    for (let i = 0; i < 4; i++) baked += frame(2).bakes;
    expect(baked).toBe(1);
    screen.width = 300;
    baked = 0;
    for (let i = 0; i < 4; i++) baked += frame(2).bakes;
    expect(baked).toBe(1);
  });

  it('大きすぎるときは焼かずに描き、一度だけ警告する', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { r, plane, frame } = setup();
    r.cacheLimits = { ...r.cacheLimits, maxSide: 64 };
    plane.cache = true;
    plane.add(new Shape(square(300), flat({ fill: '#f00' })));
    const a = frame();
    expect(a.bakes).toBe(0);
    expect(a.cacheHits).toBe(0);
    expect(a.drawn).toBe(1);
    const b = frame();
    expect(b.drawn).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('大きすぎる');
  });

  it('画素の合計の上限を越えるなら焼かない', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { r, scene, plane, frame } = setup();
    r.cacheLimits = { ...r.cacheLimits, maxPixels: 15_000 };
    plane.cache = true;
    plane.add(new Shape(square(100), flat({ fill: '#f00' }))); // 約 1 万画素
    const other = scene.add(new Plane('q', { depth: 0.6 }));
    other.cache = true;
    other.add(new Shape(square(100), flat({ fill: '#00f' }))).set({ x: 200 });
    const a = frame();
    expect(a.bakes).toBe(1);
    const b = frame();
    expect(b.cacheHits).toBe(1);
    expect(b.drawn).toBe(1); // 2 枚目は焼けないので描く
    expect(r.stats.cachePixels).toBeLessThanOrEqual(15_000);
  });

  it('焼いた中で時刻を読む素材があると、一度だけ警告する', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { plane, frame } = setup();
    plane.cache = true;
    const g = plane.add(new Group('g'));
    g.add(
      new Shape(
        square(100),
        material((ctx, path, s) => {
          ctx.globalAlpha = 0.5 + 0.5 * Math.sin(s.time);
          ctx.fill(s.path2d(path));
        }),
        'blinking',
      ),
    );
    frame();
    frame();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('時刻');
    expect(String(warn.mock.calls[0]?.[0])).toContain('blinking');
  });

  it('cache を切れば毎フレーム描く', () => {
    const { r, plane, frame } = setup();
    plane.cache = true;
    plane.add(new Shape(square(100), flat({ fill: '#f00' })));
    r.caching = false;
    expect(frame().drawn).toBe(1);
    expect(frame().bakes).toBe(0);
  });
});

describe('見えていない Node を描かない', () => {
  it('見えている範囲の外の Shape は飛ばす', () => {
    const { plane, frame } = setup();
    plane.add(new Shape(square(50), flat({ fill: '#f00' }))).set({ x: 10, y: 10 });
    plane.add(new Shape(square(50), flat({ fill: '#f00' }))).set({ x: 1000, y: 10 });
    plane.add(new Shape(square(50), flat({ fill: '#f00' }))).set({ x: 10, y: -500 });
    const a = frame();
    expect(a.drawn).toBe(1);
    expect(a.culled).toBe(2);
  });

  it('焼いた部分木が全部見えなければ、焼かずに飛ばす', () => {
    const { plane, frame } = setup();
    plane.cache = true;
    plane.add(new Shape(square(50), flat({ fill: '#f00' })));
    plane.y = 5000;
    const a = frame();
    expect(a.bakes).toBe(0);
    expect(a.cacheHits).toBe(0);
    expect(a.culled).toBe(1);
  });
});
