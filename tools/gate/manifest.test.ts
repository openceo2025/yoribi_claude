import { describe, expect, it } from 'vitest';
import { buildManifest, LIMITS, packBatches, type FileEntry } from './manifest.ts';

const file = (as: string, bytes = 1000): FileEntry => ({
  as,
  path: `apps/web/dist-gate/${as}`,
  bytes,
});

describe('gate manifest', () => {
  it('fits in one publish when small, with index.html first', () => {
    const files = [file('assets/a.js'), file('assets/f-1.woff2'), file('index.html')];
    const b = packBatches(files);
    expect(b).toHaveLength(1);
    expect(b[0]?.files[0]?.as).toBe('index.html');
    expect(b[0]?.files.at(-1)?.as).toBe('assets/f-1.woff2');
  });

  it('splits past 256 files, fonts last, index.html in the first batch', () => {
    const fonts = Array.from({ length: 300 }, (_, i) => file(`assets/f-${i}.woff2`));
    const files = [...fonts, file('assets/gate.js'), file('assets/x.png'), file('index.html')];
    const m = buildManifest('apps/web/dist-gate', files);
    expect(m.count).toBe(303);
    expect(m.publishes).toBe(2);
    expect(m.batches.every((b) => b.count <= LIMITS.filesPerPublish)).toBe(true);
    const first = m.batches[0]?.files.map((f) => f.as) ?? [];
    expect(first.slice(0, 3)).toEqual(['index.html', 'assets/gate.js', 'assets/x.png']);
    expect(m.batches.flatMap((b) => b.files)).toHaveLength(303);
  });

  it('splits by total bytes and reports files that can never fit', () => {
    const mb = 1024 * 1024;
    const files = [
      file('index.html'),
      file('a.mp4', 30 * mb),
      file('b.mp4', 30 * mb),
      file('c.mp4', 30 * mb),
      file('huge.mp4', 40 * mb),
    ];
    const m = buildManifest('x', files);
    expect(m.tooLarge.map((f) => f.as)).toEqual(['huge.mp4']);
    expect(m.batches.every((b) => b.bytes <= LIMITS.bytesPerPublish)).toBe(true);
    expect(m.publishes).toBe(2);
  });
});
