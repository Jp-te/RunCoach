import { describe, expect, it } from 'vitest';
import { bestEstimates, cleanExercises, defaultReps, doneSets, estimate1RM, lastLoads, newRecords, parseLoadKg, parseRepRange, seedEntries, volumeKg } from './strength';
import type { StrengthEntry } from '../types';

const entry = (name: string, sets: [number, number, boolean][]): StrengthEntry => ({ name, sets: sets.map(([reps, load_kg, done]) => ({ reps, load_kg, done })) });

describe('musculação', () => {
  it('interpreta repetições e carga', () => {
    expect(parseRepRange('10')).toEqual([10, 10]);
    expect(parseRepRange('8-12')).toEqual([8, 12]);
    expect(parseRepRange('12–8')).toEqual([8, 12]);
    expect(parseRepRange('30s')).toBeNull();
    expect(defaultReps('8-12')).toBe(8);
    expect(parseLoadKg('40 kg')).toBe(40);
    expect(parseLoadKg('42,5kg')).toBe(42.5);
    expect(parseLoadKg('corporal')).toBeNull();
    expect(parseLoadKg(null)).toBeNull();
  });
  it('valida exercícios do professor', () => {
    const base = { name: 'Supino', sets: 3, reps: '10', load: null, rest_s: 60, notes: null };
    expect('exercises' in cleanExercises([{ ...base, name: ' Supino reto ', load: ' 40 kg ' }])).toBe(true);
    expect('error' in cleanExercises([{ ...base, name: '  ' }])).toBe(true);
    expect('error' in cleanExercises([{ ...base, sets: 0 }])).toBe(true);
    expect('error' in cleanExercises([{ ...base, sets: NaN }])).toBe(true);
    expect('error' in cleanExercises([{ ...base, reps: '' }])).toBe(true);
    expect('error' in cleanExercises([{ ...base, rest_s: 5000 }])).toBe(true);
  });
  it('pré-preenche séries com plano ou última carga', () => {
    const e = seedEntries([{ name: 'Agachamento', sets: 3, reps: '8-10', load: '60 kg', rest_s: 90, notes: null }, { name: 'Stiff', sets: 2, reps: '10', load: null, rest_s: null, notes: null }], { stiff: 50 });
    expect(e[0].sets).toHaveLength(3);
    expect(e[0].sets[0]).toEqual({ reps: 8, load_kg: 60, done: false });
    expect(e[1].sets[0].load_kg).toBe(50);
  });
  it('calcula séries feitas e volume só das séries marcadas', () => {
    const s = [entry('A', [[10, 40, true], [10, 40, true], [8, 40, false]]), entry('Flexão', [[15, 0, true]])];
    expect(doneSets(s)).toBe(3);
    expect(volumeKg(s)).toBe(800);
  });
  it('estima 1RM (Epley) e ignora séries longas', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 10)).toBe(133.3);
    expect(estimate1RM(100, 20)).toBeNull();
    expect(estimate1RM(0, 5)).toBeNull();
  });
  it('acha a última carga e detecta recordes só com histórico', () => {
    const logs = [
      { log_date: '2026-12-01', strength: [entry('Supino', [[10, 40, true]])] },
      { log_date: '2026-12-08', strength: [entry('Supino', [[8, 45, true], [8, 50, false]])] },
    ];
    expect(lastLoads(logs)).toEqual({ supino: 45 });
    const prior = bestEstimates(logs, '2026-12-11');
    expect(newRecords([entry('Supino', [[8, 50, true]])], prior)).toEqual(['Supino']);
    expect(newRecords([entry('Supino', [[8, 40, true]])], prior)).toEqual([]);
    expect(newRecords([entry('Remada', [[8, 50, true]])], prior)).toEqual([]); // sem histórico: não é "recorde"
  });
});
