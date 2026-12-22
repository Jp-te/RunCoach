import type { Exercise, StrengthEntry, StrengthSet, WorkoutLog } from '../types';

/** Exercícios comuns, só como sugestão no campo de nome (o professor pode digitar qualquer um). */
export const EXERCISE_CATALOG: { group: string; items: string[] }[] = [
  { group: 'Pernas', items: ['Agachamento livre', 'Agachamento no Smith', 'Leg press 45°', 'Cadeira extensora', 'Mesa flexora', 'Stiff', 'Afundo / avanço', 'Agachamento búlgaro', 'Levantamento terra', 'Panturrilha em pé', 'Panturrilha sentado', 'Cadeira abdutora', 'Cadeira adutora', 'Elevação pélvica'] },
  { group: 'Peito', items: ['Supino reto', 'Supino inclinado', 'Supino com halteres', 'Crucifixo', 'Crossover', 'Flexão de braço'] },
  { group: 'Costas', items: ['Puxada frontal', 'Remada curvada', 'Remada baixa', 'Remada unilateral', 'Barra fixa', 'Pulldown'] },
  { group: 'Ombros', items: ['Desenvolvimento com halteres', 'Elevação lateral', 'Elevação frontal', 'Crucifixo inverso', 'Encolhimento'] },
  { group: 'Braços', items: ['Rosca direta', 'Rosca martelo', 'Tríceps pulley', 'Tríceps testa', 'Tríceps francês', 'Mergulho no banco'] },
  { group: 'Core', items: ['Prancha', 'Abdominal supra', 'Abdominal infra', 'Prancha lateral', 'Russian twist', 'Dead bug'] },
  { group: 'Corrida (força específica)', items: ['Step-up', 'Salto no caixote', 'Agachamento com salto', 'Skipping', 'Elevação de calcanhar unilateral', 'Ponte unilateral'] },
];
export const EXERCISE_NAMES = EXERCISE_CATALOG.flatMap((g) => g.items);

export const newExercise = (): Exercise => ({ name: '', sets: 3, reps: '10', load: null, rest_s: 60, notes: null });

/** Intervalo de repetições do texto do professor: "10" → [10,10]; "8-12" → [8,12]; "até a falha"/"30s" → null. */
export function parseRepRange(reps: string | null | undefined): [number, number] | null {
  if (!reps) return null;
  const m = reps.trim().match(/^(\d{1,3})\s*(?:[-–a]\s*(\d{1,3}))?$/i);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return a <= b ? [a, b] : [b, a];
}

/** Número de repetições para pré-preencher o registro (o mínimo do intervalo). */
export const defaultReps = (reps: string | null | undefined): number | null => parseRepRange(reps)?.[0] ?? null;

/** Primeiro número em "40 kg", "40", "40,5kg"; "corporal"/"" → null. */
export function parseLoadKg(load: string | null | undefined): number | null {
  if (!load) return null;
  const m = load.replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/** Valida/normaliza a lista digitada pelo professor. Retorna mensagem de erro ou a lista limpa. */
export function cleanExercises(list: Exercise[]): { error: string } | { exercises: Exercise[] } {
  const out: Exercise[] = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const name = e.name.trim();
    if (!name) return { error: `Exercício ${i + 1}: informe o nome (ou remova a linha).` };
    if (!Number.isInteger(e.sets) || e.sets < 1 || e.sets > 20) return { error: `"${name}": séries entre 1 e 20.` };
    const reps = (e.reps ?? '').trim();
    if (!reps) return { error: `"${name}": informe as repetições (ex.: 10, 8-12 ou 30s).` };
    if (e.rest_s != null && (!Number.isFinite(e.rest_s) || e.rest_s < 0 || e.rest_s > 1800)) return { error: `"${name}": descanso inválido.` };
    out.push({
      name: name.slice(0, 80),
      sets: e.sets,
      reps: reps.slice(0, 20),
      load: e.load?.trim() ? e.load.trim().slice(0, 30) : null,
      rest_s: e.rest_s ?? null,
      notes: e.notes?.trim() ? e.notes.trim().slice(0, 200) : null,
    });
  }
  return { exercises: out };
}

/** Linhas de séries pré-preenchidas para o registro, usando o plano e a última carga usada. */
export function seedEntries(planned: Exercise[], lastLoads: Record<string, number> = {}): StrengthEntry[] {
  return planned.map((ex) => {
    const load = parseLoadKg(ex.load) ?? lastLoads[ex.name.toLowerCase()] ?? null;
    const reps = defaultReps(ex.reps);
    return { name: ex.name, sets: Array.from({ length: ex.sets }, (): StrengthSet => ({ reps, load_kg: load, done: false })) };
  });
}

/** Séries realmente feitas (marcadas e com repetições). */
export const doneSets = (s: StrengthEntry[] | null | undefined): number =>
  (s ?? []).reduce((n, e) => n + e.sets.filter((x) => x.done && (x.reps ?? 0) > 0).length, 0);

/** Volume = soma de carga × repetições das séries feitas (kg). Exercício sem carga (peso do corpo) conta 0 kg. */
export function volumeKg(s: StrengthEntry[] | null | undefined): number {
  let v = 0;
  for (const e of s ?? []) for (const x of e.sets) if (x.done && (x.reps ?? 0) > 0 && (x.load_kg ?? 0) > 0) v += x.reps! * x.load_kg!;
  return Math.round(v * 10) / 10;
}

/** Estimativa de 1RM (Epley). Só vale para até ~12 repetições; acima disso retorna null. */
export function estimate1RM(loadKg: number, reps: number): number | null {
  if (!(loadKg > 0) || !(reps >= 1) || reps > 12) return null;
  return Math.round((reps === 1 ? loadKg : loadKg * (1 + reps / 30)) * 10) / 10;
}

/** Última carga registrada (série feita) por exercício, do registro mais recente para o mais antigo. */
export function lastLoads(logs: Pick<WorkoutLog, 'log_date' | 'strength'>[]): Record<string, number> {
  const out: Record<string, number> = {};
  const sorted = [...logs].sort((a, b) => b.log_date.localeCompare(a.log_date));
  for (const l of sorted) {
    for (const e of l.strength ?? []) {
      const key = e.name.toLowerCase();
      if (key in out) continue;
      const done = e.sets.filter((x) => x.done && (x.load_kg ?? 0) > 0);
      if (done.length) out[key] = Math.max(...done.map((x) => x.load_kg!));
    }
  }
  return out;
}

/** Melhor 1RM estimado por exercício em registros ANTERIORES à data dada (para marcar recorde). */
export function bestEstimates(logs: Pick<WorkoutLog, 'log_date' | 'strength'>[], before?: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of logs) {
    if (before && l.log_date >= before) continue;
    for (const e of l.strength ?? [])
      for (const x of e.sets) {
        if (!x.done || !x.load_kg || !x.reps) continue;
        const est = estimate1RM(x.load_kg, x.reps);
        if (est == null) continue;
        const key = e.name.toLowerCase();
        if (est > (out[key] ?? 0)) out[key] = est;
      }
  }
  return out;
}

/** Exercícios cujo melhor 1RM estimado desta sessão supera o histórico anterior (só quando já havia histórico). */
export function newRecords(session: StrengthEntry[], history: Record<string, number>): string[] {
  const out: string[] = [];
  for (const e of session) {
    const key = e.name.toLowerCase();
    if (!(key in history)) continue;
    let best = 0;
    for (const x of e.sets) {
      if (!x.done || !x.load_kg || !x.reps) continue;
      best = Math.max(best, estimate1RM(x.load_kg, x.reps) ?? 0);
    }
    if (best > history[key]) out.push(e.name);
  }
  return out;
}

export const formatRest = (s: number | null | undefined): string =>
  s == null ? '' : s >= 60 ? `${Math.floor(s / 60)}min${s % 60 ? String(s % 60).padStart(2, '0') : ''}` : `${s}s`;

/** Texto curto do plano de um exercício: "4×8-12 · 40 kg · 1min30". */
export const exerciseSummary = (e: Exercise): string =>
  [`${e.sets}×${e.reps}`, e.load, e.rest_s != null ? `desc. ${formatRest(e.rest_s)}` : null].filter(Boolean).join(' · ');

export const formatVolume = (kg: number): string => (kg >= 1000 ? `${(kg / 1000).toFixed(1).replace('.', ',')} t` : `${Math.round(kg)} kg`);

const ex = (name: string, sets: number, reps: string, rest_s: number | null, load: string | null = null, notes: string | null = null): Exercise =>
  ({ name, sets, reps, load, rest_s, notes });

/** Modelos prontos para o professor ajustar (sugestões gerais, não prescrição individual). */
export const STRENGTH_PRESETS: { id: string; label: string; exercises: Exercise[] }[] = [
  {
    id: 'corredor', label: 'Força para corredores (A)',
    exercises: [
      ex('Agachamento livre', 3, '8-10', 90), ex('Afundo / avanço', 3, '10', 60), ex('Stiff', 3, '10', 90),
      ex('Elevação pélvica', 3, '12', 60), ex('Panturrilha em pé', 3, '15', 45), ex('Prancha', 3, '30s', 45),
    ],
  },
  {
    id: 'fullbody', label: 'Full body iniciante',
    exercises: [
      ex('Leg press 45°', 3, '12', 60), ex('Supino com halteres', 3, '12', 60), ex('Remada baixa', 3, '12', 60),
      ex('Desenvolvimento com halteres', 2, '12', 60), ex('Cadeira flexora', 2, '12', 60), ex('Abdominal supra', 3, '15', 45),
    ],
  },
  {
    id: 'superiores', label: 'Superiores (peito, costas, braços)',
    exercises: [
      ex('Supino reto', 4, '8-10', 90), ex('Puxada frontal', 4, '8-10', 90), ex('Desenvolvimento com halteres', 3, '10', 75),
      ex('Remada curvada', 3, '10', 75), ex('Rosca direta', 3, '12', 60), ex('Tríceps pulley', 3, '12', 60),
    ],
  },
  {
    id: 'inferiores', label: 'Inferiores (pernas e glúteos)',
    exercises: [
      ex('Agachamento livre', 4, '8-10', 120), ex('Leg press 45°', 3, '12', 90), ex('Mesa flexora', 3, '12', 60),
      ex('Cadeira extensora', 3, '12', 60), ex('Elevação pélvica', 3, '12', 60), ex('Panturrilha sentado', 4, '15', 45),
    ],
  },
];

/* ---------- treinos de força escritos em texto (ex.: importados de PDF) ---------- */

const LINE_RE = /^\s*(?:\d+\s*[.)\-–]\s*)?(.+?)\s*:\s*(\d{1,2})\s*[x×]\s*(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s*(reps?|repetições|repeticoes|seg|segundos|s|min)?\b\s*(.*)$/i;

/** Intervalo de descanso citado no texto ("Descanso de 60–90s"). */
export function restFromText(...texts: (string | null | undefined)[]): { label: string; seconds: number } | null {
  for (const t of texts) {
    const m = t?.match(/descanso[^\d\n]{0,20}(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?\s*(s|seg|segundos|min)\b/i);
    if (m) {
      const unit = m[3].toLowerCase() === 'min' ? 60 : 1;
      const a = Number(m[1]) * unit;
      const b = m[2] ? Number(m[2]) * unit : null;
      const fmt = (n: number) => (n >= 60 && n % 60 === 0 ? `${n / 60}min` : `${n}s`);
      const label = b ? (unit === 60 ? `${m[1]}–${m[2]}min` : `${a}–${b}s`) : fmt(a);
      return { label, seconds: a };
    }
  }
  return null;
}

/** Converte linhas como "1. Agachamento: 3x 10 reps (cadência controlada)" em exercícios. Linhas não reconhecidas voltam em `rest`. */
export function parseExercisesText(text: string | null | undefined, defaultRestS: number | null = null): { exercises: Exercise[]; rest: string[] } {
  const exercises: Exercise[] = [];
  const rest: string[] = [];
  for (const raw of (text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(LINE_RE);
    if (!m) { rest.push(line); continue; }
    const unit = (m[4] ?? '').toLowerCase();
    const isTime = unit.startsWith('seg') || unit === 's' || unit === 'min';
    const reps = m[3].replace(/\s+/g, '') + (isTime ? (unit === 'min' ? 'min' : 's') : '');
    const note = m[5].replace(/^[(/\s]+|[)\s]+$/g, '').trim();
    exercises.push({ name: m[1].trim().slice(0, 80), sets: Number(m[2]), reps, load: null, rest_s: defaultRestS, notes: note || null });
  }
  return { exercises, rest };
}

interface StrengthLike {
  sport?: string | null; workout_type?: string | null; exercises?: Exercise[] | null;
  main_part?: string | null; notes?: string | null; rest?: string | null;
}

export const isStrengthWorkout = (w: StrengthLike): boolean =>
  w.sport === 'forca' || w.workout_type === 'forca' || (w.exercises?.length ?? 0) > 0;

/** Exercícios do treino: os estruturados, ou os lidos do texto da parte principal (só em treinos de força). */
export function workoutExercises(w: StrengthLike): { exercises: Exercise[]; extra: string[]; rest: { label: string; seconds: number } | null; parsed: boolean } {
  const rest = restFromText(w.rest, w.notes, w.main_part);
  if (w.exercises?.length) return { exercises: w.exercises, extra: [], rest, parsed: false };
  if (!isStrengthWorkout(w)) return { exercises: [], extra: [], rest, parsed: false };
  const p = parseExercisesText(w.main_part, rest?.seconds ?? null);
  return p.exercises.length ? { exercises: p.exercises, extra: p.rest, rest, parsed: true } : { exercises: [], extra: [], rest, parsed: false };
}

/** Emoji do grupo muscular, só para deixar a lista mais fácil de bater o olho. */
export function exerciseEmoji(name: string): string {
  const n = name.toLowerCase();
  if (/prancha|abdom|core|perdigu|dead bug|russian/.test(n)) return '🧘';
  if (/agach|leg|avan[çc]o|afundo|stiff|terra|panturr|g[eê]meos|tibial|extensora|flexora|abdutora|adutora|p[eé]lvica|step|salto|skipping/.test(n)) return '🦵';
  if (/supino|flex[aã]o|peito|crucifixo|crossover|tr[ií]ceps/.test(n)) return '💪';
  if (/remada|puxada|barra fixa|pulldown|costas|rosca|b[ií]ceps/.test(n)) return '🏋️';
  if (/desenvolv|eleva[çc][aã]o lateral|eleva[çc][aã]o frontal|ombro|encolh/.test(n)) return '🙌';
  return '🏋️';
}

/** Ajusta a carga de texto ("40 kg", "42,5") em % e arredonda a 0,5 kg; "corporal"/vazio ficam como estão. */
export function scaleLoad(load: string | null | undefined, pct: number): string | null {
  if (!load) return load ?? null;
  const kg = parseLoadKg(load);
  if (kg == null) return load;
  const next = Math.max(0, Math.round((kg * (1 + pct / 100)) * 2) / 2);
  const txt = String(next).replace('.', ',');
  return load.replace(/\d+(?:[.,]\d+)?/, txt);
}

/** Semana seguinte com progressão (ou descarga): carga em % e séries a mais/menos (mínimo 1 série). */
export function progressExercises(list: Exercise[] | null | undefined, loadPct: number, setsDelta: number): Exercise[] | null {
  if (!list) return null;
  return list.map((e) => ({ ...e, load: scaleLoad(e.load, loadPct), sets: Math.min(20, Math.max(1, e.sets + setsDelta)) }));
}
