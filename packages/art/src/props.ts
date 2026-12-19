// 小物と、紙に書いた文字の部品。すべてちぎった和紙（washi）で作る。
// 場面はこれを並べて作る。動く小物（葉の束、波、火）は、コマ打ちで束ごと焼く（cacheStepped）。

import {
  Group,
  hash,
  Shape,
  TextBlock,
  type Material,
  type Node,
  type PaperPath,
} from '@yoribi/stage';
import { DAY, NIGHT, WASHI, darken } from './palette.ts';
import { fromPoints, frond, lumpy, oval, ribbon, smoothClosed, type Pt } from './shapes.ts';
import { STYLE } from './text.ts';
import { washi, type WashiOptions } from './washi.ts';

export const shape = (path: PaperPath, o: WashiOptions, name: string) =>
  new Shape(path, washi(o), name);

/** 語りの帯：ちぎった鳥の子の紙。見出しは小さく、語りは大きく */
export function band(
  heading: string,
  narration: string,
  seed: number,
  x: number,
  y: number,
  rot: number,
): Group {
  const g = new Group('band');
  const head = g.add(new TextBlock(heading, STYLE.title, { name: 'heading' }));
  const text = g.add(new TextBlock(narration, STYLE.narration, { name: 'narration' }));
  const hm = head.measure();
  const tm = text.measure();
  const w = Math.max(hm.boxWidth, tm.boxWidth) + 110;
  const h = hm.height + 16 + tm.height + 90;
  const paper = g.add(
    shape(roundish(w, h, seed), { fill: WASHI.torinoko, rough: 11, rim: 8, seed }, 'band-paper'),
  );
  paper.z = -1;
  head.set({ x: -w / 2 + 55, y: -h / 2 + 45 });
  text.set({ x: -w / 2 + 55, y: -h / 2 + 45 + hm.height + 16 });
  g.set({ x, y, rotation: rot });
  return g;
}

/** 角の丸い、少しゆがんだ紙の形 */
export function roundish(w: number, h: number, seed: number): PaperPath {
  const r = hash(seed, 'roundish') % 1000;
  const k = (r / 1000) * 10;
  return smoothClosed(
    [
      [-w / 2 + 10, -h / 2 + k],
      [0, -h / 2 - 6],
      [w / 2 - 6, -h / 2 + 4],
      [w / 2 + 4, 0],
      [w / 2 - 10, h / 2 - k],
      [0, h / 2 + 4],
      [-w / 2 + 4, h / 2 - 2],
      [-w / 2 - 6, 0],
    ],
    10,
  );
}

/** 札（要求）：小さな生成りの紙に文字 */
export function tag(text: string, seed: number): Group {
  const g = new Group('request-tag');
  const t = g.add(new TextBlock(text, STYLE.request, { anchorX: 0.5, anchorY: 0.5 }));
  const m = t.measure();
  const w = m.boxWidth + 70;
  const h = m.height + 56;
  g.add(
    shape(roundish(w, h, seed), { fill: WASHI.kinari, rough: 7, rim: 5, seed }, 'tag-paper'),
  ).z = -1;
  return g;
}

/** 名前の小さな札 */
export function nameTag(name: string, seed: number): Group {
  const g = new Group(`name-${name}`);
  const t = g.add(new TextBlock(name, STYLE.name, { anchorX: 0.5, anchorY: 0.5 }));
  const m = t.measure();
  g.add(
    shape(
      lumpy(m.boxWidth / 2 + 26, 30, seed, 0.04),
      { fill: WASHI.kinari, rough: 5, rim: 3.5, seed },
      'name-paper',
    ),
  ).z = -1;
  return g;
}

/** 洗濯ばさみの代わりの、小さな木の留め具 */
export function pin(seed: number): Shape {
  return shape(
    lumpy(11, 22, seed, 0.06),
    { fill: DAY.driftwood, rough: 3, rim: 2, seed, mottle: 0.5, fibers: 0.3 },
    'pin',
  );
}

/** 椰子の木（幹と葉）。幹は焼く層へ、葉は揺れる層へ */
export function palm(
  seed: number,
  trunkPts: Pt[],
  crown: Pt,
  leaves: [number, number, number][],
): { trunk: Group; crown: Group } {
  const trunk = new Group('palm-trunk');
  trunk.add(
    shape(
      ribbon(trunkPts, (u) => 70 - 30 * u),
      { fill: DAY.trunk, rough: 7, rim: 5, seed: seed + 1 },
      'trunk',
    ),
  );
  // 幹の節（ちぎった帯を重ねる）
  for (let i = 1; i < 7; i++) {
    const u = i / 7;
    const n = trunkPts.length - 1;
    const f = u * n;
    const a = trunkPts[Math.floor(f)] as Pt;
    const b = trunkPts[Math.min(n, Math.floor(f) + 1)] as Pt;
    const x = a[0] + (b[0] - a[0]) * (f - Math.floor(f));
    const y = a[1] + (b[1] - a[1]) * (f - Math.floor(f));
    trunk
      .add(
        shape(
          lumpy(34 - u * 12, 7, seed + 40 + i, 0.1),
          { fill: DAY.trunkDark, rough: 3.5, rim: 2.5, seed: seed + 40 + i },
          `ring${i}`,
        ),
      )
      .set({ x, y, rotation: -0.15 });
  }
  const crownG = new Group('palm-crown');
  crownG.set({ x: crown[0], y: crown[1] });
  // 葉は 8 コマ/秒で揺れる：コマが変わるたびに束ごと 1 枚に焼く
  crownG.cache = true;
  crownG.cacheStepped = true;
  // 焼くコマを人とずらす（人は 431ms ずつずらしてある。8 コマ/秒の 1 コマ 125ms の中で、空いている所へ）
  crownG.timeOffset = 117;
  leaves.forEach(([a, L, droop], i) => {
    const leaf = crownG.add(
      shape(
        frond(L, 46, (a * Math.PI) / 180, droop, seed + 60 + i, 7),
        { fill: i % 2 ? DAY.frond : DAY.frondDark, rough: 6, rim: 4, seed: seed + 60 + i },
        `frond${i}`,
      ),
    );
    leaf.frameRate = 8;
    const ph = (hash(seed, i) % 1000) / 1000;
    leaf.animate((n, t) => {
      n.rotation = 0.035 * Math.sin((t / 2600 + ph) * Math.PI * 2);
    });
  });
  // 椰子の実
  (
    [
      [-18, 16],
      [16, 22],
      [0, 38],
    ] as Pt[]
  ).forEach(([x, y], i) =>
    crownG
      .add(
        shape(
          oval(19, 21, 0, 0, 24),
          { fill: DAY.coconut, rough: 4, rim: 3, seed: seed + 80 + i },
          `nut${i}`,
        ),
      )
      .set({ x, y }),
  );
  return { trunk, crown: crownG };
}

/** 打ち寄せる波：白い紙の帯が、3 コマ打ちで寄せては返す */
export function waves(seed: number, line: [number, number, number?][]): Group {
  const g = new Group('waves');
  g.cache = true;
  g.cacheStepped = true;
  g.timeOffset = 75;
  line.forEach(([x, y, rot], i) => {
    const w = shape(
      lumpy(150 + (i % 2) * 40, 14, seed + 100 + i, 0.05),
      { fill: DAY.foam, rough: 6, rim: 4, seed: seed + 100 + i, mottle: 0.3 },
      `wave${i}`,
    );
    w.frameRate = 8;
    const ph = i * 0.37;
    w.animate((n, t) => {
      const u = Math.sin((t / 2400 + ph) * Math.PI * 2);
      n.x = x + u * 10;
      n.y = y + u * 9;
      n.opacity = 0.7 + 0.3 * u;
    });
    w.rotation = rot ?? 0.04;
    g.add(w);
  });
  return g;
}

/** 空の枠：何も載っていない生成りの紙。ここに写真を置ける */
export function emptySlot(seed: number, w: number, h: number): Group {
  const g = new Group('empty-slot');
  // 写真と同じ形の、空の台紙（ちぎった生成りの紙）
  const sheet = smoothClosed(
    [
      [-w / 2, -h / 2],
      [w / 2, -h / 2 + 3],
      [w / 2 + 2, h / 2],
      [-w / 2 + 2, h / 2 - 2],
    ],
    8,
  );
  g.add(shape(sheet, { fill: '#f7efde', rough: 9, rim: 9, seed, mottle: 0.5 }, 'blank'));
  // 写真が入る所：一段くすんだ紙を、写真の窓と同じ大きさで
  g.add(
    shape(
      smoothClosed(
        [
          [-w / 2 + 22, -h / 2 + 22],
          [w / 2 - 22, -h / 2 + 24],
          [w / 2 - 20, h / 2 - 22],
          [-w / 2 + 20, h / 2 - 24],
        ],
        8,
      ),
      { fill: '#e6d8bd', rough: 6, rim: 3, seed: seed + 1, mottle: 0.7, fiber: '#f3e9d4' },
      'hollow',
    ),
  );
  const t = g.add(new TextBlock('ここに置ける', STYLE.small, { anchorX: 0.5, anchorY: 0.5 }));
  t.set({ y: h / 2 - 54 });
  return g;
}

// ---------------------------------------------------------------------------
// WP-04 で足した小物

/** 椰子の実（丸ごと） */
export function coconut(seed: number): Group {
  const g = new Group('coconut');
  g.add(shape(oval(34, 31, 0, 0, 30), { fill: DAY.coconut, rough: 4, rim: 3, seed }, 'nut'));
  g.add(
    shape(
      oval(9, 6, -8, -14, 14),
      { fill: darken(DAY.coconut, 0.25), noRim: true, seed: seed + 1 },
      'eye',
    ),
  );
  return g;
}

/** 割った椰子の実の器。water で水が入る（B04〜B06 の水） */
export function coconutCup(seed: number, water = true): Group {
  const g = new Group('coconut-cup');
  const bowl = fromPoints(
    Array.from({ length: 30 }, (_, i) => {
      const a = Math.PI * (i / 29);
      return [Math.cos(a) * 46, Math.sin(a) * 36] as Pt;
    }),
  );
  g.add(shape(bowl, { fill: DAY.coconut, rough: 4, rim: 3, seed }, 'shell'));
  g.add(
    shape(oval(46, 11, 0, 0, 30), { fill: '#efe2c4', rough: 3, rim: 2, seed: seed + 1 }, 'rim'),
  );
  if (water)
    g.add(
      shape(
        oval(38, 7.5, 0, 1, 30),
        { fill: DAY.seaLight, rough: 2.5, rim: 1.2, seed: seed + 2, fiber: '#cfe6e6' },
        'water',
      ),
    );
  return g;
}

/** 巻き貝・二枚貝 */
export function shell(seed: number, kind: 'clam' | 'spiral' = 'clam'): Group {
  const g = new Group('shell');
  if (kind === 'clam') {
    g.add(
      shape(
        fromPoints(
          Array.from({ length: 30 }, (_, i) => {
            const a = Math.PI + Math.PI * (i / 29);
            return [Math.cos(a) * 30, Math.sin(a) * 26 + 8] as Pt;
          }).concat([
            [24, 12],
            [0, 16],
            [-24, 12],
          ] as Pt[]),
        ),
        { fill: '#f4d2c0', rough: 3, rim: 2.4, seed },
        'clam',
      ),
    );
    for (let i = -2; i <= 2; i++)
      g.add(
        shape(
          ribbon(
            [
              [0, 12],
              [i * 11, -12],
            ],
            () => 2.4,
          ),
          { fill: '#e2b29c', noRim: true, seed: seed + 3 + i },
          `rib${i}`,
        ),
      );
  } else {
    g.add(shape(oval(18, 26, 0, 0, 24), { fill: '#efd6b8', rough: 3, rim: 2, seed }, 'spiral'));
    g.add(
      shape(
        oval(10, 14, 2, -8, 18),
        { fill: '#e0b98f', rough: 2, rim: 1.4, seed: seed + 1 },
        'whorl',
      ),
    );
  }
  return g;
}

/** 小さな木の実・果物 */
export function fruit(seed: number, color = '#d8442f'): Group {
  const g = new Group('fruit');
  g.add(shape(oval(17, 16, 0, 0, 22), { fill: color, rough: 3, rim: 2, seed }, 'body'));
  g.add(
    shape(oval(9, 4.5, 5, -16, 14), { fill: DAY.leaf, rough: 2, rim: 1.4, seed: seed + 1 }, 'leaf'),
  );
  return g;
}

/** 流木（長さ len、太さ w） */
export function driftwood(seed: number, len = 400, w = 38): Group {
  const g = new Group('driftwood');
  g.add(
    shape(
      ribbon(
        [
          [0, 0],
          [len * 0.35, -w * 0.36],
          [len * 0.75, w * 0.1],
          [len, -w * 0.26],
        ],
        (u) => w - w * 0.26 * u,
      ),
      { fill: DAY.driftwood, rough: 6, rim: 5, seed },
      'wood',
    ),
  );
  // 枝の残り
  g.add(
    shape(
      ribbon(
        [
          [len * 0.55, -w * 0.2],
          [len * 0.62, -w * 1.5],
        ],
        (u) => 12 - 6 * u,
      ),
      { fill: DAY.driftwood, rough: 3, rim: 2.4, seed: seed + 1 },
      'twig',
    ),
  );
  return g;
}

/** 岩（大きさ r） */
export function rock(seed: number, r = 90, color: string = DAY.rock): Group {
  const g = new Group('rock');
  g.add(shape(lumpy(r, r * 0.66, seed, 0.14), { fill: color, rough: 8, rim: 6, seed }, 'stone'));
  g.add(
    shape(
      lumpy(r * 0.45, r * 0.22, seed + 1, 0.12, -r * 0.22, -r * 0.3),
      {
        fill: darken(color, -0.0) === color ? '#b3a398' : color,
        rough: 5,
        rim: 3,
        seed: seed + 1,
        mottle: 0.5,
      },
      'light',
    ),
  );
  return g;
}

/** 薪の束（3 本を紐で） */
export function firewood(seed: number): Group {
  const g = new Group('firewood');
  [-18, 0, 18].forEach((dy, i) =>
    g
      .add(
        shape(
          ribbon(
            [
              [-110, 0],
              [110, 0],
            ],
            () => 24,
          ),
          { fill: i % 2 ? DAY.trunk : '#7a5236', rough: 4, rim: 3, seed: seed + i },
          `log${i}`,
        ),
      )
      .set({ y: dy, rotation: (i - 1) * 0.06 }),
  );
  g.add(
    shape(
      ribbon(
        [
          [-40, -36],
          [-40, 36],
        ],
        () => 7,
      ),
      { fill: DAY.twine, noRim: true, seed: seed + 5 },
      'tie',
    ),
  );
  g.add(
    shape(
      ribbon(
        [
          [40, -36],
          [40, 36],
        ],
        () => 7,
      ),
      { fill: DAY.twine, noRim: true, seed: seed + 6 },
      'tie2',
    ),
  );
  return g;
}

/** 大きな葉を重ねた敷物（寝床） */
export function leafMat(seed: number, w = 380): Group {
  const g = new Group('leaf-mat');
  for (let i = 0; i < 5; i++) {
    g.add(
      shape(
        frond(w * 0.62, 70, (i % 2 ? 8 : -8) * (Math.PI / 180), 0.05, seed + i, 6),
        { fill: i % 2 ? DAY.frond : DAY.leaf, rough: 6, rim: 4, seed: seed + i },
        `leaf${i}`,
      ),
    ).set({ x: -w / 2 + i * (w / 7), y: i % 2 ? -14 : 12, rotation: i % 2 ? 0.08 : -0.06 });
  }
  return g;
}

/** 干した布（綱にかける） */
export function cloth(seed: number, color = '#4f9aa8', w = 150, h = 190): Group {
  const g = new Group('cloth');
  g.add(
    shape(
      smoothClosed(
        [
          [-w / 2, 0],
          [w / 2, 4],
          [w / 2 - 8, h],
          [0, h - 16],
          [-w / 2 + 6, h - 4],
        ],
        8,
      ),
      { fill: color, rough: 6, rim: 4, seed },
      'cloth',
    ),
  );
  return g;
}

/**
 * 焚火：囲む石、2 本の薪、3 枚の炎（8 コマ/秒で形が変わる）。
 * lit を渡すと石と薪に火の照り返しが付く（夜）。照らされる Node を litNodes に返す。
 */
export function campfire(
  seed: number,
  lit?: { stone: (o: WashiOptions) => Material; log: (o: WashiOptions) => Material },
): { group: Group; litNodes: Node[] } {
  const fire = new Group('fire');
  const litNodes: Node[] = [];
  const stoneM = lit?.stone ?? washi;
  const logM = lit?.log ?? washi;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const st = fire.add(
      new Shape(
        lumpy(26, 18, seed + 500 + i, 0.15),
        stoneM({ fill: '#6a5552', rough: 4, rim: 2, seed: seed + 500 + i }),
        `stone${i}`,
      ),
    );
    st.set({ x: Math.cos(a) * 92, y: Math.sin(a) * 40 - 4 });
    litNodes.push(st);
  }
  [0.35, -0.35].forEach((rot, i) => {
    const l = fire.add(
      new Shape(
        ribbon(
          [
            [-80, 0],
            [80, 0],
          ],
          () => 30,
        ),
        logM({ fill: NIGHT.log, rough: 4, rim: 2.4, seed: seed + 41 + i, fiber: '#8a5a3a' }),
        `log${i + 1}`,
      ),
    );
    l.set({ rotation: rot, y: -12 });
    litNodes.push(l);
  });
  const flame = (name: string, color: string, w: number, h: number, k: number) => {
    const path = fromPoints(
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        const top = Math.sin(a) < 0;
        const y = top ? Math.sin(a) * h : Math.sin(a) * w * 0.55;
        const x = Math.cos(a) * w * (top ? 1 - 0.7 * Math.pow(-Math.sin(a), 1.6) : 1);
        return [x, y] as Pt;
      }),
    );
    const f = fire.add(
      new Shape(
        path,
        washi({ fill: color, rough: 5, rim: 3.5, seed: seed + k, fiber: '#ffe9b8', mottle: 0.6 }),
        name,
      ),
    );
    f.set({ y: -26 });
    f.frameRate = 8;
    f.animate((n, t) => {
      const q = flick(Math.floor(t / 125) * 13 + k);
      n.rotation = q[0] * 0.1;
      n.scaleY = 0.86 + q[1] * 0.26;
      n.scaleX = 0.92 + q[2] * 0.14;
    });
  };
  flame('flameOuter', NIGHT.flameOuter, 66, 190, 1);
  flame('flameMid', NIGHT.flameMid, 44, 138, 2);
  flame('flameInner', NIGHT.flameInner, 22, 76, 3);
  fire.frameRate = 8;
  fire.cache = true;
  fire.cacheStepped = true;
  return { group: fire, litNodes };
}

/** 炎の揺れの乱数（-1..1, 0..1, 0..1） */
function flick(seed: number): [number, number, number] {
  const r = (k: number) => (hash(seed, k) % 10000) / 10000;
  return [r(1) * 2 - 1, r(2), r(3)];
}

/** ひとことの紙（夜）。文字は width で折り返す */
export function notePaper(text: string, seed: number, width = 460): Group {
  const g = new Group(`note-${seed}`);
  const t = g.add(new TextBlock(text, STYLE.note, { width, anchorX: 0.5, anchorY: 0.5 }));
  const m = t.measure();
  g.add(
    new Shape(
      lumpy(m.boxWidth / 2 + 42, m.height / 2 + 32, seed, 0.05),
      washi({ fill: '#f4e9d0', rough: 6, rim: 4, seed, fiber: '#fbf1dc' }),
      'note-paper',
    ),
  ).z = -1;
  return g;
}
