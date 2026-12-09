import { describe, expect, it } from 'vitest';
import { GOALS, generatePlan, type PlanGoal, type PlanLevel } from './plans';
import { hrZones, paceZones, predictTime } from './predict';

describe('gerador de planos', () => {
  it('plano 0→30 min tem 9 semanas e 3 treinos por semana', () => {
    const p = generatePlan({ goal: 'iniciar', level: 'iniciante', daysPerWeek: 5 });
    expect(p.workouts).toHaveLength(27);
    expect(Math.max(...p.workouts.map((w) => w.dayOffset))).toBeLessThan(63);
  });
  const goals: PlanGoal[] = ['5k', '10k', '21k', '42k'];
  const levels: PlanLevel[] = ['iniciante', 'intermediario', 'avancado'];
  for (const g of goals) for (const l of levels) for (const d of [3, 4, 5, 6]) {
    it(`${g}/${l}/${d} dias: consistente`, () => {
      const p = generatePlan({ goal: g, level: l, daysPerWeek: d });
      const info = GOALS.find((x) => x.value === g)!;
      // um único treino de prova, no último dia, com a distância da prova
      const race = p.workouts.filter((w) => w.fields.workout_type === 'prova');
      expect(race).toHaveLength(1);
      expect(race[0].fields.distance_m).toBe(Math.round(info.raceM));
      expect(race[0].dayOffset).toBe(info.defWeeks * 7 - 1);
      // sem dois treinos no mesmo dia e todos dentro das semanas
      const days = p.workouts.map((w) => w.dayOffset);
      expect(new Set(days).size).toBe(days.length);
      // longão nunca passa da distância da prova (exceto 5k/10k, onde pode passar)
      const longs = p.workouts.filter((w) => w.fields.workout_type === 'longao').map((w) => w.fields.distance_m!);
      if (g === '42k' || g === '21k') expect(Math.max(...longs)).toBeLessThan(info.raceM);
      // volume cai na semana da prova
      const last = p.weeks[p.weeks.length - 1];
      const peak = Math.max(...p.weeks.slice(0, -1).map((w) => w.km));
      expect(last.km).toBeLessThanOrEqual(peak + info.raceM / 1000);
      expect(p.weeks[p.weeks.length - 2].km).toBeLessThan(peak + 0.01);
    });
  }
  it('maratona: longão de pico entre 28 e 36 km', () => {
    const p = generatePlan({ goal: '42k', level: 'intermediario', daysPerWeek: 4, weeks: 16 });
    const longs = p.workouts.filter((w) => w.fields.workout_type === 'longao').map((w) => w.fields.distance_m!);
    const mx = Math.max(...longs);
    expect(mx).toBeGreaterThanOrEqual(28000);
    expect(mx).toBeLessThanOrEqual(36000);
  });
  it('com tempo de 5 km traz ritmos; sem, não', () => {
    expect(generatePlan({ goal: '10k', level: 'iniciante', daysPerWeek: 3 }).workouts.every((w) => w.fields.planned_pace_s == null)).toBe(true);
    const p = generatePlan({ goal: '10k', level: 'iniciante', daysPerWeek: 3, ref5kS: 1800 });
    expect(p.workouts.some((w) => w.fields.planned_pace_s)).toBe(true);
    expect(p.paceNote).toMatch(/Riegel/);
  });
  it('5+ dias incluem treino de força', () => {
    const p = generatePlan({ goal: '10k', level: 'intermediario', daysPerWeek: 5 });
    expect(p.workouts.some((w) => w.fields.sport === 'forca')).toBe(true);
  });
});

describe('previsões', () => {
  it('Riegel: 5 km em 25:00 → 10 km ≈ 52:07', () => {
    expect(Math.round(predictTime(1500, 5000, 10000))).toBe(3127);
  });
  it('zonas de ritmo são crescentes e HR usa Karvonen', () => {
    const z = paceZones(300);
    for (let i = 1; i < z.length; i++) expect(z[i].fastS).toBeLessThan(z[i - 1].fastS);
    expect(hrZones(190)[0].fromBpm).toBe(95);
    expect(hrZones(190, 60)[0].fromBpm).toBe(125);
  });
});
