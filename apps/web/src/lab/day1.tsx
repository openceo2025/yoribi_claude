// /lab/day1 … 昼の一日（WP-05）。朝 B01 → 昼 B02 → 夕 B03 →「今日はここまで」。
//
//   指定なし              実際に触って遊ぶ（空の枠を押すと写真を選ぶ紙が開く。上へフリックでめくる）
//   ?sim=0                六席シミュレータ（仲間の自動投稿）を切る。既定は有効（開発用）
//   ?preset=<名前>        状態を先に作って撮る（b01-empty / b01-insufficient / b01-enough / b02-empty /
//                         b02-enough / b03-empty / b03-insufficient / b03-enough / today / revisit）
//   ?page=<0..3>          そのページで止める（?progress=0.4 でめくりの途中）
//   ?picker=1[&select=2]  写真選択の紙を開く（select で何番目を選ぶか）
//   ?demo=full            通しの台本（朝→今日はここまで）。?demo=place は写真を置く演出
//   共通：t、freeze=1、seed、bench（labkit.ts）
//
// 統合用：default export は仮データの実験画面。名前つきの Day1Stage（下）は
// seats / selfId / photos / today / onNight を差し替えて使える（G2 の接続は flow.ts の今日を渡す）。

import '@fontsource/klee-one/400.css';
import '@fontsource/klee-one/600.css';
import { useEffect, useRef, useState } from 'react';
import { Stage } from '@yoribi/stage';
import { CAST } from '../../../../packages/art/src/looks.ts';
import {
  createDay1,
  day1FontReady,
  Today,
  type Day1BeatId,
  type Day1Handle,
  type Day1Seat,
  type Day1Ui,
} from '../../../../packages/art/src/day1/index.ts';
import { island } from '../g2/flow.ts';
import { labQuery, labStageOptions, loadImage, runLab } from '../labkit.ts';
import fujiUrl from '../../../../fixtures/photos/fuji-from-air.jpg';
import teruUrl from '../../../../fixtures/photos/teruteru-bozu.jpg';
import roomUrl from '../../../../fixtures/photos/room.jpg';
import knobUrl from '../../../../fixtures/photos/shift-knob.jpg';
import shogiUrl from '../../../../fixtures/photos/shogi.jpg';
import craneUrl from '../../../../fixtures/photos/crane-truck.jpg';

const PHOTO_URLS = [fujiUrl, teruUrl, roomUrl, knobUrl, shogiUrl, craneUrl];
const LONG_CAPTION =
  '波の音で目が覚めた。ここはどこだろう。島の影が、朝の海にうっすらと見えています。';

// 仮データ：六席（ふうた＝席 2 が自分）。07 が繋がるまでは G1 の六人を使う
const SEATS: Day1Seat[] = CAST.map((look, i) => ({
  id: `seat-${i}`,
  name: look.name,
  look,
}));
const SELF_ID = 'seat-2';

export interface Day1StageProps {
  seats: readonly Day1Seat[];
  selfId: string;
  photos: readonly CanvasImageSource[];
  today?: Today;
  onNight?: () => void;
  sim?: boolean;
  demo?: string;
  preset?: string;
  page?: number;
  progress?: number;
  picker?: number;
  select?: number;
  seed?: number;
}

interface UiBox extends Day1Ui {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
}

function applyPreset(today: Today, name: string, photos: number): void {
  const p = (beat: Day1BeatId, seat: string, photo: number, caption: string, at: number) => {
    try {
      today.post(beat, { seatId: seat, photo: photo % photos, caption }, at);
    } catch {
      /* 開いていないビートは無視（preset の書き方の確認用） */
    }
  };
  const fillB01 = (t0: number) => {
    p('B01', 'seat-0', 0, '天井', t0);
    p('B01', 'seat-1', 1, '窓', t0 + 1400);
    p('B01', SELF_ID, 2, '空', t0 + 2800);
  };
  const fillB02 = (t0: number) => p('B02', 'seat-3', 3, '鍵', t0);
  switch (name) {
    case 'b01-empty':
      break;
    case 'b01-insufficient':
      p('B01', 'seat-0', 0, '天井', -5000);
      break;
    case 'b01-enough':
      fillB01(-9000);
      break;
    case 'b01-40':
      p('B01', 'seat-0', 0, '天井', -9000);
      p('B01', 'seat-1', 1, '窓', -7600);
      p('B01', SELF_ID, 2, LONG_CAPTION, -6200);
      break;
    case 'b02-empty':
      fillB01(-12000);
      break;
    case 'b02-enough':
      fillB01(-12000);
      fillB02(-4000);
      break;
    case 'b03-empty':
      fillB01(-14000);
      fillB02(-10000);
      break;
    case 'b03-insufficient':
      fillB01(-14000);
      fillB02(-10000);
      p('B03', 'seat-1', 1, 'ライター', -4000);
      break;
    case 'b03-enough':
      fillB01(-16000);
      fillB02(-12000);
      p('B03', 'seat-1', 1, 'ライター', -8000);
      p('B03', 'seat-3', 3, '充電器', -6500);
      p('B03', SELF_ID, 4, 'ペン', -3000);
      break;
    case 'today':
      fillB01(-18000);
      fillB02(-14000);
      p('B03', 'seat-1', 1, 'ライター', -10000);
      p('B03', 'seat-3', 3, '充電器', -8000);
      p('B03', SELF_ID, 4, 'ペン', -6000);
      break;
    case 'revisit':
      // B02 を仲間が満たしたあと、本人が後から置きに戻ってきた絵（2 枚＝枠 1＋後ろに 1）
      fillB01(-12000);
      p('B02', 'seat-3', 3, '鍵', -6000);
      p('B02', SELF_ID, 2, 'レシート', -3000);
      break;
    default:
      break;
  }
}

/** 台本（?demo=full / place）の出来事 */
type DemoAct =
  | {
      at: number;
      kind: 'post';
      beat: Day1BeatId;
      seat: string;
      photo: number;
      caption: string;
    }
  | { at: number; kind: 'flick'; from: number; dy: number; ms: number };

function demoScript(kind: string): DemoAct[] {
  if (kind === 'place') {
    return [{ at: 400, kind: 'post', beat: 'B01', seat: SELF_ID, photo: 2, caption: '空' }];
  }
  if (kind !== 'full') return [];
  const acts: DemoAct[] = [
    { at: 700, kind: 'post', beat: 'B01', seat: 'seat-0', photo: 0, caption: '天井' },
    { at: 2300, kind: 'post', beat: 'B01', seat: 'seat-1', photo: 1, caption: '窓' },
    { at: 3900, kind: 'post', beat: 'B01', seat: SELF_ID, photo: 2, caption: '空' },
    { at: 7900, kind: 'flick', from: 0, dy: -520, ms: 260 },
    { at: 9400, kind: 'post', beat: 'B02', seat: 'seat-3', photo: 3, caption: '鍵' },
    { at: 13300, kind: 'flick', from: 1, dy: -520, ms: 260 },
    { at: 14800, kind: 'post', beat: 'B03', seat: 'seat-1', photo: 1, caption: 'ライター' },
    { at: 16400, kind: 'post', beat: 'B03', seat: 'seat-3', photo: 3, caption: '充電器' },
    { at: 18000, kind: 'post', beat: 'B03', seat: SELF_ID, photo: 4, caption: 'ペン' },
    { at: 22200, kind: 'flick', from: 2, dy: -520, ms: 260 },
  ];
  return acts;
}

function toCssBox(u: Day1Ui, canvas: HTMLCanvasElement, stage: Stage): UiBox | null {
  if (!u.captionRect) return null;
  const r = canvas.getBoundingClientRect();
  const vp = stage.viewport;
  const sc = vp.scale;
  const left = r.left + vp.offsetX + u.captionRect.x * sc;
  const top = r.top + vp.offsetY + u.captionRect.y * sc;
  // 入力欄は紙の内側。ラベルと字数表示（上下）を避けた中段に置く
  const width = u.captionRect.w * sc;
  const height = u.captionRect.h * sc;
  return {
    ...u,
    left,
    top,
    width,
    height,
    fontSize: Math.max(12, 32 * sc),
  };
}

export function Day1Stage(props: Day1StageProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<UiBox | null>(null);
  const handleRef = useRef<Day1Handle | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    const seed = props.seed ?? q.seed ?? 1;
    const stage = new Stage({ canvas, ...labStageOptions(q), paper: '#efe2c6' });
    let handle: Day1Handle | null = null;
    let detachPager: (() => void) | null = null;
    let disposed = false;
    const abort = new AbortController();
    const signal = abort.signal;

    const photoReady: Promise<CanvasImageSource[]> =
      props.photos && props.photos.length > 0
        ? Promise.resolve([...props.photos])
        : Promise.all(PHOTO_URLS.map((u) => loadImage(u)));
    const before = photoReady.then(async (images) => {
      if (disposed) return;
      const demo = props.demo ?? q.params.get('demo') ?? '';
      const preset = props.preset ?? q.params.get('preset') ?? '';
      const today = props.today ?? new Today({ day: 1, now: 0 });
      if (!props.today && preset) applyPreset(today, preset, images.length);
      // 台本の place は、仲間が 2 枚を先に置いた状態から
      if (demo === 'place' && !props.today) {
        today.post('B01', { seatId: 'seat-0', photo: 0, caption: '天井' }, -6000);
        today.post('B01', { seatId: 'seat-1', photo: 1, caption: '窓' }, -4500);
      }
      const cast = island(
        props.seats.map((s) => ({ ...s, look: { ...s.look } })),
        props.selfId,
      );
      await day1FontReady([...cast.seats.map((s) => s.name), LONG_CAPTION]);
      if (disposed) return;
      // 六席シミュレータは開発ビルドだけ（本番ビルドには含めない）
      const simOn = props.sim ?? (demo || preset ? false : q.params.get('sim') !== '0');
      let sim: { tick(t: number, today: Today): void; readonly posts: number } | null = null;
      if (simOn && import.meta.env.DEV) {
        const { Simulator } = await import('../../../../packages/art/src/day1/sim.ts');
        sim = new Simulator({
          selfId: props.selfId,
          seats: cast.seats.map((s, i) => ({ id: s.id, photo: i % images.length })),
        });
      }
      if (disposed) return;
      handle = createDay1(stage, {
        seed,
        seats: cast.seats,
        selfId: props.selfId,
        photos: images,
        today,
        sim,
        onNight: props.onNight ?? (() => {}),
        onUi: (u) => {
          if (disposed) return;
          setBox(toCssBox(u, canvas, stage));
        },
      });
      handleRef.current = handle;
      const h = handle;

      // ページ・進みの初期値
      const numParam = (k: string): number | undefined => {
        const v = q.params.get(k);
        if (v === null || v === '') return undefined;
        const n = Number(v);
        return Number.isFinite(n) ? n : undefined;
      };
      const page = props.page ?? numParam('page');
      const progress = props.progress ?? numParam('progress');
      if (progress !== undefined) h.pager.setProgress(progress);
      else if (page !== undefined) h.pager.setProgress(page);

      // 写真選択の紙を開く（見た目の確認用）
      const pickerReq = props.picker ?? (q.params.get('picker') === '1' ? 1 : 0);
      if (pickerReq) {
        const slot = h.slotCenter(
          (h.today.beatAtPage(Math.round(h.pager.progress)) ?? 'B01') as Day1BeatId,
          0,
        );
        h.tap(slot.x, slot.y, 0);
        const sel = props.select ?? numParam('select');
        if (sel !== undefined) {
          const op = h.pickerOption(sel);
          if (op) h.tap(op.x, op.y, 0);
        }
      }

      // 台本の実行
      const acts = demoScript(demo);
      let actCursor = 0;
      const runActs = (t: number) => {
        while (actCursor < acts.length && (acts[actCursor] as DemoAct).at <= t) {
          const a = acts[actCursor] as DemoAct;
          actCursor++;
          if (a.kind === 'post') {
            try {
              h.today.post(a.beat, { seatId: a.seat, photo: a.photo, caption: a.caption }, a.at);
            } catch {
              /* 開いていないビートは無視 */
            }
          } else {
            // 本物のめくりと同じ入力（設計空間の y）
            const y0 = 1400;
            const n = 8;
            h.pager.pointerDown(y0, a.at, a.at);
            for (let k = 1; k <= n; k++) {
              const u = k / n;
              const tt = a.at + a.ms * u;
              h.pager.pointerMove(y0 + a.dy * u, tt, tt);
            }
            h.pager.pointerUp(a.at + a.ms, a.at + a.ms);
          }
        }
        h.update(t);
      };
      stage.onFrame = runActs;

      // 指・マウス・ホイール・キー（キーは下で自前。写真選択の紙を開いている間は止める）
      detachPager = h.pager.attach(canvas, { keys: false });
      h.pager.onTap = (x, y, t) => {
        h.tap(x, y, t);
      };
      // 写真選択の紙の上では、Pager に触れさせない（キャプチャ段で先に受ける）
      let downId: number | null = null;
      const onDown = (e: PointerEvent) => {
        if (!h.ui().open) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        downId = e.pointerId;
      };
      const onUp = (e: PointerEvent) => {
        if (downId !== e.pointerId) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        downId = null;
        const r = canvas.getBoundingClientRect();
        const [x, y] = stage.toDesign(e.clientX - r.left, e.clientY - r.top);
        h.tap(x, y, stage.clock.time);
      };
      const onWheel = (e: WheelEvent) => {
        if (!h.ui().open) return;
        e.stopImmediatePropagation();
        e.preventDefault();
      };
      canvas.addEventListener('pointerdown', onDown, { capture: true, signal });
      canvas.addEventListener('pointerup', onUp, { capture: true, signal });
      canvas.addEventListener('pointercancel', onUp, { capture: true, signal });
      canvas.addEventListener('wheel', onWheel, { capture: true, signal });
      const onKey = (e: KeyboardEvent) => {
        if (h.ui().open) return;
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        if (e.repeat) return;
        const next = ['ArrowDown', 'PageDown', ' ', 'Spacebar'].includes(e.key);
        const prev = ['ArrowUp', 'PageUp'].includes(e.key);
        if (!next && !prev) return;
        e.preventDefault();
        h.pager.step(next ? 1 : -1, stage.clock.time);
      };
      window.addEventListener('keydown', onKey, { signal });

      (window as unknown as { __day1: unknown }).__day1 = {
        today: () => h.today.snapshot(),
        state: () => ({
          progress: h.pager.progress,
          target: h.pager.target,
          canAdvance: [0, 1, 2, 3].map((i) => h.today.canAdvance(i)),
          ui: h.ui(),
          sim: h.sim?.posts ?? 0,
        }),
      };
      return h.ready;
    });

    const stop = runLab(stage, q, {
      before,
      report: () => ({
        progress: handle?.pager.progress ?? 0,
        target: handle?.pager.target ?? 0,
        qs: q.params.toString(),
        pageParam: q.params.get('page'),
      }),
    });
    return () => {
      disposed = true;
      abort.abort();
      detachPager?.();
      handle?.dispose();
      handleRef.current = null;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <canvas ref={ref} className="full-canvas" />
      {box?.open && box.captionRect ? (
        <input
          key="caption-input"
          type="text"
          maxLength={box.max}
          value={box.caption}
          autoFocus
          onChange={(e) => {
            const v = e.target.value;
            handleRef.current?.setCaption(v);
          }}
          style={{
            position: 'fixed',
            left: box.left + box.width * 0.12,
            top: box.top + box.height * 0.42,
            width: box.width * 0.76,
            height: box.height * 0.4,
            fontSize: box.fontSize,
            fontFamily: "'Klee One', sans-serif",
            fontWeight: 600,
            color: '#2f231e',
            background: 'transparent',
            border: 'none',
            outline: 'none',
            textAlign: 'center',
            padding: 0,
            lineHeight: 1.2,
          }}
        />
      ) : null}
    </>
  );
}

export default function Day1Lab() {
  return <Day1Stage seats={SEATS} selfId={SELF_ID} photos={[]} />;
}
