// 文字：書体と、表示する文（物語の文言は @yoribi/scenario から取る。改行だけを足す）。

import { BEATS, type Beat } from '@yoribi/scenario';
import type { TextStyle } from '@yoribi/stage';
import { INKS } from './inks.ts';

/** 書体は 2 つ（太さは合わせて 2 つ）。読み込む CSS は見本画面のファイルで import する。 */
export const FONT_STORY = 'Kaisei Decol';
export const FONT_HAND = 'Kiwi Maru';
export const STORY_WEIGHT = 700;
export const HAND_WEIGHT = 500;

/** 全角の空白（ソースに直接書かない） */
export const SP = String.fromCharCode(0x3000);

export const narrationStyle: TextStyle = {
  family: FONT_STORY,
  weight: STORY_WEIGHT,
  size: 60,
  lineHeight: 1.5,
  letterSpacing: 2,
  color: INKS.N,
};

export const headStyle: TextStyle = {
  family: FONT_STORY,
  weight: STORY_WEIGHT,
  size: 36,
  lineHeight: 1.3,
  letterSpacing: 4,
  color: INKS.R,
};

export const requestStyle: TextStyle = {
  family: FONT_HAND,
  weight: HAND_WEIGHT,
  size: 42,
  lineHeight: 1.4,
  color: INKS.N,
  align: 'center',
};

export const nameStyle: TextStyle = {
  family: FONT_HAND,
  weight: HAND_WEIGHT,
  size: 34,
  lineHeight: 1.2,
  color: INKS.N,
  align: 'center',
};

export const noteStyle: TextStyle = {
  family: FONT_HAND,
  weight: HAND_WEIGHT,
  size: 36,
  lineHeight: 1.45,
  color: INKS.N,
  align: 'left',
};

export function beat(id: 'B07' | 'B08'): Beat {
  const b = BEATS.find((x) => x.id === id);
  if (!b) throw new Error(`ビート ${id} がない`);
  return b;
}

/** 表示用の改行の位置（改行を除くと元の文と一致する。試験で確かめる）。 */
const BREAKS: Record<string, readonly string[]> = {
  '腹が減った。今すぐ口に入るものがいる。': ['腹が減った。', '今すぐ口に入るものがいる。'],
  調理せずに今すぐ食べられるもの: ['調理せずに', '今すぐ食べられるもの'],
  '冷えた体に、温かいものを。': ['冷えた体に、', '温かいものを。'],
  今日口にした温かいもの: ['今日口にした', '温かいもの'],
};

/** 物語の文に、表示用の改行を入れる（決めていない文はそのまま）。 */
export function lines(text: string): string {
  const b = BREAKS[text];
  return b ? b.join('\n') : text;
}

export interface BeatText {
  head: string;
  narration: string;
  request: string;
  need: number;
}

export function beatText(id: 'B07' | 'B08'): BeatText {
  const b = beat(id);
  return {
    head: `${b.day}日目${SP}${b.title}`,
    narration: lines(b.narration),
    request: lines(b.request),
    need: b.need,
  };
}

/** 夜のひとこと（指示書の文のまま）。 */
export const NOTES = {
  amara: '今日は市場でマンゴーを買った。',
  noor: 'こっちは雨。屋根の音がいい。',
} as const;

export const NOTE_LINES: Record<keyof typeof NOTES, string> = {
  amara: '今日は市場で\nマンゴーを買った。',
  noor: 'こっちは雨。\n屋根の音がいい。',
};

/** 場面で描く文字のすべて（フォントを先に読む）。 */
export function allTexts(): { style: TextStyle; text: string }[] {
  const out: { style: TextStyle; text: string }[] = [];
  for (const id of ['B07', 'B08'] as const) {
    const t = beatText(id);
    out.push({ style: headStyle, text: t.head });
    out.push({ style: narrationStyle, text: t.narration });
    out.push({ style: requestStyle, text: t.request });
  }
  for (const n of [
    'Amara',
    'ルカ',
    'ふうた',
    'Mateo',
    'ソヨン',
    'Noor',
    '六人',
    '立つ',
    '座る',
    'ふ',
  ])
    out.push({ style: nameStyle, text: n });
  for (const n of Object.values(NOTE_LINES)) out.push({ style: noteStyle, text: n });
  return out;
}
