/** Cálculos de GPS: distância, filtros de ruído, tempo em movimento, parciais por km e ganho de altitude. */
import type { TrackData, TrackSplit } from '../types/track';

export interface GeoPoint {
  lat: number;
  lng: number;
  /** epoch em ms */
  t: number;
  alt?: number | null;
  acc?: number | null;
  /** velocidade medida pelo GPS (Doppler), em m/s — mais confiável que a diferença entre posições */
  speed?: number | null;
}

export interface TrackState {
  pts: GeoPoint[];
  distance_m: number;
  moving_s: number;
  gain_m: number;
  splits: TrackSplit[];
  last: GeoPoint | null;
  /** distância e tempo em movimento no início do km atual */
  kmMark: { m: number; s: number };
  altRef: number | null;
  ignored: number;
  /** filtro de Kalman da posição (variância em m²) */
  kf: { lat: number; lng: number; v: number; t: number } | null;
  /** última precisão aceita (m) */
  lastAcc: number | null;
  /** última leitura com velocidade (Doppler) e metros percorridos (velocidade × tempo) desde o último ponto aceito */
  spd?: { t: number; v: number } | null;
  spdM?: number;
  /** diagnóstico: leituras recebidas, e distância só por posição (sem a correção por velocidade) */
  nraw?: number;
  dPos?: number;
}

export interface TrackOptions {
  maxAccuracyM: number; // descarta leituras piores que isso
  startAccuracyM: number; // o 1º ponto da rota exige um sinal melhor (evita começar com a posição errada)
  maxSpeedMs: number; // descarta saltos impossíveis
  minStepM: number; // ignora tremor parado
  stopSpeedMs: number; // abaixo disso o tempo não conta (pausa automática)
}
export const FOOT: TrackOptions = { maxAccuracyM: 20, startAccuracyM: 12, maxSpeedMs: 12, minStepM: 2.5, stopSpeedMs: 0.6 };
export const BIKE: TrackOptions = { maxAccuracyM: 20, startAccuracyM: 12, maxSpeedMs: 25, minStepM: 3.5, stopSpeedMs: 0.8 };

export const initTrack = (): TrackState => ({
  pts: [], distance_m: 0, moving_s: 0, gain_m: 0, splits: [], last: null, kmMark: { m: 0, s: 0 }, altRef: null, ignored: 0, kf: null, lastAcc: null,
});

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
export function haversine(a: Pick<GeoPoint, 'lat' | 'lng'>, b: Pick<GeoPoint, 'lat' | 'lng'>): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Após uma pausa: o próximo ponto não liga ao anterior (a distância parado/andando durante a pausa não conta). */
export const breakSegment = (s: TrackState): TrackState => ({ ...s, last: null, kf: null, spd: null, spdM: 0 });

/** Ruído de processo do filtro (m/s): o quanto a posição pode mudar sozinha entre leituras. */
const KF_Q = 2.5; // ~ velocidade de corrida: com valor menor o filtro "atrasa" e arredonda as curvas

/** Suaviza a posição com filtro de Kalman: leituras de má precisão pesam menos; reduz o "serrilhado" que infla a distância. */
function smooth(kf: TrackState['kf'], p: GeoPoint): { kf: NonNullable<TrackState['kf']>; pt: GeoPoint } {
  const acc = Math.max(3, p.acc ?? 10);
  if (!kf) return { kf: { lat: p.lat, lng: p.lng, v: acc * acc, t: p.t }, pt: p };
  const dt = Math.max(0, (p.t - kf.t) / 1000);
  const v = kf.v + dt * KF_Q * KF_Q; // incerteza cresce com o tempo
  const k = v / (v + acc * acc); // ganho: 1 = confia na leitura; ~0 = confia na estimativa
  const lat = kf.lat + k * (p.lat - kf.lat);
  const lng = kf.lng + k * (p.lng - kf.lng);
  return { kf: { lat, lng, v: (1 - k) * v, t: p.t }, pt: { ...p, lat, lng } };
}

/** Adiciona um ponto (função pura: devolve novo estado). */
export function addPoint(s0: TrackState, raw: GeoPoint, o: TrackOptions = FOOT): TrackState {
  // velocidade medida pelo GPS (Doppler) é bem mais precisa que a diferença entre posições: soma velocidade × tempo
  // entre TODAS as leituras (inclusive as que o filtro de posição descarta) para recuperar curvas e zigue-zague
  const validV = raw.speed != null && raw.speed >= 0 && raw.speed < o.maxSpeedMs;
  let spdM = s0.spdM ?? 0;
  if (validV && s0.spd) {
    const dtR = (raw.t - s0.spd.t) / 1000;
    if (dtR > 0 && dtR <= 6) spdM += ((s0.spd.v + raw.speed!) / 2) * dtR;
  }
  const s: TrackState = { ...s0, spd: validV ? { t: raw.t, v: raw.speed! } : null, spdM, nraw: (s0.nraw ?? 0) + 1 };
  if (raw.acc != null && raw.acc > o.maxAccuracyM) return { ...s, ignored: s.ignored + 1 };
  if (!s.last && !s.kf && raw.acc != null && raw.acc > o.startAccuracyM) return { ...s, ignored: s.ignored + 1 };
  const sm = smooth(s.kf, raw);
  const p = sm.pt;
  const accepted = { lastAcc: raw.acc ?? s.lastAcc, kf: sm.kf };
  if (!s.last) {
    return { ...s, ...accepted, pts: [...s.pts, p], last: p, altRef: p.alt ?? s.altRef };
  }
  const dt = (p.t - s.last.t) / 1000;
  if (dt <= 0) return { ...s, ignored: s.ignored + 1 };
  const d = haversine(s.last, p);
  const v = d / dt;
  if (v > o.maxSpeedMs) return { ...s, ignored: s.ignored + 1 };
  // salto incoerente com a velocidade medida pelo próprio GPS (Doppler): provável erro de posição
  if (raw.speed != null && raw.speed >= 0 && d > 20 && v > raw.speed * 3 + 3) return { ...s, ignored: s.ignored + 1 };
  // parado: o GPS informa velocidade ~0, ou o passo é menor que o erro esperado — não acumula tremor
  const stoppedByGps = raw.speed != null && raw.speed < 0.3 && d < 12;
  // só registra o passo quando o deslocamento supera o erro esperado do GPS: evita que o "serrilhado" some metros a mais
  if (stoppedByGps || d < Math.max(o.minStepM, 6, 1.2 * (raw.acc ?? 0))) return { ...s, ...accepted };

  const moving = raw.speed != null ? raw.speed >= o.stopSpeedMs : v >= o.stopSpeedMs;
  const next: TrackState = { ...s, ...accepted, pts: [...s.pts, p], last: p };
  // com velocidade do GPS: distância = velocidade × tempo (não infla com o tremor da posição nem corta curvas);
  // a posição só serve de trava contra falha do Doppler (aceita de 0,6× a 1,5× o deslocamento em reta)
  const inc = spdM > 0 ? Math.min(Math.max(spdM, d * 0.6), d * 1.5) : d;
  next.spdM = 0;
  next.dPos = (s.dPos ?? 0) + d;
  next.distance_m = s.distance_m + inc;
  const dMoving = moving ? dt : 0;
  next.moving_s = s.moving_s + dMoving;

  // parciais por km (tempo interpolado dentro do trecho)
  const splits = [...s.splits];
  let mark = s.kmMark;
  let cm = s.distance_m;
  let cs = s.moving_s;
  while (Math.floor(next.distance_m / 1000) > Math.floor(cm / 1000) && next.distance_m - mark.m >= 1000 - 1e-6) {
    const boundary = (Math.floor(cm / 1000) + 1) * 1000;
    const frac = (boundary - cm) / (next.distance_m - cm);
    const sAt = cs + frac * dMoving;
    const t = sAt - mark.s;
    splits.push({ km: splits.length + 1, distance_m: 1000, time_s: Math.round(t), pace_s: Math.round(t) });
    mark = { m: boundary, s: sAt };
    cm = boundary;
    cs = sAt;
    if (boundary > next.distance_m) break;
  }
  next.splits = splits;
  next.kmMark = mark;

  // altitude com histerese de 3 m (reduz ruído do barômetro/GPS)
  if (p.alt != null) {
    if (s.altRef == null) next.altRef = p.alt;
    else if (p.alt - s.altRef >= 3) { next.gain_m = s.gain_m + (p.alt - s.altRef); next.altRef = p.alt; }
    else if (s.altRef - p.alt >= 3) next.altRef = p.alt;
  }
  return next;
}

export const avgPaceS = (s: Pick<TrackState, 'distance_m' | 'moving_s'>): number | null =>
  s.distance_m >= 50 && s.moving_s > 0 ? s.moving_s / (s.distance_m / 1000) : null;

/** Ritmo atual: janela dos últimos ~`windowM` metros de trajeto. */
export function currentPaceS(s: TrackState, windowM = 100): number | null {
  const pts = s.pts;
  if (pts.length < 2) return null;
  let d = 0;
  for (let i = pts.length - 1; i > 0; i--) {
    d += haversine(pts[i - 1], pts[i]);
    if (d >= windowM) {
      const dt = (pts[pts.length - 1].t - pts[i - 1].t) / 1000;
      return dt > 0 ? dt / (d / 1000) : null;
    }
  }
  return null;
}

/** Guarda a rota de forma compacta (≤ maxPts pontos), pronta para workout_logs.track. */
export function toTrackData(s: TrackState, pausedS = 0, maxPts = 1200): TrackData {
  const pts = s.pts;
  const step = Math.max(1, Math.ceil(pts.length / maxPts));
  const t0 = pts[0]?.t ?? 0;
  const out: TrackData['pts'] = [];
  for (let i = 0; i < pts.length; i += step) {
    const p = pts[i];
    const row: [number, number, number, number?] = [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5, Math.round((p.t - t0) / 1000)];
    if (p.alt != null) row.push(Math.round(p.alt));
    out.push(row);
  }
  const last = pts[pts.length - 1];
  if (last && (pts.length - 1) % step !== 0) out.push([Math.round(last.lat * 1e5) / 1e5, Math.round(last.lng * 1e5) / 1e5, Math.round((last.t - t0) / 1000)]);
  return { v: 1, pts: out, splits: s.splits, paused_s: Math.round(pausedS) || undefined, dbg: { raw: s.nraw ?? 0, ign: s.ignored, pos_m: Math.round(s.dPos ?? 0), dist_m: Math.round(s.distance_m) } };
}

/** Converte a rota em pontos SVG (projeção simples, sem mapa de fundo). */
export function routeToSvg(pts: ReadonlyArray<ReadonlyArray<number | undefined>>, w = 300, h = 200, pad = 12): string {
  if (pts.length < 2) return '';
  const lat0 = pts.reduce((a, p) => a + p[0]!, 0) / pts.length;
  const kx = Math.cos(rad(lat0));
  const xs = pts.map((p) => p[1]! * kx);
  const ys = pts.map((p) => -p[0]!);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = Math.min((w - 2 * pad) / Math.max(1e-9, maxX - minX), (h - 2 * pad) / Math.max(1e-9, maxY - minY));
  const ox = (w - (maxX - minX) * sc) / 2;
  const oy = (h - (maxY - minY) * sc) / 2;
  return pts.map((_, i) => `${(ox + (xs[i] - minX) * sc).toFixed(1)},${(oy + (ys[i] - minY) * sc).toFixed(1)}`).join(' ');
}
