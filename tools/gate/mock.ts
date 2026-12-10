// 確認用の仮の素材を .gate-mock/review/WP-03A・B・C/ に置く（コミットしない）。
// 3 案の本物がまだ無いあいだに、「画像がある所」「動画がある所」「準備中の所」が混ざった
// 見比べる面を確かめるため。中身は前の作業の証拠（review/WP-01・WP-02）の写し。
//
//   node tools/gate/mock.ts && GATE_MEDIA_ROOT=.gate-mock npm run build:gate

import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT } from './plugin.ts';

const MOCK = join(ROOT, '.gate-mock');

/** [案, 出力のファイル名, 元（リポジトリからの相対）] */
const PLAN: [string, string, string][] = [
  ['A', 'cast.png', 'review/WP-01/rig-poses.png'],
  ['A', 'day1.png', 'review/WP-02/flick-000.png'],
  ['A', 'night.png', 'review/WP-02/night.png'],
  ['A', 'flick.mp4', 'review/WP-02/flick.mp4'],
  ['B', 'day1.png', 'review/WP-02/flick-050.png'],
  ['B', 'day2.png', 'review/WP-02/flick-100.png'],
  ['C', 'cast.png', 'review/WP-02/style-abc.png'],
  ['C', 'day1.png', 'review/WP-02/flick-025.png'],
];

rmSync(MOCK, { recursive: true, force: true });
for (const [plan, name, src] of PLAN) {
  const to = join(MOCK, 'review', `WP-03${plan}`, name);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(join(ROOT, src), to);
}
console.log(`.gate-mock/ に ${PLAN.length} 個の仮の素材を置いた`);
