// 六人。名前と並び順は 3 案で共通。姿は部品の組み合わせ（Look）として書く。
// 性別を示す記号（まつ毛、スカート、ひげ、胸、リボン）は使わない。

import { Figure, type FigureOptions, type Look, type Paint } from './figure.ts';
import { HAIR, PAPER, SKIN } from './palette.ts';

export interface Member {
  seat: number;
  name: string;
  self: boolean;
  look: Look;
  seed: number;
}

export const CAST: readonly Member[] = [
  {
    seat: 1,
    name: 'Amara',
    self: false,
    seed: 101,
    look: {
      skin: SKIN[4],
      hair: 'cloud',
      hairColor: HAIR.ink,
      clothes: 'poncho',
      clothesColor: PAPER.mustard,
      legColor: '#5a3a2c',
      item: 'satchel',
      itemColor: PAPER.teal,
    },
  },
  {
    seat: 2,
    name: 'ルカ',
    self: false,
    seed: 202,
    look: {
      skin: SKIN[0],
      hair: 'spiky',
      hairColor: HAIR.rust,
      clothes: 'sweater',
      clothesColor: PAPER.teal,
      legColor: '#3e3a48',
      item: 'kerchief',
      itemColor: PAPER.mustard,
    },
  },
  {
    seat: 3,
    name: 'ふうた',
    self: true,
    seed: 303,
    look: {
      skin: SKIN[1],
      hair: 'bob',
      hairColor: HAIR.navy,
      clothes: 'smock',
      clothesColor: PAPER.coral,
      legColor: '#3b3446',
      item: 'pack',
      itemColor: PAPER.brick,
    },
  },
  {
    seat: 4,
    name: 'Mateo',
    self: false,
    seed: 404,
    look: {
      skin: SKIN[2],
      hair: 'tuft',
      hairColor: HAIR.cocoa,
      clothes: 'tunic',
      clothesColor: PAPER.navy,
      legColor: '#6e4a33',
      item: 'basket',
      itemColor: '#c98f4a',
    },
  },
  {
    seat: 5,
    name: 'ソヨン',
    self: false,
    seed: 505,
    look: {
      skin: SKIN[5],
      hair: 'bun',
      hairColor: HAIR.ink,
      clothes: 'coat',
      clothesColor: PAPER.mint,
      legColor: '#4d3a33',
      item: 'scarf',
      itemColor: PAPER.coral,
    },
  },
  {
    seat: 6,
    name: 'Noor',
    self: false,
    seed: 606,
    look: {
      skin: SKIN[3],
      hair: 'wedge',
      hairColor: HAIR.plum,
      clothes: 'cape',
      clothesColor: PAPER.brick,
      legColor: '#3a2d36',
      item: 'staff',
      itemColor: '#8a5a34',
    },
  },
];

export function member(name: string): Member {
  const m = CAST.find((c) => c.name === name);
  if (!m) throw new Error(`no member ${name}`);
  return m;
}

/** 六人の 1 人を作る。 */
export function makeFigure(
  m: Member,
  o: Partial<FigureOptions> & { paint?: Paint; suffix?: string } = {},
): Figure {
  return new Figure(m.look, {
    name: `${m.name}${o.suffix ?? ''}`,
    seed: m.seed,
    self: m.self,
    swayPeriod: 3800 + m.seat * 370,
    ...o,
  });
}
