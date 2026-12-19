# WP-05 昼の一日｜リオ 提出報告（2026-12-15）

## やったこと
- `packages/art/src/day1/` を新設し、B01 まぶたを開ける（朝・必要 3）→ B02 手に握っていたもの（昼・必要 1）→ B03 浜の漂着物（夕・必要 3）→「今日はここまで」（日暮れ）の 4 ページを、@yoribi/art の A ちぎり絵だけで作った。
- 浜の背景は共通でも、ビートごとに枠の位置・数・大きさ、六人の立ち位置と演技（目覚め／手元を見る／砂を探す＋海を見て待つ）、太陽と空・海の時刻を変えた。
- 空の枠を触ると写真を選ぶ紙が開き、写真と任意のひとこと（最大 40 字）を置ける。置くと「切られる→枠へ飛ぶ→収まる→掲げる→まわりが反応」と動き、必要人数で結果の絵（喜ぶ六人・紙きれ・下から次のページがのぞく）。
- 足りない間は `Pager.canAdvance` が false で、引いても抵抗で戻る。開いたビートには後からでも置ける（枠が埋まっていても本人が未投稿なら触れる。必要人数を超えた分は小さな写真で留める）。同じ席の置き直しは差し替えで重複しない。
- 状態は `Today`（純粋な規則）が所有し、`snapshot()` / `Today.fromSnapshot()` で夜・絵巻（06）へ渡せる。「今日はここまで」で `endDay()` し、夜明け（`dawnAt`）までは `openNextDay()` を拒む。
- 開発用の六席シミュレータ（`sim.ts`）は仲間の席だけが `Today.post` を呼ぶ。`import.meta.env.DEV` のときだけ動的 import し、本番ビルドの `dist/assets/day1-*.js` に含まれないことを確認した。

## 変更範囲
- 新設 `packages/art/src/day1/state.ts` … 今日の規則（開いたビート・必要人数・40 字・重複なし・後置き・夜明け）
- 新設 `packages/art/src/day1/sim.ts` … 六席シミュレータ（開発専用）
- 新設 `packages/art/src/day1/texts.ts` … B01〜B03 の表示改行と紙の文言（改行を除くと scenario と一致）
- 新設 `packages/art/src/day1/scene.ts` … 4 ページの絵、置く演出、結果の絵、のぞく紙、写真選択の紙、操作（2026-12-16 再訪時の時刻計算を修正：マウント時点の投稿・充足を記録し、置き終わった状態で描く）
- 新設 `packages/art/src/day1/index.ts` … 昼の公開口（index.ts 本体・apps/web/src/g2/flow.ts は触っていない）
- 新設 `apps/web/src/lab/day1.tsx` … `/lab/day1`。仮データ（CAST 六人・ふうた＝自分・fixtures 6 枚）と、差し替え可能な `Day1Stage` コンポーネント
- 新設 `packages/art/test/day1.test.ts` … 13 テスト（文言・40/41 字・不足・達成・後置き・再訪・重複なし・夜明け・シミュレータ）
- 最小変更 `packages/art/src/day.ts` … `PERSIST` に「夕」「日暮れ」の 2 項と、`dusk: { sky, sea }` の鍵を足した（共通部の変更案としてヒナタへ。places.ts の `createPlace` は既存 2 項をそのまま使う）
- `review/WP-05/` … 本報告・画像・動画・perf.txt・gesture.txt・check-day1.mjs・再確認分（check-revisit.mjs・revisit.txt・revisit-settled/tap/placed/remount.png）

## 接続方法（07 → 05 → 06 への渡し方）
- **06（夜・絵巻）へ**：`Today` の参照をそのまま、または `snapshot()` を渡す。開いたビート・写真番号・ひとこと・置いた時刻（`at`）・充足時刻（`satisfiedAt`）を保持する。夜の絵巻から置くときも同じ `today.post(beatId, { seatId, photo, caption }, at)` を呼べば、重複なし・40 字・開いたビートの規則をそのまま通る（`Today.fromSnapshot` で復元可）。
- **07 から受け取る**：`createDay1(stage, { seats, selfId, photos, today, onNight })`。`seats` は六席（`id`・`name`・`look`。自分の印は `selfId` から `look.self` を付け直す）。`photos` は添字で参照する画像一覧。`onNight` は Pager が 3 枚目「今日はここまで」に止まったとき 1 回だけ呼ばれる（同時に `today.endDay(t)`）。
- **統合コンポーネント**：`apps/web/src/lab/day1.tsx` の `Day1Stage`（名前つき export）が `seats / selfId / photos / today / onNight / sim` を props で受ける。既定 export は仮データの実験画面。`sim` を渡すときだけ開発用シミュレータが動く（本番ビルドでは DEV 判定で無効）。
- **まだヒナタの統合が要るもの**：`apps/web/src/g2/flow.ts` の `transition({ type: 'arrive' })` / `{ type: 'night' }` と `Day1Stage` の接続、`/lab/day1` への実写真・実六席の差し込み。`packages/art/src/index.ts` への `day1` の再輸出は共有ファイルなので触っていない（lab は相対 import、統合側は `packages/art/src/day1/index.ts` を直接 import するか、ヒナタが再輸出を足す）。

## 証拠
- `b01-empty.png` / `b01-insufficient.png` / `b01-enough.png` … B01 の置く前（空枠 3）・1 枚置いたあと（不足）・足りた（3 枚＋結果＋のぞく紙）
- `b02-empty.png` / `b02-placed.png` / `b02-enough.png` … B02 の置く前（大きな枠 1）・置いた直後（紙きれ・のぞき途中）・足りた（必要 1 なので置いた＝足りた。仲間 1 人で満たせる）
- `b03-empty.png` / `b03-insufficient.png` / `b03-enough.png` … B03 の置く前（斜めの枠 3・夕色）・1 枚置いたあと・足りた
- `today.png` … 「今日はここまで」。日が暮れ、六人が海を背に座る
- `revisit.png` … 再訪＋後置きのプリセット確認（B02 を仲間が満たしたあと、本人が後から置いた 2 枚目を枠の脇に小さく表示）
- `revisit-settled.png` / `revisit-tap.png` / `revisit-placed.png` / `revisit-remount.png` … ヒナタ再確認対応（2026-12-16）。前のマウントを想定した正の at を持つ Today（B01 s0 at=3000・s1 at=5200・自分 at=7400、B02 仲間 s1 at=9600 で必要 1 充足）を `progress=1`・`sim=false` で再マウントした実描画。`revisit-settled.png` は開始 0.5 秒後で B02 の大きな枠に仲間の写真・名札「ルカ」・添え文「手に握っていたもの」が収まり、紙きれは出ず「つぎのページ」の紙が見える。`revisit-tap.png` は 390×844 の (278,345) タップで写真選択が開いたところ。`revisit-placed.png` は写真 0・添え文「手のひらの鍵」を置いた 2 枚目（ふうた）が overflow[0] に小さな写真＋名札で出たところ。`revisit-remount.png` はそのあとアンマウント→同じ Today で再マウントし、0.5 秒後に 2 枚とも収まって見えるところ
- `revisit.txt` … check-revisit.mjs のログ（再マウント 0.5 秒後の状態、タップで ui.open=true、後置き後の posts（seat-1 at=9600 / seat-2 at≈1174, photo 0, caption「手のひらの鍵」）、再アンマウント→再マウント後も posts 2 枚、コンソールエラー []）
- `check-revisit.mjs` … 上記を出した確認スクリプト（Vite createServer＋Playwright＋main.tsx 差し替えフィクスチャ、ポート 5187）
- `b01-picker.png` / `b01-picker-typed.png` … 写真選択の紙（選択の色紙・ひとこと欄・「ここに置く」「やめる」）と、ひとことを入力した状態（DOM 入力は開いている間だけ）
- `b01-40char.png` … 40 字の添え文が紙に収まって表示される
- `flick-0.25.png` / `flick-0.5.png` / `flick-0.75.png` … めくりの途中 3 コマ（層のずれと残る遠景）
- `day1-full.mp4`（1.56MB・15fps・24 秒）と `day1-full-contact.png` … 朝の空枠→仲間 2 枚→本人 1 枚→結果→めくり→昼→夕→めくり→「今日はここまで」の通し
- `gesture.txt` … 実タッチ（CDP touch）と DOM 入力での通し確認：不足中フリック不可、写真選択・45 字入力が 40 字に切られる・置く・スワイプで進む・仲間が満たした枠への後置き・最後の先へ進めない・下へ戻って再訪・コンソールエラーなし
- `perf.txt` … CPU 4 倍 p95 実測（B01 62.9 / B01 足りた 68.8 / B02 65.2 / B03 87.1 / 今日はここまで 52.5 ms。目標 33ms は全場面未達）
- `check-day1.mjs` … gesture.txt を出した確認スクリプト（Playwright、記録用）
- `npm run check`：型検査・ESLint・Prettier・Vitest 全 20 ファイル 173 テスト合格（2026-12-15）
- `npm run check`（再確認後）：型検査・ESLint・Prettier・Vitest 全 21 ファイル 181 テスト合格（2026-12-16）
- 本番ビルド確認：`npm run build` 後 `apps/web/dist/assets/day1-*.js` に `sim.ts` のコード（Simulator/leaveSelf 等）が含まれないことを grep で確認

## 「見るところ」への答え
- **3 ビートとも、別の絵に見えるか**：はい。B01 は朝の広い浜に横並び 3 枠・目覚めと海を見て待つ 2 人、B02 は昼の高い太陽に大きな 1 枠・輪になって手元を見る、B03 は夕日と斜め 3 枠・漂着物を拾う者と海を見る者で、構図も演技も色も違う。
- **空の枠が「ここに置ける」と分かり、ボタンに見えないか**：はい。ちぎった生成りの台紙に「ここに置ける」の文字と留め具だけで、楕円ボタンやチップの形は使っていない。写真選択も紙の中の写真と紙の札。
- **足りない間、進めないことが絵で分かるか**：はい。空の枠が残り、写真は必要数に届かず、引いてもページは戻る。結果の紙きれも「つぎのページ」の紙も出ず、足りたときだけ下から次のページがのぞく（文字の警告は出さない）。
- **「今日はここまで」で日が暮れ、終わったと感じるか**：はい。夕日が海に半分沈み、空は桃色〜山吹、海は藍紫、砂は夕方の色になり、六人が海を背に座って帯の「今日はここまで」で終わる。先はなく、上へ引いても進まない。
- **自分のキャラがどのページでも分かるか**：はい。`selfId` から `look.self` を付けて、生成りの台紙と手首の赤い糸の札を付けた。六人の立ち位置を互いに重ならないように分けているので、どのページでも顔と台紙が見える。
- **再訪しても置き終わった絵のまま出るか（ヒナタ再確認）**：はい。同じ Today で Day1Stage を作り直しても、マウント前から置き終わっている投稿は切る・飛ばす演出をやり直さず、枠に収まった写真・名札・添え文で出る。充足済みのビートは紙きれを散らし直さず、のぞく紙を出し切った状態にする。同じマウントで新しく置いた写真（後置き）は従来どおり切る→飛ぶ→収まる演出をし、2 枚目は overflow[0] に小さな写真＋名札で出る（revisit-settled/tap/placed/remount.png・revisit.txt）。

## 指示書から外れた点と理由
- テストは `packages/art/test/day1.test.ts` に新設した（指示書の「触ってよい場所」に test の記載がなかったが、検収のテストが要るため既存ファイルは変えず新設した）。
- 単体確認は指示の 5181 ではなく、既に動いていた 5180 の dev サーバを使った。同じプロジェクトで Vite の command-lock が 5181 の起動を止めたため（他者のサーバは止めていない）。
- `day.ts` の `PERSIST` への追加は「夕」の 1 項だけでなく「日暮れ」と `dusk` の鍵も足した（3 枚目と最後のページを別の夕色にし、夕方の空と海の紙を重ねるため）。共通部の変更案としてヒナタの判断に回す。
- 必要人数を超えた後置きは、状態には写真・添え文・時刻をすべて保持するが、絵では枠の脇に小さな写真と名前だけを留める（添え文の紙は重なるため出さない）。
- ひとことの入力は、写真選択の紙を開いている間だけ透明の DOM `<input maxLength=40>` を紙の上に重ねた（PLAN §4.2 の「文字の入力だけ DOM」に沿う。常駐しない）。

## 決めてほしいこと・提案
- `day.ts` の `PERSIST` 追加（夕・日暮れ・dusk）をこのまま共通部に取り込んでよいか。
- 性能：CPU 4 倍のヘッドレス Chromium で p95 52.5〜87.1ms（目標 33ms 未達）。キャラ 6 体の 8 コマ焼き直しと、焼いていない写真・名札・添え文・空枠が主な負荷と見ている。33ms を目指すなら、写真まわりを焼く／コマ打ちの分散、あるいは人物の簡略化のどれかを次の作業として切り出す必要がある。
- 未測定：めくりの途中の動き、写真選択の紙を開いた状態の bench、実機スマホの体感。数値はヘッドレス Chromium のもの。
- 「今日はここまで」の夜への移動は `onNight`（Pager が 3 枚目に止まったとき 1 回）で呼ぶ形にした。統合時に自動で火へ切り替えるか、紙の一押しを挟むかはヒナタの統合方針に合わせる。

## ヒナタ再確認への対応（2026-12-16 00:25 JST）

### 直したこと（`packages/art/src/day1/scene.ts` のみ）
- **原因**：G2 は火の間だけ `Day1Stage` を破棄し、同じ `Today` で作り直す。新しい Stage の時計は 0 から始まるのに、`Today` の投稿 `at` は前のマウントの時計の正の値（例 3000〜9600）のままなので、`e = t - post.at` が負になり、枠・overflow・キャラの掲げる/反応・紙きれ・のぞく紙がすべて「置く前」の状態になっていた。`at=0` のフィクスチャでも再訪直後に切る→飛ぶ演出が再生されていた。
- `createDay1` のマウント時点で `recordSettled(today)` が全ビートの投稿（`WeakMap<Day1Post, number>` に `post` オブジェクト→そのときの `at`）と充足済みビート（`Set<Day1BeatId>`）を記録する。`isSettledPost` は記録した `at` と現在の `post.at` が一致するときだけ「マウント前から置き終わっている」と判定する。同じ席の置き直しは `Today.post` が同じオブジェクトを in-place 更新して `at` が変わるので演出し直し、同じマウントで push された新規投稿も従来どおり `t - post.at` で演出する。
- `buildBeatPage` にその記録を渡し、settled な投稿は `syncSlot`・`overflowViews` の経過時刻を終了状態（`SETTLED_ELAPSED`）にする。`rig.animate` は settled な `myPost` の raise と settled 充足の react を十分過去の有限値 `SETTLED_AT = -1e6` で当てる（`Infinity` を避け `poseAt` に NaN が行かない）。`latest` の hop は settled な最新投稿では起こさない。`fx.animate` は settled な充足ビートで紙きれを出さず、のぞく紙を最初から出し切った位置（y=1900）で見せる。プリセットの負の `at` と同じ見え方に揃えた。
- 23:58 の修正（B02 を仲間が満たし本人未投稿でも枠タップで後置き可・2 枚目を overflow[0] に表示）は維持。今回の `revisit-tap.png`・`revisit-placed.png` でも再確認した。
- 対象外の共有ファイル（`packages/art/src/index.ts`、`apps/web/src/g2/*`、`docs`、他者の差分）は触っていない。コミット・外部公開もしていない。

### 確認
- `node review/WP-05/check-revisit.mjs` → `PASS check-revisit (WP-05)`、`revisit.txt` 保存、コンソールエラーなし。
  - 再マウント 0.5 秒後：`progress=1`、B02 posts = `[{seatId:"seat-1", photo:3, caption:"手に握っていたもの", at:9600}]`、`satisfiedAt=9600`。絵は `revisit-settled.png` のとおり、大きな枠に写真・名札「ルカ」・添え文、下に「つぎのページ」の紙、紙きれなし。
  - 390×844 の (278,345) をタップ → `ui.open=true`、入力欄 1 個（`revisit-tap.png`）。写真 0 を選び「手のひらの鍵」を入れて「ここに置く」→ B02 posts が 2 枚（2 枚目 `seat-2`, photo 0, caption「手のひらの鍵」, at≈1173.7）、`ui.open=false`。`revisit-placed.png` で overflow[0] に小さな写真（ふうた）＋名札が出る。
  - アンマウント→同じ Today で再マウント→0.5 秒後：B02 posts 2 枚のまま、`revisit-remount.png` で 2 枚とも収まって見える。
- `npm run check`：合格（型検査・ESLint・Prettier・Vitest 21 ファイル 181 テスト、2026-12-16）。
