import { describe, expect, it } from 'vitest';
import { addPoint, initTrack, haversine, type GeoPoint, type TrackOptions, FOOT } from './geo';

const DEG = 1 / 111195;
function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
function gauss(r: () => number) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }
// trajeto verdadeiro: volta retangular com cantos arredondados + um quarteirão; velocidade ~2.7 m/s
function truePath(totalM: number, hz = 1) {
  const pts: { x: number; y: number; t: number; sp: number }[] = [];
  const W = 380, H = 260, Rr = 25; // retângulo com cantos arredondados
  const per = 2 * (W + H) - 8 * Rr + 2 * Math.PI * Rr;
  const seg = (d: number) => { // posição ao longo do perímetro
    d = d % per; const sL = [W - 2 * Rr, Math.PI * Rr / 2, H - 2 * Rr, Math.PI * Rr / 2, W - 2 * Rr, Math.PI * Rr / 2, H - 2 * Rr, Math.PI * Rr / 2];
    let x = Rr, y = 0, h = 0; // começa no topo à esquerda indo para leste
    for (let i = 0; i < 8; i++) {
      if (d <= sL[i]) {
        if (i % 2 === 0) { return { x: x + Math.cos(h) * d, y: y + Math.sin(h) * d }; }
        const a = d / Rr; const cx = x + Math.cos(h + Math.PI / 2) * Rr, cy = y + Math.sin(h + Math.PI / 2) * Rr;
        const ang = h - Math.PI / 2 + a; return { x: cx + Math.cos(ang) * Rr, y: cy + Math.sin(ang) * Rr };
      }
      d -= sL[i];
      if (i % 2 === 0) { x += Math.cos(h) * sL[i]; y += Math.sin(h) * sL[i]; } else { const a = Math.PI / 2; const cx = x + Math.cos(h + Math.PI / 2) * Rr, cy = y + Math.sin(h + Math.PI / 2) * Rr; const ang = h - Math.PI / 2 + a; x = cx + Math.cos(ang) * Rr; y = cy + Math.sin(ang) * Rr; h += Math.PI / 2; }
    }
    return { x, y };
  };
  const v = 2.7; let d = 0, t = 0;
  while (d < totalM) { const p = seg(d); pts.push({ ...p, t, sp: v }); d += v / hz; t += 1 / hz; }
  return pts;
}
function trueLen(p: { x: number; y: number }[]) { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return l; }
function gps(truth: ReturnType<typeof truePath>, sigma: number, seed: number, acc: number): GeoPoint[] {
  const r = rng(seed); let ex = 0, ey = 0; const out: GeoPoint[] = [];
  truth.forEach((p) => {
    ex = 0.9 * ex + Math.sqrt(1 - 0.81) * sigma * gauss(r); ey = 0.9 * ey + Math.sqrt(1 - 0.81) * sigma * gauss(r); // erro correlacionado
    const x = p.x + ex, y = p.y + ey;
    out.push({ lat: -15.8 + y * DEG, lng: -47.9 + x * DEG / Math.cos(15.8 * Math.PI / 180), t: 1.7e12 + p.t * 1000, alt: 1000, acc, speed: Math.max(0, p.sp + 0.15 * gauss(r)) });
  });
  return out;
}
function errPct(sigma: number, acc: number, opt: TrackOptions = FOOT, withSpeed = true) {
  const errs: number[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    const tr = truePath(3090); const L = trueLen(tr);
    let s = initTrack(); gps(tr, sigma, seed * 7, acc).forEach((p) => { s = addPoint(s, withSpeed ? p : { ...p, speed: null }, opt); });
    errs.push((s.distance_m / L - 1) * 100);
  }
  return errs.reduce((a, b) => a + b) / errs.length;
}

describe('precisão da distância por GPS (simulação de 3,1 km com curvas e ruído)', () => {
  it('com velocidade do GPS (iPhone/Android): erro menor que 2%', () => {
    for (const [sg, ac] of [[2, 5], [4, 8], [6, 10]] as const) expect(Math.abs(errPct(sg, ac))).toBeLessThan(2);
  });
  it('sem velocidade do GPS: erro menor que 4%', () => {
    for (const [sg, ac] of [[2, 5], [4, 8], [6, 10]] as const) expect(Math.abs(errPct(sg, ac, FOOT, false))).toBeLessThan(4);
  });
  it('parado com tremor não soma distância', () => {
    const r = rng(99); let s = initTrack();
    for (let i = 0; i < 120; i++) s = addPoint(s, { lat: -15.8 + 4 * gauss(r) * DEG, lng: -47.9 + 4 * gauss(r) * DEG, t: 1.7e12 + i * 1000, acc: 8, speed: 0 });
    expect(s.distance_m).toBeLessThan(5);
  });
});
void haversine;
