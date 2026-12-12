import type { Modality, WorkoutFields } from '../types';
import { Badge } from './ui/Misc';
import { intensityLabel, sportOf, workoutTypeLabel } from '../utils/constants';
import StrengthPlan from './StrengthPlan';
import RunPlan from './RunPlan';
import { workoutExercises } from '../utils/strength';
import { formatDistance, formatDuration, formatPace } from '../utils/format';

/** Detalhes de um treino planejado (usado por professor e atleta). */
export function WorkoutDetails({ w, modalities }: { w: WorkoutFields; modalities: Modality[] }) {
  const mod = modalities.find((m) => m.id === w.modality_id)?.name;
  const facts: [string, string][] = [];
  if (w.distance_m != null) facts.push(['Distância', formatDistance(w.distance_m)]);
  if (w.planned_time_s != null) facts.push(['Tempo', formatDuration(w.planned_time_s)]);
  if (w.planned_pace_s != null) facts.push(['Ritmo', formatPace(w.planned_pace_s)]);
  if (w.sets != null && !workoutExercises(w).exercises.length) facts.push(['Séries', String(w.sets)]);
  if (w.reps != null && !workoutExercises(w).exercises.length) facts.push(['Repetições', String(w.reps)]);
  if (w.rest && !workoutExercises(w).exercises.length) facts.push(['Intervalo', w.rest]);

  const plan = workoutExercises(w);
  const rich = plan.exercises.length > 0;
  const runRich = !rich && (w.main_part || w.warmup || w.cooldown) && !(w.sets != null || w.reps != null);
  const blocks: [string, string | null][] = [
    ...(runRich ? [] : ([['Aquecimento', w.warmup]] as [string, string | null][])),
    ...(rich || runRich ? [] : ([['Parte principal', w.main_part]] as [string, string | null][])),
    ...(runRich ? [] : ([['Desaquecimento', w.cooldown]] as [string, string | null][])),
    ...(rich || runRich ? [] : ([['Orientações', w.notes]] as [string, string | null][])),
  ];

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-1.5">
        {w.sport && w.sport !== 'corrida' && <Badge tone="blue">{sportOf(w.sport).emoji} {sportOf(w.sport).label}</Badge>}
        <Badge tone="orange">{workoutTypeLabel(w.workout_type)}</Badge>
        {mod && <Badge tone="blue">{mod}</Badge>}
        {w.intensity && <Badge tone="gray">Intensidade: {intensityLabel(w.intensity)}</Badge>}
      </div>
      {runRich && <RunPlan w={w} />}
      {facts.length > 0 && !runRich && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-gray-500 dark:text-gray-400">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {plan.exercises.length > 0 && (
        <StrengthPlan exercises={plan.exercises} restLabel={plan.rest?.label} extra={plan.extra} guidance={w.notes} original={plan.parsed ? w.main_part : null} />
      )}
      {blocks
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{k}</p>
            <p className="whitespace-pre-line">{v}</p>
          </div>
        ))}
    </div>
  );
}
