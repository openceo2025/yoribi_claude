import { describe, expect, it } from 'vitest';
import {
  addPose,
  blink,
  blendPoses,
  boneOf,
  createSampleFigure,
  lerpPose,
  overlayPose,
  Plane,
  poseClip,
  samplePoses,
  Scene,
  type Pose,
} from '../src/index.ts';

describe('ポーズの補間', () => {
  const a: Pose = {
    root: { y: 0 },
    bones: { arm: 0, leg: { angle: 10, sy: 1 } },
    order: { arm: 1 },
  };
  const b: Pose = {
    root: { y: 100 },
    bones: { arm: 90, leg: { angle: 30, sy: 2 } },
    order: { arm: -1 },
  };

  it('端と中間', () => {
    expect(boneOf(lerpPose(a, b, 0), 'arm').angle).toBe(0);
    expect(boneOf(lerpPose(a, b, 1), 'arm').angle).toBe(90);
    const mid = lerpPose(a, b, 0.5);
    expect(boneOf(mid, 'arm').angle).toBe(45);
    expect(boneOf(mid, 'leg')).toMatchObject({ angle: 20, sy: 1.5 });
    expect(mid.root?.y).toBe(50);
  });

  it('書いていない骨は休みの姿勢として補間する', () => {
    expect(boneOf(lerpPose({}, { bones: { x: 40 } }, 0.25), 'x').angle).toBe(10);
  });

  it('重ね順は半分を越えたら切り替わる', () => {
    expect(lerpPose(a, b, 0.49).order?.['arm']).toBe(1);
    expect(lerpPose(a, b, 0.51).order?.['arm']).toBe(-1);
  });

  it('上書きの重ね合わせは、書いてある骨だけを動かす', () => {
    const p = overlayPose(samplePoses.sit, samplePoses.raiseHand);
    expect(boneOf(p, 'armF').angle).toBe(-125);
    expect(boneOf(p, 'legF').angle).toBe(-86);
    expect(p.root?.y).toBe(78);
    expect(boneOf(overlayPose(samplePoses.sit, samplePoses.raiseHand, 0.5), 'armF').angle).toBe(
      (-38 - 125) / 2,
    );
  });

  it('加算は角度を足し、拡縮を掛ける', () => {
    const p = addPose(
      { bones: { t: { angle: 5, sy: 2 } } },
      { bones: { t: { angle: 3, sy: 1.5 } } },
    );
    expect(boneOf(p, 't')).toMatchObject({ angle: 8, sy: 3 });
    const q = blendPoses([
      { pose: { bones: { t: 10 } } },
      { pose: { bones: { t: 2 } }, mode: 'additive', weight: 0.5 },
    ]);
    expect(boneOf(q, 't').angle).toBe(11);
  });

  it('歩きのクリップは 1 周で戻り、半周で左右が入れ替わる', () => {
    const w = samplePoses.walk;
    expect(boneOf(w.poseAt(0), 'legF').angle).toBe(-26);
    expect(boneOf(w.poseAt(1000), 'legF').angle).toBe(-26);
    expect(boneOf(w.poseAt(500), 'legF').angle).toBe(24);
    expect(boneOf(w.poseAt(1250), 'legF').angle).toBeCloseTo(boneOf(w.poseAt(250), 'legF').angle);
    const clip = poseClip([
      { t: 0, pose: { bones: { a: 0 } } },
      { t: 100, pose: { bones: { a: 10 } } },
    ]);
    expect(boneOf(clip.poseAt(50), 'a').angle).toBe(5);
  });
});

describe('Rig', () => {
  const setup = () => {
    const scene = new Scene();
    const plane = scene.add(new Plane('p'));
    const rig = plane.add(createSampleFigure({ seed: 1, idle: false }));
    return { scene, rig };
  };

  it('見本の人型は部品 10 個以内', () => {
    const { rig } = setup();
    expect(rig.partNames().length).toBeLessThanOrEqual(10);
  });

  it('ポーズの移り変わりは時刻だけで決まる（seek しても同じ）', () => {
    const { scene, rig } = setup();
    scene.update(0);
    rig.play(samplePoses.stand, { at: 0 });
    rig.play(samplePoses.sit, { at: 1000, blend: 400 });
    scene.update(1200);
    const mid = boneOf(rig.pose, 'legF').angle;
    expect(mid).toBeGreaterThan(-86);
    expect(mid).toBeLessThan(-2);
    scene.update(5000);
    expect(boneOf(rig.pose, 'legF').angle).toBe(-86);
    scene.update(1200);
    expect(boneOf(rig.pose, 'legF').angle).toBe(mid);
  });

  it('層は書いた骨だけを上書きし、消すときは blend で戻る', () => {
    const { scene, rig } = setup();
    rig.play(samplePoses.sit, { at: 0 });
    rig.setLayer('raise', samplePoses.raiseHand, { at: 0, blend: 200 });
    scene.update(500);
    expect(boneOf(rig.pose, 'armF').angle).toBe(-125);
    expect(boneOf(rig.pose, 'legF').angle).toBe(-86);
    rig.setLayer('raise', null, { at: 1000 });
    scene.update(1100);
    expect(boneOf(rig.pose, 'armF').angle).toBeGreaterThan(-125);
    scene.update(1300);
    expect(boneOf(rig.pose, 'armF').angle).toBe(-38);
  });

  it('重ね順と表示をポーズで切り替える', () => {
    const { scene, rig } = setup();
    rig.play(samplePoses.handsBehind, { at: 0 });
    scene.update(0);
    expect(rig.part('armF').z).toBeLessThan(rig.part('torso').z);
    rig.play({ show: { nose: false } }, { at: 10 });
    scene.update(10);
    expect(rig.part('armF').z).toBeGreaterThan(rig.part('torso').z);
    expect(rig.part('nose').visible).toBe(false);
  });

  it('左右の反転で関節の位置が鏡写しになる', () => {
    const { scene, rig } = setup();
    rig.x = 500;
    scene.update(0);
    const [rx] = rig.jointWorld('armF');
    rig.facing = -1;
    scene.update(0);
    const [lx] = rig.jointWorld('armF');
    expect(rx - 500).toBeCloseTo(500 - lx, 6);
  });

  it('ソケットは手の位置についていく', () => {
    const { scene, rig } = setup();
    rig.play(samplePoses.stand, { at: 0 });
    rig.setLayer('raise', samplePoses.raiseHand, { at: 0 });
    scene.update(0);
    const hand = rig.socket('handF');
    const [, y] = hand.toWorld(0, 0);
    const [, shoulderY] = rig.jointWorld('armF');
    expect(y).toBeLessThan(shoulderY);
  });

  it('同じ seed・同じ時刻なら、待機動作も同じ', () => {
    const make = () => {
      const s = new Scene();
      const r = s.add(new Plane('p')).add(createSampleFigure({ seed: 9 }));
      return { s, r };
    };
    const a = make();
    const b = make();
    for (let t = 0; t <= 3000; t += 1000 / 60) a.s.update(t);
    b.s.update(3000);
    a.s.update(3000);
    expect(a.r.part('eyeL').world).toEqual(b.r.part('eyeL').world);
    expect(a.r.part('head').world).toEqual(b.r.part('head').world);
  });
});

describe('待機動作とコマ打ち', () => {
  it('blink の swap は、まばたきの間だけ部品を差し替える', () => {
    const idle = blink({ swap: { eyeL: 'eyeLClosed' }, interval: 1000, duration: 200 });
    let seen = 0;
    for (let t = 0; t < 1000; t += 10) {
      const p = idle(t, 42);
      if (p.show) {
        expect(p.show).toEqual({ eyeL: false, eyeLClosed: true });
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(10);
    expect(seen).toBeLessThan(25);
  });

  it('コマ打ちのリグは、次の刻みまで同じ姿勢を保ち、boil は同じコマで同じ揺れ', () => {
    const scene = new Scene();
    const rig = scene.add(new Plane('p')).add(createSampleFigure({ seed: 3 }));
    rig.frameRate = 12;
    rig.boil = { angle: 2, offset: 2 };
    rig.play(samplePoses.walk, { at: 0 });
    scene.update(1000);
    const a = rig.part('legF').world;
    scene.update(1080);
    expect(rig.part('legF').world).toEqual(a);
    scene.update(1090);
    expect(rig.part('legF').world).not.toEqual(a);
    rig.frameRate = null;
    scene.update(1000);
    const smooth1 = rig.part('legF').world;
    scene.update(1010);
    expect(rig.part('legF').world).not.toEqual(smooth1);
  });
});
