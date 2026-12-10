// 六人。名前と並び順は指示書のとおり。姿は部品の組み合わせ（Look）。
// 製品では組み合わせがランダムに決まる。ここでは見比べやすい六つを選んである。

import type { Look } from './figure.ts';

export const CAST: readonly Look[] = [
  {
    name: 'Amara',
    skin: '#6e4632',
    hair: { style: 'puff', color: '#2e2320' },
    clothes: { style: 'pear', color: '#e9a83a' }, // 山吹
    item: { kind: 'scarf', color: '#c8463c' },
  },
  {
    name: 'ルカ',
    skin: '#f1cdaa',
    hair: { style: 'tuft', color: '#c2642c' },
    clothes: { style: 'jacket', color: '#33598a' }, // 藍
    item: { kind: 'bag', color: '#a8794c' },
  },
  {
    name: 'ふうた',
    skin: '#dfa27a',
    hair: { style: 'bowl', color: '#2a2629' },
    clothes: { style: 'bell', color: '#e1572e' }, // 柿（いちばんあざやか）
    item: { kind: 'none', color: '#000000' },
    self: true,
  },
  {
    name: 'Mateo',
    skin: '#b97c52',
    hair: { style: 'crop', color: '#4a3226' },
    clothes: { style: 'long', color: '#3f9877' }, // 若竹
    item: { kind: 'hat', color: '#e5c165' },
  },
  {
    name: 'ソヨン',
    skin: '#f5d5bb',
    hair: { style: 'bun', color: '#3b2b29' },
    clothes: { style: 'poncho', color: '#a3485a' }, // 紅梅
    item: { kind: 'leaf', color: '#86ad4a' },
  },
  {
    name: 'Noor',
    skin: '#8c5a3b',
    hair: { style: 'hood', color: '#8aa64e' }, // 抹茶の頭巾
    clothes: { style: 'robe', color: '#8a72b4' }, // 藤
    item: { kind: 'none', color: '#000000' },
  },
];

export const SELF_INDEX = 2;
