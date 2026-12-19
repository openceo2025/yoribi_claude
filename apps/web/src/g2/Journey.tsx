import { useCallback, useState, type ComponentType } from 'react';
import { transition, type Flow, type Seat, type island } from './flow.ts';
import { Today, dawnAfter } from '../../../../packages/art/src/day1/state.ts';

export interface ArrivalProps {
  onArrive: (seats: readonly Seat[], selfId: string) => void;
}

interface SceneProps {
  cast: ReturnType<typeof island>;
  active: boolean;
}

export interface DayProps extends SceneProps {
  today: Today;
  mode: 'day' | 'today';
  onNight: () => void;
  backToFire: () => void;
}

export interface NightProps extends SceneProps {
  openToday: () => void;
}

interface Scenes {
  Arrival: ComponentType<ArrivalProps>;
  Day: ComponentType<DayProps>;
  Night: ComponentType<NightProps>;
}

export function Journey({ Arrival, Day, Night }: Scenes) {
  // 写真・添え文は Day 自身が持つため、遷移側に複製しない。
  const [flow, setFlow] = useState<Flow<Today>>({ page: 'arrival' });
  const onArrive = useCallback<ArrivalProps['onArrive']>((seats, selfId) => {
    const today = new Today({ dawnAt: dawnAfter(Date.now()) });
    setFlow((s) => transition(s, { type: 'arrive', seats, selfId, today }));
  }, []);
  const onNight = useCallback(() => setFlow((s) => transition(s, { type: 'night' })), []);
  const openToday = useCallback(() => setFlow((s) => transition(s, { type: 'openToday' })), []);
  const backToFire = useCallback(() => setFlow((s) => transition(s, { type: 'backToFire' })), []);

  if (flow.page === 'arrival') return <Arrival onArrive={onArrive} />;
  const fire = flow.page === 'fire';
  return (
    <>
      <div hidden={fire} inert={fire} style={{ height: '100%' }}>
        <Day
          today={flow.today}
          cast={flow.cast}
          active={!fire}
          mode={flow.page === 'day' ? 'day' : 'today'}
          onNight={onNight}
          backToFire={backToFire}
        />
      </div>
      {flow.page !== 'day' && (
        <div hidden={!fire} inert={!fire} style={{ height: '100%' }}>
          <Night cast={flow.cast} active={fire} openToday={openToday} />
        </div>
      )}
    </>
  );
}
