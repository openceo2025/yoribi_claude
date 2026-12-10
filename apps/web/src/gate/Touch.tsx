// 触る面。画面いっぱいに、その案の見本画面（src/lab/style-a.tsx など）をそのまま載せる。
//
// 見本画面は指定を labQuery() で読む（labkit.ts）。ここでは globalThis.__labQuery に指定を置いてから
// 載せる。切り替えるたびに key を変えて載せ直す（前の Stage は見本画面の片付けで消える）。
// 切り替えの部品は上の端に小さく置く。canvas の上の、部品の無い所の縦のドラッグはそのまま見本画面へ届く。

import {
  Component,
  createElement,
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import { labFor, MODE_LABEL, MODES, PLAN_LABEL, PLANS, type View } from './route.ts';

type LabModule = { default: ComponentType };

// 載せるのは案の見本画面と、めくりの見本だけ（ほかの見本画面はビルドに入れない）
const modules = import.meta.glob<LabModule>([
  '../lab/style-*.tsx',
  '../lab/style-*/index.tsx',
  '../lab/pager.tsx',
]);
const NAME = /^\.\.\/lab\/([^/]+?)(?:\.tsx|\/index\.tsx)$/;
const labs = new Map<string, LazyExoticComponent<ComponentType>>(
  Object.entries(modules).flatMap(([path, load]) => {
    const name = NAME.exec(path)?.[1];
    return name ? [[name, lazy(load)] as const] : [];
  }),
);

interface LabGlobals {
  __labQuery?: string;
}
const g = globalThis as unknown as LabGlobals;

class Guard extends Component<{ children: ReactNode; name: string }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (this.state.failed) {
      return (
        <div className="touch-msg">
          <p>この画面は、いまは開けません（{this.props.name}）。</p>
        </div>
      );
    }
    return this.props.children;
  }
}

type Go = (v: View) => void;

export function Touch({ view, go }: { view: View; go: Go }) {
  const lab = labFor(view);
  const key = lab ? `${lab.name}?${lab.query}` : '';
  const Lab = lab ? labs.get(lab.name) : undefined;

  // 見本画面の useEffect より前に指定を置く（layout effect は子の useEffect より先に走る）
  const query = lab?.query ?? null;
  useLayoutEffect(() => {
    if (query === null) return;
    g.__labQuery = query;
    delete document.documentElement.dataset['ready'];
    return () => {
      delete g.__labQuery;
    };
  }, [key, query]);

  // Esc で閉じる
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') go({ kind: 'compare' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const plan = view.kind === 'touch' ? view.plan : null;
  const mode = view.kind === 'touch' ? view.mode : null;
  const where =
    view.kind === 'touch'
      ? `${PLAN_LABEL[view.plan].letter} ${PLAN_LABEL[view.plan].name}・${MODE_LABEL[view.mode]}`
      : 'めくりの見本';

  return (
    <div className="touch" role="dialog" aria-modal="true" aria-label={where} data-view={key}>
      <div className="touch-stage">
        {Lab && lab ? (
          <Guard key={key} name={lab.name}>
            <Suspense fallback={<div className="touch-msg">読み込み中</div>}>
              {createElement(Lab)}
            </Suspense>
          </Guard>
        ) : (
          <div className="touch-msg">
            <p>この画面は準備中です。</p>
          </div>
        )}
      </div>

      <div className="touch-bar">
        <div className="touch-group" role="group" aria-label="案">
          {plan ? (
            PLANS.map((p) => (
              <button
                key={p}
                type="button"
                className="chip"
                aria-pressed={p === plan}
                aria-label={`${PLAN_LABEL[p].letter} ${PLAN_LABEL[p].name}`}
                onClick={() => mode && go({ kind: 'touch', plan: p, mode })}
              >
                {PLAN_LABEL[p].letter}
              </button>
            ))
          ) : (
            <span className="touch-where">めくりの見本</span>
          )}
        </div>
        <div className="touch-group" role="group" aria-label="場面">
          {plan
            ? MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  className="chip"
                  aria-pressed={m === mode}
                  onClick={() => go({ kind: 'touch', plan, mode: m })}
                >
                  {MODE_LABEL[m]}
                </button>
              ))
            : null}
          <button type="button" className="chip close" onClick={() => go({ kind: 'compare' })}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
