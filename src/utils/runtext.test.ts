import { describe, expect, it } from 'vitest';
import { kindOf, linesOf, parseAlternating, parseSteps, tokenize, zoneOf } from './runtext';

describe('treino de corrida em texto', () => {
  it('lê o ciclo trote/caminhada e monta a linha do tempo', () => {
    const a = parseAlternating("28 min alternando: 4' trote Z2 + 1' caminhada rápida")!;
    expect(a.total).toBe(28);
    expect(a.cycle.map((c) => [c.minutes, c.kind])).toEqual([[4, 'run'], [1, 'walk']]);
    expect(a.timeline.reduce((n, s) => n + s.minutes, 0)).toBe(28);
    expect(a.cycles).toBe(5.6);
    expect(a.timeline[a.timeline.length - 1].minutes).toBe(3); // sobra de 3 min do último trote
  });
  it('não inventa estrutura quando o texto é livre', () => {
    expect(parseAlternating('Correr 30 minutos leve')).toBeNull();
    expect(parseAlternating('10 min: trote contínuo')).toBeNull();
    expect(parseAlternating(null)).toBeNull();
  });
  it('reconhece zonas, tipos e destaca números', () => {
    expect(zoneOf("4' trote Z2")).toBe(2);
    expect(zoneOf('trote leve')).toBeNull();
    expect(kindOf('caminhada rápida')).toBe('walk');
    expect(kindOf('tiro forte')).toBe('fast');
    expect(tokenize("4' trote Z2 + 400m a 5:30/km").filter((t) => t.t !== 'text').map((t) => t.v)).toEqual(["4'", 'Z2', '400m', '5:30/km']);
    expect(linesOf('1. Aquecer\n\n- Correr')).toEqual(['Aquecer', 'Correr']);
  });
});

describe('parseSteps', () => {
  it('monta a linha do tempo de um treino em etapas', () => {
    const p = parseSteps("5' caminhada + 4x (5' trote Z2 / 1' caminhada) + 5' solto")!;
    expect(p.total).toBe(34);
    expect(p.timeline).toHaveLength(10);
    expect(p.timeline[0].kind).toBe('walk');
    expect(p.timeline[1].kind).toBe('run');
    expect(p.timeline[2].kind).toBe('walk');
  });
  it('ignora texto livre', () => {
    expect(parseSteps('Correr leve')).toBeNull();
  });
});

import { advanceGuide, buildGuide, parseRestMinutes } from './runtext';
describe('buildGuide', () => {
  it('tiros por distância com aquecimento, pausa e desaquecimento', () => {
    const g = buildGuide({ main_part: "8' trote leve + 3x 400m em Z4 (1'40\"–1'45\") | Pausa: 1'30\" + 5' solto" })!;
    expect(g.hasDistance).toBe(true);
    expect(g.segs.map((s) => s.kind)).toEqual(['run', 'fast', 'rest', 'fast', 'rest', 'fast', 'run']);
    expect(g.segs[1]).toMatchObject({ meters: 400, rep: 1, reps: 3 });
    expect(g.segs[2].minutes).toBe(1.5);
  });
  it('simulado: aquecimento + distância', () => {
    const g = buildGuide({ main_part: "SIMULADO 1: Aquec. 10' + 2.400m (Meta: 13'30\"–14'00\")" })!;
    expect(g.segs[0]).toMatchObject({ minutes: 10 });
    expect(g.segs[1]).toMatchObject({ meters: 2400, kind: 'fast' });
  });
  it('contínuo por tempo e por distância planejada', () => {
    expect(buildGuide({ main_part: '28 min corrida contínua em Z2' })!.segs[0].minutes).toBe(28);
    expect(buildGuide({ main_part: 'Rodagem leve', distance_m: 5000 })!.segs[0].meters).toBe(5000);
    expect(buildGuide({ main_part: 'Livre' })).toBeNull();
  });
  it('mantém o guia por tempo existente', () => {
    expect(buildGuide({ main_part: "25 min alternando: 3' trote Z2 + 1' caminhada rápida" })!.hasDistance).toBe(false);
  });
  it('pausas', () => {
    expect(parseRestMinutes("1'30\"")).toBe(1.5);
    expect(parseRestMinutes('60–90s')).toBe(1.5);
    expect(parseRestMinutes('2 min')).toBe(2);
    expect(parseRestMinutes('livre')).toBeNull();
  });
});
describe('advanceGuide', () => {
  const g = buildGuide({ main_part: "5' trote + 2x 400m | Pausa: 1'" })!;
  it('avança por tempo e depois por distância', () => {
    let st = { idx: 0, t0: 0, d0: 0 };
    st = advanceGuide(g.segs, st, 4, 600);
    expect(st.idx).toBe(0);
    st = advanceGuide(g.segs, st, 5.2, 700);
    expect(st.idx).toBe(1);
    st = advanceGuide(g.segs, st, 7, 1000); // 300 m do tiro
    expect(st.idx).toBe(1);
    st = advanceGuide(g.segs, st, 7.5, 1110); // 410 m
    expect(st.idx).toBe(2);
  });
});
