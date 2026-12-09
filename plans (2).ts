/**
 * Gerador de planos de treino prontos (do iniciante à maratona).
 * São MODELOS GENÉRICOS de periodização (progressão do longão, semana de recuperação, polimento) —
 * não são conteúdo de nenhuma marca e não substituem avaliação médica nem o ajuste do professor.
 */
import type { WorkoutFields } from '../types';
import type { PlannedWorkout } from './planParser';
import { RACES, formatPaceS, paceZones, predictTime } from './predict';

export type PlanGoal = 'iniciar' | '5k' | '10k' | '21k' | '42k';
export type PlanLevel = 'iniciante' | 'intermediario' | 'avancado';

export interface PlanOptions {
  goal: PlanGoal;
  level: PlanLevel;
  daysPerWeek: number; // 3–6
  weeks?: number;
  /** Tempo recente de 5 km (s) — opcional; com ele o plano traz ritmos. */
  ref5kS?: number | null;
}

export const GOALS: { value: PlanGoal; label: string; raceM: number; minWeeks: number; maxWeeks: number; defWeeks: number; taper: number; prereq: string }[] = [
  { value: 'iniciar', label: 'Começar a correr (0 → 30 min)', raceM: 5000, minWeeks: 9, maxWeeks: 9, defWeeks: 9, taper: 0, prereq: 'Nenhum. Liberação médica para atividade física recomendada.' },
  { value: '5k', label: '5 km', raceM: 5000, minWeeks: 6, maxWeeks: 16, defWeeks: 8, taper: 1, prereq: 'Conseguir correr 20–30 min contínuos.' },
  { value: '10k', label: '10 km', raceM: 10000, minWeeks: 8, maxWeeks: 18, defWeeks: 10, taper: 1, prereq: 'Conseguir correr 5 km (cerca de 30–40 min) com conforto.' },
  { value: '21k', label: 'Meia maratona (21 km)', raceM: 21097.5, minWeeks: 10, maxWeeks: 20, defWeeks: 12, taper: 2, prereq: 'Correr 10 km e treinar há pelo menos 3 meses, 3×/semana.' },
  { value: '42k', label: 'Maratona (42 km)', raceM: 42195, minWeeks: 12, maxWeeks: 24, defWeeks: 16, taper: 3, prereq: 'Já ter feito meia maratona ou correr 30–40 km/semana há meses.' },
];
export const LEVELS: { value: PlanLevel; label: string }[] = [
  { value: 'iniciante', label: 'Iniciante' },
  { value: 'intermediario', label: 'Intermediário' },
  { value: 'avancado', label: 'Avançado' },
];
export const goalInfo = (g: PlanGoal) => GOALS.find((x) => x.value === g)!;

/** Dias da semana (0 = segunda) usados para cada frequência; o último é o longão (domingo). */
const DAY_SLOTS: Record<number, number[]> = {
  3: [1, 3, 6],
  4: [1, 3, 5, 6],
  5: [0, 1, 3, 5, 6],
  6: [0, 1, 2, 3, 5, 6],
};
type Role = 'leve' | 'qualidade' | 'forca' | 'longao';
const ROLES: Record<number, Role[]> = {
  3: ['leve', 'qualidade', 'longao'],
  4: ['leve', 'qualidade', 'leve', 'longao'],
  5: ['leve', 'qualidade', 'forca', 'leve', 'longao'],
  6: ['leve', 'qualidade', 'leve', 'forca', 'leve', 'longao'],
};

/** Longão de pico (km) por objetivo e nível. */
const PEAK_LONG: Record<Exclude<PlanGoal, 'iniciar'>, Record<PlanLevel, number>> = {
  '5k': { iniciante: 8, intermediario: 10, avancado: 12 },
  '10k': { iniciante: 12, intermediario: 15, avancado: 18 },
  '21k': { iniciante: 16, intermediario: 19, avancado: 21 },
  '42k': { iniciante: 29, intermediario: 32, avancado: 35 },
};
const START_FRAC: Record<PlanLevel, number> = { iniciante: 0.45, intermediario: 0.5, avancado: 0.58 };
const r1 = (n: number) => Math.round(n * 2) / 2; // arredonda a 0,5 km
const km = (n: number) => Math.round(n * 1000);

const blank = (): WorkoutFields => ({
  name: '', sport: 'corrida', modality_id: null, workout_type: 'corrida_continua', distance_m: null, planned_time_s: null,
  planned_pace_s: null, intensity: null, sets: null, reps: null, rest: null, warmup: null, main_part: null,
  cooldown: null, notes: null,
});

const WARM = '10 min de trote leve + mobilidade; 3–4 educativos curtos.';
const COOL = '5–10 min de trote/caminhada leve e alongamento suave.';

// ---------- "Começar a correr": corrida/caminhada ----------
const START_TABLE: { run: number; walk: number; reps: number; tail?: number }[] = [
  { run: 1, walk: 2, reps: 8 },
  { run: 2, walk: 2, reps: 6 },
  { run: 3, walk: 2, reps: 5 },
  { run: 5, walk: 2, reps: 4 },
  { run: 8, walk: 2, reps: 3 },
  { run: 12, walk: 2, reps: 2 },
  { run: 20, walk: 0, reps: 1 },
  { run: 25, walk: 0, reps: 1 },
  { run: 30, walk: 0, reps: 1 },
];

function startPlan(): PlannedWorkout[] {
  const out: PlannedWorkout[] = [];
  START_TABLE.forEach((w, i) => {
    [0, 2, 4].forEach((day, k) => {
      const f = blank();
      const total = w.walk ? (w.run + w.walk) * w.reps : w.run;
      f.name = w.walk ? `Semana ${i + 1} · ${w.reps}× (${w.run} min correr + ${w.walk} min caminhar)` : `Semana ${i + 1} · ${w.run} min de corrida contínua`;
      f.workout_type = 'corrida_intervalada';
      f.intensity = 'leve';
      f.planned_time_s = (total + 10) * 60;
      f.warmup = '5 min de caminhada rápida.';
      f.main_part = w.walk
        ? `${w.reps}× (${w.run} min de corrida leve + ${w.walk} min de caminhada). Ritmo em que dê para conversar.`
        : `${w.run} min de corrida leve e contínua. Se precisar, caminhe 1 min e retome.`;
      f.cooldown = '5 min de caminhada e alongamento suave.';
      f.notes = k === 0 ? 'Se uma semana ficar difícil, repita-a antes de avançar. Dor aguda: pare e procure avaliação.' : 'Escala de esforço 3–4 em 10.';
      out.push({ dayOffset: i * 7 + day, fields: f });
    });
  });
  return out;
}

// ---------- Sessões de qualidade por fase ----------
interface Quality {
  name: string; type: string; main: string; rest: string | null; intensity: 'moderada' | 'forte'; km: number; paceKey: 'z4' | 'z5' | 'z3' | 'z2';
}
function quality(goal: Exclude<PlanGoal, 'iniciar'>, level: PlanLevel, week: number, phase: 'base' | 'build' | 'peak', long: number): Quality {
  const adv = level === 'avancado' ? 1 : 0;
  const mid = level === 'intermediario' ? 1 : 0;
  const alt = week % 2 === 0;
  const cap = goal === '42k' ? 13 : goal === '21k' ? 11 : 10;
  const base = Math.min(cap, Math.max(5, r1(long * 0.5)));
  if (phase === 'base') {
    const n = 6 + mid * 2 + adv * 4;
    return {
      name: `Fartlek · ${n}× 1 min forte`, type: 'fartlek', paceKey: 'z4', intensity: 'moderada', km: base, rest: '1 min 30 s de trote leve entre os blocos',
      main: `${n}× (1 min em ritmo forte / 1 min 30 s trote leve) no meio da corrida.`,
    };
  }
  if (goal === '5k' || goal === '10k') {
    if (phase === 'build' && alt) {
      const reps = 4 + mid + adv * 2;
      return { name: `Intervalado · ${reps}× 800 m`, type: 'corrida_intervalada', paceKey: 'z5', intensity: 'forte', km: base, rest: '2 min de trote leve entre os tiros',
        main: `${reps}× 800 m em ritmo de intervalado (zona 5), recuperação de 2 min trotando.` };
    }
    if (phase === 'peak' && alt) {
      const reps = 5 + mid + adv * 2;
      return { name: `Intervalado · ${reps}× 1000 m`, type: 'corrida_intervalada', paceKey: 'z5', intensity: 'forte', km: base + 1, rest: '2 min 30 s de trote leve',
        main: `${reps}× 1000 m em ritmo de prova de 5 km, recuperação de 2 min 30 s trotando.` };
    }
    const t = 15 + mid * 5 + adv * 10 + (phase === 'peak' ? 5 : 0);
    return { name: `Tempo run · ${t} min em limiar`, type: 'limiar', paceKey: 'z4', intensity: 'forte', km: base, rest: null,
      main: `${t} min contínuos em ritmo de limiar (confortavelmente difícil, frases curtas).` };
  }
  // 21k e 42k: ritmo de limiar / ritmo de prova
  if (alt || phase === 'build') {
    const t = 20 + mid * 5 + adv * 10 + (phase === 'peak' ? 5 : 0);
    return { name: `Tempo run · ${t} min em limiar`, type: 'limiar', paceKey: 'z4', intensity: 'forte', km: base + 1, rest: null,
      main: `${t} min contínuos em ritmo de limiar, depois trote leve.` };
  }
  const blocks = 3 + mid + adv;
  return { name: `Ritmo de prova · ${blocks}× 2 km`, type: 'corrida_intervalada', paceKey: 'z3', intensity: 'moderada', km: base + 2, rest: '2 min de trote leve entre os blocos',
    main: `${blocks}× 2 km no ritmo planejado de prova, recuperação de 2 min trotando.` };
}

export interface PlanWeekSummary { week: number; km: number; phase: string; sessions: number }
export interface GeneratedPlan {
  title: string;
  workouts: PlannedWorkout[];
  weeks: PlanWeekSummary[];
  totalKm: number;
  prereq: string;
  paceNote: string | null;
}

export function normalizeOptions(o: PlanOptions): Required<Omit<PlanOptions, 'ref5kS'>> & { ref5kS: number | null } {
  const info = goalInfo(o.goal);
  const weeks = Math.min(info.maxWeeks, Math.max(info.minWeeks, Math.round(o.weeks ?? info.defWeeks)));
  const days = o.goal === 'iniciar' ? 3 : Math.min(6, Math.max(3, Math.round(o.daysPerWeek)));
  return { goal: o.goal, level: o.level, daysPerWeek: days, weeks, ref5kS: o.ref5kS && o.ref5kS > 0 ? o.ref5kS : null };
}

export function generatePlan(opts: PlanOptions): GeneratedPlan {
  const o = normalizeOptions(opts);
  const info = goalInfo(o.goal);
  const lvl = LEVELS.find((l) => l.value === o.level)!.label;

  if (o.goal === 'iniciar') {
    const workouts = startPlan();
    const weeks = START_TABLE.map((_w, i) => ({
      week: i + 1, km: 0, phase: i < 3 ? 'Adaptação' : i < 6 ? 'Progressão' : 'Corrida contínua', sessions: 3,
    }));
    return { title: 'Plano 0 → 30 min de corrida (9 semanas)', workouts, weeks, totalKm: 0, prereq: info.prereq, paceNote: null };
  }

  const goal = o.goal;
  const peak = PEAK_LONG[goal][o.level];
  const start = Math.max(4, r1(peak * START_FRAC[o.level]));
  const taperW = info.taper;
  const buildW = o.weeks - taperW;
  const slots = DAY_SLOTS[o.daysPerWeek];
  const roles = ROLES[o.daysPerWeek];

  const zones = o.ref5kS ? paceZones(o.ref5kS / 5) : null;
  const zoneMid = (k: string) => {
    const z = zones?.find((x) => x.key === k);
    return z ? Math.round((z.fastS + z.slowS) / 2) : null;
  };
  const racePaceS = o.ref5kS ? predictTime(o.ref5kS, 5000, info.raceM) / (info.raceM / 1000) : null;

  const workouts: PlannedWorkout[] = [];
  const summary: PlanWeekSummary[] = [];

  for (let w = 0; w < o.weeks; w++) {
    const isRaceWeek = w === o.weeks - 1;
    const taperIdx = w - buildW; // 0.. para semanas de polimento
    const inTaper = taperIdx >= 0;
    const cut = !inTaper && (w + 1) % 4 === 0 && w !== buildW - 1;
    const prog = buildW > 1 ? Math.min(1, w / Math.max(1, buildW - 2)) : 1;
    let long = start + (peak - start) * prog;
    if (cut) long *= 0.75;
    let mult = 1;
    if (inTaper) {
      const f = [0.7, 0.55, 0.4][Math.min(taperIdx, 2)];
      mult = taperW === 1 ? 0.6 : f + (taperW === 2 ? 0.05 : 0) ;
      long = Math.min(peak, start + (peak - start)) * (taperW === 1 ? 0.6 : [0.7, 0.5, 0.35][Math.min(taperIdx, 2)]);
    }
    const phase: 'base' | 'build' | 'peak' = inTaper ? 'peak' : w < buildW * 0.35 ? 'base' : w < buildW * 0.75 ? 'build' : 'peak';
    const phaseLabel = inTaper ? (isRaceWeek ? 'Semana da prova' : 'Polimento') : cut ? 'Recuperação' : phase === 'base' ? 'Base' : phase === 'build' ? 'Construção' : 'Pico';
    const q = quality(goal, o.level, w, phase, long);
    const easyKm = Math.max(3, r1(Math.min(long * 0.45, 10) * (inTaper ? mult : 1)));
    let weekKm = 0;
    let sessions = 0;

    roles.forEach((role, i) => {
      const day = slots[i];
      const f = blank();
      const isRace = isRaceWeek && role === 'longao';
      if (role === 'forca') {
        f.sport = 'forca'; f.workout_type = 'forca'; f.name = 'Força para corredores'; f.intensity = 'moderada';
        f.planned_time_s = 40 * 60; f.sets = 3; f.reps = 12; f.rest = '45–60 s entre séries';
        f.main_part = 'Agachamento, afundo, ponte de glúteos, panturrilha em pé, prancha e remada. 3 séries de 10–15 repetições, carga moderada.';
        f.notes = inTaper ? 'Semana de polimento: reduza a carga pela metade.' : 'Não fazer véspera de treino forte ou longão.';
        if (inTaper && isRaceWeek) return; // sem força na semana da prova
      } else if (isRace) {
        f.workout_type = 'prova'; f.name = `PROVA · ${info.label}`; f.distance_m = Math.round(info.raceM);
        f.intensity = 'forte'; f.planned_pace_s = racePaceS ? Math.round(racePaceS) : null;
        f.warmup = 'Trote leve de 10 min e 3 acelerações curtas (exceto na maratona: 5 min de trote).';
        f.main_part = 'Comece em ritmo controlado na primeira metade e acelere só se estiver bem.';
        f.notes = 'Não teste nada novo (tênis, comida, roupa) no dia da prova.';
        weekKm += info.raceM / 1000;
      } else if (role === 'longao') {
        const d = Math.max(4, r1(long));
        f.workout_type = 'longao'; f.name = `Longão · ${d} km`; f.distance_m = km(d); f.intensity = 'leve';
        f.planned_pace_s = zoneMid('z2');
        f.warmup = '5 min de caminhada/trote bem leve.';
        f.main_part = `${d} km em ritmo confortável (conversa fácil).${goal === '42k' && phase === 'peak' && !inTaper ? ' Nos últimos 4–6 km, ritmo de maratona.' : ''}`;
        f.notes = cut ? 'Semana de recuperação: volume reduzido para assimilar o treino.' : 'Hidrate e treine a alimentação que usará na prova.';
        weekKm += d;
      } else if (role === 'qualidade') {
        const qk = inTaper ? Math.max(4, r1(q.km * mult)) : q.km;
        f.workout_type = q.type; f.name = inTaper ? `Ritmo de prova · curto (${qk} km)` : q.name;
        f.distance_m = km(qk); f.intensity = inTaper ? 'moderada' : q.intensity;
        f.planned_pace_s = q.paceKey === 'z3' && racePaceS ? Math.round(racePaceS) : zoneMid(q.paceKey);
        f.warmup = WARM;
        f.main_part = inTaper ? '4–6 blocos de 1 min no ritmo de prova com 1 min de trote. Termine sentindo que poderia fazer mais.' : q.main;
        f.rest = inTaper ? '1 min de trote' : q.rest;
        f.cooldown = COOL;
        f.notes = 'Os ritmos são referência; se estiver cansado, reduza o esforço, não a regularidade.';
        weekKm += qk;
      } else {
        f.workout_type = 'regenerativo'; f.name = `Corrida leve · ${easyKm} km`; f.distance_m = km(easyKm); f.intensity = 'leve';
        f.planned_pace_s = zoneMid('z2');
        f.main_part = `${easyKm} km em ritmo leve, conversando sem esforço.`;
        weekKm += easyKm;
      }
      sessions++;
      workouts.push({ dayOffset: w * 7 + day, fields: f });
    });
    summary.push({ week: w + 1, km: Math.round(weekKm * 10) / 10, phase: phaseLabel, sessions });
  }

  const totalKm = Math.round(summary.reduce((a, s) => a + s.km, 0));
  const paceNote = racePaceS
    ? `Ritmo de prova estimado (${RACES.find((r) => r.key === (goal === '5k' ? '5k' : goal === '10k' ? '10k' : goal === '21k' ? '21k' : '42k'))?.label}): ${formatPaceS(racePaceS)}/km, calculado pela fórmula de Riegel a partir do seu 5 km — uma estimativa.`
    : null;
  return {
    title: `Plano ${info.label} · ${lvl} · ${o.daysPerWeek}×/semana · ${o.weeks} semanas`,
    workouts, weeks: summary, totalKm, prereq: info.prereq, paceNote,
  };
}

export const PLAN_DISCLAIMER =
  'Modelos genéricos de periodização para apoio do professor. Não são conteúdo oficial de nenhuma marca, não substituem avaliação médica e devem ser ajustados a cada atleta.';
