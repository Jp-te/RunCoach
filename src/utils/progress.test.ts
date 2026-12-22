import { describe, expect, it } from 'vitest';
import { progressExercises, scaleLoad } from './strength';

describe('progressão de carga', () => {
  it('escala a carga e arredonda a 0,5 kg', () => {
    expect(scaleLoad('40 kg', 5)).toBe('42 kg');
    expect(scaleLoad('42,5', 5)).toBe('44,5');
    expect(scaleLoad('60kg', -40)).toBe('36kg');
  });
  it('mantém carga sem número', () => {
    expect(scaleLoad('corporal', 10)).toBe('corporal');
    expect(scaleLoad(null, 10)).toBeNull();
  });
  it('ajusta séries com mínimo de 1', () => {
    const r = progressExercises([{ name: 'Agachamento', sets: 3, reps: '10', load: '50', rest_s: 60, notes: null }, { name: 'Prancha', sets: 1, reps: '30s', load: null, rest_s: 30, notes: null }], -40, -1)!;
    expect(r[0]).toMatchObject({ sets: 2, load: '30' });
    expect(r[1]).toMatchObject({ sets: 1, load: null });
  });
});
