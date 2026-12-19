// 最初の漂着（WP-07）の紙に書く言葉。物語データ（scenario）は漂着には無いので、
// ここでは画面の案内だけを短く置く（登録フォームの言葉にしない）。

export const ARRIVAL_LABELS = {
  touchHint: 'そっと ふれる',
  nameTitle: '島で よばれる 名前',
  nameNote: 'ここでは、この名前で よばれます',
  nameField: '名前',
  nameCancel: 'やめる',
  nameOk: 'これで いい',
  regionTitle: 'どこから きた？',
  regionNote: '国・地域（任意）。見せなくても いい',
  regionField: '国・地域',
  regionShow: '見せる',
  regionHide: '見せない',
  drifting: '漂流中',
  toDay: '1日目へ',
} as const;

export function arrivalTexts(extra: readonly string[] = []): string[] {
  return [...Object.values(ARRIVAL_LABELS), '0123456789/12', ...extra];
}
