// A・B・C を横に送る帯。指で横に送ると 1 枚ずつ止まる（scroll-snap）。
// 「前へ」「次へ」と、左右の矢印キー（いちばん画面の中ほどにある帯が動く。Compare.tsx）。

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { PLAN_LABEL, PLANS, type Plan } from './route.ts';

/** 矢印キーで動かすために、帯を登録しておく。 */
export interface StripHandle {
  el: HTMLElement;
  step: (d: 1 | -1) => void;
}
export const strips = new Set<StripHandle>();

export function Strip({
  title,
  label,
  children,
}: {
  title: string;
  /** 帯の識別（検査で使う） */
  label: string;
  children: (plan: Plan) => ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const goTo = useCallback((i: number) => {
    const el = scroller.current;
    const n = Math.max(0, Math.min(PLANS.length - 1, i));
    const child = el?.children[n];
    if (!el || !(child instanceof HTMLElement)) return;
    // 縦には動かさない（block: 'nearest'）
    child.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
  }, []);

  const indexRef = useRef(0);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const last = PLANS.length - 1;
    const nearest = () =>
      Math.max(0, Math.min(last, Math.round(el.scrollLeft / (el.clientWidth || 1))));
    // 念のための止め：指を離したあと、送りが境目の途中で止まったままなら、いちばん近い 1 枚へ寄せる。
    // ふだんはブラウザの scroll-snap が先に止めるので、これは動かない。
    // 1 回の指の動きで進むのは、触れたときの 1 枚から前後 1 枚まで。
    let touching = false;
    let from: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const align = () => {
      if (touching) return;
      const w = el.clientWidth || 1;
      const n = nearest();
      const i = from === null ? n : Math.max(from - 1, Math.min(from + 1, n));
      from = null;
      if (Math.abs(el.scrollLeft - i * w) > 1) el.scrollTo({ left: i * w, behavior: 'smooth' });
    };
    const later = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(align, ms);
    };
    const onScroll = () => {
      setIndex(nearest());
      if (!touching) later(200);
    };
    const onStart = () => {
      touching = true;
      from = nearest();
      clearTimeout(timer);
    };
    const onEnd = () => {
      touching = false;
      later(300);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    const handle: StripHandle = { el, step: (d) => goTo(indexRef.current + d) };
    strips.add(handle);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      strips.delete(handle);
    };
  }, [goTo]);

  const current = PLANS[index] ?? 'a';
  const cur = PLAN_LABEL[current];

  return (
    <section className="sec" data-strip={label}>
      <h2 className="sec-title pad">{title}</h2>
      <div className="strip-nav pad">
        <button
          type="button"
          className="slip nav-btn"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          aria-label="前の案へ"
        >
          ← 前へ
        </button>
        <div className="where" aria-live="polite">
          <span className="where-dots" aria-hidden="true">
            {PLANS.map((p, i) => (
              <span key={p} className={i === index ? 'dot on' : 'dot'}>
                {PLAN_LABEL[p].letter}
              </span>
            ))}
          </span>
          <span className="where-name" data-current={current}>
            {cur.letter} {cur.name}
          </span>
        </div>
        <button
          type="button"
          className="slip nav-btn"
          onClick={() => goTo(index + 1)}
          disabled={index === PLANS.length - 1}
          aria-label="次の案へ"
        >
          次へ →
        </button>
      </div>
      <div className="strip" ref={scroller} aria-label={`${title}：A・B・C を横に送る`}>
        {PLANS.map((p) => (
          <div className="slide" key={p} data-plan={p} aria-label={`${PLAN_LABEL[p].letter}`}>
            {children(p)}
          </div>
        ))}
      </div>
    </section>
  );
}
