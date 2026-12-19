# YORIBI

遠い六人が、ひとつの火に寄る。昼は写真を持ち寄って生き延びる紙芝居、夜は焚火。三十日で島を出る。

## まず読む

1. `docs/CONCEPT.md` … 何を作るか（仕様の正本。ユーザーの言葉）
2. `docs/PLAN.md` … どう進めるか（診断、設計、工程、既定案）
3. 自分の作業指示書 `docs/briefs/WP-xx-*.md`
4. `docs/ART_BIBLE.md`（できてから）

## 役割

- **親セッション（Fable）**：計画、作業指示書、成果物の目視レビュー、統合、ユーザーへの報告。実装はしない。
- **子セッション（Opus 5.5）**：作業指示書 1 枚を実装する。指示書の外へ広げない。

## 守ること

製品として：

- `docs/CONCEPT.md` の確定事項を解釈で変えない。物語の文言（題・語り・要求）を書き換えない。
- 書かれていないことに迷ったら、`docs/CONCEPT.md` §12 と `docs/PLAN.md` §7 の決定に従う。それも無ければ、いちばん控えめな形で作り、報告に「決めてほしいこと」として書く。
- **作らないもの**：瓶・海、DM、いいね・フォロー・ランキング、既読・オンライン表示・入力中表示、広告や外部の計測タグ、`DEV_SOLO`（一人が n 枚で n 人ぶんと数える旧特例）。
- 火の写真を求める要求を足さない。
- キャラに性別の記号を持たせない。容姿を選ばせない。
- 画面に Web フォームの部品（常駐するバー、カード、丸チップ、標準ボタン、トースト、ボトムシート）を持ち込まない。操作が要るなら、絵の中の紙として作る。

作り方として：

- 指示書の「触ってよい場所」の外を変更しない。`legacy/` は読むだけ。
- 実行時に外部へ通信しない。フォント・画像・スクリプトを CDN から読まない。フォントは OFL のものを npm で同梱する。
- 既存の作品やキャラクターを写さない。素材は自作か、権利のはっきりしたものだけ。出所を記録する。
- 秘密情報を置かない。ユーザーの氏名やメールアドレスを、コード・文書・外部への送信に入れない（git の作者情報は、この PC の既定の設定をそのまま使ってよい）。
- リモートは `origin`（GitHub の `openceo2025/yoribi_claude`、公開）だけ。push はユーザーに頼まれたときだけ行う。公開されるので、この PC のパスや個人の情報をコード・文書・コミットに書かない。

## 「できた」の定義

1. `npm run check` が通る。
2. 指示書の画面を**実際に描画して**、画像と動画を `review/<WP>/` に残す。
3. その画像を自分で開いて見る。指示書の「見るところ」に一つずつ答える。
4. 「いいえ」が残っているなら直す。直せなかったものは正直に書く。
5. 証拠のない「できた」は報告しない。数値や DOM の確認だけで見た目を保証しない。

前の実装は、一度も画面を見ないまま「できた」と報告され、中核の動きが動いていなかった。同じことを繰り返さない。

## 報告（`review/<WP>/REPORT.md`）

- やったこと（3〜6 行）
- 証拠（ファイル名と、それぞれが何を示すか）
- 「見るところ」への答え（はい／いいえと一言）
- 指示書から外れた点と理由
- 決めてほしいこと、提案

`review/` はコミットする。動画は 1 本 3MB 以内、1 作業 4 本まで。動画には必ずコマの一覧画像（コンタクトシート）を添える。

## この環境の癖

- Windows 11 と Git Bash。Node 24、npm 11、ffmpeg 8、Python 3.13、Docker あり。pnpm と wrangler は未導入。
- Bash のヒアドキュメント経由でファイルを書くと、バックスラッシュを 2 つ続けた箇所が 1 つに潰れる。正規表現や Windows のパスを含むファイルは、ファイル書き込みのツールで書く。
- アプリ内ブラウザのプレビューは隠れていることがあり、その間はスクリーンショットも `requestAnimationFrame` も動かない。見た目は Playwright（ヘッドレス）で撮って、画像を開いて確かめる。
- Playwright は **1.59.1 に固定**。対応する Chromium 1217 がこの PC にキャッシュ済み。版を変えると大きなダウンロードが走るので、変えない。
- この PC では 5173 と 5175 を別のプロジェクトの開発サーバが使っていることがある（止めない）。YORIBI の既定は 5180。並行作業のときは、指示書で割り当てられたポートを使う。

## コマンド

- `npm ci` … 依存を入れる（ブラウザはダウンロードしない。Playwright 1.59.1 用の Chromium 1217 はこの PC にキャッシュ済み）
- `npm run check` … 型検査（`tsc`）→ lint（ESLint と Prettier の確認）→ 単体テスト（Vitest）
- `npm run format` … Prettier で整形
- `npm run dev` … 開発サーバ（5180、`strictPort`）。別のポートは `YORIBI_PORT=5181 npm run dev`
- `npm run build` … `apps/web/dist` に出力
- `npm run build:gate` … 関門 G1 の確認用ページ（`apps/web/gate.html`）を `apps/web/dist-gate/` に出力し、公開用の一覧 `apps/web/dist-gate.files.json` を書く。確認は `npm run check:gate`（`tools/gate/`、ポート 5185）
- `npm run extract-beats` … `legacy/yoribi.html` から `packages/scenario/src/beats.generated.ts` を作り直す（手で編集しない）
- `npm run capture -- --route <path> --name <name> --out review/<WP> [--viewport mobile|desktop] [--wait ms] [--video 秒] [--query "t=1200&seed=7"] [--port 5180]`
  - `mobile` は 390×844・DPR 2・タッチあり、`desktop` は 1280×800、`export` は 1080×1920・DPR 1（縦動画の書き出し用）。既定は `mobile`。
  - `--ready` でページの `dataset.ready = '1'` を待つ。`--cpu-throttle 4` で CPU を 4 倍遅く。ページの `window.__captureReport` を JSON で出力する（`?bench=150` の計測値など）。
  - `--frames 30 --seconds 6 [--start ms]` は決定的な書き出し：ページの `window.__labRender(t)` を 1/30 秒ずつ呼んで 1 コマずつ撮り、`<name>.mp4` とコンタクトシートにする（`freeze=1` を自動で足す。見本画面の約束は `apps/web/src/labkit.ts`）。
  - `--record 3` はブラウザの中の録画（MediaRecorder）を試し、バイト数を出力する。
  - dev サーバが動いていなければ自分で起動し、終わったら止める。ポートは `--port` か `YORIBI_PORT`。そのポートで YORIBI 以外のサーバが動いていたら止まる。
  - `--video` で `<name>.mp4` と、1 秒おきのコマを並べた `<name>-contact.png` も出す。
  - コンソールのエラー、`pageerror`、読み込みの失敗、外部への通信があれば終了コード 1。
  - Git Bash は `/lab/x` のような引数をファイルのパスに書き換える。`MSYS_NO_PATHCONV=1 npm run capture -- ...` とするか、先頭の `/` を省く（`--route lab/x`）。書き換えられた形は capture が戻すが、頼らない。`MSYS_NO_PATHCONV=1` を付けたときは、`--out` を `/c/Users/...` の形で渡さない（ドライブ直下の `c` というフォルダに書かれてしまう）。リポジトリからの相対パスか、`C:/Users/...` の形で渡す。
- `node tools/capture/gesture.ts --out review/WP-02` … `/lab/pager` に本物の入力（タッチ・マウス・ホイール・キー）を送ってめくりを確かめ、`gesture.txt` を書く。
- `node tools/capture/pager-offsets.ts --out review/WP-02` … めくりの途中の層ごとの縦位置の表（`flick-offsets.txt`）。
- 実験画面：`apps/web/src/lab/<名前>.tsx`（または `<名前>/index.tsx`）に React コンポーネントを default export で置くと、`/lab/<名前>` で開ける。一覧は `/lab`。ルーターの定義は編集しない。見本画面は URL の指定を `apps/web/src/labkit.ts` の `labQuery()` で読み、`runLab()` で走らせる（`location.search` を直接読まない）。
