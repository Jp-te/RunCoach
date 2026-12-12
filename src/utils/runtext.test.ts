import { describe, expect, it } from 'vitest';
import { kindOf, linesOf, parseAlternating, tokenize, zoneOf } from './runtext';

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
