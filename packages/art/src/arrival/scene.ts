// 最初の漂着（WP-07）の絵と操作。
//
// 1. 海：暗い海と波。何か（白い紙の束）が流されていく。紙の波が 8 コマで寄せる。
// 2. 打ち上げられる：朝の浜に白い紙の人が倒れている（姿がまだ決まっていない）。
// 3. 姿が決まる：ふれると、胸もとから紙に色がしみるように姿が現れ、起き上がる。
// 4. 名前と出身：名前を紙に書く（DOM 入力はこの間だけ）。国・地域は任意で、見せなくてもよい。
// 5. 浜：自分の姿と、他の五人の席（すでに浜にいる人・まだ来ていない「漂流中」の紙の舟）。
//    「1日目へ」で 07 の確定（六席・look・呼び名・公開を選んだ地域・selfId）を渡す。

import {
  Group,
  hash,
  invert,
  loadFontFor,
  multiply,
  Plane,
  Shape,
  TextBlock,
  flat,
  type DrawState,
  type Material,
  type Pose,
  type Rig,
  type Stage,
  type TextStyle,
} from '@yoribi/stage';
import { rect } from '../day.ts';
import { createFigure } from '../figure.ts';
import { NIGHT, WASHI } from '../palette.ts';
import { createPlace } from '../places.ts';
import { MORE, POSES } from '../poses.ts';
import { pin, roundish, shape } from '../props.ts';
import { lumpy, oval, smoothClosed } from '../shapes.ts';
import { FONT, STYLE } from '../text.ts';
import { washi, type WashiOptions } from '../washi.ts';
import { ARRIVAL_LABELS, arrivalTexts } from './texts.ts';
import {
  MAX_NAME,
  MAX_REGION,
  arrivalLook,
  arrivalSeats,
  finishArrival,
  isValidName,
  type ArrivalOther,
  type ArrivalProfile,
  type ArrivalRecord,
  type ArrivalSeat,
} from './state.ts';
import type { Look } from '../figure.ts';

export const SEA_MS = 3200;
export const SEA_FADE_MS = 600;
export const SEEP_MS = 1500;
export const RISE_AT = 1250;
export const REVEAL_MS = 2400;

// 起き上がる（lieDown で閉じた目を、開いた目に戻す）
const WAKE_UP: Pose = {
  ...MORE.getUp,
  show: { eyeL: true, eyeR: true, eyeLc: false, eyeRc: false, eyeLh: false, eyeRh: false },
};
const STRAND_SPOT = { x: 470, y: 1730, s: 1.5 };
const SELF_SHORE_SPOT = { x: 230, y: 1850, s: 1.55 };
const OTHER_SPOTS: { x: number; y: number; s: number; pose: Pose }[] = [
  { x: 170, y: 1400, s: 1.05, pose: MORE.wave },
  { x: 900, y: 1390, s: 1.05, pose: POSES.sitBack },
  { x: 390, y: 1540, s: 1.15, pose: POSES.lookAtHand },
  { x: 700, y: 1550, s: 1.15, pose: MORE.lookUp },
  { x: 880, y: 1800, s: 1.5, pose: POSES.standAs(4) },
];
const BOAT_SPOTS: { x: number; y: number }[] = [
  { x: 180, y: 930 },
  { x: 440, y: 900 },
  { x: 690, y: 930 },
  { x: 920, y: 880 },
  { x: 300, y: 1040 },
];

// ---------------------------------------------------------------------------
// 文字の型

const TITLE_STYLE: TextStyle = {
  family: FONT,
  weight: 600,
  size: 52,
  lineHeight: 1.3,
  color: WASHI.ink,
  align: 'center',
  stroke: 1.6,
};

const NOTE_STYLE: TextStyle = {
  family: FONT,
  weight: 600,
  size: 34,
  lineHeight: 1.3,
  color: '#6e5a4c',
  align: 'center',
  stroke: 0.8,
};

const FIELD_LABEL: TextStyle = {
  family: FONT,
  weight: 600,
  size: 32,
  lineHeight: 1.3,
  color: '#6e5a4c',
  stroke: 0.8,
};

const TAG_STYLE: TextStyle = {
  family: FONT,
  weight: 600,
  size: 32,
  lineHeight: 1.3,
  color: WASHI.ink,
  align: 'center',
  stroke: 0.9,
};

/** 漂着で使う文字のフォントを読み込む */
export function arrivalFontReady(extra: readonly string[] = []): Promise<unknown> {
  const texts = arrivalTexts(extra);
  const styles = [...Object.values(STYLE), TITLE_STYLE, NOTE_STYLE, FIELD_LABEL, TAG_STYLE];
  return Promise.all(styles.flatMap((s) => texts.map((t) => loadFontFor(s, t))));
}

// ---------------------------------------------------------------------------
// 紙に色がしみる素材

const easeOutCubic = (u: number) => 1 - Math.pow(1 - u, 3);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function whitePaper(o: WashiOptions): Material {
  return washi({
    ...o,
    fill: '#f1e7d2',
    fiber: '#fbf5e6',
    ...(o.noRim ? {} : { mottle: 0.25, fibers: 0.25 }),
  });
}

/** 色の紙を、胸もとから広がるふぞろいな円の中だけ描く（しみこむように見える） */
function seepMaterial(inner: Material): Material {
  return {
    ...(inner.pad !== undefined ? { pad: inner.pad } : {}),
    draw(ctx: CanvasRenderingContext2D, path: Parameters<Material['draw']>[1], s: DrawState) {
      const parent = s.node.parent;
      const p = (parent?.data['seep'] as number | undefined) ?? 1;
      if (p >= 0.999) {
        inner.draw(ctx, path, s);
        return;
      }
      if (p <= 0.001) return;
      const center = parent?.data['seepCenter'] as [number, number] | undefined;
      if (!center) {
        inner.draw(ctx, path, s);
        return;
      }
      const scale = (parent?.data['seepScale'] as number | undefined) ?? 1;
      const R = (40 + easeOutCubic(p) * 150) * scale;
      const traceBlob = () => {
        const N = 56;
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2;
          const wob =
            1 + 0.1 * Math.sin(a * 3 + s.seed * 0.001 + p * 2) + 0.055 * Math.sin(a * 7 + p * 5);
          const x = center[0] + Math.cos(a) * R * wob;
          const y = center[1] + Math.sin(a) * R * wob * 1.08;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      };
      const base = multiply(s.deviceMatrix, invert(s.node.world));
      ctx.save();
      ctx.setTransform(base[0], base[1], base[2], base[3], base[4], base[5]);
      ctx.beginPath();
      traceBlob();
      ctx.clip();
      const d = s.deviceMatrix;
      ctx.setTransform(d[0], d[1], d[2], d[3], d[4], d[5]);
      inner.draw(ctx, path, s);
      ctx.restore();
      // しみのふちの、白い紙の毛羽
      if (p < 0.98) {
        ctx.save();
        ctx.setTransform(base[0], base[1], base[2], base[3], base[4], base[5]);
        ctx.beginPath();
        traceBlob();
        ctx.lineWidth = Math.max(3, 5 * scale);
        ctx.strokeStyle = 'rgba(248,241,226,0.8)';
        ctx.stroke();
        ctx.restore();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// UI の形

interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FIELD: RectBox = { x: 540, y: 900, w: 720, h: 130 };
const NAME_OK: RectBox = { x: 540, y: 1120, w: 440, h: 130 };
const REGION_SHOW: RectBox = { x: 660, y: 1120, w: 320, h: 130 };
const REGION_HIDE: RectBox = { x: 300, y: 1120, w: 320, h: 130 };
const SHORE_BUTTON: RectBox = { x: 560, y: 1810, w: 380, h: 130 };

export type ArrivalPhase = 'sea' | 'strand' | 'reveal' | 'name' | 'region' | 'shore' | 'done';

export interface ArrivalUi {
  readonly phase: ArrivalPhase;
  readonly panel: {
    readonly kind: 'name' | 'region';
    readonly value: string;
    readonly count: number;
    readonly max: number;
    readonly rect: { x: number; y: number; w: number; h: number };
    readonly canPrimary: boolean;
  } | null;
}

export interface ArrivalOptions {
  readonly seed?: number;
  readonly selfId?: string;
  readonly others?: readonly ArrivalOther[];
  readonly saved?: ArrivalRecord | null;
  readonly onRecord?: (record: ArrivalRecord) => void;
  readonly onUi?: (ui: ArrivalUi) => void;
  readonly onArrive?: (result: {
    seats: ArrivalSeat[];
    selfId: string;
    profile: ArrivalProfile;
  }) => void;
}

export interface ArrivalHandle {
  readonly ready: Promise<unknown>;
  phase(): ArrivalPhase;
  profile(): ArrivalProfile;
  seats(): ArrivalSeat[];
  update(t: number): void;
  tap(x: number, y: number, t: number): boolean;
  setInput(text: string): void;
  getInput(): string;
  pressEnter(t: number): boolean;
  touch(t: number): void;
  submitName(name: string, t: number): boolean;
  submitRegion(region: string | null, t: number): boolean;
  proceed(t: number): boolean;
  dispose(): void;
}

function hitRect(x: number, y: number, r: RectBox): boolean {
  return Math.abs(x - r.x) <= r.w / 2 && Math.abs(y - r.y) <= r.h / 2;
}

// ---------------------------------------------------------------------------

export function createArrival(stage: Stage, o: ArrivalOptions = {}): ArrivalHandle {
  const seed = o.seed ?? 1;
  const selfId = o.selfId ?? 'seat-self';
  const saved = o.saved && o.saved.seatId === selfId && isValidName(o.saved.name) ? o.saved : null;
  const selfLook: Look = { ...arrivalLook(selfId) };
  let name = saved?.name ?? '';
  let publicRegion = saved && !saved.hiddenRegion ? saved.publicRegion : undefined;
  let hiddenRegion = saved ? saved.hiddenRegion || !saved.publicRegion : true;
  let phase: ArrivalPhase = saved ? 'shore' : 'sea';

  const profile = (): ArrivalProfile => ({
    seatId: selfId,
    look: selfLook,
    name,
    hiddenRegion,
    ...(publicRegion && !hiddenRegion ? { publicRegion } : {}),
  });
  const others: readonly ArrivalOther[] = o.others ?? [];
  const seats = (): ArrivalSeat[] => arrivalSeats(profile(), others, selfId);

  // 浜の背景（placePlanes の beach と、残る層の朝）
  const backdrop = createPlace(stage, 'beach', seed, () => [], 'morning');

  // 海の覆い（暗い空・海・8 コマの波・流されていく白い紙）
  const seaPlanes: Plane[] = [];
  const seaSky = new Plane('arr-sea-sky', { depth: 1.02 });
  seaSky.cache = true;
  // 画面全体を覆う暗い夜空の紙（下の浜が見えないように）
  seaSky.add(
    shape(
      rect(-220, -450, 1300, 2550),
      { fill: NIGHT.sky, rough: 12, rim: 8, seed: seed + 9 },
      'sea-sky-full',
    ),
  );
  seaSky.add(
    shape(
      smoothClosed(
        [
          [-200, -400],
          [1300, -400],
          [1300, 700],
          [800, 640],
          [400, 690],
          [-200, 620],
        ],
        8,
      ),
      { fill: '#352a44', rough: 14, rim: 8, seed: seed + 10 },
      'sea-sky',
    ),
  );
  seaSky.add(
    shape(
      smoothClosed(
        [
          [-200, 520],
          [260, 480],
          [620, 520],
          [1280, 460],
          [1280, 800],
          [-200, 800],
        ],
        8,
      ),
      { fill: '#41304f', rough: 12, rim: 7, seed: seed + 11 },
      'sea-horizon',
    ),
  );
  seaPlanes.push(seaSky);

  const seaBody = new Plane('arr-sea-body', { depth: 1.03 });
  seaBody.cache = true;
  seaBody.add(
    shape(
      smoothClosed(
        [
          [-220, 700],
          [240, 680],
          [620, 720],
          [1280, 660],
          [1280, 2600],
          [-220, 2600],
        ],
        8,
      ),
      { fill: NIGHT.sea, rough: 12, rim: 7, seed: seed + 12 },
      'sea-dark',
    ),
  );
  (
    [
      [300, 860, 260, 16, -0.02],
      [760, 980, 320, 18, 0.02],
      [470, 1120, 360, 22, -0.01],
      [850, 1250, 300, 20, 0.015],
    ] as [number, number, number, number, number][]
  ).forEach(([x, y, w, h, rot], i) =>
    seaBody
      .add(
        shape(
          lumpy(w, h, seed + 20 + i, 0.05),
          { fill: NIGHT.seaLight, rough: 7, rim: 4, seed: seed + 20 + i, mottle: 0.3 },
          `sea-light${i}`,
        ),
      )
      .set({ x, y, rotation: rot }),
  );
  seaPlanes.push(seaBody);

  // 波：白い紙の帯が 8 コマで寄せる
  const wavePlane = new Plane('arr-waves', { depth: 1.04 });
  const waveRows: { node: Shape; x: number; y: number; rot: number; phase: number }[] = [];
  (
    [
      [250, 830, 280, 0.03, 0],
      [660, 900, 340, -0.02, 3],
      [1030, 980, 260, 0.04, 5],
      [380, 1040, 360, -0.03, 1],
      [820, 1150, 340, 0.02, 4],
      [560, 1280, 400, -0.015, 2],
      [300, 1420, 420, 0.02, 6],
      [760, 1560, 460, -0.02, 7],
    ] as [number, number, number, number, number][]
  ).forEach(([x, y, w, rot, phase], i) => {
    const node = wavePlane.add(
      shape(
        lumpy(w, 16, seed + 40 + i, 0.06),
        { fill: '#e9e4f2', rough: 6, rim: 4, seed: seed + 40 + i, mottle: 0.3, fibers: 0.4 },
        `wave${i}`,
      ),
    );
    node.frameRate = 8;
    node.set({ x, y, rotation: rot });
    node.animate((n, t) => {
      const step = (Math.floor(t / 125) + phase) % 8;
      const u = step / 7;
      n.x = x + u * 70;
      n.y = y + u * 44;
      n.rotation = rot + 0.05 * Math.sin((step / 8) * Math.PI * 2);
      n.opacity = 0.35 + 0.6 * Math.sin((step / 8) * Math.PI);
    });
    waveRows.push({ node, x, y, rot, phase });
  });
  seaPlanes.push(wavePlane);

  // 流されていく白い紙の人形（まだ色のない紙）
  const driftPlane = new Plane('arr-drift', { depth: 1.05 });
  const drift = new Group('drift');
  drift.frameRate = 8;
  drift
    .add(
      shape(
        lumpy(86, 24, seed + 60, 0.08),
        { fill: '#d9d6e6', rough: 7, rim: 5, seed: seed + 60 },
        'foam',
      ),
    )
    .set({ x: 4, y: 22 });
  drift
    .add(
      shape(
        lumpy(62, 30, seed + 61, 0.06),
        { fill: '#f6eedb', rough: 5, rim: 4, seed: seed + 61 },
        'body',
      ),
    )
    .set({ x: 4, y: -4, rotation: -0.08 });
  drift
    .add(
      shape(
        oval(24, 23, 0, 0, 24),
        { fill: '#f6eedb', rough: 4, rim: 3.5, seed: seed + 62 },
        'head',
      ),
    )
    .set({ x: -46, y: -18 });
  drift
    .add(
      shape(
        lumpy(30, 11, seed + 63, 0.12),
        { fill: '#f6eedb', rough: 3.5, rim: 2.6, seed: seed + 63 },
        'arm',
      ),
    )
    .set({ x: 12, y: -26, rotation: 0.45 });
  drift
    .add(
      shape(
        lumpy(34, 11, seed + 64, 0.1),
        { fill: '#f6eedb', rough: 3.5, rim: 2.6, seed: seed + 64 },
        'leg',
      ),
    )
    .set({ x: 48, y: 4, rotation: 0.12 });
  drift
    .add(
      shape(
        lumpy(28, 10, seed + 65, 0.1),
        { fill: '#f6eedb', rough: 3.5, rim: 2.6, seed: seed + 65 },
        'leg2',
      ),
    )
    .set({ x: 44, y: -10, rotation: -0.18 });
  driftPlane.add(drift);
  drift.animate((n, t) => {
    const u = clamp01(t / SEA_MS);
    const k = Math.floor(t / 125);
    n.x = -80 + u * 760;
    n.y = 1010 + u * 240 + Math.sin(k * 1.3) * 10;
    n.rotation = 0.18 + Math.sin(k * 0.9) * 0.06 - u * 0.1;
  });
  seaPlanes.push(driftPlane);

  // 浜の人物の層
  const chars = new Plane('arr-chars', { depth: 0.6 });
  const whiteRig = createFigure({
    look: { ...selfLook, self: false, name: 'white' },
    seed: hash(seed, selfId, 'white'),
    name: 'arr-white',
    paper: whitePaper,
    paperHead: true,
    cache: false,
  });
  // 色の側にだけ、自分の印（台紙と赤い糸の札）を付ける（look.self を有効にする）
  const selfColorRig = createFigure({
    look: { ...selfLook, self: true, name: 'color' },
    seed: hash(seed, selfId, 'white'),
    name: 'arr-self',
    paper: (w) => seepMaterial(washi(w)),
    paperHead: true,
    cache: false,
  });
  selfColorRig.visible = false;
  chars.add(whiteRig, selfColorRig);
  whiteRig.set({
    x: STRAND_SPOT.x,
    y: STRAND_SPOT.y,
    scaleX: STRAND_SPOT.s,
    scaleY: STRAND_SPOT.s,
  });
  selfColorRig.set({
    x: STRAND_SPOT.x,
    y: STRAND_SPOT.y,
    scaleX: STRAND_SPOT.s,
    scaleY: STRAND_SPOT.s,
  });
  whiteRig.play(MORE.lieDown, { at: 0 });
  selfColorRig.play(MORE.lieDown, { at: 0 });

  // 色がしみる紙きれ（うれしい瞬間の紙吹雪）
  const scraps = new Plane('arr-scraps', { depth: 0.66 });
  const scrapNodes: { node: Shape; angle: number; speed: number; color: string }[] = [];
  const scrapColors = [
    selfLook.clothes.color,
    selfLook.hair.color,
    selfLook.item.kind === 'none' ? '#e9a83a' : selfLook.item.color,
    '#f6eedb',
    '#e9a83a',
    '#4f9aa8',
    '#a3485a',
    '#8aa64e',
  ];
  for (let i = 0; i < 10; i++) {
    const node = shape(
      lumpy(16 + (i % 3) * 4, 22, seed + 80 + i, 0.2),
      {
        fill: scrapColors[i % scrapColors.length] as string,
        rough: 3,
        rim: 2,
        seed: seed + 80 + i,
      },
      `scrap${i}`,
    );
    node.visible = false;
    node.frameRate = 8;
    scraps.add(node);
    scrapNodes.push({
      node,
      angle: (i / 10) * Math.PI * 2 + 0.4,
      speed: 1 + (i % 3) * 0.25,
      color: scrapColors[i % scrapColors.length] as string,
    });
  }

  // ふれる案内の紙
  const hintPlane = new Plane('arr-hint', { depth: 1.5 });
  const hint = new Group('hint');
  hint.add(
    shape(
      roundish(560, 130, seed + 90),
      { fill: WASHI.kinari, rough: 8, rim: 6, seed: seed + 90, mottle: 0.4 },
      'hint-paper',
    ),
  );
  const hintText = hint.add(
    new TextBlock(ARRIVAL_LABELS.touchHint, TITLE_STYLE, { anchorX: 0.5, anchorY: 0.5 }),
  );
  hintText.set({ y: 2 });
  hint.set({ x: 540, y: 1240, rotation: -0.02 });
  hint.visible = false;
  hintPlane.add(hint);
  hint.animate((n, t) => {
    n.y = 1240 + Math.sin(t / 500) * 8;
  });

  // 名前・出身の紙（DOM 入力はこの紙の上に一瞬だけ重ねる）
  const panelPlane = new Plane('arr-panel', { depth: 1.6 });
  panelPlane.visible = false;
  panelPlane.add(
    new Shape(rect(-200, -400, 1280, 2400), flat({ fill: 'rgba(59,45,39,0.24)' }), 'arr-dim'),
  );
  const panel = new Group('arr-panel-body');
  panel.set({ x: 540, y: 880, rotation: -0.008 });
  panel.add(
    shape(
      roundish(900, 760, seed + 100),
      { fill: WASHI.kinari, rough: 11, rim: 8, seed: seed + 100, mottle: 0.4 },
      'panel-paper',
    ),
  );
  panelPlane.add(panel);

  interface PaperPanel {
    group: Group;
    title: TextBlock;
    note: TextBlock;
    fieldLabel: TextBlock;
    count: TextBlock;
    buttons: { rect: RectBox; group: Group; text: TextBlock }[];
  }
  const makeButton = (
    rect: RectBox,
    label: string,
    name: string,
    style: TextStyle,
    fill: string,
  ) => {
    const g = new Group(name);
    g.set({ x: rect.x - 540, y: rect.y - 880 });
    g.add(
      shape(
        roundish(rect.w, rect.h, hash(seed, name)),
        { fill, rough: 8, rim: 6, seed: hash(seed, name), mottle: 0.35 },
        `${name}-paper`,
      ),
    );
    const t = g.add(new TextBlock(label, style, { anchorX: 0.5, anchorY: 0.5 }));
    t.set({ y: 2 });
    return { group: g, text: t };
  };
  const buildPanel = (kind: 'name' | 'region'): PaperPanel => {
    const g = new Group(`arr-${kind}`);
    const title = g.add(
      new TextBlock(
        kind === 'name' ? ARRIVAL_LABELS.nameTitle : ARRIVAL_LABELS.regionTitle,
        TITLE_STYLE,
        { anchorX: 0.5, anchorY: 0.5 },
      ),
    );
    title.set({ y: -280 });
    const note = g.add(
      new TextBlock(
        kind === 'name' ? ARRIVAL_LABELS.nameNote : ARRIVAL_LABELS.regionNote,
        NOTE_STYLE,
        { anchorX: 0.5, anchorY: 0.5 },
      ),
    );
    note.set({ y: -220 });
    const field = g.add(
      shape(
        roundish(FIELD.w, FIELD.h, seed + (kind === 'name' ? 110 : 120)),
        {
          fill: '#f7efde',
          rough: 6,
          rim: 5,
          seed: seed + (kind === 'name' ? 110 : 120),
          mottle: 0.3,
        },
        'field-paper',
      ),
    );
    field.set({ x: FIELD.x - 540, y: FIELD.y - 880 });
    const fieldLabel = g.add(
      new TextBlock(
        kind === 'name' ? ARRIVAL_LABELS.nameField : ARRIVAL_LABELS.regionField,
        FIELD_LABEL,
        { anchorX: 0, anchorY: 0.5 },
      ),
    );
    fieldLabel.set({ x: FIELD.x - 540 - FIELD.w / 2 + 26, y: FIELD.y - 880 - FIELD.h / 2 + 28 });
    const count = g.add(
      new TextBlock(kind === 'name' ? `0/${MAX_NAME}` : `0/${MAX_REGION}`, FIELD_LABEL, {
        anchorX: 1,
        anchorY: 0.5,
      }),
    );
    count.set({ x: FIELD.x - 540 + FIELD.w / 2 - 24, y: FIELD.y - 880 + FIELD.h / 2 - 24 });
    const buttons: PaperPanel['buttons'] = [];
    if (kind === 'name') {
      const b = makeButton(
        NAME_OK,
        ARRIVAL_LABELS.nameOk,
        'name-ok',
        STYLE.request,
        WASHI.torinoko,
      );
      g.add(b.group);
      buttons.push({ rect: NAME_OK, ...b });
    } else {
      const show = makeButton(
        REGION_SHOW,
        ARRIVAL_LABELS.regionShow,
        'region-show',
        STYLE.name,
        WASHI.torinoko,
      );
      const hide = makeButton(
        REGION_HIDE,
        ARRIVAL_LABELS.regionHide,
        'region-hide',
        STYLE.name,
        '#eadfc8',
      );
      g.add(show.group, hide.group);
      buttons.push({ rect: REGION_SHOW, ...show }, { rect: REGION_HIDE, ...hide });
    }
    g.visible = false;
    panel.add(g);
    return { group: g, title, note, fieldLabel, count, buttons };
  };
  const namePanel = buildPanel('name');
  const regionPanel = buildPanel('region');

  // 浜の紙の「1日目へ」
  const shorePlane = new Plane('arr-shore-ui', { depth: 1.5 });
  const shoreButton = new Group('arr-to-day');
  shoreButton.set({ x: SHORE_BUTTON.x, y: SHORE_BUTTON.y, rotation: -0.015 });
  shoreButton.add(
    shape(
      roundish(SHORE_BUTTON.w, SHORE_BUTTON.h, seed + 130),
      { fill: WASHI.torinoko, rough: 8, rim: 6, seed: seed + 130, mottle: 0.4 },
      'to-day-paper',
    ),
  );
  const shoreText = shoreButton.add(
    new TextBlock(ARRIVAL_LABELS.toDay, STYLE.request, { anchorX: 0.5, anchorY: 0.5 }),
  );
  shoreText.set({ y: 2 });
  shoreButton.add(pin(seed + 131)).set({ x: -150, y: -54, rotation: 0.2 });
  shoreButton.visible = false;
  shorePlane.add(shoreButton);

  // 他の五席（すでに浜にいる人／漂流中の紙の舟）
  const otherRigs: Rig[] = [];
  const boats: { group: Group; baseY: number; phase: number }[] = [];
  const list5 = others.slice(0, 5);
  list5.forEach((other, i) => {
    const spot = OTHER_SPOTS[i];
    if (!spot) return;
    if (other.arrived) {
      const rig = createFigure({
        look: { ...other.look, name: other.name, self: false },
        seed: hash(seed, other.id),
        name: `other-${other.id}`,
      });
      rig.set({ x: spot.x, y: spot.y, scaleX: spot.s, scaleY: spot.s });
      rig.timeOffset = i * 173;
      rig.play(spot.pose, { at: 0 });
      rig.visible = false;
      chars.add(rig);
      otherRigs.push(rig);
    } else {
      const boatSpot = BOAT_SPOTS[i % BOAT_SPOTS.length] as { x: number; y: number };
      const g = new Group(`boat-${other.id}`);
      g.frameRate = 8;
      g.set({ x: boatSpot.x, y: boatSpot.y, rotation: -0.05 + (i % 3) * 0.04 });
      const cloth = other.look.clothes.color;
      g.add(
        shape(
          smoothClosed(
            [
              [-58, -8],
              [0, 4],
              [58, -8],
              [40, 22],
              [0, 30],
              [-40, 22],
            ],
            6,
          ),
          { fill: '#f2e7d2', rough: 6, rim: 5, seed: hash(seed, other.id, 'hull'), mottle: 0.3 },
          'hull',
        ),
      );
      g.add(
        shape(
          smoothClosed(
            [
              [0, -6],
              [42, -4],
              [8, -72],
            ],
            6,
          ),
          { fill: cloth, rough: 5, rim: 4, seed: hash(seed, other.id, 'sail'), mottle: 0.4 },
          'sail',
        ),
      );
      g.add(
        shape(
          lumpy(5, 40, hash(seed, other.id, 'mast'), 0.05),
          { fill: WASHI.sumiSoft, rough: 2, rim: 1.2, seed: hash(seed, other.id, 'mast') },
          'mast',
        ),
      ).set({ y: -36 });
      const t = g.add(
        new TextBlock(ARRIVAL_LABELS.drifting, TAG_STYLE, { anchorX: 0.5, anchorY: 0.5 }),
      );
      t.set({ y: 54 });
      g.add(
        shape(
          lumpy(82, 24, hash(seed, other.id, 'tag'), 0.05),
          { fill: WASHI.kinari, rough: 5, rim: 3.5, seed: hash(seed, other.id, 'tag') },
          'tag-paper',
        ),
      ).set({ y: 54, z: -1 });
      g.visible = false;
      chars.add(g);
      const ph = i * 0.9;
      g.animate((n, t) => {
        const k = Math.floor(t / 125) + ph;
        n.y = boatSpot.y + Math.sin(k * 1.1) * 9;
        n.rotation = -0.05 + (i % 3) * 0.04 + Math.sin(k * 0.8) * 0.06;
      });
      boats.push({ group: g, baseY: boatSpot.y, phase: ph });
    }
  });

  // 状態と操作
  let tNow = 0;
  let strandStart: number | null = saved ? null : null;
  let revealStart: number | null = null;
  let input = '';
  let panelOpen: 'name' | 'region' | null = null;
  let arrivedFired = false;

  const ui = (): ArrivalUi => {
    let panelInfo: ArrivalUi['panel'] = null;
    if (panelOpen === 'name') {
      panelInfo = {
        kind: 'name',
        value: input,
        count: [...input].length,
        max: MAX_NAME,
        rect: { x: FIELD.x - FIELD.w / 2, y: FIELD.y - FIELD.h / 2, w: FIELD.w, h: FIELD.h },
        canPrimary: isValidName(input),
      };
    } else if (panelOpen === 'region') {
      panelInfo = {
        kind: 'region',
        value: input,
        count: [...input].length,
        max: MAX_REGION,
        rect: { x: FIELD.x - FIELD.w / 2, y: FIELD.y - FIELD.h / 2, w: FIELD.w, h: FIELD.h },
        canPrimary: input.trim().length > 0,
      };
    }
    return { phase, panel: panelInfo };
  };
  const emitUi = () => o.onUi?.(ui());

  const applyShore = () => {
    phase = 'shore';
    panelOpen = null;
    panelPlane.visible = false;
    shoreButton.visible = true;
    // 自分を浜の立ち位置へ（色はもう決まっている）
    whiteRig.visible = false;
    selfColorRig.visible = true;
    selfColorRig.data['seep'] = 1;
    selfColorRig.set({
      x: SELF_SHORE_SPOT.x,
      y: SELF_SHORE_SPOT.y,
      scaleX: SELF_SHORE_SPOT.s,
      scaleY: SELF_SHORE_SPOT.s,
    });
    selfColorRig.play(MORE.wave, { at: 0 });
    for (const r of otherRigs) r.visible = true;
    for (const b of boats) b.group.visible = true;
    emitUi();
  };

  const openName = () => {
    phase = 'name';
    panelOpen = 'name';
    input = '';
    panelPlane.visible = true;
    namePanel.group.visible = true;
    regionPanel.group.visible = false;
    updateCounts();
    emitUi();
  };
  const openRegion = () => {
    phase = 'region';
    panelOpen = 'region';
    input = '';
    panelPlane.visible = true;
    namePanel.group.visible = false;
    regionPanel.group.visible = true;
    updateCounts();
    emitUi();
  };
  const updateCounts = () => {
    if (panelOpen === 'name') {
      namePanel.count.text = `${[...input].length}/${MAX_NAME}`;
      const b = namePanel.buttons[0];
      if (b) b.group.opacity = isValidName(input) ? 1 : 0.4;
    } else if (panelOpen === 'region') {
      regionPanel.count.text = `${[...input].length}/${MAX_REGION}`;
      const b = regionPanel.buttons[0];
      if (b) b.group.opacity = input.trim().length > 0 ? 1 : 0.4;
    }
  };

  const beginReveal = (t: number) => {
    if (phase !== 'strand') return;
    phase = 'reveal';
    revealStart = t;
    hint.visible = false;
    emitUi();
  };

  const commitName = (val: string, t: number): boolean => {
    if (phase !== 'name') return false;
    if (!isValidName(val)) return false;
    name = val.trim();
    o.onRecord?.(finishArrival(selfId, name, hiddenRegion ? null : (publicRegion ?? null)));
    void t;
    openRegion();
    return true;
  };
  const commitRegion = (region: string | null, t: number): boolean => {
    if (phase !== 'region') return false;
    let rec: ArrivalRecord;
    try {
      rec = finishArrival(selfId, name, region);
    } catch {
      return false;
    }
    publicRegion = rec.publicRegion;
    hiddenRegion = rec.hiddenRegion;
    o.onRecord?.(rec);
    void t;
    applyShore();
    return true;
  };

  const finish = (t: number): boolean => {
    if (phase !== 'shore') return false;
    phase = 'done';
    void t;
    emitUi();
    if (!arrivedFired) {
      arrivedFired = true;
      o.onArrive?.({ seats: seats(), selfId, profile: profile() });
    }
    return true;
  };

  const update = (t: number) => {
    tNow = t;
    // 海→浜への切り替え
    if (phase === 'sea') {
      if (strandStart === null) strandStart = t;
      if (t - strandStart >= SEA_MS) {
        phase = 'strand';
        hint.visible = true;
        emitUi();
      }
    }
    // 海の覆いを引く（打ち上げられたら、波の紙がすっと退く）
    const cover = saved
      ? 0
      : strandStart === null
        ? 1
        : 1 - clamp01((t - (strandStart + SEA_MS)) / SEA_FADE_MS);
    for (const pl of seaPlanes) {
      pl.opacity = cover;
      pl.visible = cover > 0.005;
    }
    // 見える案内
    hint.visible = phase === 'strand';
    hintPlane.visible = phase === 'strand';
    // 背景の浜
    backdrop.update(t);
    // リグの姿勢と、色のしみ
    if (
      phase === 'sea' ||
      phase === 'strand' ||
      phase === 'reveal' ||
      phase === 'name' ||
      phase === 'region'
    ) {
      const rev = revealStart;
      const e = rev === null ? -1 : t - rev;
      const p = rev === null ? 0 : easeOutCubic(clamp01(e / SEEP_MS));
      whiteRig.visible = p < 0.999;
      selfColorRig.visible = rev !== null && p > 0.001;
      selfColorRig.data['seep'] = p;
      // 倒れているポーズの胸もと（root x150, y-16, 角度 -84°・胸 y -96 を回した位置）
      selfColorRig.data['seepCenter'] = [
        STRAND_SPOT.x + 54.5 * STRAND_SPOT.s,
        STRAND_SPOT.y - 26 * STRAND_SPOT.s,
      ];
      selfColorRig.data['seepScale'] = STRAND_SPOT.s;
      whiteRig.play(MORE.lieDown, { at: 0 });
      selfColorRig.play(MORE.lieDown, { at: 0 });
      if (rev !== null && t >= rev + RISE_AT) {
        const at = rev + RISE_AT;
        whiteRig.setLayer('rise', WAKE_UP, { at, blend: 500 });
        selfColorRig.setLayer('rise', WAKE_UP, { at, blend: 500 });
      } else {
        whiteRig.setLayer('rise', null, { at: 0 });
        selfColorRig.setLayer('rise', null, { at: 0 });
      }
      // 紙きれ
      scrapNodes.forEach((sc, i) => {
        if (rev === null) {
          sc.node.visible = false;
          return;
        }
        const se = t - (rev + SEEP_MS * 0.35);
        if (se < 0 || se > 1500) {
          sc.node.visible = false;
          return;
        }
        const u = easeOutCubic(se / 1500);
        const rad = 90 + u * 230 * sc.speed;
        sc.node.visible = true;
        sc.node.set({
          x: STRAND_SPOT.x + Math.cos(sc.angle) * rad,
          y: STRAND_SPOT.y - 120 * STRAND_SPOT.s + Math.sin(sc.angle) * rad - 80 * u,
          rotation: sc.angle * 2 + u * 3 + i,
          opacity: 1 - u * u,
          scaleX: 1 - 0.25 * u,
          scaleY: 1 - 0.25 * u,
        });
      });
      // 披露が終わったら名前の紙へ
      if (phase === 'reveal' && rev !== null && t - rev >= REVEAL_MS) {
        openName();
      }
    } else {
      // shore / done
      if (phase === 'shore' || phase === 'done') {
        whiteRig.visible = false;
        selfColorRig.visible = true;
        selfColorRig.data['seep'] = 1;
        selfColorRig.play(MORE.wave, { at: 0 });
        selfColorRig.setLayer('rise', null, { at: 0 });
        for (const r of otherRigs) r.visible = true;
        for (const b of boats) b.group.visible = true;
      }
      scrapNodes.forEach((sc) => {
        const se = revealStart === null ? -1 : t - revealStart;
        if (se < 0 || se > SEEP_MS + 1500) {
          sc.node.visible = false;
          return;
        }
        // 名前の紙の間も、紙きれの残りは舞い続ける
        const u = easeOutCubic(clamp01((se - SEEP_MS * 0.35) / 1500));
        const rad = 90 + u * 230 * sc.speed;
        sc.node.visible = se > SEEP_MS * 0.35;
        sc.node.set({
          x: STRAND_SPOT.x + Math.cos(sc.angle) * rad,
          y: STRAND_SPOT.y - 120 * STRAND_SPOT.s + Math.sin(sc.angle) * rad - 80 * u,
          rotation: sc.angle * 2 + u * 3,
          opacity: 1 - u * u,
        });
      });
    }
    shorePlane.visible = phase === 'shore' || phase === 'done';
    shoreButton.visible = phase === 'shore';
  };

  const tap = (x: number, y: number, t: number): boolean => {
    tNow = t;
    if (phase === 'sea') return false;
    if (phase === 'strand') {
      beginReveal(t);
      return true;
    }
    if (phase === 'name') {
      if (hitRect(x, y, NAME_OK)) return commitName(input, t);
      return false;
    }
    if (phase === 'region') {
      if (hitRect(x, y, REGION_SHOW)) {
        if (!input.trim()) return false;
        return commitRegion(input, t);
      }
      if (hitRect(x, y, REGION_HIDE)) return commitRegion(null, t);
      return false;
    }
    if (phase === 'shore') {
      if (hitRect(x, y, SHORE_BUTTON)) return finish(t);
      return false;
    }
    return false;
  };

  const setInput = (text: string) => {
    if (panelOpen === null) return;
    const max = panelOpen === 'name' ? MAX_NAME : MAX_REGION;
    input = [...text].slice(0, max).join('');
    updateCounts();
    emitUi();
  };

  for (const pl of [...seaPlanes, chars, scraps, hintPlane, panelPlane, shorePlane]) {
    stage.scene.add(pl);
  }

  const handle: ArrivalHandle = {
    ready: arrivalFontReady([
      ...list5.map((x) => x.name),
      'しお',
      '北海道',
      ARRIVAL_LABELS.touchHint,
    ]),
    phase: () => phase,
    profile,
    seats,
    update,
    tap,
    setInput,
    getInput: () => input,
    pressEnter(t) {
      if (phase === 'name') {
        if (isValidName(input)) return commitName(input, t);
        return false;
      }
      if (phase === 'region') {
        if (input.trim()) return commitRegion(input, t);
        return commitRegion(null, t);
      }
      if (phase === 'strand') {
        beginReveal(t);
        return true;
      }
      if (phase === 'shore') return finish(t);
      return false;
    },
    touch(t) {
      beginReveal(t);
    },
    submitName(v, t) {
      if (phase === 'reveal') {
        // 時間が来ていれば名前の紙に移る
        if (revealStart !== null && t - revealStart >= REVEAL_MS) openName();
      }
      if (phase !== 'name') return false;
      setInput(v);
      return commitName(input, t);
    },
    submitRegion(region, t) {
      if (phase !== 'region') return false;
      if (region !== null) setInput(region);
      return commitRegion(region, t);
    },
    proceed(t) {
      return finish(t);
    },
    dispose() {
      for (const pl of [...seaPlanes, chars, scraps, hintPlane, panelPlane, shorePlane]) {
        stage.scene.remove(pl);
      }
    },
  };

  // 保存から始まるときは、浜の立ち姿にする
  if (saved) {
    applyShore();
    shoreButton.visible = true;
  }
  void tNow;

  // 起動直後に一度、姿を整える
  handle.update(0);
  return handle;
}
