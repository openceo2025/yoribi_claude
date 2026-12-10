// 確認用ページの面と location.hash の対応。
//
//   #compare（または hash なし）  見比べる面
//   #a-day / #b-night / #c-cast    触る面（案と、昼・夜・六人）
//   #pager                         触る面：めくりの見本（/lab/pager。仮の画面にめくりが無いあいだの確認用）
//
// アーティファクトでは hash は英数字とハイフンだけが使える。

export const PLANS = ['a', 'b', 'c'] as const;
export type Plan = (typeof PLANS)[number];

export const MODES = ['day', 'night', 'cast'] as const;
export type Mode = (typeof MODES)[number];

export type View =
  { kind: 'compare' } | { kind: 'touch'; plan: Plan; mode: Mode } | { kind: 'pager' };

export const PLAN_LABEL: Record<Plan, { letter: string; name: string }> = {
  a: { letter: 'A', name: 'ちぎり絵' },
  b: { letter: 'B', name: '色紙の切り絵' },
  c: { letter: 'C', name: '版画の絵本' },
};

export const MODE_LABEL: Record<Mode, string> = { day: '昼', night: '夜', cast: '六人' };

/** 見本画面へ渡す指定（globalThis.__labQuery）。昼は指定なし＝指でめくれる。 */
export const MODE_QUERY: Record<Mode, string> = {
  day: '',
  night: 'demo=night',
  cast: 'scene=cast',
};

export function parseHash(hash: string): View {
  const h = hash.replace(/^#/, '');
  if (h === 'pager') return { kind: 'pager' };
  const m = /^([abc])-(day|night|cast)$/.exec(h);
  if (m) return { kind: 'touch', plan: m[1] as Plan, mode: m[2] as Mode };
  return { kind: 'compare' };
}

export function viewHash(v: View): string {
  if (v.kind === 'compare') return 'compare';
  if (v.kind === 'pager') return 'pager';
  return `${v.plan}-${v.mode}`;
}

/** 触る面に載せる見本画面の名前（src/lab/<名前>）と、渡す指定。 */
export function labFor(v: View): { name: string; query: string } | null {
  if (v.kind === 'compare') return null;
  if (v.kind === 'pager') return { name: 'pager', query: '' };
  return { name: `style-${v.plan}`, query: MODE_QUERY[v.mode] };
}
