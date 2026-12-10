// 見比べる面。縦にスクロールする普通のページ。場面ごとに A・B・C を横に送る帯。

import { useEffect, useState } from 'react';
import { media, mock, overview, type GateMedia } from 'virtual:gate-media';
import { PLAN_LABEL, PLANS, type Plan, type View } from './route.ts';
import { Strip, strips, type StripHandle } from './Strip.tsx';

interface Section {
  key: string;
  title: string;
  file: string;
}

const SECTIONS: Section[] = [
  { key: 'cast', title: '六人', file: 'cast.png' },
  { key: 'day1', title: '昼 1（置く前）', file: 'day1.png' },
  { key: 'day1-after', title: '昼 1（満ちたあと）', file: 'day1-after.png' },
  { key: 'day2', title: '昼 2', file: 'day2.png' },
  { key: 'night', title: '夜', file: 'night.png' },
  { key: 'night-wide', title: '夜（島全体）', file: 'night-wide.png' },
  { key: 'flick', title: 'めくり（動画）', file: 'flick.mp4' },
  { key: 'place', title: '写真を置く（動画）', file: 'place.mp4' },
  { key: 'night-video', title: '夜（動画）', file: 'night.mp4' },
];

type Go = (v: View) => void;

function Pending({
  plan,
  file,
  note = 'まだ届いていません',
}: {
  plan: Plan;
  file: string;
  note?: string;
}) {
  const l = PLAN_LABEL[plan];
  return (
    <div className="pending" data-pending={`${plan}/${file}`}>
      <span className="pending-head">準備中</span>
      <span className="pending-note">
        {l.letter} {l.name}の {file}
        <br />
        {note}
      </span>
    </div>
  );
}

function Picture({ plan, file, m }: { plan: Plan; file: string; m: GateMedia }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <Pending plan={plan} file={file} note="読み込めませんでした" />;
  const l = PLAN_LABEL[plan];
  return (
    <img
      className="shot"
      src={m.url}
      alt={`${l.letter} ${l.name}`}
      loading="lazy"
      decoding="async"
      {...(m.w && m.h ? { width: m.w, height: m.h } : {})}
      onError={() => setBroken(true)}
    />
  );
}

function Movie({ plan, file, m }: { plan: Plan; file: string; m: GateMedia }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <Pending plan={plan} file={file} note="読み込めませんでした" />;
  return (
    <video
      className="shot"
      src={m.url}
      controls
      playsInline
      muted
      loop
      preload="metadata"
      onError={() => setBroken(true)}
    />
  );
}

function Slide({ plan, section, go }: { plan: Plan; section: Section; go: Go }) {
  const m = media[plan][section.file] ?? null;
  const l = PLAN_LABEL[plan];
  return (
    <>
      <div className="slide-head pad">
        <span className="tag">
          <b>{l.letter}</b> {l.name}
        </span>
        <button
          type="button"
          className="slip try"
          onClick={() =>
            go({
              kind: 'touch',
              plan,
              mode: section.key.startsWith('night')
                ? 'night'
                : section.key === 'cast'
                  ? 'cast'
                  : 'day',
            })
          }
        >
          触ってみる
        </button>
      </div>
      <div className="frame">
        {m === null ? (
          <Pending plan={plan} file={section.file} />
        ) : section.file.endsWith('.mp4') ? (
          <Movie plan={plan} file={section.file} m={m} />
        ) : (
          <Picture plan={plan} file={section.file} m={m} />
        )}
      </div>
    </>
  );
}

export function Compare({ go, hidden }: { go: Go; hidden: boolean }) {
  // 左右の矢印キー：画面のいちばん中ほどにある帯を 1 枚送る
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const mid = window.innerHeight / 2;
      let best: { d: number; s: StripHandle } | null = null;
      for (const s of strips) {
        const r = s.el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) continue;
        const d = Math.abs((r.top + r.bottom) / 2 - mid);
        if (!best || d < best.d) best = { d, s };
      }
      if (!best) return;
      e.preventDefault();
      best.s.step(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hidden]);

  return (
    <main className="page" inert={hidden} aria-hidden={hidden}>
      <header className="intro pad">
        <h1 className="title">絵の方向 3 案</h1>
        <p>
          {
            '同じ場面を 3 つの絵柄で作りました。場面ごとに横へ送って見比べ、「触ってみる」で指でめくってみてください。どの案が近いか、混ぜたい所（たとえば「A の色で C の形」）があれば、それも教えてください。'
          }
        </p>
        {mock ? (
          <p className="mock-note">（いま見えている絵は、確認のための仮のものです）</p>
        ) : null}
        <div className="plan-row">
          {PLANS.map((p) => (
            <button
              key={p}
              type="button"
              className="slip plan-btn"
              onClick={() => go({ kind: 'touch', plan: p, mode: 'day' })}
            >
              <b>{PLAN_LABEL[p].letter}</b>
              <span>{PLAN_LABEL[p].name}</span>
              <small>触ってみる</small>
            </button>
          ))}
        </div>
      </header>

      {SECTIONS.map((s) => (
        <Strip key={s.key} title={s.title} label={s.key}>
          {(plan) => <Slide plan={plan} section={s} go={go} />}
        </Strip>
      ))}

      <footer className="outro pad">
        <h2 className="sec-title">前の画面</h2>
        <p className="small">参考に。前の実装の画面です。</p>
        {overview ? (
          <img
            className="old"
            src={overview.url}
            alt="前の実装の画面"
            loading="lazy"
            decoding="async"
            {...(overview.w && overview.h ? { width: overview.w, height: overview.h } : {})}
          />
        ) : null}
        <p className="small">
          <button type="button" className="link" onClick={() => go({ kind: 'pager' })}>
            めくりの見本（確認用の仮の画面）を開く
          </button>
        </p>
      </footer>
    </main>
  );
}
