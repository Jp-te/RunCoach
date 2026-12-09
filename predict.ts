/** Previsão de provas, zonas de ritmo e de frequência cardíaca. Estimativas — não substituem avaliação profissional. */

export const RACES: { key: string; label: string; m: number }[] = [
  { key: '1k', label: '1 km', m: 1000 },
  { key: '3k', label: '3 km', m: 3000 },
  { key: '5k', label: '5 km', m: 5000 },
  { key: '10k', label: '10 km', m: 10000 },
  { key: '15k', label: '15 km', m: 15000 },
  { key: '21k', label: 'Meia maratona (21,0975 km)', m: 21097.5 },
  { key: '42k', label: 'Maratona (42,195 km)', m: 42195 },
];

/** Fórmula de Riegel: t2 = t1 × (d2/d1)^1,06. */
export function predictTime(knownTimeS: number, knownDistM: number, targetDistM: number): number {
  return knownTimeS * Math.pow(targetDistM / knownDistM, 1.06);
}
export const pacePerKm = (timeS: number, distM: number) => timeS / (distM / 1000);

export interface PaceZone {
  key: string;
  label: string;
  /** limites em s/km: de (mais rápido) a (mais lento) */
  fastS: number;
  slowS: number;
  hint: string;
}
/** Zonas de ritmo derivadas do ritmo de 5 km (multiplicadores usuais de treino; referência, não verdade absoluta). */
export function paceZones(pace5kS: number): PaceZone[] {
  const z = (key: string, label: string, a: number, b: number, hint: string): PaceZone => ({
    key, label, fastS: Math.round(pace5kS * a), slowS: Math.round(pace5kS * b), hint,
  });
  return [
    z('z1', 'Z1 · Recuperação / caminhada-corrida', 1.32, 1.5, 'Muito leve, conversa fácil.'),
    z('z2', 'Z2 · Leve / longão', 1.2, 1.32, 'Confortável, dá para conversar frases inteiras.'),
    z('z3', 'Z3 · Moderado / maratona', 1.1, 1.2, 'Firme e sustentável por muito tempo.'),
    z('z4', 'Z4 · Limiar (tempo run)', 1.04, 1.09, 'Desconfortável mas controlado; frases curtas.'),
    z('z5', 'Z5 · Intervalado (5 km)', 0.96, 1.01, 'Forte; tiros de 400 m a 1 km.'),
    z('z6', 'Z6 · Velocidade / tiros curtos', 0.85, 0.94, 'Muito forte; tiros de 100–300 m com pausa longa.'),
  ];
}

export interface HrZone {
  key: string;
  label: string;
  fromBpm: number;
  toBpm: number;
  hint: string;
}
/** Zonas por % da FC máxima (modelo de 5 zonas). Se informar a FC de repouso, usa Karvonen (reserva). */
export function hrZones(maxHr: number, restHr?: number): HrZone[] {
  const bounds: [number, number, string, string][] = [
    [0.5, 0.6, 'Z1 · Muito leve', 'Aquecimento e recuperação.'],
    [0.6, 0.7, 'Z2 · Leve (base aeróbica)', 'Corridas leves e longões.'],
    [0.7, 0.8, 'Z3 · Moderado', 'Ritmo de maratona / aeróbico forte.'],
    [0.8, 0.9, 'Z4 · Forte (limiar)', 'Tempo run e intervalos longos.'],
    [0.9, 1.0, 'Z5 · Máximo', 'Tiros curtos e esforços máximos.'],
  ];
  const at = (p: number) => Math.round(restHr != null ? restHr + (maxHr - restHr) * p : maxHr * p);
  return bounds.map(([a, b, label, hint], i) => ({ key: `h${i + 1}`, label, fromBpm: at(a), toBpm: at(b), hint }));
}
/** FC máxima estimada (Tanaka: 208 − 0,7 × idade). Só uma estimativa. */
export const estimateMaxHr = (age: number) => Math.round(208 - 0.7 * age);

/** Tempo de prova -> texto "h:mm:ss" / "mm:ss". */
export function formatClock(totalS: number): string {
  const s = Math.round(totalS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}
export const formatPaceS = (p: number) => `${Math.floor(p / 60)}:${String(Math.round(p % 60)).padStart(2, '0')}`;
