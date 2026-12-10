# WP-03G 報告　関門 G1 の確認用ページ

（子セッションのファイル書き込みツールが報告ファイルの作成を断ったため、子が返した報告を、親が確認のうえ保存した。）

## やったこと
- `apps/web/gate.html` と `apps/web/src/gate/` に、見比べる面と触る面を持つ 1 枚のページを作った。見比べる面は 9 場面 × A・B・C の横送りの帯（scroll-snap、前へ・次へ、←→ キー、いまの案の表示）。無い素材は「準備中」の紙。触る面は `src/lab/style-a/b/c.tsx`（と確認用の `pager.tsx`）を、`globalThis.__labQuery` を置いてから、そのまま載せる。面は `location.hash`（`#compare`、`#a-day`、`#b-night`、`#c-cast`、`#pager`）。
- `npm run build:gate`（`apps/web/vite.gate.config.ts` → `tools/gate/plugin.ts`）：`base: './'`、出力 `apps/web/dist-gate/index.html`。素材は `review/WP-03A・B・C/` から取り込み（無いものは null）、旧画面も入れる。woff2 だけを出す。公開用の一覧 `apps/web/dist-gate.files.json`（`as`、リポジトリからの相対 `path`、`bytes`、上限ごとの `batches`）。
- `npm run check:gate`（`tools/gate/check.ts`・`serve.ts`）：`http://127.0.0.1:5185/x/y/z/` の下で厳しい CSP（`default-src 'self' data: blob:`）を付けて配信し、Playwright（390×844・DPR 2・タッチ）で確認。帯の横送りと触る面のめくりは CDP の本物のタッチ。
- 3 案の素材がまだ無いので、`tools/gate/mock.ts` で前の作業の証拠を写した仮の素材を `.gate-mock/`（コミットしない）に置き、画像・動画・準備中が混ざった状態も確かめた。

## 証拠
- `compare.png` … 見比べる面の上。説明、案ごとの「触ってみる」、六人の帯（A は仮の画像）
- `compare-scrolled.png` … 六人の帯を横に送って B。帯の上の表示が「B 色紙の切り絵」、B は準備中の紙
- `touch.png` … 触る面（案 A の仮の画面）と上の端の切り替えの部品
- `pager-in-gate.png` … 触る面の `/lab/pager` を本物のタッチでドラッグしている途中
- `gesture.txt` … 触る面の中のタッチのドラッグ 6 項目、すべて OK
- `files.txt` … 本番の素材のビルド：125 ファイル、2.76 MB、公開 1 回
- `checks.txt` … 仮の素材／本番の素材の 2 回。外部への通信 0、コンソールのエラー 0、CSP の違反 0、読み込みの失敗 0、深い階層、hash での直接の表示、sandbox 付き iframe。どちらも「すべて OK」

## 「見るところ」への答え
- 横にスクロールしない・文字が読める … はい（scrollWidth 390 = 幅 390）
- 帯が 1 枚ずつ止まり、いまの案が分かる … はい（外れた点の 2 を参照）
- 無い素材が準備中 … はい（壊れた画像 0）
- 縦のドラッグがめくりに届く … はい（部品の隙間からも届く。部品の上で始めたドラッグは絵を動かさない）
- 深い階層・厳しい CSP・外部への通信なし … はい
- 公開の上限に収まる … はい（いまは 1 回。越えれば batches が分け方を出す）
- `npm run check` … はい

## 指示書から外れた点と理由
1. `eslint.config.js` の ignores に `'**/dist-gate/'` を足した（範囲外。ビルドの出力を ESLint が読んで check が通らないため。別のコミット）。
2. 帯に「念のための止め」：ヘッドレスで、タッチで送ったあと scroll-snap が働かず途中で止まることが時々あった。指を離して 300ms 止まったままなら、近い 1 枚（触れたときの前後 1 枚まで）へ寄せる。ふだんはブラウザの snap が先に止める。
3. `tools/gate/tsconfig.json` を足し、ルートの typecheck に加えた（vite.gate.config.ts の型検査のため）。単体テストを 2 つ足した。
4. 足したもの：Esc・「戻る」で閉じる、閉じると縦の位置を戻す、開いている間は動画を止める、`npm run dev:gate`（5184）。
5. 写真は見本画面が import するものだけが入る。

## 決めてほしいこと、提案
1. フォントのファイル数：3 案の書体を 1 太さずつ使うと 700 余りになり、公開は 3〜4 回の見込み。減らすなら各案でサブセット化。
2. 切り替えの部品（上の端、下端 50px）が絵の邪魔なら、たたむ形にできる。
3. iPhone の Safari での動画の再生は未確認。公開後に 1 回見てほしい。

## 親の確認（2026-12-10）
- 作業ツリーの `compare.png`、`touch.png`、`pager-in-gate.png` を開いて確認。見比べる面・触る面とも表示され、触る面の中で実際のタッチのドラッグがめくりに届いている。
- `checks.txt`：外部への通信 0、コンソールのエラー 0、深い階層と厳しい CSP の下で動作。
