import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { Exercise } from '../types';
import { EXERCISE_CATALOG, STRENGTH_PRESETS, newExercise } from '../utils/strength';

interface Props {
  value: Exercise[];
  onChange: (v: Exercise[]) => void;
  error?: string;
}

/** Editor de exercícios de musculação (professor): nome, séries, repetições, carga, descanso e observação. */
export default function ExerciseEditor({ value, onChange, error }: Props) {
  const set = (i: number, patch: Partial<Exercise>) => onChange(value.map((e, k) => (k === i ? { ...e, ...patch } : e)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="sm:col-span-2 space-y-3 rounded-2xl border border-gray-200 p-3 dark:border-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label !mb-0">Exercícios ({value.length})</span>
        <select
          className="input !w-auto !min-h-0 py-1.5 text-sm"
          value=""
          aria-label="Carregar modelo de treino de musculação"
          onChange={(e) => {
            const p = STRENGTH_PRESETS.find((x) => x.id === e.target.value);
            if (!p) return;
            if (value.length && !window.confirm('Substituir os exercícios atuais pelo modelo?')) return;
            onChange(p.exercises.map((x) => ({ ...x })));
          }}
        >
          <option value="">Carregar modelo…</option>
          {STRENGTH_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>

      <datalist id="exercise-catalog">
        {EXERCISE_CATALOG.flatMap((g) => g.items).map((n) => <option key={n} value={n} />)}
      </datalist>

      {value.length === 0 && <p className="text-sm text-gray-500">Nenhum exercício ainda. Adicione abaixo ou carregue um modelo.</p>}

      <ol className="space-y-3">
        {value.map((e, i) => (
          <li key={i} className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800/50">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">{i + 1}</span>
              <input className="input flex-1" list="exercise-catalog" value={e.name} onChange={(ev) => set(i, { name: ev.target.value })} placeholder="Nome do exercício" aria-label={`Nome do exercício ${i + 1}`} />
              <button type="button" className="rounded-lg p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-30 dark:hover:bg-gray-700" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir"><ArrowUp size={16} /></button>
              <button type="button" className="rounded-lg p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-30 dark:hover:bg-gray-700" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label="Descer"><ArrowDown size={16} /></button>
              <button type="button" className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={`Remover exercício ${i + 1}`}><Trash2 size={16} /></button>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2">
              <label className="text-xs text-gray-500">Séries
                <input className="input mt-0.5" inputMode="numeric" value={Number.isFinite(e.sets) ? String(e.sets) : ''} onChange={(ev) => set(i, { sets: ev.target.value === '' ? NaN : Number(ev.target.value.replace(/\D/g, '')) })} />
              </label>
              <label className="text-xs text-gray-500">Repetições
                <input className="input mt-0.5" value={e.reps} onChange={(ev) => set(i, { reps: ev.target.value })} placeholder="8-12" />
              </label>
              <label className="text-xs text-gray-500">Carga
                <input className="input mt-0.5" value={e.load ?? ''} onChange={(ev) => set(i, { load: ev.target.value })} placeholder="40 kg" />
              </label>
              <label className="text-xs text-gray-500">Desc. (s)
                <input className="input mt-0.5" inputMode="numeric" value={e.rest_s ?? ''} onChange={(ev) => set(i, { rest_s: ev.target.value === '' ? null : Number(ev.target.value.replace(/\D/g, '')) })} />
              </label>
            </div>
            <input className="input mt-2" value={e.notes ?? ''} onChange={(ev) => set(i, { notes: ev.target.value })} placeholder="Observação (ex.: cadência 3-1-1, até a falha na última)" aria-label={`Observação do exercício ${i + 1}`} />
          </li>
        ))}
      </ol>

      <button type="button" className="flex min-h-[44px] w-full items-center justify-center gap-1 rounded-xl border border-dashed border-gray-300 text-sm font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800" onClick={() => onChange([...value, newExercise()])}>
        <Plus size={16} /> Adicionar exercício
      </button>
      {error && <span role="alert" className="block text-xs font-medium text-red-600">{error}</span>}
    </div>
  );
}
