import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * src/lab/ に置いたファイルを /lab/<名前> として開けるようにする。
 *
 *   src/lab/foo.tsx        -> /lab/foo
 *   src/lab/bar/index.tsx  -> /lab/bar   （補助ファイルを同じフォルダに置きたいとき）
 *
 * 各ファイルは React コンポーネントを default export する。
 * ここ（共有のルーター定義）を編集する必要はない。
 */

type LabModule = { default: ComponentType };

const modules = import.meta.glob<LabModule>(['./lab/*.tsx', './lab/*/index.tsx']);

const NAME = /^\.\/lab\/([^/]+?)(?:\.tsx|\/index\.tsx)$/;

export const labs: ReadonlyMap<string, LazyExoticComponent<ComponentType>> = new Map(
  Object.entries(modules).flatMap(([path, load]) => {
    const name = NAME.exec(path)?.[1];
    return name ? [[name, lazy(load)] as const] : [];
  }),
);

export const labNames: readonly string[] = [...labs.keys()].sort();
