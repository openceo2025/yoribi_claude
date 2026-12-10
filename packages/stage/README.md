# @yoribi/stage

紙を重ねたような絵を、関節で少しだけ動くキャラごと、Canvas 2D に描くエンジン。
React も DOM の部品も知らない（canvas を 1 枚もらうだけ）。

この README と見本画面（`/lab/rig`、`/lab/paper`、`/lab/pager`、`/lab/night`、`/lab/text`）だけを読めば、
エンジンを改造せずに絵柄（素材）とキャラ（リグ）と場面（めくりのページ、夜の島）を書けるように作ってある。
絵柄を作る人（WP-03）は、**`packages/stage` を書き換えずに**、自分の作業場所のファイルで
`Material`、`RigDef`、ページ（`PageDef`）、覆いの描き方（`DarknessStyle`）を書く。

**WP-03 の人が最初に読むところ**：§1（考え方）→ §5（素材）→ §13（めくり）→ §14（夜）→ §15（文字）→ §17（焼く）→ §9（見本画面の約束）。

見本は意図して無個性（灰色の単純な形）にしてある。見本の色や形、ポーズの角度は写さなくてよい。

---

## 1. 考え方

```
Stage ── canvas・時計・画面の合わせ方
  └ Scene ── Plane（層。depth 0 が最遠、1 が最手前）       ← Pager（昼）が層を出し入れしてずらす
       │       └ Node（Group / Shape / Sprite / Rig / PhotoItem / TextBlock / 自作の Node）
       │            Shape = PaperPath（紙の輪郭） + Material（塗り方）
       └ lights ── LightField（夜の光。素材は state.light() で読む） ← Camera（夜）が層を動かす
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
| `state.light()`                    | この Node から見た光（夜。`scene.lights` がなければ null）。§14                       |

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
- `node.cache = true` … 動かない部分木を一度だけ画像に焼き、次からはその画像を置く（§17）。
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

## 9. pick・デバッグ表示・見本画面の約束

- `stage.pick(cssX, cssY)` … いちばん手前の操作対象（`interactive = true`）の Node。
  当たった部品から親へさかのぼるので、リグは部品のどこを触ってもリグが返る（`createSampleFigure` は
  リグを `interactive` にしている）。`pick(scene, x, y)` は設計空間の座標で同じことをする。
- デバッグ表示：`new Stage({ debug: { joints, pivots, bounds, planes } })`。見本画面では URL の
  `debug=1`（全部）か `debug=joints,bounds` のように選ぶ。
  関節（白丸、骨は赤線、親子は青線）、回転の中心（＋）、境界（層ごとの色の点線）、層の番号。

### 見本画面の共通の初期化（`apps/web/src/labkit.ts`）

見本画面（`apps/web/src/lab/*.tsx`）は、次の形で書く。**URL の指定は必ず `labQuery()` で読む**
（`location.search` を直接読まない。`globalThis.__labQuery` が置かれていればそれを優先するので、
URL のクエリを使えない場所＝1 枚の HTML の中で見本を切り替える確認用ページにも、そのまま載る）。

```tsx
import { labQuery, labStageOptions, runLab } from '../labkit.ts';

export default function MyLab() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery(); // ← 指定はこれで読む
    const stage = new Stage({ canvas, ...labStageOptions(q), paper: '#d9d5cc' });
    build(stage, q);
    // 画像・フォントを待ってから描き、準備の合図を出す。片付けの関数を返す
    return runLab(stage, q, { before: Promise.all([fonts, images]) });
  }, []);
  return <canvas ref={ref} className="full-canvas" />;
}
```

URL の約束（どの見本画面でも同じ）：

|                                |                                                                            |
| ------------------------------ | -------------------------------------------------------------------------- |
| `t=<ms>`                       | その時刻から始める                                                         |
| `freeze=1`                     | その瞬間で止めて 1 枚だけ描く                                              |
| `seed=<n>`                     | 乱数の seed                                                                |
| `fps=12\|8\|smooth`            | 全体のコマ打ち                                                             |
| `debug=1` / `debug=joints,...` | デバッグ表示                                                               |
| `bench=<n>`                    | n フレームを描いて 1 フレームの時間を測る（§11）                           |
| `export=1`                     | 画面の大きさに関係なく 1080×1920 の画素で描く（ブラウザの中の録画用。§16） |
| `cache=0`                      | `node.cache` を使わずに毎フレーム描く（焼いた絵と比べるとき。§17）         |
| `cull=0`                       | 見えていない Node も描く（比べるとき）                                     |
| `trace=1`                      | `bench` にフレームごとの記録を足す                                         |

撮影の道具との約束（`runLab` が用意する）：

- `document.documentElement.dataset.ready = '1'` … 準備ができた。`npm run capture -- --ready` がこれを待つ。
- `window.__labRender(t)` … 時刻 t の絵を 1 枚描く（同期）。連番の書き出し（§16）が使う。
  **見本画面の絵は、時刻 t だけで決まるようにしておく**（入力の台本も t から流し直す。`/lab/pager?demo=flick` を見る）。
- `window.__captureReport` … ここに置いた値を `npm run capture` が JSON で出力する（計測値の受け渡し）。
- `window.__labRecord(秒)` … ブラウザの中で録画して、バイト数と形式を返す（`npm run capture -- --record 3`）。

## 10. やってはいけないこと

- `Math.random()` や `Date.now()` / `performance.now()` を絵の決定に使う → 再現性が壊れる。
  乱数は `state.rand()`、`rng(seed)`、時刻は `t` を使う。
- 動きを「前のフレームからの差分」で積み上げる（`node.x += v * dt`）→ seek で壊れる。
  必ず `t` から姿を計算する。カメラの追従のように積み上げが要るものは、`followPath` のように 0 から追い直す。
- `rig.play` や `setLayer` を `at` なしで呼ぶ → 呼んだ瞬間の時刻に依存する。
  `play` は「最後に呼んだものが効く」（予約ではない）。時刻で姿を切り替えるときは、毎フレーム
  時刻から「直前の姿 → いまの姿」の順に `play` する（`/lab/night` の歩く 1 体）。
- 一度作った `PaperPath` の配列を書き換える → 描画側のキャッシュとずれる。新しく作る。
- 毎フレーム `cutPaper` / `tornEdge` を呼ぶ → 重い。形は作るときに一度だけ。派生形は `derived` で。
- 素材の中で `ctx.setTransform` を使う → Node の姿勢が消える。`translate` / `rotate` / `scale` を使う
  （画面全体に描くなら `state.scratch` に描いてから戻す）。
- **場面の中の文字（語りの帯、要求の札、ひとことの紙切れ、名前）は Canvas に描く**（`TextBlock`、§15）。
  層と一緒に動き、書き出した動画にもそのまま写るため。DOM を使うのは、文字の入力欄と読み上げ用の写しだけ。
  操作の部品（ボタン、バー、カード）は描かない。操作が要るなら、絵の中の紙として作る（`/lab/pager` の鍵の札）。
- 代わりのフォントで描く → `TextBlock` は読み込みが済むまで描かない。フォントは `@fontsource` で同梱する（CDN から読まない）。
- 動くもの（リグ、波、火、光や時刻を読む素材）を `cache` の部分木に入れる → 効き目がないか、絵が止まる（§17）。
  素材が `node.data` を読んで絵を変えたのに `invalidate()` を呼ばない → 焼いた古い絵のまま。
- `packages/stage` を自分の絵柄のために書き換える → 足りないものは報告する。

## 11. 性能の目安と計測

```ts
import { benchmark } from '@yoribi/stage';
const report = benchmark(stage, { frames: 120, start: 0 }); // t=start から 1/60 秒ずつ描いて測る
// { frames, canvas, submitMs: { mean, p50, p95, max }, frameMs: { ... } }
```

- `submit` は `stage.render()` の中（命令を積むまで）、`frame` はそれに 1 画素の読み戻しを足した時間
  （ラスタ化の完了まで待つので、実際の 1 フレームに近い）。
- 見本画面では URL の `?bench=150` だけでよい（labkit が測って `window.__captureReport` に置く）：
  `npm run capture -- --route lab/pager --name b --out /tmp/x --ready --query "demo=flick&t=500&bench=150" --cpu-throttle 4`
- 目安（390×844・DPR 2、headless Chromium、CPU でラスタ化）：`review/WP-01/perf.txt`、`review/WP-02/perf.txt`、
  `review/WP-02b/perf.txt`。CPU 4 倍低速で、めくりは cache なし 平均 24ms（p95 33）→ あり 17ms（p95 29）。
  紙の目を濃くすると、cache なし 99ms → あり 24ms。夜は段の輪で 13ms（p95 20）、なめらかで 28ms（p95 37）。
  重いのはラスタ化（画面いっぱいの紙を何枚も塗ること）。動かない紙は焼く（§17）。ちぎり縁（torn）は頂点が多く一番重い素材。
- 1 フレームに描いた数・飛ばした数・焼いた画像を置いた数は、`bench` の結果の `draws` と `stage.renderer.stats`。

## 12. ファイルの地図

|                                | 中身                                                                    |
| ------------------------------ | ----------------------------------------------------------------------- |
| `src/stage.ts`                 | Stage（canvas、時計、画面の合わせ方、pick、書き出し用の固定の大きさ）   |
| `src/viewport.ts`              | 設計空間と画面の対応、はみ出し                                          |
| `src/node.ts`                  | Node / Group / Shape / Sprite / Plane / Scene / YSortGroup              |
| `src/path.ts`                  | PaperPath、SVG パスの読み込み                                           |
| `src/cut.ts`                   | cutPaper / tornEdge / プリミティブ                                      |
| `src/material.ts`              | Material、DrawState、標準素材、組み合わせ、紙の目                       |
| `src/pose.ts`                  | Pose、補間、重ね合わせ、クリップ                                        |
| `src/rig.ts`                   | Rig、待機動作                                                           |
| `src/photo.ts`                 | PhotoItem、flyIn                                                        |
| `src/pager.ts`                 | Pager（めくり）と、その純関数（層のずれ、止まり先、ばね）               |
| `src/camera.ts`                | Camera（夜の追従、世界の端、画面 → 世界）、followPath                   |
| `src/light.ts`                 | Light、LightField、Darkness、smoothDarkness、paperRings                 |
| `src/text.ts`                  | TextBlock、折り返しと禁則（breakLines）、フォントの読み込み             |
| `src/color.ts`                 | 色の読み取りと補間（lerpColor、interpolate）                            |
| `src/bench.ts`                 | benchmark（1 フレームの時間を測る）                                     |
| `src/record.ts`                | recordCanvas（ブラウザの中の録画）                                      |
| `src/anim.ts` / `src/clock.ts` | イージング、tween、keyframes、コマ打ち、時計                            |
| `src/pick.ts`                  | pick                                                                    |
| `src/query.ts`                 | URL の約束の読み取り（見本画面は labkit の labQuery 経由で）            |
| `src/render/canvas2d.ts`       | Canvas 2D の描画器、焼く（cache）、見えない Node を飛ばす、デバッグ表示 |
| `src/sample-figure.ts`         | 見本の人型（無個性）                                                    |

## 13. めくり（Pager）

上へフリックすると、紙の層が前後でずれながら流れ、遠景は残る。見本は `/lab/pager`。

```ts
import { Pager, Plane, type PageDef } from '@yoribi/stage';

const pages: PageDef[] = beats.map((beat, i) => ({
  // このページの層（残らない層）。同じ index なら同じものを作ること（前後 1 枚より遠いと捨てて作り直す）
  build: (index) => [midPlane(index), charsPlane(index), bandPlane(index), frontPlane(index)],
  // 残る層へ渡す、このページでの値（数・色・その入れ子）。ページ間で自動で補間される
  persist: {
    sun: { x: 230 + i * 300, y: 700, color: '#efdcaa' },
    sky: { top: '#c2cdd1', bottom: '#ebe3cf' },
  },
}));

const pager = new Pager(stage, {
  pages,
  canAdvance: (i) => !locked[i], // false なら i から次へ進めない（引くと抵抗があって戻る）
  config: { stagger: 0.85 }, // 係数（下の表）。省略で既定
});

// 残る層：1 枚だけ作る。plane.persist の鍵で、上の persist の値を補間して受け取る
const sunPlane = new Plane('sun', { depth: 0.05, persist: 'sun' });
const disc = sunPlane.add(new Shape(cutPaper(circle(100), { seed: 3 }), sunMaterial));
pager.addPersistent(sunPlane, (plane, v) => {
  const s = v as { x: number; y: number; color: string };
  disc.set({ x: s.x, y: s.y });
  disc.data['color'] = s.color; // 素材の中で state.node.data['color'] を読んで塗る
});

stage.onFrame = (t) => pager.update(t); // 描く前に毎フレーム
const detach = pager.attach(canvas); // 指・マウス（Pointer Events）、ホイール、↑↓・Space・PageUp/PageDown
pager.onChange = (index) => {
  /* 止まる先が変わった */
};
pager.onTap = (x, y, t) => {
  /* 動かさずに短く触れた（設計空間の座標）。絵の中の紙の操作に */
};
```

**層の作り方の約束**

- ページの層は `Plane`。**`depth` がずれ方を決める**（0 が最遠、1 が最手前）。見本は
  中景 0.35・キャラ 0.6・語りの帯 0.8・最前景 0.95。残る層（空・太陽・遠い山・水平線）は 0〜0.15。
- ページの層に `persist` を付けない（付けるとエラー）。残る層は `addPersistent` で足す。
- 残る層の値は `persist` の鍵ごとに、数も色（`#rgb`、`#rrggbb`、`rgb()`、`rgba()`）も入れ子も補間される。
- 大きな地面を 1 枚の紙にすると、めくりの間に画面いっぱいの板が横切って遠景を隠す。
  **地面は中景と手前の 2 枚以上に分ける**と、層がばらけて見え、遠景ものぞく（見本がそうしている）。
- 背景の層は上下のはみ出し（§3）まで描く。ページの層は、見えている範囲の外へ出しきるよう
  Pager が中身の大きさを測って移動量を足す（**残らない層は必ず画面の外へ出る**）。
- 表示していないページの層は場面から外れる（待機動作も止まる）。前後 1 枚は先に作っておく。
- `progress` は外から与えられる：`pager.setProgress(1.5)` で途中を止めて描ける（同じ値なら同じ絵）。

**ずれの規則**（純関数。`test/pager.test.ts`）

- 移動量：`見えている高さ × lerp(farDistance, nearDistance, depth)`（既定 1.05〜1.4 倍）。
  それでも中身が画面に残るなら、出しきるまで足す。
- 時間差：層ごとの進み `u = f + λ·sin(πf)/π`。`λ` は基準の層（`referenceDepth`、既定 0.6）で 0、
  手前ほど正（先に動く）、奥ほど負（後から動く）。f=0 と f=1 では全部の層がそろう。
- 基準の層は `u = f` なので、**ドラッグ中は指と同じ量だけ動く**。
- 入ってくるページの層は同じ規則で下から来る。

**止まり方**

- 離したとき、速さが `flickVelocity`（ページ/秒）以上なら向きだけで、そうでなければ動かした量が
  `distanceThreshold`（ページ）以上なら、次／前へ。足りなければ戻る。**1 動作で 1 枚まで**。
- ばねは閉じた式（減衰比 0.78、固有角振動数 11 rad/s）。0.45〜0.6 秒でほぼ止まり、`settleMs`（既定 0.9 秒）で
  必ずちょうど境目に置く。行き過ぎは 1〜2%。
- ばねの途中でもう一度弾くと、止まる先から 1 枚進む（3 回弾けば 3 枚、1 回で 2 枚は進まない）。
- ホイールは連続した 1 動作で 1 枚（`wheelGapMs` 静かになるまで次を受け付けない）。キーの押しっぱなしは無視。
- 進めない向き（鍵、最初の前、最後の後）は `rubberLimit`（既定 0.12 ページ）までしか動かず、ばねで戻る。
  キーやホイールでも少し押されて戻る。
- 「動きを減らす」（`prefers-reduced-motion`、または `reducedMotion: true`）では、ずれをやめて短いフェード。

|                      | 既定 | 意味                                               |
| -------------------- | ---- | -------------------------------------------------- |
| `farDistance`        | 1.05 | 最奥の層の移動量（見えている高さの倍率。1.0 以上） |
| `nearDistance`       | 1.4  | 最手前の層の移動量                                 |
| `referenceDepth`     | 0.6  | 指に合わせる層の depth                             |
| `stagger`            | 0.85 | 時間差の強さ（0〜0.95）                            |
| `margin`             | 40   | 出しきるときの余白（単位）                         |
| `springOmega`        | 11   | ばねの固有角振動数                                 |
| `springDamping`      | 0.78 | 減衰比                                             |
| `settleMs`           | 900  | 必ず境目に置く時間                                 |
| `flickVelocity`      | 0.35 | 弾いたとみなす速さ（ページ/秒）                    |
| `distanceThreshold`  | 0.18 | 速さが足りないとき、進むのに要る移動（ページ）     |
| `maxReleaseVelocity` | 3    | 離す速さの上限（行き過ぎを抑える）                 |
| `rubberLimit`        | 0.12 | 進めない向きの最大の動き（ページ）                 |

台本で動かす（動画の書き出し用）：毎フレーム `pager.setProgress(0)` してから、時刻 t までの入力
（`pointerDown(y, t)` / `pointerMove(y, t)` / `pointerUp(t)`、y は設計空間）を流し直し、`pager.update(t)`。
`/lab/pager?demo=flick` がこの形。証拠の表を作るときは `pager.transitionLayout(a, f)` で層ごとの置き方を読める。

## 14. 夜（Camera・YSortGroup・光）

見本は `/lab/night`（`?light=smooth|rings`、`?steps=2..4`、`?t=`）。

```ts
import {
  Camera,
  followPath,
  YSortGroup,
  Light,
  LightField,
  Darkness,
  paperRings,
} from '@yoribi/stage';

const ground = stage.scene.add(new Plane('ground', { depth: 0.2 }));
const worldPlane = stage.scene.add(new Plane('world', { depth: 0.5 }));
const top = stage.scene.add(new Plane('darkness', { depth: 1 }));
const world = worldPlane.add(new YSortGroup()); // 足もとの y で前後を並べる（y が大きいほど手前）
world.add(fire, ...figures, ...trees);
note.data['sortOffset'] = 400; // 並べる位置をずらす（頭の上の紙を手前に、など）

// 光：火に付ける。揺らぎは時刻の関数
const lights = new LightField([
  new Light({ anchor: fire, y: -60, radius: 1050, color: '#ffb060', flicker: { amount: 0.1 } }),
]);
stage.scene.lights = lights; // 素材が state.light() で読めるようになる
top.add(new Darkness(lights, paperRings({ steps: 3 }))); // 暗さの覆い（いちばん手前の層に）

// カメラ：世界は画面のおよそ 3 倍四方。端で止まる
const camera = new Camera({ world: { x: 0, y: 0, width: 3240, height: 5760 } });
camera.add(ground, worldPlane, top);
stage.onFrame = (t) => {
  const view = stage.visibleRect();
  camera.follow(walker.x, walker.y - 120, dtMs, view); // 実際の操作：臨界減衰で追う（行き過ぎない）
  // followPath(camera, (t) => walkerAt(t), t, view); // 台本：0 から追い直す（seek しても同じ絵）
  camera.apply(view); // 層の位置と拡縮を決める
};
const [wx, wy] = camera.toWorld(...stage.toDesign(cssX, cssY)); // 画面 → 世界（歩く先の指定に）
```

- `camera.zoom`、`camera.stiffness`（追従の速さ、既定 3.2 rad/s）、`camera.deadZone`（遊び）。
  `camera.addParallax(plane, 0.5)` で遠景を半分だけ動かせる。
- 世界の端：見えている範囲が世界の外に出ないよう中心を止める（`clampCenter`）。世界がその向きで画面より
  小さければ中央に置く。

**暗さの覆い**（`DarknessStyle` を差し替える）

- `smoothDarkness({ color, glow, core, resolution, direct })` … なめらかな減衰。光の中に暖かい色を敷く。
- `paperRings({ steps: 2..4, color, levels?, radii?, jitter, facets, boil, seed, direct })` … 段のある切り紙の輪。
  輪は `cutPaper` の不揃いな多角形で、`boil`（fps）の刻みで置き直される。段の色は `levels` で指定できる。
- 速さのために（どちらも同じ絵になる。`review/WP-02b/same-picture.txt`）：
  - 光が 1 つのときは、作業用キャンバスを使わずに場面の上へ直接重ねる（`direct`、既定 true）。
    段の輪は「輪と輪の間の帯」を 1 枚ずつ塗るので、画面全体を何度も塗り直さない。
  - 光が 2 つ以上のなめらかな覆いは、作業用キャンバスを縦横半分（`resolution: 0.5`）で作って拡大する。
- 自作：`{ draw(g, spots, o), resolution?, drawDirect? }`。`g` は作業用キャンバス（デバイス画素、変換なし、透明。
  `resolution` を 1 より小さくすると、その割合の大きさで渡され、拡大して重ねられる）。
  `spots` は光（`x, y, radius` はデバイス画素、`intensity`、`color`）。描いたものがそのまま場面の上に重なる
  （暗い所は暗い色、光の所は透明か暖かい色）。`drawDirect(ctx, spots, o)` を書くと先にそれを呼ぶ
  （場面の上へ直接描けたら true を返す。作業用キャンバスを使わずに済む）。

**Node ごとの光の情報**（素材の中で）

```ts
const lit = (fill: string, light: string) =>
  material((ctx, path, s) => {
    ctx.fillStyle = fill;
    ctx.fill(s.path2d(path), 'evenodd');
    const l = s.light(); // { dirX, dirY, distance, intensity, light } または null
    if (!l || l.intensity <= 0) return;
    const [dx, dy] = s.worldVectorToLocal(l.dirX, l.dirY); // 光へ向かう向き（ローカル）
    // 例：光の側の半分だけ明るい紙を重ねる／反対側（-dx, -dy）へずらした影を先に塗る
  });
```

- `dirX, dirY` … Node の原点から、いちばん効いている光へ向かう単位ベクトル（設計空間の向き）。
- `distance` … 光までの距離 ÷ 光の半径（0 で中心、1 で光の届く端）。
- `intensity` … 効いている明るさ 0..1（全部の光の和。`lights.falloff` で減衰の形を変えられる）。
- `/lab/night` の `litPaper`（火の側だけ明るい紙を重ねる）と `castShadow`（火と反対側に切り紙の影）が実例。

## 15. 文字（TextBlock）

```ts
import '@fontsource/zen-maru-gothic/500.css'; // アプリ（apps/web）で同梱のフォントの CSS を読む
import { TextBlock, loadFontFor, textReady } from '@yoribi/stage';

const style = {
  family: 'Zen Maru Gothic',
  weight: 500,
  size: 44,
  lineHeight: 1.65,
  color: '#3d3a35',
};
const text = new TextBlock('波の音で目が覚めた。', style, { width: 820 }); // width で折り返す
band.add(text);
await text.whenReady(); // 描く文字のぶんのフォントの読み込みを待つ（済むまで描かない）
const { boxWidth, height, lines } = text.measure(); // 帯の紙を文字に合わせる
```

- 文字は横書き。`width` を指定すると折り返す。折り方は次の優先順位（段落ごと）：
  1. 文字列の中の改行文字（`\n`）では必ず改行する。語りの行を決めたいときは、文に `\n` を入れる。
  2. 句読点（`。、！？`）の直後だけで折って全行が幅に収まるなら、そう折る（絵本のような、意味の切れ目での改行）。
     1 行に入るだけ句を詰める。
  3. 収まらなければ、語の区切り（`Intl.Segmenter` の `word`）で折る。日本語の語の区切りは細かい（「誰／も」）ので、
     ひらがなだけの語（助詞・送り仮名）と、漢字や片仮名の続きは前の語につなぎ、文節に近い単位にする
     （「まだ／誰も／知らない。」）。英語は単語で折る。
  4. それでも幅を越える長い語だけ、文字単位で折る。
     どの段でも禁則（行頭に `、。」）！？ー` や小さい仮名を置かない、行末に `「（` を置かない）を守る。
     `maxLines` を越えたら末尾を `…` にする。
- `style`：`family`、`size`（設計空間の単位）、`weight`、`lineHeight`（倍率）、`letterSpacing`（単位）、
  `align`（`left` / `center` / `right`）、`color`。原点は `anchorX` / `anchorY`（既定は左上）。
- 位置・回転・不透明度は他の Node と同じ。拡大されても画面の画素で描くのでにじまない。
- **フォントの読み込み**：日本語のフォントは文字の範囲ごとに細かいファイルに分かれている。TextBlock は
  作ったときに、その文字列に要るファイルを `document.fonts.load` で読み、済むまで描かない（済んだら描く）。
  すでに読み込み済みならその場で描ける。**書き出しで 1 コマ目から文字を出したいときは、ページを作る前に**
  `loadFontFor(style, 文字列)` で全部の文字を読んでおく（`/lab/pager` がそうしている）。
- フォントが見つからない（同梱していない）ときは描かない（`failed = true`、コンソールに警告）。代わりのフォントでは描かない。
- 帯の紙（背景）は Shape と素材で作る。TextBlock は文字だけ。
- 折り返しの純関数：`breakLines(text, width, measure, letterSpacing)`（上の優先順位）、`breakLinesByChar`（文字単位＋禁則だけ）、
  `phraseUnits`（句）、`wordUnits`（文節に近い語）、`clusters`、`NO_START`、`NO_END`。

## 16. 書き出し（画像・縦動画）

同じ描画から、画像と 9:16 の縦動画を書き出す。

**決定的な経路（道具の側、推奨）**：見本画面の `window.__labRender(t)` を 1/30 秒ずつ呼び、1 コマずつ撮って
ffmpeg で mp4 にする。実時間に依存しないので、コマは落ちない。

```
npm run capture -- --route lab/pager --name out --out review/WP-xx --ready \
  --viewport export --query "demo=flick" --frames 30 --seconds 6 [--start 0]
```

- `--viewport export` は 1080×1920・DPR 1（安全域ちょうど）。`mobile` のままなら 780×1688 の画素で撮る。
- `freeze=1` は自動で足される。出力は `<name>.mp4`（H.264、yuv420p、30fps）と `<name>-contact.png`（1 秒おき）。
- 見本画面の側の約束：`runLab` を使い、**絵を時刻 t だけで決める**（入力の台本も t から流し直す）。

**ブラウザの中で**：

```ts
const stage = new Stage({ canvas, fixedSize: { width: 1080, height: 1920 } }); // 見本画面なら ?export=1
const blob = await recordCanvas(stage, { seconds: 6, fps: 30 }); // canvas.captureStream + MediaRecorder（webm）
```

実時間で録るので、端末が遅いとコマが落ちる。1 枚だけなら `stage.renderAt(t)` のあと `canvas.toBlob()`。

## 17. 焼く（node.cache）と、見えない Node を飛ばす

紙の質感（ちぎり縁、紙の目、乗算の重ね）を濃くすると、1 フレームに塗る量が増えて重くなる。
重いのは計算ではなくラスタ化（画面いっぱいの紙を、毎フレーム塗り直すこと）。**動かない紙は一度だけ描いて、
あとは画像として置けばよい。** それが `node.cache`。

```ts
const mid = new Plane('p0:mid', { depth: 0.35 });
mid.cache = true; // この層（部分木）を一度だけ画像に焼く。次のフレームからは画像を置くだけ
mid.add(ground, ...bushes);
```

**何に付けるか**：動かない大きな紙。空、遠い山、水平線と海、地面、木や岩、語りの帯（紙と文字）、
最前景の草。Plane にも Group にも付けられる。夜の木や岩は 1 本ずつ（`YSortGroup` の中の Group に）付ける。

**付けてはいけないもの**：待機動作のあるキャラ（リグ）、波、火、揺れる草、光（`state.light()`）や時刻を読む素材。
付けても壊れはしないが、効き目がないか、絵が止まる（下の警告）。

**動くものと動かないものを分ける**：1 つの Plane に動くものが 1 つでも混ざると、その Plane は焼けない。
ページは「中景（地面・木）」「キャラ」「語りの帯」「最前景」のように、動かない層と動く層を別の Plane に分ける
（`/lab/pager` の作り）。1 つの Plane の中で分けたいときは、動かないものを Group にまとめて、その Group に付ける。
色がめくりの間に変わる残る層（空の色の補間）に紙の目を重ねるときは、**色の層と紙の目の層を分け**、
目の層だけを焼いて `blend = 'multiply'` で重ねる（`/lab/pager?paper=rich`）。色だけを毎フレーム塗り直せばよくなる。

**どう動くか**

- 画像は、いまの画面の画素の細かさで作る（拡大してもにじまない）。置く位置はデバイス画素に丸める。
  Node が平行移動するだけ（めくり、カメラの追従）なら、作り直さずに同じ画像をずらして置く。
  止まったときに画素の端数が焼いたときと違えば、一度だけ焼き直してぴったり合わせる。
- 作り直すのは：画面の大きさ・DPR・拡大率（カメラのズーム）が変わった／中の Node の姿（位置・回転・拡縮）、
  不透明度、表示、重ね順、形、素材、画像が変わった（自動で見る）／`node.invalidate()` が呼ばれた。
- **素材が `node.data` などを読んで絵を変えたときは、`invalidate()` を呼ぶ**（自動では分からない）。
  `TextBlock` は文字・字形・幅が変わったら自分で呼ぶ。
  ```ts
  pager.addPersistent(sun, (_p, v) => {
    disc.data['color'] = (v as { color: string }).color;
    disc.invalidate(); // 色が変わった → 焼き直してもらう
  });
  ```
- 中身が変わり続けている間（めくりの間の色の補間など）は焼かずにふつうに描き、2 フレーム変わらなければ焼く。
  1 フレームに焼くのは 1 枚まで（`renderer.cacheLimits.bakesPerFrame`）。残りはそのフレームはふつうに描く。
- 広い世界（夜の島）は全部を焼かない。見えている範囲を上下左右に半分ずつ広げた所までを焼き、カメラがそこを
  出たら焼き直す（`cacheLimits.margin`）。
- 置くときは `isolate` と同じく、部分木をひとまとまりとして `opacity` と `blend` で重ねる。
  中の `blend`（乗算など）は、部分木の中だけで重なる（焼いた画像の外の、下の層とは掛け合わさない）。
  下の層と掛け合わせたいものは、別の層にして、その層に `blend` を付ける。
- めくり（Pager）は、止まっている間に前後のページの焼く層を 1 フレームに 1 枚ずつ先に焼いておく
  （めくり始めに初めて焼く重さが出ないように）。
- 大きすぎる画像は作らない：1 辺 4096 画素まで、全部で 2400 万画素まで（`stage.renderer.cacheLimits`）。
  越えるときは焼かずに、いままでどおり描く。しばらく（90 フレーム）使われない画像は捨てる。

**警告**（開発中にコンソールへ、焼いた部分木ごと・種類ごとに一度だけ）

| 警告の中身                            | 意味と直し方                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 中で時刻／コマ番号／光が読まれた      | 素材が `state.time` `state.frame` `state.light()` を読んでいる。焼いた絵はその時の姿で止まる。   |
|                                       | その素材の Node を焼かない層へ移すか、光は揺らぎのない値を一度だけ決めて `data` に置く（夜の木） |
| 中にリグ／動き（animate）がある       | 姿が変わり続けるので焼き直しばかりになり、効き目がない。動くものを別の Plane / Group へ          |
| 中身が 120 フレーム続けて変わっている | 焼かずに描き続けている。cache を外すか、変わる部分を分ける                                       |
| 境界の分からない Node がある          | `localBounds()` が null で自分を描く Node（光の覆いなど）。焼けないので、ふつうに描いている      |
| 大きすぎるので焼かずに描いている      | 上限を越えた。層を分けるか、`cacheLimits` を見直す                                               |

**見えない Node を飛ばす**：Shape / Sprite / `localBounds()` のある Node は、外接矩形が見えている範囲
（焼いているときは焼く画像の範囲）の外なら描かない（夜の広い世界の、画面の外の木や岩）。
素材が `pad` より外へ描くと、端で欠けることがある（`pad` を正しく書く）。比べるときは `?cull=0`。

**確かめ方**

- `?cache=0` で焼かずに描く。同じ時刻の絵を `cache` あり／なしで撮って比べる（`review/WP-02b/same-picture.txt`）。
- `?bench=150` の結果の `draws` に、1 フレームあたりの描いた数・飛ばした数・画像を置いた数・焼いた回数（わけ別）が出る。
- `stage.renderer.stats` … 直前のフレームの数。`stage.renderer.clearCaches()` … 焼いた画像を全部捨てる。
