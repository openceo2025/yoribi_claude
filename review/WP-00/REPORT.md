# WP-00 報告　リポジトリの土台

## やったこと

- `git init -b main`。現状をそのまま最初のコミットにし、`yoribi.html` を `legacy/` へ移して凍結（`legacy/README.md`）。`.gitattributes` で LF に統一、jpg/png/mp4/webm は binary。`fixtures/photos/` は中身を変えずにコミット。
- npm workspaces（`packages/*`、`apps/*`、`tools/*`）。TypeScript strict、ESLint（flat config）、Prettier、Vitest。`npm run check` ＝ 型検査 → lint（ESLint ＋ Prettier の確認）→ テスト。
- `tools/extract-beats` で `YB.BEATS` を機械的に抽出し、`packages/scenario` の型つきデータ（`beats.generated.ts`）にした。手で写していない。テスト 14 件。
- `apps/web`：Vite ＋ React。全画面 canvas に単色・「YORIBI」・ビート数。`src/lab/<名前>.tsx` が `/lab/<名前>` に自動でなる（`import.meta.glob`）。見本 `lab/hello.tsx`。
- `tools/capture`：Playwright 1.59.1（キャッシュ済み Chromium 1217）で撮影。dev サーバの自動起動と停止、動画 → mp4 ＋ コンタクトシート、コンソールエラー・pageerror・読み込み失敗・外部通信で終了コード 1。
- `.claude/launch.json` を `npm run dev`（5173）へ。`CLAUDE.md` の「コマンド」節だけを確定版に書き換え。

## 証拠

| ファイル | 何を示すか |
|---|---|
| `check.txt` | `rm -rf node_modules` のあと `npm ci && npm run check` の全出力（exit=0）と、テスト名の一覧 |
| `hello-mobile.png` | `/` を mobile（390×844・DPR 2）で撮ったもの。canvas が画面いっぱい（780×1688px） |
| `hello-desktop.png` | `/` を desktop（1280×800）で撮ったもの |
| `hello-video.mp4` | 4 秒の録画（h264、390×844、約 10KB）。録画 → mp4 の経路が通ることの証明 |
| `hello-video-contact.png` | 上の動画の 1 秒おきのコマ 4 枚。中身は静止 |
| `hello-video.png` | 動画を撮った回の静止画（capture は `--video` でも png を出す） |
| `lab-hello.png` | 見本の実験画面 `/lab/hello`（`--query seed=7` を付けて撮影） |
| `lab-added.png` | `src/lab/probe.tsx` を 1 つ足しただけで `/lab/probe` が開けた画面（確認後にファイルは消した） |
| `lab-index.png` | `/lab` の一覧。足した `probe` と `boom` が自動で並んでいる |
| `capture-log.txt` | 上の hello／lab-hello を撮ったときの capture の出力。scrollHeight＝innerHeight（844／800）で縦スクロールなし |
| `capture-checks.txt` | probe／一覧／わざと例外を投げる `boom` を撮った出力。`boom` は撮影できても `pageerror` を拾って exit=1 |

画像はすべて自分で開いて見た。hello-mobile／desktop は、紺の単色が端まで埋まり、中央に「YORIBI」と「90 beats」。余白・白帯・スクロールバーなし。コンタクトシートの 4 コマも同じ絵（動画圧縮による薄いブロックの色むらだけ見える）。

## 「見るところ」への答え

- **はい**　まっさらな状態から `npm ci && npm run check` が通る。`node_modules` を消して実行（`check.txt`）。加えて、コミット後のリポジトリを scratch に `git clone` し、そこで `npm ci && npm run check` と capture が通ることも確かめた（clone は削除済み）。
- **はい**　`npm run capture` がブラウザのダウンロードなしで動く。`playwright@1.59.1` にインストールスクリプトはなく（`npm view` で確認）、`npx playwright install` は実行していない。作業の前後で `~/AppData/Local/ms-playwright` の中身は変わっていない（chromium-1217 / headless_shell-1217 を使用）。
- **はい**　90 ビートのテストがすべて通り、文言が legacy と一致する。90 件／各日 3 件（slot 1,2,3）／need 1〜3／id 連番／request に「火」「炎」「燃」なし（該当 0 件）／再抽出と一致／**各ビートを legacy の行の形に戻すと legacy にその行がそのままある**（抽出器を介さない照合）／生成ファイルが最新。生成ファイルの見出しを 1 字変えると 3 件が落ちることも確かめた。
- **はい**　`src/lab/` に 1 ファイル足すだけで画面が増える（`lab-added.png`、`lab-index.png`）。`App.tsx`・`labs.ts` は触っていない。`src/lab/<名前>/index.tsx` の形（補助ファイルを持つ実験）でも増える（`boom` で確認）。
- **はい**　コミットが意味のある単位に分かれている（下の `git log`）。

## git log --oneline

（この報告のコミットを含む最終の状態は、親への返答に載せる）

```
ed7cc93 Point launch.json at the new dev server and document the commands
c637690 Add the capture tool: screenshots, video, contact sheet, error exit code
e871e73 Add the web app shell with a full-screen canvas and auto-routed lab pages
918ab28 Extract the 90 legacy beats into typed scenario data
21ee5c1 Set up npm workspaces with TypeScript, ESLint, Prettier and Vitest
05c6011 Move legacy prototype to legacy/ and freeze it
3feb227 Initial import: legacy prototype, docs, sample photos
```

## 指示書から外れた点と理由

- **TypeScript は 6.0.3**（最新の安定版は 7.0.2）。`typescript-eslint@8.75.0`（最新）の対応範囲が `>=4.8.4 <6.1.0` のため、対応する最新の 6.0.3 に固定した。ほかの依存は `npm view` で確かめた最新の安定版に固定。
- **証拠はポート 5180 で撮った。** この PC の 5173 では、別のプロジェクトの Vite（YORIBI ではない）がすでに動いていた。止めていない（自分のプロセスではないため）。capture はそのポートに YORIBI 以外のサーバがいると気づいて止まるようにした（最初の試行で、別アプリの画面を撮ってしまったため。その画像は消した）。5173 が空いていれば既定のまま動く。
- `npm run dev` も `strictPort` なので、5173 が埋まっている間は起動に失敗する（指示どおりの挙動）。そのときは `YORIBI_PORT=5174 npm run dev`。
- capture は指示書にない次のことも失敗として扱う：読み込みの失敗（`requestfailed`）、localhost 以外への通信（CDN を読まない規律の見張り）、動画が 3MB を超えたとき。
- Git Bash は `--route /lab/x` を `C:/Program Files/Git/lab/x` に書き換える。capture はこの形を見つけたら元に戻す（警告を出す）。確実なのは `MSYS_NO_PATHCONV=1` を付けること。`CLAUDE.md` の「コマンド」節に書いた。
- 単体のスクリプトは tsx を入れず、Node 24 の型除去（`node file.ts`）で動かしている。依存を一つ減らすため。
- 文字は OS の sans-serif（フォント同梱はまだしていない）。見た目のデザインはしないという指示に従った。

## 決めてほしいこと、提案

1. **`/lab/*` が本番ビルドにも入る。** いまは `npm run build` の出力に `lab/hello` のチャンクが含まれる。本番から外すか（`import.meta.env.DEV` で囲む）、関門のアーティファクトで実験画面を見せたいので残すか。PLAN §4.4 の「六席シミュレータは本番に含めない」と同じ扱いにするなら、外す仕組みを次の作業で入れたい。
2. **5173 を使っている別プロジェクトの Vite。** 並行作業のポート割り当てを決めるとき、5173 が常に空いているとは限らないことを前提にしてほしい。
3. 抽出の気づき：`examples` には一覧でないもの（B09「世界の食卓が、一度に並ぶ」、B90「一日目と同じ問い」）があり、そのまま 1 要素の配列になっている。文言は変えていない。画面で「例」として出すときの扱いは、物語の作業で決めてほしい。
4. `legacy/yoribi.html` は元が CRLF だったので、git には LF で入っている（`.gitattributes` による正規化。文字は変わらない）。
