// 昼の一日（WP-05）。packages/art/src/index.ts は共有ファイルなので触らず、
// 実験画面（apps/web/src/lab/day1.tsx）と統合側はこのフォルダを直接 import する。

export * from './state.ts';
export * from './texts.ts';
export * from './scene.ts';
