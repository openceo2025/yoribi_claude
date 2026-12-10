// 案 B（色紙の切り絵）の色。
//
// 色紙は 8 色に絞る。生成りの地を広く残し、暖色に寄せる。原色は使わない。
// 影は「下の紙より少し濃い暖色」：半透明の焦げ茶を重ねるので、どの紙の上でもその紙の少し濃い色になる。

export const PAPER = {
  /** 生成り（地の紙。空と、紙の帯） */
  cream: '#f4e8d0',
  /** 砂（浜） */
  sand: '#ebc68f',
  /** 珊瑚 */
  coral: '#e2735a',
  /** からし */
  mustard: '#dba33c',
  /** 青緑（海、葉） */
  teal: '#2f8a80',
  /** 煉瓦 */
  brick: '#a9472f',
  /** 濃紺 */
  navy: '#263a56',
  /** 薄い青緑（遠い山、浅瀬） */
  mint: '#9ccdbb',
} as const;

/** 目と文字の墨（焦げ茶。黒は使わない） */
export const INK = '#33241d';

/** 硬い影：1 方向、短く、どこでも同じ長さ（設計空間の単位） */
export const SHADOW = {
  dx: 7,
  dy: 9,
  /** 下の紙を少し濃くする暖色（半透明） */
  color: 'rgba(110, 42, 18, 0.30)',
  /** 夜の影（火と反対側へ落ちる切り紙の影） */
  night: 'rgba(28, 10, 14, 0.55)',
} as const;

/** 肌の色（六人と、あとで増やす組み合わせ用） */
export const SKIN = ['#f3d2b0', '#e7b98d', '#c98d5e', '#9a6240', '#6e4430', '#f0c7a0'] as const;

/** 髪の色 */
export const HAIR = {
  ink: '#2b211d',
  navy: '#22304a',
  rust: '#8e3a22',
  plum: '#4a2d3e',
  cocoa: '#5a3524',
  honey: '#c98a2c',
} as const;

/** 夜の色（冷たい青や真っ黒にしない。焦げ茶と、紫がかった紺） */
export const NIGHT = {
  sky: '#2a1d2c',
  sea: '#2b2a44',
  ground: '#4a2f2a',
  clearing: '#5e3b2c',
  far: '#3a2734',
  dark: 'rgba(44, 22, 34, 0.84)',
  levels: [
    'rgba(58, 28, 34, 0.70)',
    'rgba(96, 44, 34, 0.48)',
    'rgba(150, 70, 36, 0.22)',
  ] as string[],
  fire: '#ffb56a',
  lit: '#f6c48c',
} as const;
