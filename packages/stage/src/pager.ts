// Pager：上へフリックしてめくる紙芝居。
//
//   const pager = new Pager(stage, {
//     pages: [{ build: (i) => [sky, mid, front], persist: { sun: { x: 300, y: 400, color: '#f2d39a' } } }, ...],
//     canAdvance: (i) => i !== 1 || unlocked,
//   });
//   pager.addPersistent(sunPlane, (plane, v) => sun.set({ x: v.x, y: v.y }));
//   pager.attach(canvas);          // 指・マウス・ホイール・キー
//   stage.onFrame = (t) => pager.update(t);
//
// - 状態は連続値 progress（1.25 は 2 枚目から 3 枚目へ 25% 進んだところ）。
// - めくりの間、各 Plane の縦の移動量は depth に応じて変わる（手前ほど大きく、早く動く）。
//   残らない層は、めくり終わりまでに必ず画面の外へ出る。入ってくる層は同じ規則で下から来る。
// - persist の鍵を持つ層（空、太陽、遠い山）は 1 枚だけ作って残し、ページごとの値を補間して渡す。
// - 離したあとの動き（ばね）は時刻の閉じた式。同じ入力の列と同じ時刻なら、同じ絵になる。
//
// 計算の本体（layerProgress、layerOffset、decideTarget、springAt、rubber）は純関数で、単体テストがある。

import { clamp, lerp } from './math.ts';
import { interpolate, type Interpolatable } from './color.ts';
import { apply, identity, multiply } from './math.ts';
import type { Node, Plane } from './node.ts';
import type { Stage } from './stage.ts';

// ---------------------------------------------------------------------------
// 設定

export interface PagerConfig {
  /** いちばん奥（depth 0）の層の移動量。見えている高さの何倍か。1.0 以上 */
  farDistance: number;
  /** いちばん手前（depth 1）の層の移動量 */
  nearDistance: number;
  /** 指に合わせる層の depth（この層は指と同じ量だけ動く。時間差なし） */
  referenceDepth: number;
  /** 時間差の強さ 0..0.95。手前の層ほど先に、奥の層ほど後から動く */
  stagger: number;
  /** 画面の外へ出しきるときの余白（設計空間の単位） */
  margin: number;
  /** ばねの固有角振動数（rad/s） */
  springOmega: number;
  /** ばねの減衰比（1 未満で少し行き過ぎる） */
  springDamping: number;
  /** この時間（ms）が経てば、必ずちょうど境目に置く */
  settleMs: number;
  /** これより速く離したら（ページ/秒）、向きだけで次／前を決める */
  flickVelocity: number;
  /** 速さが足りないとき、これ以上（ページ）動かしていれば次／前へ */
  distanceThreshold: number;
  /** 離したときの速さの上限（ページ/秒）。行き過ぎを小さく保つ */
  maxReleaseVelocity: number;
  /** 進めない向きへ引いたときの、見かけの最大の動き（ページ） */
  rubberLimit: number;
  /** ホイール：この量（CSS 画素）を越えたら 1 枚 */
  wheelThreshold: number;
  /** ホイール：この時間（ms）静かになるまで、次の 1 枚を受け付けない */
  wheelGapMs: number;
  /** 動きを減らす設定のときのばね（rad/s。減衰は 1） */
  reducedOmega: number;
}

export const DEFAULT_PAGER_CONFIG: PagerConfig = {
  farDistance: 1.05,
  nearDistance: 1.4,
  referenceDepth: 0.6,
  stagger: 0.85,
  margin: 40,
  springOmega: 11,
  springDamping: 0.78,
  settleMs: 900,
  flickVelocity: 0.35,
  distanceThreshold: 0.18,
  maxReleaseVelocity: 3,
  rubberLimit: 0.12,
  wheelThreshold: 24,
  wheelGapMs: 220,
  reducedOmega: 22,
};

// ---------------------------------------------------------------------------
// 純関数

/** 層の時間差 λ（-stagger..stagger）。基準の層で 0、手前ほど正（先に動く）。 */
export function layerLead(depth: number, cfg: PagerConfig = DEFAULT_PAGER_CONFIG): number {
  const r = cfg.referenceDepth;
  const d = clamp(depth, 0, 1);
  const n = d >= r ? (r >= 1 ? 0 : (d - r) / (1 - r)) : r <= 0 ? 0 : (d - r) / r;
  return clamp(cfg.stagger, 0, 0.95) * n;
}

/**
 * めくりの進み f（0..1）を、層ごとの進み u（0..1）に変える。
 * u = f + λ·sin(πf)/π。f=0 と f=1 で一致し、間で λ だけ先行／遅延する。|λ| < 1 なので単調。
 * 基準の層（λ=0）は u = f（指と同じ量だけ動く）。
 */
export function layerProgress(
  f: number,
  depth: number,
  cfg: PagerConfig = DEFAULT_PAGER_CONFIG,
): number {
  const x = clamp(f, 0, 1);
  const l = layerLead(depth, cfg);
  return clamp(x + (l * Math.sin(Math.PI * x)) / Math.PI, 0, 1);
}

/** 層がめくり 1 回で動く距離の基準（見えている高さ × depth に応じた倍率）。 */
export function layerDistance(
  depth: number,
  visibleHeight: number,
  cfg: PagerConfig = DEFAULT_PAGER_CONFIG,
): number {
  return visibleHeight * lerp(cfg.farDistance, cfg.nearDistance, clamp(depth, 0, 1));
}

/**
 * 層の縦のずれ。
 * - 出ていく層（role 'out'）：0 → -distance（上へ）
 * - 入ってくる層（role 'in'）：distance → 0（下から）
 */
export function layerOffset(
  role: 'out' | 'in',
  f: number,
  depth: number,
  distance: number,
  cfg: PagerConfig = DEFAULT_PAGER_CONFIG,
): number {
  const u = layerProgress(f, depth, cfg);
  return role === 'out' ? -u * distance : (1 - u) * distance;
}

/** 進めない向きへ引いた量 x（ページ）を、抵抗のある見かけの量にする（最大 limit に近づく）。 */
export function rubber(x: number, limit: number): number {
  if (limit <= 0) return 0;
  const a = Math.abs(x);
  return (Math.sign(x) * (a * limit)) / (a + limit);
}

/** ばね：境目からのずれ x0（ページ）と速さ v0（ページ/ms）から、dt（ms）後のずれ。 */
export function springAt(x0: number, v0: number, dt: number, omega: number, zeta: number): number {
  if (dt <= 0) return x0;
  const t = dt / 1000;
  const v = v0 * 1000; // ページ/秒
  if (zeta >= 1) {
    // 臨界減衰（zeta > 1 も臨界として扱う）
    return (x0 + (v + omega * x0) * t) * Math.exp(-omega * t);
  }
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const a = x0;
  const b = (v + zeta * omega * x0) / wd;
  return Math.exp(-zeta * omega * t) * (a * Math.cos(wd * t) + b * Math.sin(wd * t));
}

export interface ReleaseInput {
  /** この動作の起点のページ */
  from: number;
  /** 離したときの progress */
  progress: number;
  /** 離したときの速さ（ページ/秒。正は次へ） */
  velocity: number;
  /** ページの数 */
  count: number;
  /** from から次へ進めるか */
  canAdvance: (index: number) => boolean;
}

/** 離したとき、どのページで止めるか。1 動作で動くのは前後 1 枚まで。 */
export function decideTarget(r: ReleaseInput, cfg: PagerConfig = DEFAULT_PAGER_CONFIG): number {
  const disp = r.progress - r.from;
  let dir = 0;
  if (Math.abs(r.velocity) >= cfg.flickVelocity) dir = Math.sign(r.velocity);
  else if (Math.abs(disp) >= cfg.distanceThreshold) dir = Math.sign(disp);
  // 弾いた向きと動かした向きが逆（引いてから戻した）なら、速さを優先する
  const target = r.from + dir;
  if (target < 0 || target > r.count - 1) return r.from;
  if (dir > 0 && !r.canAdvance(r.from)) return r.from;
  return target;
}

// ---------------------------------------------------------------------------
// Pager

export interface PageDef {
  /** このページの層を作る（残る層は除く）。同じ index なら同じものを作ること（再現性） */
  build(index: number): Plane[];
  /** 残る層へ渡す、このページでの値（鍵 → 数・色・その入れ子） */
  persist?: Readonly<Record<string, Interpolatable>>;
}

export type PersistentApply = (plane: Plane, values: Interpolatable, progress: number) => void;

export interface PagerOptions {
  pages: readonly PageDef[];
  /** index から次へ進めるか。false なら引っぱっても抵抗があって戻る */
  canAdvance?: (index: number) => boolean;
  config?: Partial<PagerConfig>;
  /** 動きを減らす（ずれの代わりに短いフェード）。既定は prefers-reduced-motion */
  reducedMotion?: boolean;
  /** 始めのページ */
  start?: number;
}

/** 層 1 枚の、ある瞬間の置き方（transitionLayout が返す。証拠の表や試験に使う）。 */
export interface PlaneLayout {
  plane: Plane;
  page: number | null;
  role: 'out' | 'in' | 'persist' | 'still';
  depth: number;
  offsetY: number;
  opacity: number;
  /** 層の中身の、ずらす前の上端・下端（設計空間） */
  restTop: number;
  restBottom: number;
}

type Motion =
  | { kind: 'still' }
  | { kind: 'drag' }
  | {
      kind: 'settle';
      t0: number;
      p0: number;
      v0: number;
      target: number;
      omega: number;
      zeta: number;
    };

interface Sample {
  y: number;
  stamp: number;
}

export class Pager {
  readonly stage: Stage;
  readonly pages: readonly PageDef[];
  readonly config: PagerConfig;
  canAdvance: (index: number) => boolean;
  reducedMotion: boolean;
  /** 連続値の進み。外から setProgress で与えてもよい */
  progress: number;
  /** 止まる先（または止まっている）ページ */
  target: number;
  /** ページが変わった（止まる先が決まった）とき */
  onChange: ((index: number) => void) | null = null;
  /** 指を動かさずに短く触れたとき（設計空間の座標と、触れた Node は stage.pick で） */
  onTap: ((x: number, y: number, t: number) => void) | null = null;

  private motion: Motion = { kind: 'still' };
  private readonly built = new Map<number, Plane[]>();
  private readonly rest = new Map<Plane, { top: number; bottom: number }>();
  private readonly persistent: { plane: Plane; apply: PersistentApply }[] = [];
  private active: number[] = [];
  private placed = false;
  // 指の状態
  private from = 0;
  private downProgress = 0;
  private downY = 0;
  private samples: Sample[] = [];
  // ホイール
  private wheelAcc = 0;
  private wheelLast = -Infinity;
  private wheelSpent = false;
  private lastTime = 0;

  constructor(stage: Stage, o: PagerOptions) {
    this.stage = stage;
    this.pages = o.pages;
    this.config = { ...DEFAULT_PAGER_CONFIG, ...o.config };
    this.canAdvance = o.canAdvance ?? (() => true);
    this.reducedMotion =
      o.reducedMotion ??
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.progress = o.start ?? 0;
    this.target = Math.round(this.progress);
  }

  get count(): number {
    return this.pages.length;
  }

  /** 残る層を足す。plane.persist の鍵で、各ページの persist の値を補間して apply に渡す。 */
  addPersistent(plane: Plane, applyFn: PersistentApply): Plane {
    if (!plane.persist) throw new Error('addPersistent: plane.persist（鍵）が要る');
    this.persistent.push({ plane, apply: applyFn });
    this.placed = false;
    return plane;
  }

  /** 基準の層（指に合わせる層）が 1 枚めくる間に動く距離（設計空間の単位）。 */
  referenceDistance(): number {
    return layerDistance(this.config.referenceDepth, this.stage.visibleRect().height, this.config);
  }

  /** いまの動きを捨てて、progress へ飛ぶ（?progress= で途中を止めて描くとき）。 */
  setProgress(p: number): void {
    this.progress = clamp(p, 0, this.count - 1);
    this.target = Math.round(this.progress);
    this.motion = { kind: 'still' };
  }

  /** 止まっている、または止まりつつあるか（指が触れていない）。 */
  get dragging(): boolean {
    return this.motion.kind === 'drag';
  }

  get settling(): boolean {
    return this.motion.kind === 'settle';
  }

  // ---- 入力（設計空間の y、時計の時刻 t。stamp は速さの計算に使う実時間 ms） ----

  pointerDown(y: number, t: number, stamp = t): void {
    this.syncTo(t);
    this.from = this.motion.kind === 'settle' ? this.motion.target : Math.round(this.progress);
    this.downProgress = this.progress;
    this.downY = y;
    this.samples = [{ y, stamp }];
    this.motion = { kind: 'drag' };
  }

  pointerMove(y: number, _t: number, stamp = _t): void {
    if (this.motion.kind !== 'drag') return;
    this.samples.push({ y, stamp });
    if (this.samples.length > 12) this.samples.shift();
    const raw = this.downProgress - (y - this.downY) / this.referenceDistance();
    this.progress = this.constrain(raw);
  }

  pointerUp(t: number, stamp = t): void {
    if (this.motion.kind !== 'drag') return;
    const v = this.releaseVelocity(stamp);
    const target = decideTarget(
      {
        from: this.from,
        progress: this.progress,
        velocity: v,
        count: this.count,
        canAdvance: this.canAdvance,
      },
      this.config,
    );
    // 目標へ向かう速さだけを残し、行き過ぎを小さく保つ
    const max = this.config.maxReleaseVelocity;
    let vr = clamp(v, -max, max);
    if (Math.sign(vr) !== Math.sign(target - this.progress)) vr = 0;
    this.settleTo(target, t, vr / 1000);
  }

  /** 次（dir=1）／前（dir=-1）へ 1 枚。進めなければ、少し押して戻る。 */
  step(dir: 1 | -1, t: number): void {
    this.syncTo(t);
    if (this.motion.kind === 'drag') return;
    const from = this.motion.kind === 'settle' ? this.motion.target : Math.round(this.progress);
    const to = from + dir;
    const blocked = to < 0 || to > this.count - 1 || (dir > 0 && !this.canAdvance(from));
    if (blocked) {
      // 抵抗：境目から押し出す速さを与え、ばねで戻す
      this.settleTo(from, t, dir * 0.0016);
      return;
    }
    this.settleTo(to, t, 0);
  }

  /** ホイール（deltaY は CSS 画素、正が下へ＝次へ）。連続した 1 動作で 1 枚だけ。 */
  wheel(deltaY: number, t: number, stamp = t): void {
    if (stamp - this.wheelLast > this.config.wheelGapMs) {
      this.wheelAcc = 0;
      this.wheelSpent = false;
    }
    this.wheelLast = stamp;
    if (this.wheelSpent) return;
    this.wheelAcc += deltaY;
    if (Math.abs(this.wheelAcc) >= this.config.wheelThreshold) {
      this.wheelSpent = true;
      this.step(this.wheelAcc > 0 ? 1 : -1, t);
    }
  }

  /** 時刻 t まで進める（ばね）。描く前に毎フレーム呼ぶ。 */
  update(t: number): void {
    this.syncTo(t);
    this.layout();
  }

  /** DOM の入力をつなぐ。戻り値を呼ぶと外れる。 */
  attach(el: HTMLElement, o: { keys?: boolean; wheel?: boolean } = {}): () => void {
    const abort = new AbortController();
    const signal = abort.signal;
    let pointerId: number | null = null;
    let downAt = { x: 0, y: 0, stamp: 0 };
    let moved = 0;
    const toDesign = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect();
      return this.stage.toDesign(e.clientX - r.left, e.clientY - r.top);
    };
    const now = () => this.stage.clock.time;
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (pointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
        pointerId = e.pointerId;
        el.setPointerCapture?.(e.pointerId);
        const [, y] = toDesign(e);
        downAt = { x: e.clientX, y: e.clientY, stamp: e.timeStamp };
        moved = 0;
        this.pointerDown(y, now(), e.timeStamp);
        e.preventDefault();
      },
      { signal },
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== pointerId) return;
        moved = Math.max(moved, Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y));
        // 合体したイベント（coalesced）も速さの計算に使う
        const list = e.getCoalescedEvents?.() ?? [];
        for (const c of list.length ? list : [e]) {
          const [, y] = toDesign(c);
          this.pointerMove(y, now(), c.timeStamp);
        }
      },
      { signal },
    );
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      const [x, y] = toDesign(e);
      this.pointerUp(now(), e.timeStamp);
      if (e.type === 'pointerup' && moved < 10 && e.timeStamp - downAt.stamp < 400) {
        this.onTap?.(x, y, now());
      }
    };
    el.addEventListener('pointerup', end, { signal });
    el.addEventListener('pointercancel', end, { signal });
    if (o.wheel ?? true) {
      el.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 800 : 1;
          this.wheel(e.deltaY * k, now(), e.timeStamp);
        },
        { signal, passive: false },
      );
    }
    if (o.keys ?? true) {
      window.addEventListener(
        'keydown',
        (e) => {
          if (e.repeat) return;
          const next = ['ArrowDown', 'PageDown', ' ', 'Spacebar'].includes(e.key);
          const prev = ['ArrowUp', 'PageUp'].includes(e.key);
          if (!next && !prev) return;
          e.preventDefault();
          this.step(next ? 1 : -1, now());
        },
        { signal },
      );
    }
    return () => abort.abort();
  }

  /**
   * a 枚目から a+1 枚目へ f（0..1）進んだときの、各層の置き方。描かずに計算だけする。
   * f = 1 でも出ていく層を含める（「めくり終わりに全部が画面の外」を確かめるため）。
   */
  transitionLayout(a: number, f: number): PlaneLayout[] {
    const out: PlaneLayout[] = [];
    const vis = this.stage.visibleRect();
    for (const p of this.persistent) {
      const b = this.restBounds(p.plane);
      out.push({
        plane: p.plane,
        page: null,
        role: 'persist',
        depth: p.plane.depth,
        offsetY: 0,
        opacity: 1,
        restTop: b.top,
        restBottom: b.bottom,
      });
    }
    const pair: [number, 'out' | 'in'][] = [
      [a, 'out'],
      [a + 1, 'in'],
    ];
    for (const [index, role] of pair) {
      if (index < 0 || index >= this.count) continue;
      for (const plane of this.ensureBuilt(index)) {
        const b = this.restBounds(plane);
        const place = this.place(plane, role, f, vis, b);
        out.push({
          plane,
          page: index,
          role,
          depth: plane.depth,
          offsetY: place.y,
          opacity: place.opacity,
          restTop: b.top,
          restBottom: b.bottom,
        });
      }
    }
    return out;
  }

  // -------------------------------------------------------------------------

  private constrain(raw: number): number {
    const lo = Math.max(0, this.from - 1);
    const hiReach = this.from + 1 <= this.count - 1 && this.canAdvance(this.from);
    const hi = hiReach ? this.from + 1 : this.from;
    const lim = this.config.rubberLimit;
    if (raw > hi) return hi + rubber(raw - hi, lim);
    if (raw < lo) return lo + rubber(raw - lo, lim);
    return raw;
  }

  private releaseVelocity(stamp: number): number {
    // 直近 100ms の動きから（ページ/秒、正は次へ＝指が上へ）
    const recent = this.samples.filter((s) => stamp - s.stamp <= 100);
    if (recent.length < 2) return 0;
    const a = recent[0] as Sample;
    const b = recent[recent.length - 1] as Sample;
    const dt = Math.max(8, b.stamp - a.stamp);
    const dy = b.y - a.y;
    return (-dy / this.referenceDistance()) * (1000 / dt);
  }

  private settleTo(target: number, t: number, v0: number): void {
    const changed = target !== this.target;
    this.target = target;
    const reduced = this.reducedMotion;
    this.motion = {
      kind: 'settle',
      t0: t,
      p0: this.progress,
      v0: reduced ? 0 : v0,
      target,
      omega: reduced ? this.config.reducedOmega : this.config.springOmega,
      zeta: reduced ? 1 : this.config.springDamping,
    };
    if (changed) this.onChange?.(target);
  }

  private syncTo(t: number): void {
    this.lastTime = t;
    const m = this.motion;
    if (m.kind !== 'settle') return;
    const dt = t - m.t0;
    if (dt >= this.config.settleMs) {
      this.progress = m.target;
      this.motion = { kind: 'still' };
      return;
    }
    const x = springAt(m.p0 - m.target, m.v0, dt, m.omega, m.zeta);
    this.progress = clamp(
      m.target + x,
      -this.config.rubberLimit,
      this.count - 1 + this.config.rubberLimit,
    );
  }

  /** 最後に update した時刻 */
  get time(): number {
    return this.lastTime;
  }

  private ensureBuilt(index: number): Plane[] {
    let planes = this.built.get(index);
    if (!planes) {
      const def = this.pages[index];
      planes = def ? def.build(index) : [];
      for (const p of planes) {
        if (p.persist) {
          throw new Error(
            `Pager: ページの層 ${p.name} に persist がある。残る層は addPersistent で足す`,
          );
        }
        p.data['page'] = index;
      }
      this.built.set(index, planes);
    }
    return planes;
  }

  private prepareNeighbors(show: number[], keep: Set<number>): void {
    const renderer = (this.stage as { renderer?: { prepare?(n: Node, bake?: boolean): boolean } })
      .renderer;
    if (!renderer?.prepare) return;
    let budget = 1; // 焼くのは 1 フレームに 1 枚。残りは次のフレームで
    for (const i of keep) {
      if (show.includes(i)) continue;
      for (const pl of this.built.get(i) ?? []) {
        if (!pl.cache) continue;
        this.restBounds(pl); // world をずらす前の姿にそろえる（初めてのときだけ測る）
        if (renderer.prepare(pl, budget > 0)) budget--;
      }
    }
  }

  /** 層の中身の、ずらす前の上端・下端（設計空間）。初めて要るときに一度だけ測る。 */
  private restBounds(plane: Plane): { top: number; bottom: number } {
    let b = this.rest.get(plane);
    if (b) return b;
    const y = plane.y;
    plane.y = 0;
    plane._update(this.lastTime, identity(), 1, this.stage.frameRate, this.stage.seed, 0);
    plane.y = y;
    let top = Infinity;
    let bottom = -Infinity;
    const visit = (n: Node) => {
      if (!n.visible) return;
      const lb = n.localBounds();
      if (lb) {
        const m = multiply(identity(), n.world);
        for (const [px, py] of [
          [lb.x, lb.y],
          [lb.x + lb.width, lb.y],
          [lb.x, lb.y + lb.height],
          [lb.x + lb.width, lb.y + lb.height],
        ] as const) {
          const [, wy] = apply(m, px, py);
          top = Math.min(top, wy);
          bottom = Math.max(bottom, wy);
        }
      }
      for (const c of n.children) visit(c);
    };
    visit(plane);
    if (!Number.isFinite(top)) {
      top = 0;
      bottom = 0;
    }
    b = { top, bottom };
    this.rest.set(plane, b);
    return b;
  }

  private place(
    plane: Plane,
    role: 'out' | 'in',
    f: number,
    vis: { y: number; height: number },
    b: { top: number; bottom: number },
  ): { y: number; opacity: number } {
    if (this.reducedMotion) {
      const o = role === 'out' ? 1 - f : f;
      return { y: 0, opacity: clamp(o, 0, 1) };
    }
    const base = layerDistance(plane.depth, vis.height, this.config);
    const m = this.config.margin;
    // 必ず画面の外へ出しきる：中身の端が見えている範囲を越えるまで動かす
    const need =
      role === 'out'
        ? b.bottom - vis.y + m // 下端が見えている上端より上へ
        : vis.y + vis.height - b.top + m; // 上端が見えている下端より下へ
    const dist = Math.max(base, need);
    return { y: layerOffset(role, f, plane.depth, dist, this.config), opacity: 1 };
  }

  private layout(): void {
    const scene = this.stage.scene;
    const p = this.progress;
    const vis = this.stage.visibleRect();
    const last = this.count - 1;
    let a = Math.floor(p);
    let f = p - a;
    if (f < 1e-6) f = 0;
    // 端（最初のページの前、最後のページの後）や鍵で進めない向き：今のページだけを抵抗の分ずらす
    let edge: number | null = null;
    if (a < 0) edge = 0;
    else if (a >= last) edge = last;
    else if (f > 0 && !this.canAdvance(a)) edge = a;

    const show: number[] = edge !== null ? [edge] : f > 0 ? [a, a + 1] : [a];
    if (edge !== null) a = edge;

    // 前後 1 枚は準備しておき、それより遠いものは捨てる
    const keep = new Set<number>();
    for (const i of show) for (const k of [i - 1, i, i + 1]) if (k >= 0 && k <= last) keep.add(k);
    for (const i of keep) this.ensureBuilt(i);
    for (const i of [...this.built.keys()]) {
      if (!keep.has(i)) {
        for (const pl of this.built.get(i) ?? []) this.rest.delete(pl);
        this.built.delete(i);
      }
    }

    // 場面に置く層：残る層 + 表示中のページ（順番を固定して並べ直す）。
    // 表示していないページは場面から外す（待機動作も止まる）
    if (show.join() !== this.active.join() || !this.placed) {
      this.active = show;
      this.placed = true;
      // ページの層だけを入れ替える（残る層や、利用者が自分で足した層はそのまま）
      const others = scene.planes.filter((pl) => pl.data['page'] === undefined);
      for (const x of this.persistent) if (!others.includes(x.plane)) others.unshift(x.plane);
      scene.planes.length = 0;
      for (const pl of others) scene.add(pl);
      for (const i of show) for (const pl of this.ensureBuilt(i)) scene.add(pl);
    }

    // 残る層：ページの値を補間して渡す
    const pa = this.pages[clamp(a, 0, last)];
    const pb = this.pages[clamp(edge !== null ? a : a + 1, 0, last)];
    const fp = edge !== null ? 0 : f;
    for (const x of this.persistent) {
      const key = x.plane.persist as string;
      const va = pa?.persist?.[key];
      const vb = pb?.persist?.[key] ?? va;
      if (va === undefined || vb === undefined) continue;
      x.apply(x.plane, interpolate(va, vb, fp), p);
      x.plane.y = 0;
    }

    // 止まっている間に、前後のページの焼く層（node.cache）を 1 フレームに 1 枚ずつ先に焼いておく
    // （めくり始めに初めて焼く重さが出ないように）。焼いてあるものは捨てられないよう印を付けるだけ
    if (f === 0 && edge === null && this.motion.kind === 'still') this.prepareNeighbors(show, keep);

    if (edge !== null) {
      const d = p - edge; // 抵抗の分（小さい）
      for (const pl of this.ensureBuilt(edge)) {
        pl.y = this.reducedMotion ? 0 : -d * layerDistance(pl.depth, vis.height, this.config);
        pl.opacity = 1;
      }
      return;
    }
    for (const i of show) {
      const role = i === a ? 'out' : 'in';
      for (const pl of this.ensureBuilt(i)) {
        if (f === 0) {
          pl.y = 0;
          pl.opacity = 1;
          continue;
        }
        const place = this.place(pl, role, f, vis, this.restBounds(pl));
        pl.y = place.y;
        pl.opacity = place.opacity;
      }
    }
  }
}
