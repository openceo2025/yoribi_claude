// /lab/arrival … 最初の漂着（WP-07）。海 → 浜に打ち上げ → 姿が決まる → 名前・出身 → 浜の六人 → 1日目 B01。
//
//   指定なし             実際に触って進む（タップで姿が決まり、名前を紙に書く。DOM 入力は紙の間だけ）
//   ?reset=1             保存を消して最初から（既定は前回の名前・姿・出身を読み込む）
//   ?seat=<id>           自分の席の id（既定 seat-2）
//   ?present=<0..5>      他の五人のうち、すでに浜にいる人数（残りは「漂流中」の紙の舟。既定 5）
//   ?demo=full           台本つき（海→姿→名前→出身→浜→B01）。?region=show で地域を見せる経路
//   ?demo=full&region=hide は出身を隠した経路（既定は hide）
//   共通：t、freeze=1、seed、bench（labkit.ts）
//
// 統合用：名前つきの ArrivalStage（下）が others / selfId / saved / onArrive を差し替え可能。
// 確定時は arrivalSeats() の六席（id・確定した look・name・公開を選んだ publicRegion だけ）と
// selfId を onArrive へ渡す。印（look.self）は selfId の席に付く。非公開地域は渡さない。

import '@fontsource/klee-one/400.css';
import '@fontsource/klee-one/600.css';
import { useEffect, useRef, useState } from 'react';
import { Stage } from '@yoribi/stage';
import { CAST } from '../../../../packages/art/src/looks.ts';
import {
  arrivalFontReady,
  createArrival,
  loadArrival,
  saveArrival,
  type ArrivalHandle,
  type ArrivalOther,
  type ArrivalProfile,
  type ArrivalRecord,
  type ArrivalSeat,
  type ArrivalUi,
  type StorageLike,
} from '../../../../packages/art/src/arrival/index.ts';
import { Day1Stage } from './day1.tsx';
import { labQuery, labStageOptions, runLab } from '../labkit.ts';

const DEMO_NAME = 'しお';
const DEMO_REGION = '北海道';

export interface ArrivalStageProps {
  selfId?: string;
  others?: readonly ArrivalOther[];
  seed?: number;
  /** 保存済みの記録（undefined のときは storage から読む） */
  saved?: ArrivalRecord | null;
  storage?: StorageLike | null;
  demo?: string;
  regionMode?: 'show' | 'hide';
  onArrive?: (r: { seats: ArrivalSeat[]; selfId: string; profile: ArrivalProfile }) => void;
}

interface UiBox extends ArrivalUi {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
}

function toCssBox(u: ArrivalUi, canvas: HTMLCanvasElement, stage: Stage): UiBox | null {
  if (!u.panel) return null;
  const r = canvas.getBoundingClientRect();
  const vp = stage.viewport;
  const sc = vp.scale;
  const rect = u.panel.rect;
  return {
    ...u,
    left: r.left + vp.offsetX + rect.x * sc,
    top: r.top + vp.offsetY + rect.y * sc,
    width: rect.w * sc,
    height: rect.h * sc,
    fontSize: Math.max(12, 36 * sc),
  };
}

type DemoAct =
  | { at: number; kind: 'touch' }
  | { at: number; kind: 'type'; text: string }
  | { at: number; kind: 'tap'; x: number; y: number };

function demoScript(regionMode: 'show' | 'hide'): DemoAct[] {
  const acts: DemoAct[] = [
    { at: 4300, kind: 'touch' },
    { at: 6850, kind: 'type', text: 'し' },
    { at: 7050, kind: 'type', text: DEMO_NAME },
    { at: 7450, kind: 'tap', x: 540, y: 1120 }, // これで いい
  ];
  if (regionMode === 'show') {
    acts.push(
      { at: 7750, kind: 'type', text: '北' },
      { at: 8000, kind: 'type', text: DEMO_REGION },
      { at: 8500, kind: 'tap', x: 660, y: 1120 }, // 見せる
      { at: 13100, kind: 'tap', x: 560, y: 1810 }, // 1日目へ
    );
  } else {
    acts.push(
      { at: 8050, kind: 'tap', x: 300, y: 1120 }, // 見せない
      { at: 12500, kind: 'tap', x: 560, y: 1810 }, // 1日目へ
    );
  }
  return acts;
}

function browserStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage as StorageLike;
  } catch {
    return null;
  }
}

export function ArrivalStage(props: ArrivalStageProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<UiBox | null>(null);
  const handleRef = useRef<ArrivalHandle | null>(null);
  const stageRef = useRef<Stage | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    const seed = props.seed ?? q.seed ?? 1;
    const selfId = props.selfId ?? q.params.get('seat') ?? 'seat-2';
    const stage = new Stage({ canvas, ...labStageOptions(q), paper: '#efe2c6' });
    stageRef.current = stage;
    let handle: ArrivalHandle | null = null;
    let disposed = false;
    const abort = new AbortController();
    const signal = abort.signal;

    const before = (async () => {
      const storage = props.storage !== undefined ? props.storage : browserStorage();
      const saved =
        props.saved !== undefined
          ? props.saved
          : q.params.get('reset') === '1'
            ? null
            : loadArrival(storage, selfId);
      const others = props.others ?? [];
      await arrivalFontReady([
        ...others.flatMap((o) => [o.name]),
        saved?.name ?? '',
        saved?.publicRegion ?? '',
        DEMO_NAME,
        DEMO_REGION,
      ]);
      if (disposed) return;
      const demo = props.demo ?? q.params.get('demo') ?? '';
      const regionMode = props.regionMode ?? (q.params.get('region') === 'show' ? 'show' : 'hide');
      handle = createArrival(stage, {
        seed,
        selfId,
        others,
        saved,
        onRecord: (rec) => {
          saveArrival(storage, rec);
        },
        onUi: (u) => {
          if (disposed) return;
          setBox(toCssBox(u, canvas, stage));
        },
        onArrive: (r) => {
          props.onArrive?.(r);
        },
      });
      handleRef.current = handle;
      const h = handle;

      const acts = demo === 'full' ? demoScript(regionMode) : [];
      let cursor = 0;
      const runActs = (t: number) => {
        if (acts.length) {
          while (cursor < acts.length && (acts[cursor] as DemoAct).at <= t) {
            const a = acts[cursor] as DemoAct;
            cursor++;
            h.update(a.at);
            if (a.kind === 'touch') h.touch(a.at);
            else if (a.kind === 'type') h.setInput(a.text);
            else h.tap(a.x, a.y, a.at);
          }
        }
        h.update(t);
      };
      stage.onFrame = runActs;

      // キャンバスのタップ（指・マウス）。短く触れたときだけ
      let down: { id: number; x: number; y: number; stamp: number } | null = null;
      const onDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        down = { id: e.pointerId, x: e.clientX, y: e.clientY, stamp: e.timeStamp };
      };
      const onUp = (e: PointerEvent) => {
        if (!down || down.id !== e.pointerId) return;
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
        const quick = e.timeStamp - down.stamp < 500;
        down = null;
        if (moved > 12 || !quick) return;
        const r = canvas.getBoundingClientRect();
        const [x, y] = stage.toDesign(e.clientX - r.left, e.clientY - r.top);
        h.tap(x, y, stage.clock.time);
      };
      canvas.addEventListener('pointerdown', onDown, { signal });
      canvas.addEventListener('pointerup', onUp, { signal });

      (window as unknown as { __arrival: unknown }).__arrival = {
        state: () => ({
          phase: h.phase(),
          profile: h.profile(),
          ui: { panel: h.phase() === 'name' || h.phase() === 'region' ? h.getInput() : null },
          seats: h.seats().map((s) => ({
            id: s.id,
            name: s.name,
            self: s.look.self === true,
            publicRegion: s.publicRegion ?? null,
            look: s.look,
          })),
          profileLook: h.profile().look,
        }),
      };
      return h.ready;
    })();

    const stop = runLab(stage, q, {
      before,
      report: () => ({
        phase: handle?.phase() ?? 'none',
        profile: handle
          ? { name: handle.profile().name, hidden: handle.profile().hiddenRegion }
          : null,
      }),
    });
    return () => {
      disposed = true;
      abort.abort();
      handle?.dispose();
      handleRef.current = null;
      stageRef.current = null;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panel = box?.panel ?? null;
  return (
    <>
      <canvas ref={ref} className="full-canvas" />
      {box && panel ? (
        <input
          key={`arrival-${panel.kind}`}
          type="text"
          maxLength={panel.max}
          value={panel.value}
          autoFocus
          onChange={(e) => {
            handleRef.current?.setInput(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleRef.current?.pressEnter(stageRef.current?.clock.time ?? 0);
            }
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

// ---------------------------------------------------------------------------
// 仮データの実験画面

const FAKE_OTHERS: ArrivalOther[] = [
  { id: 'seat-0', name: 'Amara', look: CAST[0] as NonNullable<(typeof CAST)[0]>, arrived: true },
  { id: 'seat-1', name: 'ルカ', look: CAST[1] as NonNullable<(typeof CAST)[0]>, arrived: true },
  { id: 'seat-3', name: 'Mateo', look: CAST[3] as NonNullable<(typeof CAST)[0]>, arrived: true },
  { id: 'seat-4', name: 'ソヨン', look: CAST[4] as NonNullable<(typeof CAST)[0]>, arrived: true },
  { id: 'seat-5', name: 'Noor', look: CAST[5] as NonNullable<(typeof CAST)[0]>, arrived: true },
];

export interface ArrivalLabProps {
  /** G2 統合用（Journey が渡す）。渡されたときは内側で昼へ切り替えず、六席と selfId を返す */
  onArrive?: (seats: readonly ArrivalSeat[], selfId: string) => void;
}

export default function ArrivalLab(props: ArrivalLabProps = {}) {
  const q = labQuery();
  const selfId = q.params.get('seat') ?? 'seat-2';
  const presentRaw = q.params.get('present');
  const present =
    presentRaw !== null && presentRaw !== '' ? Math.max(0, Math.min(5, Number(presentRaw))) : 5;
  const base = FAKE_OTHERS.filter((o) => o.id !== selfId);
  while (base.length < 5) {
    const n = base.length + 1;
    base.push({
      id: `seat-extra-${n}`,
      name: `漂流${n}`,
      look: (FAKE_OTHERS[base.length % FAKE_OTHERS.length] as ArrivalOther).look,
      arrived: false,
    });
  }
  const others = base.slice(0, 5).map((o, i) => ({ ...o, arrived: i < present }));
  const demo = q.params.get('demo') ?? '';
  const seed = q.seed ?? 1;
  const [arrived, setArrived] = useState<{ seats: ArrivalSeat[]; selfId: string } | null>(null);

  if (arrived && !props.onArrive) {
    return (
      <Day1Stage
        seats={arrived.seats}
        selfId={arrived.selfId}
        photos={[]}
        seed={seed}
        {...(demo ? { demo: '', preset: 'b01-empty', page: 0, sim: false } : {})}
      />
    );
  }
  return (
    <ArrivalStage
      selfId={selfId}
      others={others}
      seed={seed}
      onArrive={(r) => {
        props.onArrive?.(r.seats, r.selfId);
        if (!props.onArrive) setArrived({ seats: r.seats, selfId: r.selfId });
      }}
    />
  );
}
