import { lazy, type ComponentType } from 'react';
import { Journey, type ArrivalProps, type NightProps } from '../g2/Journey.tsx';
import { Day } from '../g2/Day.tsx';

// 並行作業中も、未提出のファイルで他の lab のビルドを止めない。
const scenes = import.meta.glob('./{arrival,night1}.tsx');
function scene<P>(name: string) {
  const load = scenes[`./${name}.tsx`];
  return load && lazy(load as () => Promise<{ default: ComponentType<P> }>);
}
const Arrival = scene<ArrivalProps>('arrival');
const Night = scene<NightProps>('night1');

export default function G2() {
  if (!Arrival || !Night) {
    const missing = [!Arrival && '漂着', !Night && '夜'].filter(Boolean);
    return <p className="dev-text">G2 接続待ち {missing.join('・')}</p>;
  }
  return <Journey Arrival={Arrival} Day={Day} Night={Night} />;
}
