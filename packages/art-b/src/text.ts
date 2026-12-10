// 文字。書体は Zen Maru Gothic の 1 つ、太さは 500 と 700 の 2 つ。
// 語りと要求は @yoribi/scenario の B07・B08 から取り、表示用に改行だけを入れる
// （改行を除くと元の文と一致する。test/text.test.ts）。

import { BEATS } from '@yoribi/scenario';
import type { TextStyle } from '@yoribi/stage';
import { INK, PAPER } from './palette.ts';

export const FONT = 'Zen Maru Gothic';

/** 全角の空白（ソースに直接書かない） */
export const SP = String.fromCharCode(0x3000);

export const styles = {
  narration: {
    family: FONT,
    weight: 700,
    size: 60,
    lineHeight: 1.5,
    color: INK,
  } satisfies TextStyle,
  title: {
    family: FONT,
    weight: 700,
    size: 34,
    lineHeight: 1.3,
    letterSpacing: 3,
    color: PAPER.brick,
  } satisfies TextStyle,
  request: {
    family: FONT,
    weight: 700,
    size: 42,
    lineHeight: 1.4,
    color: INK,
    align: 'center',
  } satisfies TextStyle,
  name: {
    family: FONT,
    weight: 500,
    size: 32,
    lineHeight: 1.2,
    color: INK,
    align: 'center',
  } satisfies TextStyle,
  note: {
    family: FONT,
    weight: 500,
    size: 36,
    lineHeight: 1.45,
    color: INK,
  } satisfies TextStyle,
} as const;

function beat(id: 'B07' | 'B08') {
  const b = BEATS.find((x) => x.id === id);
  if (!b) throw new Error(`no beat ${id}`);
  return b;
}

/** 表示用の改行を入れる（文字は変えない）。after の各語の直後で改行する */
export function breakAfter(text: string, ...after: string[]): string {
  let out = text;
  for (const a of after) {
    const i = out.indexOf(a);
    if (i < 0) throw new Error(`break point not found: ${a}`);
    out = `${out.slice(0, i + a.length)}\n${out.slice(i + a.length)}`;
  }
  return out;
}

export interface BeatText {
  id: 'B07' | 'B08';
  day: number;
  title: string;
  /** 帯の小さな見出し（「3日目」＋全角の空白＋題） */
  heading: string;
  /** 表示用（改行入り） */
  narration: string;
  request: string;
  need: number;
  /** 元の文（試験用） */
  source: { narration: string; request: string };
}

function beatText(id: 'B07' | 'B08', nBreak: string[], rBreak: string[]): BeatText {
  const b = beat(id);
  return {
    id,
    day: b.day,
    title: b.title,
    heading: `${b.day}日目${SP}${b.title}`,
    narration: breakAfter(b.narration, ...nBreak),
    request: breakAfter(b.request, ...rBreak),
    need: b.need,
    source: { narration: b.narration, request: b.request },
  };
}

export const TEXT = {
  b07: beatText('B07', ['腹が減った。'], ['調理せずに', '今すぐ']),
  b08: beatText('B08', ['冷えた体に、'], ['今日口にした']),
  /** ひとこと（指示書の文そのまま） */
  notes: {
    amara: '今日は市場でマンゴーを買った。',
    noor: 'こっちは雨。屋根の音がいい。',
  },
} as const;

/** 改行を除いた文（試験で元の文と比べる） */
export const unbroken = (s: string) => s.replace(/\n/g, '');

/** このパッケージが描くすべての文字（フォントの先読み用） */
export function allText(names: readonly string[]): string[] {
  return [
    TEXT.b07.heading,
    TEXT.b07.narration,
    TEXT.b07.request,
    TEXT.b08.heading,
    TEXT.b08.narration,
    TEXT.b08.request,
    TEXT.notes.amara,
    TEXT.notes.noor,
    '六人',
    '立ち姿',
    '座り姿',
    ...names,
  ];
}
