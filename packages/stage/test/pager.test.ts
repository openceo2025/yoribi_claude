import { describe, expect, it } from 'vitest';
import {
  Clock,
  computeViewport,
  decideTarget,
  DEFAULT_PAGER_CONFIG,
  flat,
  layerDistance,
  layerOffset,
  layerProgress,
  outline,
  Pager,
  Plane,
  roundRect,
  rubber,
  Scene,
  Shape,
  springAt,
  type PageDef,
  type Stage,
} from '../src/index.ts';

const cfg = DEFAULT_PAGER_CONFIG;
const H = 2337; // 390×844 で見えている設計空間の高さ

describe('層ごとの進み', () => {
  it('f=0 で 0、f=1 で 1。どの層でも単調', () => {
    for (const d of [0, 0.2, 0.5, 0.6, 0.8, 1]) {
      expect(layerProgress(0, d)).toBe(0);
      expect(layerProgress(1, d)).toBeCloseTo(1, 10);
      let prev = -1;
      for (let i = 0; i <= 100; i++) {
        const u = layerProgress(i / 100, d);
        expect(u).toBeGreaterThanOrEqual(prev);
        prev = u;
      }
    }
  });

  it('基準の層は指と同じ（u = f）。手前は先に、奥は後から動く', () => {
    for (const f of [0.1, 0.25, 0.5, 0.9]) {
      expect(layerProgress(f, cfg.referenceDepth)).toBeCloseTo(f, 10);
    }
    const back = layerProgress(0.5, 0);
    const ref = layerProgress(0.5, cfg.referenceDepth);
    const front = layerProgress(0.5, 1);
    expect(back).toBeLessThan(ref - 0.15);
    expect(front).toBeGreaterThan(ref + 0.15);
  });

  it('移動量は奥で見えている高さの 1.0 倍以上、手前で約 1.4 倍', () => {
    expect(layerDistance(0, H)).toBeGreaterThanOrEqual(H);
    expect(layerDistance(1, H) / H).toBeCloseTo(1.4, 5);
    expect(layerDistance(0.8, H)).toBeGreaterThan(layerDistance(0.3, H));
  });

  it('出ていく層は上へ、入ってくる層は下から', () => {
    const D = 1000;
    expect(layerOffset('out', 0, 0.5, D)).toBeCloseTo(0);
    expect(layerOffset('out', 1, 0.5, D)).toBeCloseTo(-D);
    expect(layerOffset('in', 0, 0.5, D)).toBeCloseTo(D);
    expect(layerOffset('in', 1, 0.5, D)).toBeCloseTo(0);
  });
});

describe('止まり先の判定', () => {
  const base = { count: 5, canAdvance: () => true };

  it('速く弾けば向きだけで決まる。1 動作で 1 枚まで', () => {
    expect(decideTarget({ ...base, from: 1, progress: 1.05, velocity: 6 })).toBe(2);
    expect(decideTarget({ ...base, from: 1, progress: 0.98, velocity: -4 })).toBe(0);
    // どれだけ速くても 1 枚
    expect(decideTarget({ ...base, from: 1, progress: 1.9, velocity: 40 })).toBe(2);
  });

  it('遅いとき：動かした量が閾値を越えれば進み、足りなければ戻る', () => {
    expect(decideTarget({ ...base, from: 2, progress: 2.4, velocity: 0.1 })).toBe(3);
    expect(decideTarget({ ...base, from: 2, progress: 2.1, velocity: 0.2 })).toBe(2);
    expect(decideTarget({ ...base, from: 2, progress: 1.9, velocity: 0 })).toBe(2);
    expect(decideTarget({ ...base, from: 2, progress: 1.75, velocity: 0 })).toBe(1);
  });

  it('鍵のかかったページへは進まない。端より外へは行かない', () => {
    const locked = { count: 5, canAdvance: (i: number) => i !== 1 };
    expect(decideTarget({ ...locked, from: 1, progress: 1.1, velocity: 9 })).toBe(1);
    expect(decideTarget({ ...locked, from: 2, progress: 1.6, velocity: -9 })).toBe(1);
    expect(decideTarget({ ...base, from: 0, progress: -0.1, velocity: -9 })).toBe(0);
    expect(decideTarget({ ...base, from: 4, progress: 4.1, velocity: 9 })).toBe(4);
  });
});

describe('ばね', () => {
  const settle = (x0: number, v0: number) => {
    let maxOver = 0;
    for (let t = 0; t <= cfg.settleMs; t += 4) {
      const x = springAt(x0, v0, t, cfg.springOmega, cfg.springDamping);
      // x0 < 0（目標の手前）から出発して、目標を越えた量
      maxOver = Math.max(maxOver, Math.sign(-x0) * x);
    }
    return { maxOver, end: springAt(x0, v0, cfg.settleMs, cfg.springOmega, cfg.springDamping) };
  };

  it('0.45〜0.6 秒でほぼ止まり、settleMs ではほとんど 0', () => {
    const x = (t: number) => Math.abs(springAt(-0.7, 0, t, cfg.springOmega, cfg.springDamping));
    expect(x(450)).toBeLessThan(0.05);
    expect(x(600)).toBeLessThan(0.02);
    expect(x(cfg.settleMs)).toBeLessThan(0.003);
  });

  it('行き過ぎは小さい（離す速さが上限でも 1 割未満）', () => {
    for (const x0 of [-0.9, -0.5, -0.2]) {
      for (const v of [0, 1, 2, cfg.maxReleaseVelocity]) {
        const r = settle(x0, v / 1000);
        expect(r.maxOver).toBeLessThan(0.1);
        expect(Math.abs(r.end)).toBeLessThan(0.01);
      }
    }
  });

  it('抵抗：引くほど重くなり、上限を越えない', () => {
    expect(rubber(0, 0.12)).toBe(0);
    expect(rubber(0.1, 0.12)).toBeLessThan(0.1);
    expect(rubber(5, 0.12)).toBeLessThan(0.12);
    expect(rubber(-5, 0.12)).toBeGreaterThan(-0.12);
  });
});

// ---------------------------------------------------------------------------
// Pager を偽の Stage で動かす（描かずに、層の置き方だけを確かめる）

function fakeStage(): Stage {
  const vp = computeViewport(390, 844);
  return {
    scene: new Scene(),
    clock: new Clock(),
    frameRate: null,
    seed: 1,
    visibleRect: () => ({ ...vp.visible }),
    toDesign: (x: number, y: number) => [x / vp.scale, (y - vp.offsetY) / vp.scale],
  } as unknown as Stage;
}

const rect = (w: number, h: number) => outline(roundRect(w, h));
const m = flat({ fill: '#888' });

function page(i: number): PageDef {
  return {
    persist: { sun: { x: 200 + i * 300, y: 400, color: i === 0 ? '#ffffff' : '#000000' } },
    build: () => {
      // 中景：見えている範囲の下のはみ出しまで届く大きな紙
      const mid = new Plane(`p${i}:mid`, { depth: 0.3 });
      mid.add(new Shape(rect(1080, 900), m)).set({ x: 540, y: 1900 });
      const chars = new Plane(`p${i}:chars`, { depth: 0.6 });
      chars.add(new Shape(rect(600, 500), m)).set({ x: 540, y: 1300 });
      const front = new Plane(`p${i}:front`, { depth: 0.95 });
      front.add(new Shape(rect(1080, 300), m)).set({ x: 540, y: 2100 });
      return [mid, chars, front];
    },
  };
}

function makePager(o: { count?: number; locked?: number } = {}) {
  const stage = fakeStage();
  const pager = new Pager(stage, {
    pages: Array.from({ length: o.count ?? 4 }, (_, i) => page(i)),
    canAdvance: (i) => i !== o.locked,
    reducedMotion: false,
  });
  const sky = new Plane('sun', { depth: 0, persist: 'sun' });
  const seen: unknown[] = [];
  pager.addPersistent(sky, (_p, v) => seen.push(v));
  return { stage, pager, sky, seen };
}

describe('Pager', () => {
  it('めくり終わり（f=1）で、出ていく層はすべて見えている範囲の上の外。残る層は動かない', () => {
    const { stage, pager } = makePager();
    const vis = stage.visibleRect();
    const layout = pager.transitionLayout(0, 1);
    const out = layout.filter((l) => l.role === 'out');
    expect(out.length).toBe(3);
    for (const l of out) expect(l.restBottom + l.offsetY).toBeLessThan(vis.y);
    for (const l of layout.filter((x) => x.role === 'persist')) expect(l.offsetY).toBe(0);
    // 入ってくる層は f=0 で下の外
    for (const l of pager.transitionLayout(0, 0).filter((x) => x.role === 'in')) {
      expect(l.restTop + l.offsetY).toBeGreaterThan(vis.y + vis.height);
    }
  });

  it('途中では手前の層ほど大きく動いている（ばらける）', () => {
    const { pager } = makePager();
    const out = pager.transitionLayout(0, 0.5).filter((l) => l.role === 'out');
    const by = (d: number) => Math.abs(out.find((l) => l.depth === d)?.offsetY ?? NaN);
    expect(by(0.95)).toBeGreaterThan(by(0.6));
    expect(by(0.6)).toBeGreaterThan(by(0.3));
  });

  it('ドラッグ中は基準の層が指と同じ量だけ動く', () => {
    const { stage, pager } = makePager();
    pager.update(0);
    const chars = stage.scene.planes.find((p) => p.name === 'p0:chars') as Plane;
    pager.pointerDown(1500, 0);
    for (const dy of [-50, -200, -420]) {
      pager.pointerMove(1500 + dy, 10);
      pager.update(10);
      expect(chars.y).toBeCloseTo(dy, 6);
    }
  });

  it('大きく弾けば次の境目で止まる。小さく動かして離せば戻る', () => {
    const { pager } = makePager();
    pager.update(0);
    pager.pointerDown(1500, 0, 0);
    pager.pointerMove(1400, 0, 30);
    pager.pointerMove(1200, 0, 60);
    pager.pointerUp(0, 70);
    expect(pager.target).toBe(1);
    pager.update(2000);
    expect(pager.progress).toBe(1);

    pager.pointerDown(1500, 3000, 3000);
    pager.pointerMove(1480, 3000, 3200);
    pager.pointerMove(1470, 3000, 3400);
    pager.pointerUp(3000, 3500);
    expect(pager.target).toBe(1);
    pager.update(3200);
    expect(pager.progress).not.toBe(1);
    pager.update(5000);
    expect(pager.progress).toBe(1);
  });

  it('素早く 3 回弾くと、1 回につき 1 枚ずつ（計 3 枚）進む', () => {
    const { pager } = makePager({ count: 6 });
    pager.update(0);
    let t = 0;
    const targets: number[] = [];
    for (let k = 0; k < 3; k++) {
      pager.pointerDown(1500, t, t);
      pager.pointerMove(1300, t + 40, t + 40);
      pager.pointerUp(t + 50, t + 50);
      targets.push(pager.target);
      t += 150;
      pager.update(t); // ばねの途中で次の指
    }
    expect(targets).toEqual([1, 2, 3]);
    pager.update(t + 2000);
    expect(pager.progress).toBe(3);
  });

  it('鍵のかかったページへは、引っぱっても抵抗があって戻る', () => {
    const { pager } = makePager({ locked: 1 });
    pager.setProgress(1);
    pager.update(0);
    pager.pointerDown(1500, 0, 0);
    pager.pointerMove(500, 0, 100); // 1 枚ぶん以上引く
    expect(pager.progress - 1).toBeGreaterThan(0);
    expect(pager.progress - 1).toBeLessThan(cfg.rubberLimit);
    pager.pointerUp(0, 120);
    expect(pager.target).toBe(1);
    pager.update(2000);
    expect(pager.progress).toBe(1);
    // キーやホイールでも進まない
    pager.step(1, 3000);
    expect(pager.target).toBe(1);
  });

  it('ホイールは 1 動作で 1 枚', () => {
    const { pager } = makePager({ count: 6 });
    pager.update(0);
    for (let i = 0; i < 20; i++) pager.wheel(40, i * 16, i * 16);
    expect(pager.target).toBe(1);
    // 間を空ければ次の 1 枚
    pager.wheel(40, 1000, 1000);
    expect(pager.target).toBe(2);
  });

  it('残る層には、ページの値を補間して渡す', () => {
    const { pager, seen } = makePager();
    pager.setProgress(0.5);
    pager.update(0);
    const v = seen.at(-1) as { x: number; color: string };
    expect(v.x).toBeCloseTo(350);
    expect(v.color).toBe('rgb(128, 128, 128)');
  });

  it('表示していないページは場面から外す（前後 1 枚だけ準備）', () => {
    const { stage, pager } = makePager({ count: 6 });
    pager.setProgress(3);
    pager.update(0);
    const names = stage.scene.planes.map((p) => p.name);
    expect(names).toEqual(['sun', 'p3:mid', 'p3:chars', 'p3:front']);
    pager.setProgress(2.5);
    pager.update(0);
    expect(stage.scene.planes.map((p) => p.name)).toContain('p2:front');
  });
});
