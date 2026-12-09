import { useEffect, useRef } from 'react';

export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/**
 * 画面いっぱい（100dvh、スクロールなし）の canvas。
 * 大きさが変わるたびに devicePixelRatio に合わせて描き直す。
 */
export function FullCanvas({ draw }: { draw: Draw }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(ctx, width, height);
    };

    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [draw]);

  return <canvas ref={ref} className="full-canvas" />;
}
