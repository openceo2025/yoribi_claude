# WP-00　リポジトリの土台

## 目的

これから先のすべての作業が「書く → 検査する → 撮って見る」を同じ手順で回せる状態を作る。製品の機能は作らない。

## 前提

- 作業場所：リポジトリのルート `yoribi_claude`（まだ git ではない）
- いまあるもの：`yoribi.html`（旧実装）、`.claude/launch.json`、`CLAUDE.md`、`docs/`、`fixtures/photos/`
- Node 24、npm 11

## やること

### 1. git

- `git init -b main`。`.gitignore`（`node_modules`、`dist`、`.wrangler`、`*.local`、Playwright の一時物、`.claude/worktrees/`、OS のごみ）。
- まず現状をそのまま最初のコミットにする。次に `git mv yoribi.html legacy/yoribi.html`、`legacy/README.md`（凍結・参照のみ。理由は `docs/PLAN.md` §1）。
- `fixtures/photos/` には、ユーザー提供のサンプル写真 16 枚と `README.md`、`manifest.json` がすでにある。公開してよい素材なので、**そのままコミットする。** 中身は変えない。
- リモートは作らない。push しない。

### 2. ワークスペース

- ルートの `package.json`（private、npm workspaces：`packages/*`、`apps/*`、`tools/*`）。`engines.node` は 22 以上。
- TypeScript strict の共通設定、ESLint（flat config）、Prettier、Vitest。
- スクリプト：`dev`、`build`、`check`（typecheck + lint + test）、`capture`。

### 3. `packages/scenario`

- `legacy/yoribi.html` の `YB.BEATS`（90 行。`[day, title, narration, request, examples, need]`）を**スクリプトで抽出**して、型つきのデータにする。手で写さない。抽出スクリプトは `tools/` に残す。
- 型：`Beat { id: 'B01'〜'B90'; day: 1〜30; slot: 1|2|3; title; narration; request; examples: string[]; need: 1|2|3 }`。`examples` は「・」で区切って配列に。空なら空配列。
- **文言は一字も変えない。**
- テスト：90 件ある／各日ちょうど 3 件／`need` は 1〜3／`id` は連番／`request` に「火」「炎」「燃」を含まない（含むものがあれば**直さずに**報告）／`legacy` から再抽出した結果と一致する。

### 4. `apps/web`

- Vite + React + TypeScript。ポート 5173 固定（`strictPort`）。
- いまは 1 画面だけ：全画面（`100dvh`、スクロールなし）の canvas に単色の背景と「YORIBI」の文字、`packages/scenario` から読んだビート数を小さく出す。**見た目のデザインはしない。**
- `src/lab/` に置いたファイルが、自動で `/lab/<名前>` として開けるようにする（`import.meta.glob`）。以後の作業は、ここに実験画面を足していく。各作業が共有のルーター定義を編集しなくて済むようにするのが目的（並行作業で衝突させない）。見本を 1 つ置く。
- 外部の CDN を読まない。

### 5. `tools/capture`

- Playwright は **1.59.1 に固定**。キャッシュ済みの Chromium 1217 を使う。ブラウザのダウンロードを走らせない。走りそうなら止めて報告する。
- `npm run capture -- --route /lab/x --name foo --out review/WP-xx [--viewport mobile|desktop] [--wait ms] [--video 秒] [--query "t=1200&seed=7"]`
- `mobile` は 390×844・DPR 2・タッチあり。`desktop` は 1280×800。
- dev サーバが動いていなければ自分で起動し、終わったら止める。ポートは引数か環境変数で変えられるようにする（並行作業のため）。
- `--video` は webm を録って ffmpeg で mp4 にし、さらに**コマの一覧画像（コンタクトシート。たとえば 1 秒おきのコマを横に並べる）**も出す。レビューする側が動画を直接開けないことがあるため。
- コンソールのエラーや `pageerror` があれば、撮影が成功していても終了コードを 0 以外にして内容を出す。

### 6. そのほか

- `.claude/launch.json` を、新しい dev サーバ（`npm run dev`、5173）に向ける。
- `CLAUDE.md` の「コマンド」節を、実際に用意したコマンドに合わせて直す（ほかの節は触らない）。

## 触ってよい場所

ルートの設定ファイル、`packages/scenario`、`apps/web`、`tools/`、`legacy/`（移動と README だけ）、`fixtures/`、`.claude/launch.json`、`CLAUDE.md` の「コマンド」節、`review/WP-00/`。

`docs/` は触らない。

## やらないこと

- ステージや絵（WP-01 以降）。
- 製品の画面のデザイン。
- サーバ、認証、PWA。

## 完了の証拠（`review/WP-00/`）

- `check.txt`：`npm run check` の出力（すべて通っていること）
- `hello-mobile.png`、`hello-desktop.png`：capture で撮ったもの。自分で開いて、canvas が画面いっぱいで、縦にスクロールしないことを確かめる
- `hello-video.mp4` とコンタクトシート（録画の経路が通ることの証明。中身は静止でよい）
- `REPORT.md`（`CLAUDE.md` の書式）。`git log --oneline` を含める

## 見るところ

- [ ] まっさらな状態から `npm ci && npm run check` が通る
- [ ] `npm run capture` が、ブラウザのダウンロードなしで動く
- [ ] 90 ビートのテストがすべて通り、文言が legacy と一致する
- [ ] `src/lab/` に 1 ファイル足すだけで画面が増える
- [ ] コミットが意味のある単位に分かれている
