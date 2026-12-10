import { describe, expect, it } from 'vitest';
import { labFor, parseHash, viewHash } from './route.ts';

describe('gate route', () => {
  it('reads the faces from the hash', () => {
    expect(parseHash('')).toEqual({ kind: 'compare' });
    expect(parseHash('#compare')).toEqual({ kind: 'compare' });
    expect(parseHash('#b-night')).toEqual({ kind: 'touch', plan: 'b', mode: 'night' });
    expect(parseHash('#pager')).toEqual({ kind: 'pager' });
    expect(parseHash('#d-day')).toEqual({ kind: 'compare' });
    expect(parseHash('#a-day-x')).toEqual({ kind: 'compare' });
  });

  it('round-trips, using only letters, digits and hyphens', () => {
    for (const h of ['compare', 'pager', 'a-day', 'b-night', 'c-cast']) {
      const back = viewHash(parseHash(`#${h}`));
      expect(back).toBe(h);
      expect(back).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('maps each face to a lab and its query', () => {
    expect(labFor({ kind: 'compare' })).toBeNull();
    expect(labFor({ kind: 'touch', plan: 'a', mode: 'day' })).toEqual({
      name: 'style-a',
      query: '',
    });
    expect(labFor({ kind: 'touch', plan: 'c', mode: 'night' })?.query).toBe('demo=night');
    expect(labFor({ kind: 'touch', plan: 'b', mode: 'cast' })?.query).toBe('scene=cast');
    expect(labFor({ kind: 'pager' })?.name).toBe('pager');
  });
});
