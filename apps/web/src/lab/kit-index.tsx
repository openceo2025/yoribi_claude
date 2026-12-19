// /lab/kit-index … 絵のキット v1 の見本への入口（確認用の一覧。製品の画面ではない）。

import '@fontsource/klee-one/600.css';
import day from '../../../../review/WP-04/cover-day1.jpg';
import night from '../../../../review/WP-04/cover-night.jpg';
import './kit-index.css';

const GROUPS = [
  [
    '場面と動き',
    [
      ['scene=day1-after', '写真を置いたあと'],
      ['scene=day2', '昼の次の場面'],
      ['demo=flick', 'めくりの動き'],
      ['demo=place', '写真を置く動き'],
      ['scene=night', '焚火のそば'],
      ['demo=night', '歩いて座る動き'],
    ],
  ],
  [
    '六人と道具',
    [
      ['scene=cast', '六人'],
      ['scene=avatars', '姿の一覧'],
      ['scene=poses', 'ポーズ表'],
      ['scene=props', '小物'],
    ],
  ],
  [
    '島の四つの場所',
    [
      ['scene=place-beach', '浜'],
      ['scene=place-spring', '湧き水の岩場'],
      ['scene=place-grove', '林の寝床'],
      ['scene=place-night', '焚火の空き地'],
    ],
  ],
] as const;

export default function KitIndex() {
  return (
    <main className="kit-index">
      <article>
        <small>YORIBI / 絵のキット v1</small>
        <h1>ちぎり絵の島</h1>
        <div className="kit-covers">
          <a href="/lab/kit">
            <img src={day} alt="" />
            昼を遊ぶ
          </a>
          <a href="/lab/kit?scene=night-wide">
            <img src={night} alt="" />
            夜の全景を見る
          </a>
        </div>
        <p>昼は空の枠を押すと写真が入ります。上へ弾くと次の場面へ。</p>
        {GROUPS.map(([title, links]) => (
          <section key={title}>
            <h2>{title}</h2>
            <ul>
              {links.map(([q, label]) => (
                <li key={q}>
                  <a href={`/lab/kit?${q}`}>{label}</a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <footer>
          G1のA案と比べる <a href="/lab/style-a?scene=day1">昼</a> ・
          <a href="/lab/style-a?scene=night-wide">夜の全景</a>
        </footer>
      </article>
    </main>
  );
}
