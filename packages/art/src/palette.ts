// 案 A（ちぎり絵）の色。和紙の色：つや消しでも色みがはっきりしている。
// 背景は一段おとなしく、キャラは一段あざやかに。

export const WASHI = {
  /** 生成り（いちばん明るい紙。帯、札、繊維の色） */
  kinari: '#f6eedb',
  /** 繊維（ちぎり縁の白） */
  fiber: '#f4ead2',
  /** 鳥の子（帯の紙の地） */
  torinoko: '#f1e2c2',
  /** 墨（目・細部。真っ黒にしない） */
  sumi: '#3b2d27',
  /** 文字の墨（sumi より一段濃い。読みやすさのため） */
  ink: '#2f231e',
  sumiSoft: '#6e5a4c',
} as const;

/** 朝の浜 */
export const DAY = {
  skyTop: '#a9d1cf', // 薄い浅葱
  skyMid: '#c9e0cf',
  skyLow: '#f3dcb6', // 朝焼けの帯
  sunMorning: '#e7652f', // 柿
  sunNoon: '#f2b43a', // 山吹
  far: '#8e9fb5', // 遠い島（藍を薄めた色）
  farNear: '#7a8fa8',
  sea: '#3f7896', // 藍がかった海
  seaLight: '#69a5b2',
  foam: '#fbf6ea',
  sand: '#ecc98a',
  sandLight: '#f3d9a4',
  sandDark: '#ddb06e',
  wet: '#c9a477',
  trunk: '#8b5a3c',
  trunkDark: '#6e4430',
  frond: '#6f9a45', // 抹茶より少し濃い
  frondDark: '#4f7d3b',
  coconut: '#7a4b2e',
  rock: '#9c8a80',
  rockDark: '#857269',
  driftwood: '#b48d6a',
  twine: '#8a6a4f',
  leaf: '#7fa64c',
} as const;

/** 夜の島（冷たくしない：焦げ茶と、紫がかった深い紺） */
export const NIGHT = {
  sky: '#2c2234',
  sea: '#2a2a48',
  seaLight: '#3d3c62',
  island: '#563f33',
  islandEdge: '#5a4334',
  clearing: '#73523a',
  sand: '#86694b',
  palmTrunk: '#3d2b25',
  palmFrond: '#2f3a2c',
  rock: '#4a3d3e',
  bush: '#34402f',
  /** 闇（G1 では 0.86。全景で島の形が読めなかったので 0.74 に薄め、紫を少し足した） */
  dark: 'rgba(34, 22, 42, 0.74)',
  /** 月明かり（闇の上に重ねる、波打ち際と星） */
  moon: '#e6e1f0',
  glow1: 'rgba(120, 52, 30, 0.55)',
  glow2: 'rgba(214, 120, 50, 0.30)',
  glow3: 'rgba(255, 196, 110, 0.16)',
  fire: '#ffb15a',
  flameOuter: '#e2562c',
  flameMid: '#f39a35',
  flameInner: '#fde3a0',
  log: '#5b3a28',
  lit: '#ffcf96',
} as const;

/** 色を混ぜる（a → b を t で）。#rrggbb のみ。 */
export function mix(a: string, b: string, t: number): string {
  const pa = parse(a);
  const pb = parse(b);
  const c = pa.map((v, i) => Math.round(v + ((pb[i] ?? 0) - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function parse(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const lighten = (c: string, t: number) => mix(c, '#ffffff', t);
export const darken = (c: string, t: number) => mix(c, '#000000', t);
