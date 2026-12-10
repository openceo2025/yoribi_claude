# WP-02 報告（めくり・夜の基礎・文字・書き出し）

## やったこと

- `@yoribi/stage` に Pager（層ごとに時間差でずれるめくり、残る遠景の補間、指・マウス・ホイール・キー、ばね、鍵、動きを減らす設定、前後 1 枚の準備、外から与える `progress`）を足した。
- 夜の基礎：Camera（臨界減衰の追従、世界の端、画面 → 世界）、YSortGroup、Light／LightField と暗さの覆い（なめらか／段のある切り紙の輪）、素材から読む `state.light()`。
- TextBlock（Canvas の文字、同梱フォントの読み込み待ち）。折り返しは「改行文字 → 句読点の直後 → 文節に近い語 → 文字単位」の順で、どの段でも禁則を守る。書き出し（連番 → mp4 の決定的な経路 `--frames`、ブラウザの中の録画 `recordCanvas`）、計測 `benchmark`。
- `apps/web/src/labkit.ts`（URL の指定は `labQuery()` だけで読む。`globalThis.__labQuery` を優先）と見本 `/lab/pager`・`/lab/night`・`/lab/text`。rig・paper も labkit 経由に。
- README（§9〜§16）と CLAUDE.md のコマンド節。WP-03 の足場（`packages/art-a|b|c`、フォント 6 種、`/lab/style-a|b|c`）。
- 単体テスト 83 件（新規 2 ファイル）。WP-01 の再現性（framemd5）は変わっていない。

## 証拠

| ファイル | 示すもの |
| --- | --- |
| `flick-000/025/050/075/100.png` | めくりの途中（f=0, .25, .5, .75, 1）。層がばらけ、太陽と山が残り、終わりには次のページだけ |
| `flick-offsets.txt` | f ごとの層の縦位置の表（計算と実際の描画の一致、残る層は 0） |
| `flick.mp4` + `flick-contact.png` | 6 秒：進む、戻す、鍵で止められて戻る |
| `gesture.txt` | Playwright の本物の入力（タッチ・マウス・ホイール・キー）で (a)〜(e) と鍵の解除。全部 OK |
| `night.png` / `night-rings.png` | 夜：なめらかな減衰／段のある切り紙の輪。火の側だけ明るい紙と影 |
| `night-follow.mp4` + `night-follow-contact.png` | 8 秒：遠くから歩く 1 体をカメラが追い、座ったら火の輪へ寄る |
| `text.png` / `text-fonts.txt` | 禁則なし（比較）と TextBlock（句読点・語で折る）、英語、傾けた帯、大きさ、字間。読み込んだフォントの面と行 |
| `export-sample.mp4` + `export-sample-contact.png` / `export-sample.png` / `export-compare.png` | `--frames 30 --seconds 6` の 1080×1920 30fps。画面の撮影と mp4 のコマを並べた比較（PSNR 42.4 dB） |
| `perf.txt` | めくり・夜・文字の 1 フレームの時間（通常、CPU 4 倍低速）と重い所、対策の案 |
| `style-abc.png` | `/lab/style-a`・`-b`・`-c` を撮って並べたもの |

ブラウザの中の録画（`npm run capture -- --route lab/pager --query export=1 --record 3`）は 1,596,758 バイトの video/webm を返した（ファイルは残していない）。

## 見るところ

- 途中のコマで層がばらけている：**はい**（flick-025/050/075。手前ほど先に、奥ほど遅れて動く）
- めくり終わりに前のページが残らない：**はい**（flick-100、offsets 表で全層が見える範囲の外）
- 太陽と遠い山が残り、太陽がなめらかに移る：**はい**（残る層の移動 0。太陽の位置・空の色は補間。2 枚目の太陽が語りの帯に隠れていたので位置を下げ、flick-000 と flick-100、flick-contact で太陽の移りが見える。めくりの途中では手前の層が一時的に太陽の前を横切る）
- 離すと必ず境目で止まる：**はい**（gesture (a)(b)(d)、`settleMs` で必ず境目に置く）
- 鍵つきへ行けず抵抗がある：**はい**（gesture (c) 最大 +0.094 ページで戻る。flick.mp4 の最後）
- 夜：離れるほど暗い／輪が切り紙に見える／追従に酔う遅れや揺れがない：**はい**（臨界減衰で行き過ぎなし。contact で確認）
- 文字：同梱フォント／自然な折り返し／行頭に句読点なし／にじみなし：**はい**（text.png、text-fonts.txt。語の途中「まだ誰／も」で折れない）
- 書き出した mp4 が 9:16 で、画面と同じ絵：**はい**（export-compare.png）
- 上下の端まで絵が届いている：**はい**（flick・night・export のすべてのコマ）
- 単体テスト（層の位置、止まり先、カメラの端、折り返しと禁則）：**はい**（`test/pager.test.ts`、`test/night-text.test.ts`）
- 足場：check が通り style-a/b/c が開く：**はい**（style-abc.png）

## 指示書から外れた点と理由

- 弾きの閾値を実際の入力に合わせて下げた（`flickVelocity` 0.35 ページ/秒、`distanceThreshold` 0.18）。タッチの move が 40ms 以上空くと速さが低く出て、弾いても戻っていたため。
- `tools/capture` に `server.ts`（起動の共通化）、`gesture.ts`、`pager-offsets.ts` を足し、capture に `--viewport export`・`--frames`・`--record` を足した。
- 語の区切り（Intl.Segmenter の word）は日本語では細かすぎ（「誰／も」「覚／め／た」）、そのままでは語の途中で折れたのと同じに見えるので、ひらがなだけの語と、漢字・片仮名の続きを前の語につなぐ（文節に近づける）処理を足した。文字単位＋禁則だけの折り方は `breakLinesByChar` として残した。
- 見本の文字は Zen Maru Gothic（B 案の候補）を使った。apps/web に同じ版を足している。
- `/lab/pager` に試験用の指定（`?pages=`、`?lock=0`、`?reduce=1`、`?demo=flick` の指の印）を足した。
- 夜の見本だけ、外の暗さを少し浅くした（0.84）。遠くを歩く 1 体の輪郭が見えるように。既定値は変えていない。
- 撮影のため、座ったあとカメラを 1.2 秒かけて火の輪の中心へ移している（見本の台本の側）。

## 決めてほしいこと・提案

1. 性能：headless では、めくり中は CPU 4 倍低速で平均 22ms・p95 37ms、夜 smooth で平均 29ms・p95 37ms。p95 が 33ms を越える。重いのはラスタ化。実機（中位の Android と iPhone）で `?bench=150` を測ってから、「めくりの間は層をビットマップに焼いて動かす」を入れるか決めたい（perf.txt の案 A〜D）。
2. 弾きの閾値（0.35 ページ/秒、0.18 ページ）は実機の指で確かめたい。
3. 動きを減らす設定では、ずれをやめた短いフェードにしている。これでよいか。
4. 暗さの覆いの既定：段のある輪（3 段）とした。WP-03 の各案で選び直してよい。
5. 見本の文字のフォントは仮。各案の正式なフォントは WP-03 で決める。
6. 語りの改行：句読点で収まらない長い文は語で折る。行を作家が決めたい文は、物語の文言に `\n` を入れる運用にするか（文言そのものは変えない）。
