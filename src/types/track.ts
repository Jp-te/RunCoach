/** Percurso gravado por GPS (compacto): pontos [lat, lng, segundos desde o início, altitude?]. */
export interface TrackSplit {
  km: number; // nº do trecho (1, 2, ...); o último pode ser parcial
  distance_m: number;
  time_s: number;
  pace_s: number;
}
export interface TrackData {
  v: 1;
  pts: [number, number, number, number?][];
  splits: TrackSplit[];
  paused_s?: number;
  /** diagnóstico do GPS: leituras, descartadas, distância só por posição e distância final */
  dbg?: { raw: number; ign: number; pos_m: number; dist_m: number; adj_m?: number };
}
