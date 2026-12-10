# 確認用ページ（関門 G1）の公開の道具

`npm run build:gate` の出力（`apps/web/dist-gate/`）を、Claude のアーティファクトとして公開するときに親セッションが使う。製品のコードではない。

1. `npm run build:gate`
2. `python tools/gate/publish/pubfiles.py <リポジトリの絶対パス> --apply`
   - 画面に出る文字（コメントを除いたコードの中の文字と、台本の全文）を含むフォントの分割ファイルだけを残す。残りは `unused-fonts/` へ移す。
   - 公開する一覧を `publish.json` に書く。
3. `npm run check:gate`（公開するファイルそのものに対して確かめる。404 が出たら、フォントを削りすぎている）
4. アーティファクトの `list_files` を呼んでから、`python tools/gate/publish/plan_publish.py <このセッションの記録 .jsonl>`
   - いま公開先にあるファイルと、名前と sha256 で比べ、送るもの・消すものを `send.json` に書く。
5. `publish_files` で送る。1 回の呼び出しは、送るファイルと消すファイルを合わせて 256 件まで。
6. `python tools/gate/publish/verify_calls.py <このセッションの記録 .jsonl> <直近の呼び出しの数>`
   - 実際に送った一覧（`as` と `path` の組）を、計画と 1 件ずつ照合する。

`compose.py` は、3 案の画像を横に並べた比較用の 1 枚を作る（`review/G1/g1-*.png`）。
