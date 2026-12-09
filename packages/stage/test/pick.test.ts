import { describe, expect, it } from 'vitest';
import {
  circle,
  computeViewport,
  createSampleFigure,
  flat,
  Group,
  outline,
  pick,
  Plane,
  Scene,
  screenToDesign,
  Shape,
} from '../src/index.ts';

const m = flat({ fill: '#000' });

describe('pick', () => {
  it('いちばん手前の操作対象を返す（層の depth、z の順）', () => {
    const scene = new Scene();
    const far = scene.add(new Plane('far', { depth: 0 }));
    const near = scene.add(new Plane('near', { depth: 1 }));
    const a = far.add(
      new Shape(outline(circle(50)), m, 'a').set({ x: 100, y: 100, interactive: true }),
    );
    const b = near.add(
      new Shape(outline(circle(50)), m, 'b').set({ x: 130, y: 100, interactive: true }),
    );
    scene.update(0);
    expect(pick(scene, 60, 100)).toBe(a);
    expect(pick(scene, 120, 100)).toBe(b);
    expect(pick(scene, 400, 400)).toBeNull();
    b.z = -1;
    near.depth = 0;
    near.order = -1;
    scene.update(0);
    expect(pick(scene, 120, 100)).toBe(a);
  });

  it('操作対象でない部品に当たったら、操作対象の親を返す', () => {
    const scene = new Scene();
    const plane = scene.add(new Plane('p'));
    const g = plane.add(new Group('card').set({ x: 300, y: 300, interactive: true }));
    g.add(new Shape(outline(circle(20)), m, 'part'));
    plane.add(new Shape(outline(circle(20)), m, 'deco').set({ x: 600, y: 300 }));
    scene.update(0);
    expect(pick(scene, 305, 305)).toBe(g);
    expect(pick(scene, 600, 300)).toBeNull();
  });

  it('回転・拡縮を考える。見えないものには当たらない', () => {
    const scene = new Scene();
    const plane = scene.add(new Plane('p'));
    const s = plane.add(
      new Shape(outline({ kind: 'roundRect', w: 200, h: 20 }), m, 'bar').set({
        x: 500,
        y: 500,
        rotation: Math.PI / 2,
        interactive: true,
      }),
    );
    scene.update(0);
    expect(pick(scene, 500, 590)).toBe(s);
    expect(pick(scene, 590, 500)).toBeNull();
    s.visible = false;
    scene.update(0);
    expect(pick(scene, 500, 590)).toBeNull();
  });

  it('リグは部品のどこに当たってもリグを返す', () => {
    const scene = new Scene();
    const rig = scene.add(new Plane('p')).add(createSampleFigure({ seed: 1, idle: false }));
    rig.set({ x: 540, y: 1000 });
    scene.update(0);
    const [hx, hy] = rig.jointWorld('neck');
    expect(pick(scene, hx + 8, hy - 44)).toBe(rig);
    expect(pick(scene, 100, 100)).toBeNull();
  });
});

describe('viewport', () => {
  it('縦長の画面は幅に合わせ、上下のはみ出しを見せる', () => {
    const vp = computeViewport(390, 844);
    expect(vp.scale).toBeCloseTo(390 / 1080);
    expect(vp.visible.width).toBe(1080);
    expect(vp.visible.height).toBeCloseTo(844 / (390 / 1080));
    expect(vp.visible.y).toBeCloseTo(-(vp.visible.height - 1920) / 2);
    expect(vp.stage).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    const [x, y] = screenToDesign(vp, 195, 422);
    expect(x).toBeCloseTo(540);
    expect(y).toBeCloseTo(960);
  });

  it('横長の窓は高さに合わせ、中央に置く', () => {
    const vp = computeViewport(1280, 800);
    expect(vp.scale).toBeCloseTo(800 / 1920);
    expect(vp.stage.width).toBeCloseTo(450);
    expect(vp.stage.x).toBeCloseTo(415);
    expect(vp.visible).toEqual({ x: 0, y: 0, width: 1080, height: 1920 });
  });
});
