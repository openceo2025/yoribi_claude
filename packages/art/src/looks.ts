// 姿の部品の一覧と、姿を決める道具。
//
// 姿（Look）は「肌の色 × 髪の形と色 × 服の形と色 × 持ち物ひとつ」の組み合わせ。
// 製品では、流れ着いたときに seed から一度だけ決まる（引き直しはない。PLAN §7 D1）。
// 性別を示す部品は持たない（まつ毛、スカート、ひげ、胸、リボン、口紅などは作らない）。
// 色は和紙の色。つや消しで、どれも生成りの地と墨の文字に合う。

import { hash, rng } from '@yoribi/stage';
import type { BodyStyle, HairStyle, ItemKind, Look } from './figure.ts';

/** 肌の色（暗い順）。どの肌にも同じ数の髪と服が合うように選んである */
export const SKINS = [
  '#5e3b2a',
  '#6e4632',
  '#8c5a3b',
  '#a8693f',
  '#b97c52',
  '#dfa27a',
  '#e8b48e',
  '#f1cdaa',
  '#f5d5bb',
] as const;

/** 髪の色（頭巾のときは服の色の一覧から選ぶ） */
export const HAIR_COLORS = [
  '#2a2629', // 墨
  '#2e2320', // 焦げ茶
  '#3b2b29',
  '#4a3226', // 栗
  '#6b4a33', // 胡桃
  '#c2642c', // 赤茶
  '#d9a85a', // 黄土
  '#8b8480', // 鼠
] as const;

/** 服の色（和紙の色の名前） */
export const CLOTH_COLORS = {
  kaki: '#e1572e', // 柿
  yamabuki: '#e9a83a', // 山吹
  ai: '#33598a', // 藍
  wakatake: '#3f9877', // 若竹
  koubai: '#a3485a', // 紅梅
  fuji: '#8a72b4', // 藤
  matcha: '#8aa64e', // 抹茶
  asagi: '#4f9aa8', // 浅葱
  azuki: '#8c4a4a', // 小豆
  tobi: '#9a5a3a', // 鳶
  gunjo: '#4c6cb3', // 群青
  uguisu: '#8f8a3c', // 鶯
} as const;

export const HAIR_STYLES: readonly HairStyle[] = ['puff', 'tuft', 'bowl', 'crop', 'bun', 'hood'];
export const BODY_STYLES: readonly BodyStyle[] = [
  'pear',
  'jacket',
  'bell',
  'long',
  'poncho',
  'robe',
];
export const ITEM_KINDS: readonly ItemKind[] = [
  'scarf',
  'bag',
  'hat',
  'leaf',
  'beads',
  'band',
  'none',
];

/** 持ち物の色（持ち物ごとの候補） */
const ITEM_COLORS: Record<ItemKind, readonly string[]> = {
  scarf: ['#c8463c', '#e9a83a', '#4f9aa8', '#f2e3c4'],
  bag: ['#a8794c', '#8a6a4f', '#c2a06e'],
  hat: ['#e5c165', '#d9b878'],
  leaf: ['#86ad4a', '#6f9a45'],
  beads: ['#f4d2c0', '#f6ecd4'],
  band: ['#c8463c', '#f2e3c4', '#33598a'],
  none: ['#000000'],
};

/** 2 色の差（0..441）。近すぎる組み合わせ（服と肌、髪と服）を避けるのに使う */
export function colorDistance(a: string, b: string): number {
  const p = (h: string) => {
    const n = parseInt(h.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
  };
  const [r1, g1, b1] = p(a);
  const [r2, g2, b2] = p(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/** 近すぎるとみなす差 */
export const MIN_CONTRAST = 70;

function pick<T>(r: () => number, xs: readonly T[]): T {
  return xs[Math.floor(r() * xs.length) % xs.length] as T;
}

export interface LookConstraints {
  /** 使わない髪の形（六人で重ならないように） */
  avoidHair?: readonly HairStyle[];
  avoidBody?: readonly BodyStyle[];
  /** 使わない服の色 */
  avoidCloth?: readonly string[];
}

/**
 * seed から姿を一つ決める。同じ seed なら同じ姿。
 * 服は肌と、髪は服と、近すぎない色にする（顔と服が溶けないように）。
 */
export function randomLook(seed: number, name: string, c: LookConstraints = {}): Look {
  const r = rng(hash(seed, 'look'));
  const skin = pick(r, SKINS);
  const hairStyles = HAIR_STYLES.filter((h) => !c.avoidHair?.includes(h));
  const bodyStyles = BODY_STYLES.filter((b) => !c.avoidBody?.includes(b));
  const hairStyle = pick(r, hairStyles.length ? hairStyles : HAIR_STYLES);
  const bodyStyle = pick(r, bodyStyles.length ? bodyStyles : BODY_STYLES);
  const cloths = Object.values(CLOTH_COLORS).filter(
    (x) => !c.avoidCloth?.includes(x) && colorDistance(x, skin) >= MIN_CONTRAST,
  );
  const cloth = pick(r, cloths.length ? cloths : Object.values(CLOTH_COLORS));
  let hairColor: string;
  if (hairStyle === 'hood') {
    // 頭巾は布の色。服と同じ色にしない
    hairColor = pick(
      r,
      Object.values(CLOTH_COLORS).filter((x) => colorDistance(x, cloth) >= MIN_CONTRAST),
    );
  } else {
    const hs = HAIR_COLORS.filter(
      (x) => colorDistance(x, cloth) >= MIN_CONTRAST && colorDistance(x, skin) >= 40,
    );
    hairColor = pick(r, hs.length ? hs : HAIR_COLORS);
  }
  // 頭巾には帽子と葉を載せない（頭の上が重なる）
  const kinds = ITEM_KINDS.filter(
    (k) => !(hairStyle === 'hood' && (k === 'hat' || k === 'leaf' || k === 'band')),
  );
  const kind = pick(r, kinds);
  const itemColor = pick(
    r,
    ITEM_COLORS[kind].filter((x) => kind === 'none' || colorDistance(x, cloth) >= 50).length
      ? ITEM_COLORS[kind].filter((x) => kind === 'none' || colorDistance(x, cloth) >= 50)
      : ITEM_COLORS[kind],
  );
  return {
    name,
    skin,
    hair: { style: hairStyle, color: hairColor },
    clothes: { style: bodyStyle, color: cloth },
    item: { kind, color: itemColor },
  };
}

/**
 * 一つの島の六人（n 人）。髪の形・服の形・服の色が、できるだけ重ならないように選ぶ。
 * 小さく描かれても、髪の形と服の色で見分けられるようにするため。
 */
export function islandCast(seed: number, names: readonly string[], selfIndex = -1): Look[] {
  const out: Look[] = [];
  names.forEach((name, i) => {
    const look = randomLook(hash(seed, i, name), name, {
      avoidHair: out.map((l) => l.hair.style),
      avoidBody: out.map((l) => l.clothes.style),
      avoidCloth: out.map((l) => l.clothes.color),
    });
    out.push(i === selfIndex ? { ...look, self: true } : look);
  });
  return out;
}

/** G1 で見比べた六人（名前と並び順は WP-03 の指示書のとおり）。見本と場面で使う */
export const CAST: readonly Look[] = [
  {
    name: 'Amara',
    skin: '#6e4632',
    hair: { style: 'puff', color: '#2e2320' },
    clothes: { style: 'pear', color: CLOTH_COLORS.yamabuki },
    item: { kind: 'scarf', color: '#c8463c' },
  },
  {
    name: 'ルカ',
    skin: '#f1cdaa',
    hair: { style: 'tuft', color: '#c2642c' },
    clothes: { style: 'jacket', color: CLOTH_COLORS.ai },
    item: { kind: 'bag', color: '#a8794c' },
  },
  {
    name: 'ふうた',
    skin: '#dfa27a',
    hair: { style: 'bowl', color: '#2a2629' },
    clothes: { style: 'bell', color: CLOTH_COLORS.kaki },
    item: { kind: 'none', color: '#000000' },
    self: true,
  },
  {
    name: 'Mateo',
    skin: '#b97c52',
    hair: { style: 'crop', color: '#4a3226' },
    clothes: { style: 'long', color: CLOTH_COLORS.wakatake },
    item: { kind: 'hat', color: '#e5c165' },
  },
  {
    name: 'ソヨン',
    skin: '#f5d5bb',
    hair: { style: 'bun', color: '#3b2b29' },
    clothes: { style: 'poncho', color: CLOTH_COLORS.koubai },
    item: { kind: 'leaf', color: '#86ad4a' },
  },
  {
    name: 'Noor',
    skin: '#8c5a3b',
    hair: { style: 'hood', color: CLOTH_COLORS.matcha },
    clothes: { style: 'robe', color: CLOTH_COLORS.fuji },
    item: { kind: 'none', color: '#000000' },
  },
];

export const SELF_INDEX = 2;
