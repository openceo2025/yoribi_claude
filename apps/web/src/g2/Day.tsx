import { Day1Stage } from '../lab/day1.tsx';
import type { DayProps } from './Journey.tsx';
import { DAY1_BEAT_IDS } from '../../../../packages/art/src/day1/state.ts';

export function Day({ active, cast, mode, today, onNight, backToFire }: DayProps) {
  // 火の間は canvas とキー入力を停止。再訪時は同じ Today の未投稿の場面へ。
  if (!active) return null;
  const scroll = mode === 'today';
  const firstMissing = DAY1_BEAT_IDS.findIndex(
    (id) => today.isOpen(id) && !today.postOf(id, cast.selfId),
  );
  return (
    <>
      <Day1Stage
        {...cast}
        photos={[]}
        today={today}
        progress={scroll ? Math.max(0, firstMissing) : 0}
        sim={!scroll}
        onNight={scroll ? backToFire : onNight}
      />
      {scroll && (
        <button
          type="button"
          onClick={backToFire}
          style={{
            position: 'fixed',
            top: 'max(10px, env(safe-area-inset-top))',
            right: 12,
            minHeight: 44,
            padding: '0 16px',
            color: '#462d24',
            background: '#fff4d9',
            border: '1px solid #8c6042',
            borderRadius: 6,
            font: '600 16px "Klee One", serif',
          }}
        >
          火へ戻る
        </button>
      )}
    </>
  );
}
