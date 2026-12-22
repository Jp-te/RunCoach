import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { listModalities } from '../../services/athletes';
import { listLogs, listWorkouts, saveLog } from '../../services/training';
import { addDays, formatDateBR, formatDistance, formatDuration, formatPace, startOfWeek, todayISO, weekdayOf } from '../../utils/format';
import heroRun from '../../assets/hero-run.jpg';
import heroGym from '../../assets/hero-gym.jpg';
import { logStatusLabel, workoutTypeLabel } from '../../utils/constants';
import type { Workout, WorkoutLog } from '../../types';
import LogForm from '../../components/LogForm';
import StrengthLogger from '../../components/StrengthLogger';
import { doneSets, formatVolume, isStrengthWorkout, volumeKg, workoutExercises } from '../../utils/strength';
import NoAthleteRecord from '../../components/NoAthleteRecord';
import { WorkoutDetails } from '../../components/WorkoutCard';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Badge, EmptyState, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
import { useMe } from './useMe';

export default function MyWorkouts() {
  const { athlete } = useMe();
  const toast = useToast();
  const [weekStart, setWeekStart] = useState(startOfWeek(todayISO()));
  const { data, loading, error, reload } = useAsync(async () => {
    if (!athlete) return null;
    const [workouts, logs, modalities, history] = await Promise.all([
      listWorkouts({ athleteId: athlete.id, from: weekStart, to: addDays(weekStart, 6) }),
      listLogs({ athleteId: athlete.id, from: weekStart, to: addDays(weekStart, 6) }),
      listModalities(),
      listLogs({ athleteId: athlete.id }),
    ]);
    return { workouts, logs, modalities, history };
  }, [athlete?.id, weekStart]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [logging, setLogging] = useState<{ w: Workout; log: WorkoutLog | null } | null>(null);

  if (!athlete) return <NoAthleteRecord />;
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  return (
    <div className="space-y-5">
      <PageHeader title="Meus treinos" subtitle={`Semana · ${formatDateBR(weekStart).slice(0, 5)} a ${formatDateBR(addDays(weekStart, 6)).slice(0, 5)}`} />
      <div className="flex items-center gap-2.5">
        <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-800" aria-label="Semana anterior" onClick={() => setWeekStart(addDays(weekStart, -7))}><ChevronLeft size={20} /></button>
        <button className="h-11 flex-1 rounded-full border border-gray-300 bg-white text-sm font-semibold dark:border-gray-800 dark:bg-gray-900" onClick={() => setWeekStart(startOfWeek(todayISO()))}>{weekStart === startOfWeek(todayISO()) ? 'Esta semana' : `${formatDateBR(weekStart)} – ${formatDateBR(addDays(weekStart, 6))}`}</button>
        <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-800" aria-label="Próxima semana" onClick={() => setWeekStart(addDays(weekStart, 7))}><ChevronRight size={20} /></button>
      </div>

      <div className="space-y-2.5">
        {days.map((d) => {
          const ws = data.workouts.filter((w) => w.scheduled_date === d);
          const isToday = d === todayISO();
          const dayBox = (
            <div className={`flex w-[58px] shrink-0 flex-col items-center justify-center border-r border-gray-200 dark:border-gray-800 ${isToday ? 'text-brand-600 dark:text-brand-400' : ''}`}>
              <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">{weekdayOf(d).slice(0, 3)}</span>
              <span className="font-display text-[28px] leading-none">{d.slice(8)}</span>
            </div>
          );
          if (ws.length === 0) {
            return <div key={d} className="flex items-stretch overflow-hidden rounded-[14px] bg-gray-100 py-3 opacity-70 dark:bg-gray-900">{dayBox}<div className="flex flex-col justify-center px-3"><span className="font-display text-[22px] leading-tight">Descanso</span><span className="text-xs text-gray-500 dark:text-gray-400">Dia livre</span></div></div>;
          }
          return ws.map((w) => {
            const log = data.logs.find((l) => l.workout_id === w.id) ?? null;
            const strength = isStrengthWorkout(w);
            const isOpen = openId === w.id;
            const badge = log
              ? <Badge tone={log.status === 'concluido' ? 'green' : log.status === 'parcial' ? 'yellow' : 'red'}>{logStatusLabel(log.status)}</Badge>
              : d < todayISO() ? <Badge tone="red">Sem registro</Badge> : <Badge tone="orange">A fazer</Badge>;
            const n = strength ? workoutExercises(w).exercises : [];
            const resumo = strength ? `${n.length} exercícios · ${n.reduce((a, e) => a + (e.sets || 0), 0)} séries` : [w.distance_m != null ? formatDistance(w.distance_m) : null, w.planned_time_s != null ? formatDuration(w.planned_time_s) : null, w.planned_pace_s != null ? formatPace(w.planned_pace_s) : null].filter(Boolean).join(' · ') || workoutTypeLabel(w.workout_type);
            return (
              <div key={w.id} className={`overflow-hidden rounded-[14px] bg-gray-100 dark:bg-gray-900 ${isToday ? 'ring-1 ring-brand-500/60' : ''}`}>
                <button className="flex w-full items-stretch text-left" onClick={() => setOpenId(isOpen ? null : w.id)} aria-expanded={isOpen}>
                  {dayBox}
                  <img src={strength ? heroGym : heroRun} alt="" aria-hidden className="w-16 shrink-0 object-cover" />
                  <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-3 py-3">
                    <span className="truncate font-display text-[22px] leading-tight">{w.name}</span>
                    <span className="truncate text-xs text-gray-500 dark:text-gray-400">{resumo}</span>
                  </span>
                  <span className="flex items-center pr-3">{badge}</span>
                </button>
                {isOpen && (
                  <div className="space-y-3 border-t border-gray-200 p-4 dark:border-gray-800">
                    <WorkoutDetails w={w} modalities={data.modalities} />
                    {d <= todayISO() && <Button size="sm" variant={log ? 'secondary' : 'primary'} onClick={() => setLogging({ w, log })}>{log ? 'Editar registro' : 'Registrar'}</Button>}
                  </div>
                )}
              </div>
            );
          });
        })}
      </div>

      <Section title="Histórico de treinos realizados">
        {data.history.length === 0 ? <EmptyState title="Nenhum treino registrado ainda" /> : (
          <>
            {/* Celular: um cartão por treino (nada fica cortado) */}
            <ul className="space-y-2.5 md:hidden">
              {data.history.slice(0, 60).map((l) => {
                const isStr = (l.strength?.length ?? 0) > 0;
                const vol = volumeKg(l.strength);
                const hasTime = l.time_s != null && l.time_s > 0 && l.time_s < 6 * 3600;
                return (
                  <li key={l.id} className="rounded-2xl border border-gray-200 p-3.5 dark:border-gray-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-gray-600 dark:text-gray-300">{weekdayOf(l.log_date)}, {formatDateBR(l.log_date)}</span>
                      <Badge tone={l.status === 'concluido' ? 'green' : l.status === 'parcial' ? 'yellow' : 'red'}>{logStatusLabel(l.status)}</Badge>
                    </div>
                    <p className="mt-1.5 font-display text-3xl leading-none">
                      {isStr ? `🏋️ ${doneSets(l.strength)} séries` : formatDistance(l.distance_m)}
                      {isStr && vol > 0 && <span className="ml-2 text-base font-sans font-semibold text-gray-500">{formatVolume(vol)}</span>}
                    </p>
                    <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      {hasTime && <div><dt className="inline text-gray-500">Tempo </dt><dd className="inline font-semibold">{formatDuration(l.time_s)}</dd></div>}
                      {!isStr && l.avg_pace_s ? <div><dt className="inline text-gray-500">Ritmo </dt><dd className="inline font-semibold">{formatPace(l.avg_pace_s)}</dd></div> : null}
                      {l.rpe ? <div><dt className="inline text-gray-500">Esforço </dt><dd className="inline font-semibold">{l.rpe}/10</dd></div> : null}
                    </dl>
                  </li>
                );
              })}
            </ul>
            {/* Tela grande: tabela */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[520px]">
                <thead><tr className="border-b border-gray-200 dark:border-gray-800"><th className="th">Data</th><th className="th">Distância</th><th className="th">Tempo</th><th className="th">Ritmo</th><th className="th">Esforço</th><th className="th">Situação</th></tr></thead>
                <tbody>
                  {data.history.slice(0, 60).map((l) => (
                    <tr key={l.id} className="border-b border-gray-100 dark:border-gray-800/60">
                      <td className="td">{formatDateBR(l.log_date)}</td>
                      <td className="td">{l.strength?.length ? `🏋️ ${doneSets(l.strength)} séries${volumeKg(l.strength) > 0 ? ` · ${formatVolume(volumeKg(l.strength))}` : ''}` : formatDistance(l.distance_m)}</td>
                      <td className="td">{l.time_s != null && l.time_s > 0 && l.time_s < 6 * 3600 ? formatDuration(l.time_s) : '—'}</td>
                      <td className="td">{formatPace(l.avg_pace_s)}</td><td className="td">{l.rpe ? `${l.rpe}/10` : '—'}</td>
                      <td className="td"><Badge tone={l.status === 'concluido' ? 'green' : l.status === 'parcial' ? 'yellow' : 'red'}>{logStatusLabel(l.status)}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Section>

      {logging && (isStrengthWorkout(logging.w) || (logging.log?.strength?.length ?? 0) > 0) && (
        <StrengthLogger key={logging.w.id} workoutId={logging.w.id} title={logging.w.name} planned={workoutExercises(logging.w).exercises}
          history={data.history} initial={logging.log} logDate={logging.log?.log_date ?? logging.w.scheduled_date} onClose={() => setLogging(null)}
          onSave={async (input) => { await saveLog(athlete.professor_id, athlete.id, logging.w.id, input, logging.log?.id); toast.success('Registro salvo.'); setLogging(null); await reload(); }} />
      )}
      <Modal open={logging !== null && !(isStrengthWorkout(logging.w) || (logging.log?.strength?.length ?? 0) > 0)} title={logging ? `Registrar: ${logging.w.name}` : ''} onClose={() => setLogging(null)}>
        {logging && <LogForm key={logging.w.id} initial={logging.log} defaultDate={logging.w.scheduled_date} plannedDistanceM={logging.w.distance_m} onCancel={() => setLogging(null)}
          onSubmit={async (input) => { await saveLog(athlete.professor_id, athlete.id, logging.w.id, input, logging.log?.id); toast.success('Registro salvo.'); setLogging(null); await reload(); }} />}
      </Modal>
    </div>
  );
}
