// 昼の一日（B01〜B03）の文字。文言は @yoribi/scenario から取り、表示のために改行を足すだけ。
// 改行を除くと元の文と一致すること（packages/art/test/day1.test.ts で確かめる）。

import { beatMeta, type Day1BeatId } from './state.ts';

const SP = String.fromCharCode(0x3000);

/** 表示用の改行。改行を除くと元の文言と同じ */
const BREAKS: Record<string, string> = {
  '波の音で目が覚めた。ここがどこか、まだ誰も知らない。':
    '波の音で目が覚めた。\nここがどこか、\nまだ誰も知らない。',
  'いま目を上げて、最初に見えるもの': 'いま目を上げて、\n最初に見えるもの',
  '気がつくと、手の中に何かを持っていた。': '気がつくと、\n手の中に何かを持っていた。',
  いまポケットかカバンに入っているもの: 'いまポケットか\nカバンに入っているもの',
  '波打ち際に、いくつか流れ着いている。': '波打ち際に、\nいくつか流れ着いている。',
  '持ち物の中で、いちばん役に立ちそうなもの': '持ち物の中で、いちばん\n役に立ちそうなもの',
};

export function display(s: string): string {
  return BREAKS[s] ?? s;
}

export interface Day1BeatText {
  id: Day1BeatId;
  heading: string;
  narration: string;
  request: string;
  need: number;
  examples: readonly string[];
}

export function day1BeatText(id: Day1BeatId): Day1BeatText {
  const b = beatMeta(id);
  return {
    id,
    heading: `${b.day}日目${SP}${b.title}`,
    narration: display(b.narration),
    request: display(b.request),
    need: b.need,
    examples: b.examples,
  };
}

/** 昼の一日で画面に出す文字（フォントの読み込み用） */
export const DAY1_LABELS = {
  end: '今日はここまで',
  pickerTitle: 'どの写真を置く？',
  pickerNote: 'ひとことは 40 字まで（なくてもよい）',
  captionLabel: 'ひとこと',
  captionHint: 'ひとこと（40 字まで）',
  place: 'ここに置く',
  cancel: 'やめる',
  peek: 'つぎのページ',
  waitingSea: '',
  scrollHint: '夜の火へ',
} as const;

export function day1Texts(): string[] {
  const out: string[] = [];
  for (const id of ['B01', 'B02', 'B03'] as const) {
    const t = day1BeatText(id);
    out.push(t.heading, t.narration, t.request, ...t.examples);
  }
  out.push(DAY1_LABELS.end, '六人', 'ここに置ける', '9/40');
  return out;
}
