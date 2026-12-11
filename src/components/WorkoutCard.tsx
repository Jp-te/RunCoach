import type { Modality, WorkoutFields } from '../types';
import { Badge } from './ui/Misc';
import { intensityLabel, sportOf, workoutTypeLabel } from '../utils/constants';
import { exerciseSummary } from '../utils/strength';
import { formatDistance, formatDuration, formatPace } from '../utils/format';

/** Detalhes de um treino planejado (usado por professor e atleta). */
export function WorkoutDetails({ w, modalities }: { w: WorkoutFields; modalities: Modality[] }) {
  const mod = modalities.find((m) => m.id === w.modality_id)?.name;
  const facts: [string, string][] = [];
  if (w.distance_m != null) facts.push(['Distância', formatDistance(w.distance_m)]);
  if (w.planned_time_s != null) facts.push(['Tempo', formatDuration(w.planned_time_s)]);
  if (w.planned_pace_s != null) facts.push(['Ritmo', formatPace(w.planned_pace_s)]);
  if (w.sets != null) facts.push(['Séries', String(w.sets)]);
  if (w.reps != null) facts.push(['Repetições', String(w.reps)]);
  if (w.rest) facts.push(['Intervalo', w.rest]);

  const blocks: [string, string | null][] = [
    ['Aquecimento', w.warmup],
    ['Parte principal', w.main_part],
    ['Desaquecimento', w.cooldown],
    ['Orientações', w.notes],
  ];

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-1.5">
        {w.sport && w.sport !== 'corrida' && <Badge tone="blue">{sportOf(w.sport).emoji} {sportOf(w.sport).label}</Badge>}
        <Badge tone="orange">{workoutTypeLabel(w.workout_type)}</Badge>
        {mod && <Badge tone="blue">{mod}</Badge>}
        {w.intensity && <Badge tone="gray">Intensidade: {intensityLabel(w.intensity)}</Badge>}
      </div>
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-gray-500 dark:text-gray-400">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {w.exercises && w.exercises.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Exercícios</p>
          <ol className="mt-1 space-y-1.5">
            {w.exercises.map((e, i) => (
              <li key={i} className="flex gap-2 rounded-xl bg-gray-50 p-2.5 dark:bg-gray-800/60">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block font-semibold">{e.name}</span>
                  <span className="block text-gray-600 dark:text-gray-400">{exerciseSummary(e)}</span>
                  {e.notes && <span className="block text-xs italic text-gray-500">{e.notes}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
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
