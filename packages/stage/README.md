# @yoribi/stage

紙を重ねたような絵を、関節で少しだけ動くキャラごと、Canvas 2D に描くエンジン。
React も DOM の部品も知らない（canvas を 1 枚もらうだけ）。

この README と見本画面（`/lab/rig`、`/lab/paper`）だけを読めば、エンジンを改造せずに
絵柄（素材）とキャラ（リグ）を書けるように作ってある。絵柄を作る人（WP-03）は、
**`packages/stage` を書き換えずに**、自分の作業場所のファイルで `Material` と `RigDef` を書く。

見本は意図して無個性（灰色の単純な形）にしてある。見本の色や形、ポーズの角度は写さなくてよい。

---

## 1. 考え方

```
Stage ── canvas・時計・画面の合わせ方
  └ Scene ── Plane（層。depth 0 が最遠、1 が最手前）
               └ Node（Group / Shape / Sprite / Rig / PhotoItem / 自作の Node）
                    Shape = PaperPath（紙の輪郭） + Material（塗り方）
```

- **形と塗りを分ける。** 形（`PaperPath`）は `cutPaper` などで一度作れば変わらない。
  どう見えるか（塗り、影、縁、粒、合成）は全部 `Material` が決める。絵柄の違いは素材の違い。
- **姿は時刻の関数。** Node の動きは「時刻 t（ms）を渡すと姿が決まる」関数として登録する。
  だから時計を飛ばしても（seek）巻き戻しても、同じ時刻なら同じ絵になる。
- **乱数は seed つき。** `Math.random` は使わない。同じ seed・同じ時刻 → 画素まで同じ絵
  （`review/WP-01/determinism.txt`）。
- **シーングラフは Canvas を呼ばない。** Canvas 2D を呼ぶのは `render/canvas2d.ts` と素材だけ。

## 2. 最小の例

```ts
import { Stage, Plane, Shape, cutPaper, circle, flat, hardShadow } from '@yoribi/stage';

const stage = new Stage({ canvas, seed: 7, paper: '#d9d5cc' });

const back = stage.scene.add(new Plane('back', { depth: 0 }));
const front = stage.scene.add(new Plane('front', { depth: 0.8 }));

const sun = back.add(
  new Shape(cutPaper(circle(120), { seed: 1 }), flat({ fill: '#d8c9a0' }), 'sun'),
);
sun.set({ x: 800, y: 300 });

const leaf = front.add(
  new Shape(
    cutPaper('M 0 -120 C 70 -80 90 10 0 120 C -90 10 -70 -80 0 -120 Z', { seed: 2 }),
    hardShadow({ fill: '#7c8a6a', shadow: 'rgba(40,36,30,.5)' }),
    'leaf',
  ),
);
leaf.set({ x: 540, y: 1200 });
leaf.animate((node, t) => (node.rotation = 0.1 * Math.sin(t / 600)));

stage.run({ t: 0 }); // t から実時間で動かす。{ t: 1200, freeze: true } なら 1 枚だけ描いて止まる
```

React の画面から使うときは、`useEffect` の中で `new Stage({ canvas })` して、
片付けで `stage.destroy()` を呼ぶ（`apps/web/src/lab/rig.tsx` を見る）。

## 3. 座標と「はみ出し」

- 設計空間は **1080×1920（9:16）**。単位はすべてこの空間の単位。y は下向き。回転は時計回りが正。
- 1080×1920 は **必ず全部が見える範囲（安全域）**。大事なもの（顔、写真、文字の置き場）はこの中に置く。
- 縦長のスマホ（9:16 より細長い）では **幅に合わせる**。上下に余った部分には、安全域の外の絵が見える。
  例：390×844 の画面なら拡縮 390/1080、見える範囲は 1080×約 2337（上下に約 208 ずつ）。
- 9:16 より横に広い窓では高さに合わせ、ステージを中央に置き、左右は `paper` の色で埋める。
- **背景（空、地面、壁）は、安全域の上下に 240 以上はみ出して描いておく**（9:21 の画面まで帯が出ない）。
  左右には、はみ出しは見えない。
- いま見えている設計空間の矩形は `stage.visibleRect()`（`{ x, y, width, height }`）。
  はみ出しをどこまで描けばよいかは、これで分かる。
- 画面の点 → 設計空間は `stage.toDesign(cssX, cssY)`。
- DPR は上限 2（`maxPixelRatio` で変えられる）。canvas の大きさの変化には自動で追従する。

## 4. 紙の形

```ts
cutPaper(primitive, { seed, facets?, jitter? }): PaperPath
```

はさみで切ったような、少し不揃いな多角形を作る。同じ seed なら必ず同じ形。

- `primitive`：`circle(r)`、`ellipse(rx, ry)`、`roundRect(w, h, r)`（中心が原点）、
  `polygon([x0, y0, x1, y1, ...])`、`svg('M ... Z')` か SVG のパス文字列そのもの、`PaperPath`。
  中心をずらす引数もある（`circle(r, cx, cy)` など）。
- `facets`：1 周に何回はさみを入れるか。省略時は輪郭の長さから（約 36 単位に 1 回、最低 8）。
  少ないほど角ばった切り口。
- `jitter`：頂点のずれ（単位）。省略時は形の大きさの 2%。0 で正確な多角形。
- 多角形の頂点や SVG の鋭い折れ目は「角」として残す。曲線だけが不揃いな直線の連なりになる。
- `/lab/paper?view=cut` に seed・jitter・facets の違いが並んでいる（赤い細線が元の形）。

```ts
tornEdge(path, { seed, roughness, offset?, spacing? }): PaperPath
```

ちぎった紙の縁。元の輪郭のまわりに、大小 3 段のノイズで揺らいだ輪郭を返す。
`offset`（既定 = roughness）だけ外へ出す。`offset: 0` なら元の輪郭の内外に揺らぐ「ちぎった形そのもの」。

ほか：`outline(primitive)`（切らずにそのままの輪郭）、`parseSvgPath`、`pathBounds`、
`pathContains`、`translatePath`、`transformPath`、`paperPath(...contours)`。

`PaperPath` は `{ contours: number[][] }`（平らな点の配列の集まり、偶奇規則）。**作ったあと変更しない**
（描画側がこれをキーに `Path2D` をキャッシュする）。変えたいときは新しく作る。

## 5. 素材（Material）の作り方

素材は 1 つの関数を持つオブジェクト：

```ts
interface Material {
  draw(ctx: CanvasRenderingContext2D, path: PaperPath, state: DrawState): void;
  pad?: number; // 輪郭より外へ何単位描くか（影・縁）。境界とデバッグ表示に使う
}
```

`draw` が呼ばれるとき：

- `ctx` は **Node のローカル座標**に合わせてある（`path` をそのまま塗ればよい）。
- `globalAlpha`（Node と親の不透明度）と `globalCompositeOperation`（Node の `blend`）は設定済み。
- 前後で `save()` / `restore()` されるので、ctx の状態は自由に変えてよい。

`state`（`DrawState`）で使えるもの：

|                                    |                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| `state.path2d(path)`               | `Path2D`（キャッシュ済み）。塗りは `ctx.fill(state.path2d(path), 'evenodd')`          |
| `state.seed`                       | この Node に固有の seed（Scene の seed と Node の名前から決まる。毎フレーム同じ）     |
| `state.rand(salt?)`                | その seed から作る乱数（`rand()`、`rand.range(a, b)`、`rand.signed()`）               |
| `state.time` / `state.frame`       | Node の時刻（コマ打ちなら切り下げ後）と、コマ番号（「1 コマごとに揺らす」の seed に） |
| `state.pixelScale`                 | ローカル 1 単位が何画素か。線の太さや粒の大きさを画素でそろえるとき `1 / pixelScale`  |
| `state.worldVectorToLocal(dx, dy)` | 世界での向きをローカルへ。部品が回っても「光は左上から」を保つ影に使う                |
| `state.memo(key, make)`            | 鍵ごとに一度だけ作って取っておく（テクスチャ、模様）                                  |
| `state.createCanvas(w, h)`         | オフスクリーンのキャンバスを作る                                                      |
| `state.scratch(key)`               | 画面と同じ大きさの作業用キャンバス（デバイス画素、使い回し。使う前に clear）          |
| `state.deviceMatrix`               | いまの ctx の変換（デバイス画素 ← ローカル）。scratch に同じ姿勢で描くときに          |

輪郭から派生した形（ちぎり縁など）を一度だけ作るには `derived(path, key, make)`。

### 標準の素材

|                                                    |                                                      |
| -------------------------------------------------- | ---------------------------------------------------- |
| `flat({ fill, grain? })`                           | 塗りだけ                                             |
| `hardShadow({ fill, shadow, dx?, dy?, grain? })`   | 塗り＋ずらした硬い影（ぼかさない）。ずれは世界の向き |
| `torn({ fill, edge, roughness?, width?, grain? })` | 塗り＋ちぎり縁（外側に白い芯がのぞく）               |

`grain: { amount, size?, seed? }` で紙の目（細かいざらつきと、ゆるいむら）を乗算で重ねる。
`amount` は 0.3〜0.6 が目安。

### 組み合わせの道具

|                                       |                                                       |
| ------------------------------------- | ----------------------------------------------------- |
| `layered(a, b, ...)`                  | 順に重ねて描く（先が奥）                              |
| `offset(m, dx, dy, { world? })`       | ずらして描く（版ずれ）                                |
| `blended(m, mode, alpha?)`            | 合成モードを変える（`'multiply'` で色を掛け合わせる） |
| `withGrain(m, grain)`                 | どの素材にも紙の目を足す                              |
| `material(drawFn, pad?)`              | 関数から素材を作る                                    |
| `applyGrain(ctx, path, state, grain)` | 自作の素材の中で紙の目をかける                        |

### 自作の素材の例（`/lab/paper?view=custom` に実物がある）

```ts
// 刷りの版ずれ：2 色を乗算で重ね、片方を世界の向きにずらす
const misprint = (a: string, b: string) =>
  layered(
    blended(flat({ fill: a }), 'multiply'),
    blended(offset(flat({ fill: b }), 7, -5, { world: true }), 'multiply', 0.85),
  );

// 網点：オフスクリーンに模様を一度だけ作り、輪郭で切り抜いて乗算する
const halftone = (fill: string, dot: string) =>
  material((ctx, path, s) => {
    const p = s.path2d(path);
    ctx.fillStyle = fill;
    ctx.fill(p, 'evenodd');
    const tex = s.memo(`halftone:${dot}`, () => {
      const c = s.createCanvas(12, 12);
      const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
      g.fillStyle = dot;
      g.beginPath();
      g.arc(6, 6, 3.2, 0, Math.PI * 2);
      g.fill();
      return c;
    });
    const pat = ctx.createPattern(tex, 'repeat');
    if (!pat) return;
    const k = 1.2 / s.pixelScale; // 網点の大きさを画面の画素でそろえる
    pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    ctx.clip(p, 'evenodd');
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = pat;
    ctx.fillRect(-400, -400, 800, 800);
  });

// コマ打ちのとき、1 コマごとに縁を少し揺らす（置き直しの揺らぎ）
const boiling = (fill: string) =>
  material((ctx, path, s) => {
    const r = s.rand(s.frame); // コマが変わるまで同じ値
    ctx.translate(r.signed() * 1.5, r.signed() * 1.5);
    ctx.fillStyle = fill;
    ctx.fill(s.path2d(path), 'evenodd');
  });
```

### Node の側の描き方の指定

- `node.blend = 'multiply'` … 部分木全体の合成モード（重なった所で色が掛け合わさる版画など）。
- `node.isolate = true` … 部分木をいったんオフスクリーンに描いてから `opacity` と `blend` で重ねる。
  重なった部品が透けずに、ひとまとまりで半透明になる（`view=custom` の下段）。
- `node.drawSelf(ctx, state)` … Shape / Sprite で足りないときは、Node を継承してこれを書く
  （`PhotoItem` がこの形）。ctx はその Node のローカル座標。

## 6. リグとポーズ

### リグを定義する

```ts
const def: RigDef = {
  bones: [
    { name: 'hip', x: 0, y: -118 },                       // 親なし = リグの座標。原点は足もとの地面に
    { name: 'torso', parent: 'hip', length: -116 },       // length はデバッグ表示用（負なら上向き）
    { name: 'neck', parent: 'torso', x: 4, y: -122 },     // 関節の位置は「親の骨の座標」
    { name: 'armF', parent: 'torso', x: 10, y: -106, length: 96 },
    // ...
  ],
  parts: [
    // path は「骨の座標」で描く。関節 = 骨の原点。
    { name: 'torso', bone: 'torso', path: cutPaper(roundRect(78, 140, 26, 0, -58), { seed: 1 }), material: m, z: 0 },
    { name: 'armF', bone: 'armF', path: cutPaper(roundRect(26, 112, 13, 0, 43), { seed: 2 }), material: m, z: 4 },
    { name: 'handOpen', bone: 'armF', path: ..., material: m, z: 5 },
    { name: 'handFist', bone: 'armF', path: ..., material: m, z: 5, visible: false }, // 差し替え用は隠しておく
  ],
  sockets: [{ name: 'handF', bone: 'armF', x: 0, y: 92, z: 5 }], // 持たせる場所
};
const rig = new Rig(def, 'kai');
```

**部品が離れて見えないコツ**（見本の人型がそうしている）：

- 腕や脚の付け根は、**関節を中心にした丸い端**にする（`roundRect(w, h, w/2, 0, h/2 - w/2)` のように、
  丸い端の中心が骨の原点に来るよう置く）。回しても隙間ができない。
- 付け根は、手前の部品（胴）の下に少し潜らせる。脚の上端は胴の裾に隠れる位置に。
- 首は胴の上端の中に関節を置き、頭は胴に少し重ねる。

### 動かす

```ts
rig.facing = -1; // 左右反転（左向き）
rig.play(samplePoses.walk, { at: 0 }); // 土台の動き（Pose か PoseSource）
rig.play(sit, { at: 3000, blend: 400 }); // 3 秒で、0.4 秒かけて座る
rig.setLayer('raise', raiseHand, { at: 5000, blend: 300 }); // 上に重ねる（書いた骨だけ上書き）
rig.setLayer('raise', null, { at: 7000 }); // 層を外す（blend の時間で戻る）
rig
  .addIdle(breathe())
  .addIdle(blink())
  .addIdle(sway({ bone: 'neck' })); // 待機動作（加算）
rig.socket('handF').add(photo); // 手に持たせる
rig.part('torso').material = otherMaterial; // 部品の素材を替える
```

`at` は必ず渡す（省略するとリグの最後の時刻になり、seek したときの再現性が崩れる）。

### ポーズ

```ts
const sit: Pose = {
  root: { y: 78 }, // 根（リグ全体）の位置と傾き（度）
  bones: {
    legF: -86, // 数だけなら角度（度、休みの姿勢からの差）
    torso: { angle: -6, sy: 1.02 }, // 縦横別の拡縮（sx, sy）、関節のずれ（x, y）も
  },
  order: { armF: -4, handF: -4 }, // 重ね順の入れ替え（部品・ソケットの名前 → z）
  show: { handOpen: false, handFist: true }, // 表示の切り替え（手の形、まばたき）
};
```

- 書いていない骨は休みの姿勢（角度 0、拡縮 1）。だから「片腕だけのポーズ」を重ねられる。
- 角度は**度**、正は画面で時計回り。右向きで定義し、左向きは `facing = -1` に任せる。
- 骨の拡縮は子の骨にも効く（胴を伸ばせば頭の位置も上がる）。
- 補間：`lerpPose(a, b, t)`。重ね合わせ：`overlayPose(base, top, weight)`（上書き）、
  `addPose(base, delta, weight)`（加算）、`blendPoses([{ pose, weight, mode }])`。
  重ね順と表示は離散値なので、重みが半分を越えたほうを採る。
- 時間で変わるポーズ：`poseClip([{ t, pose, ease? }, ...], { loop })`（キーフレーム）、
  `poseFn(t => pose, duration)`（手続き）、`still(pose)`。
- 待機動作（`Idle`）は `(t, seed) => Pose` を返す関数。加算で重なる。標準は `breathe`、`sway`、
  `blink`（`swap: { eyeOpen: 'eyeClosed' }` を渡すと、つぶす代わりに部品を差し替える）。

見本：`createSampleFigure({ seed, colors?, material? })` と `samplePoses`
（stand / sit / raiseHand / handsBehind / walk）。部品 9 個、骨 9 本。

## 7. 時計・再生の質・再現性

- `stage.clock` は外から注入もできる（`new Stage({ clock })`）。`advance(dt)` で進み、`seek(t)` で飛ぶ。
- `stage.run({ t, freeze })`、`stage.renderAt(t)`（seek して 1 枚）、`stage.start()` / `stop()`。
- 毎フレームの前に何かしたいときは `stage.onFrame = (t) => { ... }`。
- アニメーションの道具（すべて時刻の関数）：
  - `tween({ from, to, duration, start?, delay?, ease?, repeat?, yoyo? }).valueAt(t)`
  - `keyframes([{ t, v, ease? }], { loop?, start? }).valueAt(t)`
  - `ease.linear / inQuad / outQuad / inOutQuad / inCubic / outCubic / inOutCubic / inOutSine / outBack(s) / steps(n)`
  - `node.animate((node, t) => { ... })` で Node に付ける。戻り値を呼ぶと外れる。
- **再生の質**：`frameRate` が `null` ならなめらか、数値ならコマ打ち（その fps の刻みに時刻を切り下げ、
  次の刻みまで姿勢を保持する）。全体は `stage.frameRate`、部分は `node.frameRate`（リグ単位にも）。
  `undefined` は親から受け継ぐ。12 で 2 コマ打ち、8 で 3 コマ打ちに相当。
- コマ打ちで「置き直したような揺れ」が欲しければ、`rig.boil = { angle: 0.6, offset: 0.8 }`
  （1 コマごとに骨の角度と根の位置をわずかに変える。なめらか再生では効かない）、
  または素材の中で `state.frame` を seed に使う。
- `node.timeOffset` で部分木の時刻をずらせる（6 人の呼吸や歩きをそろえないため）。
- **同じ seed・同じ時刻 → 同じ絵。** 守るためにやってはいけないことは §10。

## 8. 写真（PhotoItem）

```ts
const photo = new PhotoItem({ image, width: 360, height: 270, seed: 3, orientation: 0 });
photo.flyIn(
  { x: 200, y: 2400, rotation: 0.6, scale: 0.8 }, // 場面の外から
  { x: 300, y: 520, rotation: -0.05 }, // 枠へ
  1100,
  { start: 300, arc: 160, onProgress: (photo, p) => (photo.cut = Math.min(1, p / 0.3)) }, // 演出のフック
);
```

- 画像を紙切りの多角形（`photo.window`）で切り抜き、台紙（`photo.outer`、素材は `backing`）を敷く。
- `orientation`（0 / 90 / 180 / 270）で画像の向きを直す。傾きは `rotation`。
- **描き方は `photo.style` で丸ごと差し替えられる**（`{ draw(ctx, photo, state) }`）。部品として
  `drawPhotoImage(ctx, photo)`（窓いっぱいに向きを直して描く）と `defaultPhotoStyle` がある。
- 「切り抜かれる」演出は絵柄の側で足す：`photo.cut`（0..1）は描き方が読むための値で、エンジンは使わない。
  `flyIn` の `onProgress(photo, p, t)` で `photo.cut` を進め、自分の `style` で `cut` に応じた描き方をする。
- `photo.flight` は flyIn の進み具合（0..1）。

## 9. pick とデバッグ表示

- `stage.pick(cssX, cssY)` … いちばん手前の操作対象（`interactive = true`）の Node。
  当たった部品から親へさかのぼるので、リグは部品のどこを触ってもリグが返る（`createSampleFigure` は
  リグを `interactive` にしている）。`pick(scene, x, y)` は設計空間の座標で同じことをする。
- デバッグ表示：`new Stage({ debug: { joints, pivots, bounds, planes } })`。見本画面では URL の
  `debug=1`（全部）か `debug=joints,bounds` のように選ぶ。
  関節（白丸、骨は赤線、親子は青線）、回転の中心（＋）、境界（層ごとの色の点線）、層の番号。
- 見本画面の URL の約束：`?t=<ms>&seed=<n>&freeze=1`（その瞬間で止めて描く）、`fps=12|8|smooth`。
  自分の見本画面でも `parseStageQuery(location.search)` と `stage.run(query)` で同じ約束にできる。
  撮影の準備ができたら `document.documentElement.dataset.ready = '1'` にすると、
  `npm run capture -- --ready` がそれを待つ（画像の読み込みを待つ画面で使う）。

## 10. やってはいけないこと

- `Math.random()` や `Date.now()` / `performance.now()` を絵の決定に使う → 再現性が壊れる。
  乱数は `state.rand()`、`rng(seed)`、時刻は `t` を使う。
- 動きを「前のフレームからの差分」で積み上げる（`node.x += v * dt`）→ seek で壊れる。
  必ず `t` から姿を計算する。
- `rig.play` や `setLayer` を `at` なしで呼ぶ → 呼んだ瞬間の時刻に依存する。
- 一度作った `PaperPath` の配列を書き換える → 描画側のキャッシュとずれる。新しく作る。
- 毎フレーム `cutPaper` / `tornEdge` を呼ぶ → 重い。形は作るときに一度だけ。派生形は `derived` で。
- 素材の中で `ctx.setTransform` を使う → Node の姿勢が消える。`translate` / `rotate` / `scale` を使う
  （画面全体に描くなら `state.scratch` に描いてから戻す）。
- 文字や操作の部品を canvas に描き込む → 製品の文字と操作は DOM で上に重ねる（見本画面の文字は例外）。
- `packages/stage` を自分の絵柄のために書き換える → 足りないものは報告する。

## 11. 性能の目安

`review/WP-01/perf.txt`。6 体が待機動作、780×1688 px、headless Chromium：
1 フレーム（ラスタ化込み）で flat 約 0.9ms、torn 約 3ms。CPU 4 倍低速で flat 約 5ms、torn 約 15ms。
ちぎり縁は頂点が多いので一番重い。まだ最適化（動かない層をオフスクリーンに焼くなど）はしていない。
重くなったら、測ってから層単位で焼く仕組みを足す。

## 12. ファイルの地図

|                                |                                                   |
| ------------------------------ | ------------------------------------------------- |
| `src/stage.ts`                 | Stage（canvas、時計、画面の合わせ方、pick）       |
| `src/viewport.ts`              | 設計空間と画面の対応、はみ出し                    |
| `src/node.ts`                  | Node / Group / Shape / Sprite / Plane / Scene     |
| `src/path.ts`                  | PaperPath、SVG パスの読み込み                     |
| `src/cut.ts`                   | cutPaper / tornEdge / プリミティブ                |
| `src/material.ts`              | Material、DrawState、標準素材、組み合わせ、紙の目 |
| `src/pose.ts`                  | Pose、補間、重ね合わせ、クリップ                  |
| `src/rig.ts`                   | Rig、待機動作                                     |
| `src/photo.ts`                 | PhotoItem、flyIn                                  |
| `src/anim.ts` / `src/clock.ts` | イージング、tween、keyframes、コマ打ち、時計      |
| `src/pick.ts`                  | pick                                              |
| `src/query.ts`                 | 見本画面の URL の約束                             |
| `src/render/canvas2d.ts`       | Canvas 2D の描画器とデバッグ表示                  |
| `src/sample-figure.ts`         | 見本の人型（無個性）                              |
