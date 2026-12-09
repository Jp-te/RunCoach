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
    expect(s.distance_m).toBeGreaterThan(3190);
    expect(s.distance_m).toBeLessThan(3210);
    expect(s.splits).toHaveLength(3);
    s.splits.forEach((sp) => expect(Math.abs(sp.pace_s - 300)).toBeLessThanOrEqual(2));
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
});
