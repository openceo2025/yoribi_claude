// pick：設計空間の点で、いちばん手前の「操作対象」の Node を返す。

import { apply, invert } from './math.ts';
import type { Node, Scene } from './node.ts';

/**
 * (x, y) は設計空間の座標。Scene.update のあとで呼ぶ。
 * 描く順にたどり、当たった Node から親へさかのぼって最初の interactive な Node を候補にする。
 * 最後に描かれた（＝いちばん手前の）候補を返す。見えない Node と、その子は当たらない。
 */
export function pick(scene: Scene, x: number, y: number): Node | null {
  let found: Node | null = null;
  const visit = (node: Node) => {
    if (!node.visible || node.worldOpacity <= 0) return;
    const [lx, ly] = apply(invert(node.world), x, y);
    if (node.hitTest(lx, ly)) {
      const target = interactiveAncestor(node);
      if (target) found = target;
    }
    for (const c of node.sortedChildren()) visit(c);
  };
  for (const p of scene.sortedPlanes()) visit(p);
  return found;
}

function interactiveAncestor(node: Node): Node | null {
  for (let n: Node | null = node; n; n = n.parent) if (n.interactive) return n;
  return null;
}
