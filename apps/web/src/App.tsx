import { Suspense, type ComponentType } from 'react';
import { Home } from './Home.tsx';
import { labNames, labs } from './labs.ts';

/**
 * 開発用の素朴な振り分け。製品の画面遷移ではない。
 * ページを開いたときの URL で一度だけ決める（画面内での遷移はまだない）。
 */
function resolvePage(pathname: string): ComponentType {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return Home;
  if (path === '/lab') return LabIndex;
  const name = /^\/lab\/([^/]+)$/.exec(path)?.[1];
  const lab = name ? labs.get(decodeURIComponent(name)) : undefined;
  return lab ?? (() => <p className="dev-text">not found: {path}</p>);
}

const Page = resolvePage(window.location.pathname);

export function App() {
  return (
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  );
}

function LabIndex() {
  return (
    <ul className="dev-text">
      {labNames.map((name) => (
        <li key={name}>
          <a href={`/lab/${name}`}>{name}</a>
        </li>
      ))}
    </ul>
  );
}
