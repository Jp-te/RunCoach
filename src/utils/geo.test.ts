import { describe, expect, it } from 'vitest';
import { addPoint, avgPaceS, breakSegment, haversine, initTrack, routeToSvg, toTrackData, type GeoPoint } from './geo';

// ~0,00009° de latitude ≈ 10 m. Corrida a 5:00/km = 3,333 m/s
const DEG_PER_M = 1 / 111195;
function run(totalM: number, paceS = 300, stepM = 10, startT = 0, lat0 = -23.5): GeoPoint[] {
  const v = 1000 / paceS;
  const out: GeoPoint[] = [];
  for (let m = 0; m <= totalM; m += stepM) out.push({ lat: lat0 + m * DEG_PER_M, lng: -46.6, t: startT + (m / v) * 1000, alt: 760, acc: 5 });
  return out;
}
const feed = (pts: GeoPoint[]) => pts.reduce((s, p) => addPoint(s, p), initTrack());

describe('geo', () => {
  it('haversine: 1° de latitude ≈ 111,2 km', () => {
    expect(haversine({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111195, -2);
  });
  it('corrida de 3,2 km a 5:00/km: distância, ritmo e parciais', () => {
    const s = feed(run(3200));
    expect(s.distance_m).toBeGreaterThan(3170); // o filtro de suavização atrasa ~0,5% em reta
    expect(s.distance_m).toBeLessThan(3215);
    expect(s.splits).toHaveLength(3);
    s.splits.forEach((sp) => expect(Math.abs(sp.pace_s - 300)).toBeLessThanOrEqual(6));
    expect(Math.abs(avgPaceS(s)! - 300)).toBeLessThan(3);
  });
  it('ignora precisão ruim e saltos impossíveis', () => {
    let s = feed(run(100));
    const before = s.distance_m;
    s = addPoint(s, { lat: -23.4, lng: -46.6, t: s.last!.t + 1000, acc: 5 }); // salto de 10 km em 1 s
    s = addPoint(s, { lat: s.last!.lat + 0.0001, lng: -46.6, t: s.last!.t + 3000, acc: 80 });
    expect(s.distance_m).toBe(before);
    expect(s.ignored).toBe(2);
  });
  it('tremor parado não soma distância; tempo parado não conta', () => {
    let s = feed(run(100));
    const d = s.distance_m, m = s.moving_s;
    for (let i = 1; i <= 20; i++) s = addPoint(s, { lat: s.last!.lat + 0.00001 * (i % 2), lng: -46.6, t: s.last!.t + 2000, alt: 760, acc: 5 });
    expect(s.distance_m).toBeCloseTo(d, 0);
    expect(s.moving_s).toBeCloseTo(m, 0);
  });
  it('pausa: o deslocamento durante a pausa não conta', () => {
    let s = feed(run(500));
    const d = s.distance_m;
    s = breakSegment(s);
    s = addPoint(s, { lat: s.pts[s.pts.length - 1].lat + 0.01, lng: -46.6, t: s.pts[s.pts.length - 1].t + 600000, acc: 5 });
    expect(s.distance_m).toBe(d);
  });
  it('ganho de altitude com histerese', () => {
    const pts = run(1000, 300, 10).map((p, i) => ({ ...p, alt: 760 + Math.min(30, i * 0.5) + (i % 2) }));
    const s = feed(pts);
    expect(s.gain_m).toBeGreaterThan(20);
    expect(s.gain_m).toBeLessThan(40);
  });
  it('rota compacta cabe no limite do banco e vira SVG', () => {
    const s = feed(run(10000, 300, 5));
    const t = toTrackData(s, 0, 1200);
    expect(t.pts.length).toBeLessThanOrEqual(1202);
    expect(JSON.stringify(t).length).toBeLessThan(300000);
    expect(routeToSvg(t.pts).split(' ').length).toBe(t.pts.length);
  });

  describe('precisão com ruído de GPS', () => {
    // gerador pseudo-aleatório com semente (resultado reproduzível) + ruído normal (Box-Muller)
    const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
    const noisy = (totalM: number, sigmaM: number, acc: number, seed = 7) => {
      const r = rng(seed);
      return run(totalM, 300, 3.3333, 0).map((p) => ({
        ...p, acc,
        lat: p.lat + (gauss(r) * sigmaM) * DEG_PER_M,
        lng: p.lng + (gauss(r) * sigmaM) * DEG_PER_M,
      }));
    };
    it('5 km com erro de ±5 m a cada leitura: o filtro fica perto do real e o cálculo ingênuo não', () => {
      const pts = noisy(5000, 5, 8);
      let naive = 0;
      for (let i = 1; i < pts.length; i++) naive += haversine(pts[i - 1], pts[i]);
      const s = feed(pts);
      expect(naive).toBeGreaterThan(7000); // o ruído infla muito a distância
      expect(Math.abs(s.distance_m - 5000) / 5000).toBeLessThan(0.1);
    });
    it('parado com GPS tremendo por 5 min: quase nenhuma distância', () => {
      const r = rng(3);
      let s = initTrack();
      for (let i = 0; i < 300; i++) {
        s = addPoint(s, { lat: -23.5 + (gauss(r) * 4) * DEG_PER_M, lng: -46.6 + (gauss(r) * 4) * DEG_PER_M, t: i * 1000, acc: 8, speed: 0 });
      }
      expect(s.distance_m).toBeLessThan(30);
    });
    it('descarta leituras com precisão pior que 20 m', () => {
      const s = addPoint(initTrack(), { lat: -23.5, lng: -46.6, t: 0, acc: 35 });
      expect(s.pts).toHaveLength(0);
      expect(s.ignored).toBe(1);
    });
  });
});

describe('precisão extra', () => {
  it('não começa a rota com sinal fraco', () => {
    let s = initTrack();
    s = addPoint(s, { lat: -15.8, lng: -47.9, t: 0, acc: 18 });
    expect(s.pts.length).toBe(0);
    s = addPoint(s, { lat: -15.8, lng: -47.9, t: 1000, acc: 8 });
    expect(s.pts.length).toBe(1);
  });
  it('descarta salto incoerente com a velocidade do GPS', () => {
    let s = initTrack();
    s = addPoint(s, { lat: -15.8, lng: -47.9, t: 0, acc: 5, speed: 3 });
    const jump = addPoint(s, { lat: -15.8, lng: -47.8995, t: 2000, acc: 5, speed: 3 }); // ~54 m em 2 s
    expect(jump.distance_m).toBe(0);
    expect(jump.ignored).toBe(1);
  });
});
