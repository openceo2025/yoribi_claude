import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Compare } from './Compare.tsx';
import { parseHash, viewHash, type View } from './route.ts';
import { Touch } from './Touch.tsx';

function readHash(): View {
  try {
    return parseHash(location.hash);
  } catch {
    return { kind: 'compare' };
  }
}

export function Gate() {
  const [view, setView] = useState<View>(readHash);

  useEffect(() => {
    const onHash = () => setView(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = useCallback((v: View) => {
    setView(v);
    try {
      // 戻るボタンで前の面へ戻れるように、hash を変える（同じ名前の id は置かない＝飛ばない）
      if (location.hash.replace(/^#/, '') !== viewHash(v)) location.hash = viewHash(v);
    } catch {
      // hash を変えられない枠の中でも、面の切り替えは動く
    }
  }, []);

  const touching = view.kind !== 'compare';

  // 触る面の間は下のページを止める。overflow: hidden で縦の位置が失われるので、覚えて戻す
  const savedY = useRef(0);
  useLayoutEffect(() => {
    const html = document.documentElement;
    if (touching) {
      savedY.current = window.scrollY;
      html.classList.add('touch-open');
      for (const v of document.querySelectorAll('video')) v.pause();
    } else if (html.classList.contains('touch-open')) {
      html.classList.remove('touch-open');
      window.scrollTo(0, savedY.current);
    }
  }, [touching]);

  return (
    <>
      <Compare go={go} hidden={touching} />
      {touching ? <Touch view={view} go={go} /> : null}
    </>
  );
}
