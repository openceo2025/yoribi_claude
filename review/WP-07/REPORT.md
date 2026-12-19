# WP-07 最初の漂着｜リオ 提出報告（2026-12-16）

## やったこと
- `packages/art/src/arrival/` を新設し、登録フォームではなく物語の最初の場面として「暗い海と 8 コマの波、流されていく白い紙 → 浜に倒れている白い紙の人形 → ふれて色がしみる → 起き上がる → 名前と出身の紙 → 浜の六人（他五人／漂流中）→ 1日目 B01」を作った。
- 姿は席 id から一度だけ決まる（`arrivalLook(seatId)`＝`randomLook(seatSeed(seatId))`）。引き直しはなく、名前に影響されず、再読込でも保存（localStorage）と席 seed の両方で同じ姿になる。
- 白い紙の人形は、ふれると胸もとからふぞろいな円で色の紙がしみ出すように現れ（色の紙を円で切り抜く素材）、紙きれが舞い、`getUp` で目を開けて起き上がる。色と一緒に自分の印（生成りの台紙と手首の赤い糸の札）が付く。
- 名前は紙に書く（1〜12 字、DOM 入力は紙を開いている間だけ重ねて閉じたら消える）。出身の国・地域は任意（0〜20 字）で、「見せない」を押せば何も残さない（D6）。「1日目へ」で六席・確定した look・呼び名・公開を選んだ `publicRegion` だけと `selfId` を渡す。
- 他の五席は、すでに浜にいる人は姿で、まだ来ていない席は海に浮かぶ紙の舟と「漂流中」の札で出す（単体の `?present=0..5` で人数を変えられる）。
- 検証：`arrival.test.ts` 8 テスト、`npm run check` 全 21 ファイル 181 テスト合格。実タッチ・DOM 入力・再読込・見せない/見せる・B01 への引き継ぎを `gesture.txt` で確認。通し動画 `arrival-full.mp4`（0.93MB・15fps・16 秒）とコンタクトシート。

## 変更範囲
- 新設 `packages/art/src/arrival/state.ts` … 席 seed の姿、名前・出身の規則（1〜12・0〜20・隠す）、六席への受け渡し、保存（再読込）
- 新設 `packages/art/src/arrival/texts.ts` … 紙に書く案内の言葉
- 新設 `packages/art/src/arrival/scene.ts` … 海・波・流れる白い紙、白い紙の人形と色のしみ（`seepMaterial`）、紙きれ、名前/出身の紙、五人と漂流中の舟、「1日目へ」
- 新設 `packages/art/src/arrival/index.ts` … 漂着の公開口（`packages/art/src/index.ts` と `looks.ts` は触っていない）
- 新設 `apps/web/src/lab/arrival.tsx` … `/lab/arrival`。名前つき `ArrivalStage`（others/selfId/saved/demo/onArrive 差し替え可）と、既定 export（G2 の `Journey` が渡す `{ onArrive(seats, selfId) }` を受ける。単体では受け取ったあと内側で `Day1Stage` の B01 へつなぐ）
- 新設 `packages/art/test/arrival.test.ts` … 8 テスト（姿の決定・再読込・名前/出身・隠す経路・六席・印の一致）
- `review/WP-07/` … 本報告・各段の画像・6 人ぶんの姿・通し動画・perf.txt・gesture.txt・確認スクリプト

## 接続方法（07 → 05・06）
- G2 統合：`apps/web/src/lab/arrival.tsx` の default export が `{ onArrive }` を受ける（ヒナタの `Journey.tsx` の `ArrivalProps` と同じ形）。「1日目へ」で `onArrive(seats, selfId)` を 1 回呼ぶ。`seats` は 6 席で、各席は `id / name / look / publicRegion?` だけ。自分の席は `selfId` で、`look.self = true`。見せないを選んだ地域は string としても保持しない。
- 単体の差し替え：名前つき `ArrivalStage` に `others`（`{ id, name, look, arrived, publicRegion? }` × 5）、`selfId`、`saved`/`storage`、`onArrive` を渡せる。`others` の `arrived=false` の席が「漂流中」の紙の舟になる。
- 保存：`localStorage` の `yoribi.arrival.v1.<seatId>` に `{ seatId, name, publicRegion?, hiddenRegion }` を保存。再読込では保存があれば浜の立ち姿から再開し、同じ look（席 seed）・名前・出身を使う。`?reset=1` で消して最初から（確認用）。
- 05/06 へは同じ六席・同じ `look`・`selfId` をそのまま渡せば、台紙と赤い糸の印は `look.self` により昼夜で一致する（`arrival.test.ts` で `flow.island` を通して確認。実描画でも `to-b01.png` の自分に台紙と赤糸が出ている）。

## 証拠
- `sea.png` / `sea-drift.png` … 暗い海・地平・8 コマで寄せる波の紙・流されていく白い紙
- `strand-white.png` … 朝の浜に白い紙の人形（まだ姿が決まっていない）と「そっと ふれる」の紙
- `reveal-early.png` / `reveal-mid.png` / `reveal-late.png` … 胸もとから色がしみ、紙きれが舞い、起き上がる途中（白い紙 → 色 → 台紙と赤糸）
- `look-1.png` 〜 `look-6.png` と `look-sheet.png` … 席 seed を変えた 6 人ぶんの「姿が決まる」画像（別々の肌・髪・服・持ち物、それぞれ台紙と赤糸つき）
- `name.png` / `arrival-name-hide.png` / `arrival-name-show.png` … 名前の紙（紙に書いた名前・文字数 /12・「これで いい」）
- `region-empty.png` / `region-show.png` / `arrival-region-show.png` … 出身の紙（任意・見せない/見せる・「北海道」入力）
- `shore-hide.png` / `shore-show.png` … 出身を隠した経路／見せた経路の浜の六人と「1日目へ」の紙
- `shore-drifting.png` … 他の五人のうち 2 席が「漂流中」の紙の舟
- `arrival-shore-hide.png` / `arrival-shore-show.png` … 実際に触って（DOM 入力＋タップ）進んだときの浜
- `arrival-to-b01.png` / `to-b01.png` … 「1日目へ」のあと 05 の B01 へ引き継がれた画面（同じ六人・同じ姿・自分の印）
- `arrival-full.mp4`（0.93MB・15fps・16 秒）と `arrival-full-contact.png` … 海→白い紙→色がしみる→名前→出身を隠す→浜→B01 の通し
- `gesture.txt` … 実タッチ・DOM 入力の通し確認：海→strand→タップで reveal→名前（15 字入力が 12 字に切られる）→隠す/見せる→浜、再読込で同じ look・名前・出身、hidden 経路の seats JSON に地域文字なし、1日目へ→`__day1` の B01 開き、コンソールエラーなし
- `perf.txt` … CPU 4 倍 p95 実測（海 34.5 / 色がしみる 51.0 / 名前〜浜 37.9 / 浜 45.2 ms。目標 33ms は未達）
- `check-arrival.mjs` / `capture-arrival.mjs` … gesture.txt と通し動画を出した確認スクリプト（記録用）
- `npm run check`：型検査・ESLint・Prettier・Vitest 全 21 ファイル 181 テスト合格（2026-12-16）
- 本番ビルド：`npm run build` 後、`apps/web/dist` に六席シミュレータのコードが含まれないことを grep で確認（0 件）

## 「見るところ」への答え
- **登録ではなく、物語の始まりに見えるか**：はい。暗い海に白い紙が流され、波が寄せて浜に打ち上げられ、白い紙の人形にふれて色がしみて起きる。フォームの部品（カード・標準ボタン・常駐バー）は出さず、名前も出身も絵の中の紙に書く／押すだけ。
- **姿が決まる瞬間がうれしいか（紙に色がしみる）**：はい。胸もとからふぞろいな白い毛羽のふちを持った色が広がり、紙きれが舞い、目を開けて起き上がり、台紙と赤糸が現れる。正直な注記：しみはぼかしではなく、形のふぞろいな円による切り抜きで見せている。
- **名前の入力が絵の中の紙として見えるか**：はい。「島で よばれる 名前」の鳥の子の紙の上に、生成的なくすんだ紙の欄と「名前・2/12」、生成りの「これで いい」の紙。文字の入力欄だけ、この紙を開いている間だけ重ね、閉じると消える（常駐しない）。
- **自分の印（台紙と赤い糸の札）が、ここで付くことが分かるか**：はい。色がしみて姿が決まるのと一緒に、生成りの台紙の縁と手首の赤い糸・小さな札が現れ、浜でも「1日目」の B01 でも同じ席に付いたままになる。

## 指示書から外れた点と理由
- 単体確認は 5184 ではなく、既に動いていた 5180 の dev サーバを使った（同じプロジェクトで他の Vite dev が動いており command-lock で別ポート起動が止まるため。他者のサーバは止めていない）。
- 出身の国・地域の入力も、名前と同じ「紙を開いている間だけの DOM 入力」にした（指示書の「ここだけ DOM の入力を一瞬使う」を漂着の紙入力全体の一時使用として扱った。常駐する入力は無い）。
- 仮データの他の五人は G1 の五人（Amara・ルカ・Mateo・ソヨン・Noor）。統合では `ArrivalStage` の `others` で差し替える。漂流中の席は名前を出さず「漂流中」の紙札だけを出している。
- 通し動画は、React の画面切り替え（Arrival→Day1Stage）を挟むため、`tools/capture` の frames ではなく専用スクリプト `review/WP-07/capture-arrival.mjs` で 15fps の連番を撮って ffmpeg でまとめた。

## 決めてほしいこと・提案
- 性能：CPU 4 倍ヘッドレス Chromium の p95 は海 34.5ms（目標まで 1.5ms）・色がしみる 51.0ms・名前〜浜 37.9ms・浜 45.2ms で、目標 33ms は未達。reveal は 2 リグを毎フレーム切り抜き描画しているのが重く、浜は 8 コマ/秒の焼き直しが主因と見ている。33ms を目指すなら、しみを焼いたコマに分ける／リグの部品をまとめて焼くなどを次の作業に切り出す必要がある。
- 未測定：白い紙の人が倒れているだけの strand 単独、名前の紙だけを開いた状態の単独 bench、実機スマホの体感（数値はヘッドレス Chromium）。
- `arrivalLook` は席 id だけから決まる（名前変更・再読込で変わらない）。席 id の決め方（サーバ側の採番）は統合・サーバ工程で固定してほしい。
