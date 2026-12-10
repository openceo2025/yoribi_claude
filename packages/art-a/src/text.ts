// 文字。書体は Klee One の 2 つの太さ（400、600）だけ。
// 物語の文言は @yoribi/scenario から取り、表示のために改行だけを足す（改行を除けば元の文と同じ）。

import { BEATS, type Beat } from '@yoribi/scenario';
import type { TextStyle } from '@yoribi/stage';
import { WASHI } from './palette.ts';

export const FONT = 'Klee One';

export const STYLE = {
  /** 語り（48 以上） */
  narration: {
    family: FONT,
    weight: 600,
    size: 60,
    lineHeight: 1.5,
    color: WASHI.sumi,
  } as TextStyle,
  /** 帯の見出し（日と題） */
  title: {
    family: FONT,
    weight: 600,
    size: 34,
    lineHeight: 1.3,
    letterSpacing: 3,
    color: '#8a4a32',
  } as TextStyle,
  /** 要求（40 以上） */
  request: {
    family: FONT,
    weight: 600,
    size: 44,
    lineHeight: 1.4,
    color: WASHI.sumi,
    align: 'center',
  } as TextStyle,
  /** 名前・ひとこと（32 以上） */
  name: {
    family: FONT,
    weight: 600,
    size: 34,
    lineHeight: 1.3,
    color: WASHI.sumi,
    align: 'center',
  } as TextStyle,
  note: {
    family: FONT,
    weight: 600,
    size: 38,
    lineHeight: 1.45,
    color: WASHI.sumi,
  } as TextStyle,
  small: {
    family: FONT,
    weight: 400,
    size: 32,
    lineHeight: 1.3,
    color: WASHI.sumiSoft,
    align: 'center',
  } as TextStyle,
} as const;

const SP = String.fromCharCode(0x3000);

export function beat(id: 'B07' | 'B08'): Beat {
  const b = BEATS.find((x) => x.id === id);
  if (!b) throw new Error(`ビート ${id} がない`);
  return b;
}

/** 表示用の改行（改行を除くと元の文と一致すること。test/text.test.ts） */
const BREAKS: Record<string, string> = {
  '腹が減った。今すぐ口に入るものがいる。': '腹が減った。\n今すぐ口に入るものがいる。',
  '冷えた体に、温かいものを。': '冷えた体に、\n温かいものを。',
  調理せずに今すぐ食べられるもの: '調理せずに\n今すぐ食べられるもの',
  今日口にした温かいもの: '今日口にした\n温かいもの',
};

export function display(s: string): string {
  return BREAKS[s] ?? s;
}

export interface BeatText {
  heading: string;
  narration: string;
  request: string;
  need: number;
}

export function beatText(id: 'B07' | 'B08'): BeatText {
  const b = beat(id);
  return {
    heading: `${b.day}日目${SP}${b.title}`,
    narration: display(b.narration),
    request: display(b.request),
    need: b.need,
  };
}

/** 夜のひとこと（指示書の文そのまま） */
export const NOTES = {
  Amara: '今日は市場でマンゴーを買った。',
  Noor: 'こっちは雨。屋根の音がいい。',
} as const;

/** 先に読んでおく全部の文字（フォントの読み込み用） */
export function allTexts(names: readonly string[]): string[] {
  const a = beatText('B07');
  const b = beatText('B08');
  return [
    a.heading,
    a.narration,
    a.request,
    b.heading,
    b.narration,
    b.request,
    NOTES.Amara,
    NOTES.Noor,
    ...names,
    '六人',
    '立つ',
    '座る',
    'じぶん',
    'ここに置ける',
  ];
}
