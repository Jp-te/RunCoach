import heroRun from '../../assets/hero-run.jpg';
import heroGym from '../../assets/hero-gym.jpg';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronUp, MessageSquare, Pencil, PlusCircle, Radio } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { listModalities } from '../../services/athletes';
import { deleteLog, listLogDates, listLogs, listStrengthHistory, listWorkouts, saveLog } from '../../services/training';
import { listMessages } from '../../services/communication';
import { useAuth } from '../../contexts/AuthContext';
import { addDays, formatDistance, formatDuration, formatPace, startOfWeek, todayISO, weekdayOf } from '../../utils/format';
import { sportOf, workoutTypeLabel } from '../../utils/constants';
import type { Workout, WorkoutLog } from '../../types';
import LogForm from '../../components/LogForm';
import StrengthLogger from '../../components/StrengthLogger';
import { doneSets, formatVolume, isStrengthWorkout, volumeKg, workoutExercises } from '../../utils/strength';
import NoAthleteRecord from '../../components/NoAthleteRecord';
import { WorkoutDetails } from '../../components/WorkoutCard';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Modal } from '../../components/ui/Modal';
import { Badge, ErrorBox, Spinner } from '../../components/ui/Misc';
import { errorMessage } from '../../services/db';
import { useMe } from './useMe';

export default function Today() {
  const { athlete } = useMe();
  const { session } = useAuth();
  const toast = useToast();
  const today = todayISO();
  const weekStart = startOfWeek(today);

  const { data, loading, error, reload } = useAsync(async () => {
    if (!athlete) return null;
    const [workouts, logs, modalities, messages, strengthHist, logDates] = await Promise.all([
      listWorkouts({ athleteId: athlete.id, from: addDays(today, -7), to: addDays(today, 7) }),
      listLogs({ athleteId: athlete.id, from: addDays(weekStart, -7) }),
      listModalities(), listMessages(athlete.id), listStrengthHistory(athlete.id), listLogDates(athlete.id, addDays(today, -120)),
    ]);
    return { workouts, logs, modalities, messages, strengthHist, logDates };
  }, [athlete?.id]);

  const [logging, setLogging] = useState<{ w: Workout | null; log: WorkoutLog | null; forca?: boolean } | null>(null);
  const [removing, setRemoving] = useState<WorkoutLog | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  if (!athlete) return <NoAthleteRecord />;
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const myId = session!.user.id;
  const unread = data.messages.filter((m) => m.sender_id !== myId && !m.read_at).length;
  const todays = data.workouts.filter((w) => w.scheduled_date === today);
  const overdue = data.workouts.filter((w) => w.scheduled_date < today && !data.logs.some((l) => l.workout_id === w.id));
  const upcoming = data.workouts.filter((w) => w.scheduled_date > today);
  const logOf = (w: Workout) => data.logs.find((l) => l.workout_id === w.id) ?? null;

  const weekWorkouts = data.workouts.filter((w) => w.scheduled_date >= weekStart && w.scheduled_date <= addDays(weekStart, 6));
  const weekDone = weekWorkouts.filter((w) => logOf(w) && logOf(w)!.status !== 'nao_realizado').length;
  const pct = weekWorkouts.length ? Math.round((weekDone / weekWorkouts.length) * 100) : 0;

  // sequência: dias seguidos com treino registrado (hoje ainda pode estar em aberto)
  const doneDays = new Set(data.logDates.filter((l) => l.status !== 'nao_realizado').map((l) => l.log_date));
  let streak = 0;
  for (let d = doneDays.has(today) ? today : addDays(today, -1); doneDays.has(d); d = addDays(d, -1)) streak++;

  const main = todays[0] ?? null;
  const mainLog = main ? logOf(main) : null;
  const mainDone = !!mainLog && mainLog.status !== 'nao_realizado';
  const MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const isoWeek = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);
    const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    return 1 + Math.round(((d.getTime() - y.getTime()) / 864e5 - 3 + ((y.getUTCDay() + 6) % 7)) / 7);
  };
  const dateLabel = `${weekdayOf(today)} · ${today.slice(8)} ${MES[Number(today.slice(5, 7)) - 1]} · SEMANA ${isoWeek(today)}`.toUpperCase();

  const chips = (w: Workout) => {
    const c: string[] = [];
    if (w.distance_m != null) c.push(formatDistance(w.distance_m));
    if (w.planned_time_s != null) c.push(formatDuration(w.planned_time_s));
    if (w.planned_pace_s != null) c.push(formatPace(w.planned_pace_s));
    if (w.exercises?.length) c.push(`${w.exercises.length} exercícios`);
    return c;
  };
  const isStrength = (w: Workout) => isStrengthWorkout(w);
  const statusOf = (w: Workout) => {
    const l = logOf(w);
    return !l ? 'pendente' : l.status === 'nao_realizado' ? 'falhou' : 'feito';
  };

  const mainDesc = main
    ? (main.main_part || main.notes || chips(main).join(' · ') || workoutTypeLabel(main.workout_type))
    : 'Sem treino marcado. Descanse, ou se quiser, grave uma atividade por conta própria.';

  /** Cartão grande do treino de hoje: o que fazer e o botão principal. */
  const hero = (w: Workout) => {
    const log = logOf(w);
    const done = log && log.status !== 'nao_realizado';
    return (
      <div key={w.id} className={`relative isolate overflow-hidden rounded-3xl p-5 shadow-lg ${done ? 'bg-gradient-to-br from-green-600 to-emerald-700 text-white' : 'bg-gray-950 text-white'}`}>
        {!done && <img src={isStrength(w) ? heroGym : heroRun} alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full object-cover opacity-70" />}
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-gray-950 via-gray-950/60 to-gray-950/10" />
        <p className="text-xs font-semibold uppercase tracking-wider opacity-80">{done ? 'Treino feito' : 'Seu treino de hoje'}</p>
        <p className="mt-1 font-display text-4xl uppercase leading-none tracking-wide">{sportOf(w.sport).emoji} {w.name}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {chips(w).map((c) => <span key={c} className="rounded-full bg-white/15 px-3 py-1 text-sm font-bold">{c}</span>)}
        </div>
        {done && log ? (
          <div className="mt-4 rounded-2xl bg-white/10 p-3 text-sm">
            <p className="flex items-center gap-1 font-bold"><CheckCircle2 size={16} /> {log.strength?.length ? `Você fez ${doneSets(log.strength)} séries${volumeKg(log.strength) > 0 ? ` · ${formatVolume(volumeKg(log.strength))}` : ''} em ${formatDuration(log.time_s)}` : `Você fez ${formatDistance(log.distance_m)} em ${formatDuration(log.time_s)}${log.avg_pace_s ? ` (${formatPace(log.avg_pace_s)})` : ''}`}</p>
            <div className="mt-2 flex gap-2">
              <button className="rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold" onClick={() => setLogging({ w, log })}><Pencil size={14} className="mr-1 inline" />Editar</button>
              <button className="rounded-xl px-3 py-2 text-sm font-semibold underline" onClick={() => setRemoving(log)}>Remover</button>
            </div>
          </div>
        ) : (
          isStrength(w) ? (
            <div className="mt-4"><button className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-4 text-base font-extrabold text-on-brand shadow" onClick={() => setLogging({ w, log: null })}>🏋️ Iniciar treino</button></div>
          ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link to={`/atleta/gravar?treino=${w.id}`} className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-brand-500 px-4 text-base font-extrabold text-on-brand shadow"><Radio size={20} /> Gravar com GPS</Link>
            <button className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-white/15 px-4 text-base font-bold" onClick={() => setLogging({ w, log: null })}><CheckCircle2 size={20} /> Já fiz, registrar</button>
          </div>
          )
        )}
        <button className="mt-3 flex items-center gap-1 text-sm font-semibold opacity-90 underline-offset-2 hover:underline" onClick={() => setOpenId(openId === w.id ? null : w.id)} aria-expanded={openId === w.id}>
          {openId === w.id ? <>Esconder detalhes <ChevronUp size={16} /></> : <>Ver como fazer <ChevronDown size={16} /></>}
        </button>
        {openId === w.id && <div className="mt-3 rounded-2xl bg-white p-4 text-gray-900"><WorkoutDetails w={w} modalities={data.modalities} /></div>}
      </div>
    );
  };

  /** Linha compacta para treinos pendentes e próximos. */
  const row = (w: Workout) => {
    const st = statusOf(w);
    const isOpen = openId === w.id;
    return (
      <div key={w.id} className="card overflow-hidden">
        <button className="flex w-full items-center gap-3 p-3 text-left" onClick={() => setOpenId(isOpen ? null : w.id)} aria-expanded={isOpen}>
          <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-gray-100 text-[11px] font-bold uppercase leading-tight dark:bg-gray-800">
            {weekdayOf(w.scheduled_date).slice(0, 3)}<span className="text-base">{w.scheduled_date.slice(8)}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{sportOf(w.sport).emoji} {w.name}</span>
            <span className="block truncate text-sm text-gray-500">{chips(w).join(' · ') || workoutTypeLabel(w.workout_type)}</span>
          </span>
          {st === 'feito' ? <Badge tone="green">Feito</Badge> : st === 'falhou' ? <Badge tone="red">Não fiz</Badge> : <Badge tone="orange">A fazer</Badge>}
          {isOpen ? <ChevronUp size={18} className="shrink-0 text-gray-400" /> : <ChevronDown size={18} className="shrink-0 text-gray-400" />}
        </button>
        {isOpen && (
          <div className="space-y-3 border-t border-gray-100 p-4 dark:border-gray-800">
            <WorkoutDetails w={w} modalities={data.modalities} />
            {statusOf(w) === 'feito' ? (
              <Button size="sm" variant="secondary" onClick={() => setLogging({ w, log: logOf(w) })}><Pencil size={14} /> Editar registro</Button>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                {!isStrengthWorkout(w) && sportOf(w.sport).gps && <Link to={`/atleta/gravar?treino=${w.id}`} className="btn btn-primary w-full sm:w-auto"><Radio size={16} /> Gravar com GPS</Link>}
                <Button className="w-full sm:w-auto" variant={!isStrengthWorkout(w) && sportOf(w.sport).gps ? 'secondary' : 'primary'} onClick={() => setLogging({ w, log: null })}>{isStrengthWorkout(w) ? <>🏋️ Iniciar treino</> : <><CheckCircle2 size={16} /> Já fiz, registrar</>}</Button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const dayState = (d: string) => {
    const ws = data.workouts.filter((w) => w.scheduled_date === d);
    if (ws.length === 0) return 'rest';
    if (ws.every((w) => statusOf(w) === 'feito')) return 'done';
    if (d < today) return 'missed';
    return 'todo';
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho com foto — igual ao modelo E */}
      <div className="relative -mx-4 -mt-5 h-[360px] overflow-hidden rounded-b-3xl dark:rounded-none sm:-mx-6 lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <img src={main && isStrength(main) ? heroGym : heroRun} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-gray-950/15 via-gray-950/5 to-gray-950" />
        <span className="absolute left-5 top-[calc(1.5rem+env(safe-area-inset-top))] text-[13px] font-semibold tracking-[0.14em] text-white lg:hidden">RUNCOACH</span>
        <div className="absolute inset-x-5 bottom-8 flex flex-col gap-1.5 text-white">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-400">{mainDone ? 'Treino feito · ' : ''}{dateLabel}</span>
          <h1 className="font-display text-[52px] leading-none">{main ? main.name : 'Dia livre'}</h1>
          <span className="text-[15px] leading-snug text-gray-300">{mainDesc}</span>
        </div>
      </div>

      <div className="space-y-4">
        {main && mainDone && mainLog ? (
          <div className="rounded-2xl bg-gray-100 p-4 text-sm dark:bg-gray-900">
            <p className="flex items-center gap-1 font-bold text-brand-600 dark:text-brand-400"><CheckCircle2 size={16} /> {mainLog.strength?.length ? `Você fez ${doneSets(mainLog.strength)} séries${volumeKg(mainLog.strength) > 0 ? ` · ${formatVolume(volumeKg(mainLog.strength))}` : ''} em ${formatDuration(mainLog.time_s)}` : `Você fez ${formatDistance(mainLog.distance_m)} em ${formatDuration(mainLog.time_s)}${mainLog.avg_pace_s ? ` (${formatPace(mainLog.avg_pace_s)})` : ''}`}</p>
            <div className="mt-2 flex gap-2">
              <button className="rounded-xl bg-gray-200 px-3 py-2 text-sm font-semibold dark:bg-gray-800" onClick={() => setLogging({ w: main, log: mainLog })}><Pencil size={14} className="mr-1 inline" />Editar</button>
              <button className="rounded-xl px-3 py-2 text-sm font-semibold underline" onClick={() => setRemoving(mainLog)}>Remover</button>
            </div>
          </div>
        ) : main ? (
          isStrength(main) ? (
            <button className="h-14 w-full rounded-[14px] bg-brand-500 text-base font-bold tracking-[0.04em] text-on-brand" onClick={() => setLogging({ w: main, log: null })}>Iniciar treino</button>
          ) : (
            <Link to={`/atleta/gravar?treino=${main.id}`} className="flex h-14 w-full items-center justify-center rounded-[14px] bg-brand-500 text-base font-bold tracking-[0.04em] text-on-brand">Começar com GPS</Link>
          )
        ) : (
          <Link to="/atleta/gravar" className="flex h-14 w-full items-center justify-center rounded-[14px] bg-brand-500 text-base font-bold tracking-[0.04em] text-on-brand">Gravar atividade</Link>
        )}

        {main && !mainDone && (
          <div className="-mt-1 flex items-center justify-center gap-5 text-sm font-semibold text-gray-500 dark:text-gray-400">
            {!isStrength(main) && <button onClick={() => setLogging({ w: main, log: null })}>Já fiz, registrar</button>}
            <button onClick={() => setOpenId(openId === main.id ? null : main.id)} aria-expanded={openId === main.id}>{openId === main.id ? 'Esconder detalhes' : 'Ver como fazer'}</button>
          </div>
        )}
        {!main && (
          <div className="-mt-1 flex items-center justify-center gap-5 text-sm font-semibold text-gray-500 dark:text-gray-400">
            <button onClick={() => setLogging({ w: null, log: null })}>Registrar treino avulso</button>
            <button onClick={() => setLogging({ w: null, log: null, forca: true })}>Musculação</button>
          </div>
        )}
        {main && openId === main.id && <div className="rounded-2xl bg-white p-4 text-gray-900"><WorkoutDetails w={main} modalities={data.modalities} /></div>}

        {unread > 0 && (
          <Link to="/atleta/mensagens" className="flex items-center gap-2 rounded-2xl border border-brand-200 bg-brand-50 p-3 text-sm font-semibold text-brand-800 dark:border-brand-900 dark:bg-brand-900/20 dark:text-brand-200">
            <MessageSquare size={18} /> {unread === 1 ? 'Nova mensagem do professor' : `${unread} novas mensagens do professor`} — toque para ler
          </Link>
        )}

        {todays.length > 1 && <div className="space-y-3">{todays.slice(1).map(hero)}</div>}
      </div>

      <div className="flex divide-x divide-gray-200 border-y border-gray-200 py-3.5 dark:divide-gray-800 dark:border-gray-800" aria-label="Resumo">
        <div className="flex-1">
          <p className="font-display text-[35px] leading-none">{weekDone}/{weekWorkouts.length}</p>
          <p className="mt-0.5 text-xs uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400">Treinos na semana</p>
        </div>
        <div className="flex-1 pl-5">
          <p className="font-display text-[35px] leading-none">{streak}</p>
          <p className="mt-0.5 text-xs uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400">{streak === 1 ? 'Dia seguido' : 'Dias seguidos'}</p>
        </div>
      </div>

      {upcoming[0] && (() => {
        const n = upcoming[0];
        const ex = workoutExercises(n).exercises;
        const sets = ex.reduce((a, e) => a + (e.sets || 0), 0);
        const resumo = isStrength(n) ? `${ex.length} exercícios${sets ? ` · ${sets} séries` : ''}` : chips(n).join(' · ') || workoutTypeLabel(n.workout_type);
        return (
          <div className="flex items-stretch gap-3.5 overflow-hidden rounded-[14px] bg-gray-100 dark:bg-gray-900">
            <img src={isStrength(n) ? heroGym : heroRun} alt="" aria-hidden className="min-h-[88px] w-24 shrink-0 object-cover" />
            <div className="flex min-w-0 flex-col justify-center gap-[3px] py-3.5 pr-3.5">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-600 dark:text-brand-400">Próximo · {weekdayOf(n.scheduled_date)}</p>
              <p className="truncate font-display text-[25px] leading-tight">{n.name}</p>
              <p className="truncate text-[13px] text-gray-500 dark:text-gray-400">{resumo}</p>
            </div>
          </div>
        );
      })()}

      <section className="card p-4" aria-label="Sua semana">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl uppercase tracking-wide">Sua semana</h2>
          <span className="text-sm text-gray-500">{weekWorkouts.length ? `${weekDone} de ${weekWorkouts.length} treinos` : 'sem treinos'}</span>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
          {weekDays.map((d) => {
            const st = dayState(d);
            const isToday = d === today;
            return (
              <div key={d} className="flex flex-col items-center gap-1">
                <span className={`text-[11px] font-semibold uppercase ${isToday ? 'text-brand-600 dark:text-brand-400' : 'text-gray-400'}`}>{weekdayOf(d).slice(0, 3)}</span>
                <span aria-label={`${weekdayOf(d)}: ${st === 'done' ? 'feito' : st === 'missed' ? 'não feito' : st === 'todo' ? 'a fazer' : 'descanso'}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${
                    st === 'done' ? 'bg-green-500 text-white' : st === 'missed' ? 'bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-300' : st === 'todo' ? 'bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300' : 'bg-gray-100 text-gray-400 dark:bg-gray-800'
                  } ${isToday ? 'ring-2 ring-brand-500 ring-offset-2 dark:ring-offset-gray-900' : ''}`}>
                  {st === 'done' ? '✓' : d.slice(8)}
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da semana"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} /></div>
      </section>

      {overdue.length > 0 && (
        <div>
          <h2 className="mb-2 font-display text-2xl uppercase tracking-wide">Ficaram para trás</h2>
          <div className="space-y-2">{overdue.map(row)}</div>
        </div>
      )}

      {upcoming.length > 1 && (
        <div>
          <h2 className="mb-2 font-display text-2xl uppercase tracking-wide">Depois</h2>
          <div className="space-y-2">{upcoming.slice(1, 6).map(row)}</div>
        </div>
      )}

      {todays.length > 0 && (
        <button className="w-full rounded-2xl border border-dashed border-gray-300 py-3 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300" onClick={() => setLogging({ w: null, log: null })}>
          <PlusCircle size={16} className="mr-1 inline" /> Registrar outro treino (avulso)
        </button>
      )}

      {logging && (logging.forca || (logging.w && isStrength(logging.w)) || (logging.log?.strength?.length ?? 0) > 0) && (
        <StrengthLogger key={logging.log?.id ?? logging.w?.id ?? 'avulso'} workoutId={logging.w?.id ?? null} title={logging.w?.name ?? 'Musculação'} planned={logging.w ? workoutExercises(logging.w).exercises : []}
          history={data.strengthHist} initial={logging.log} logDate={logging.log?.log_date ?? (logging.w && logging.w.scheduled_date <= today ? logging.w.scheduled_date : today)}
          onClose={() => setLogging(null)}
          onSave={async (input) => {
            await saveLog(athlete.professor_id, athlete.id, logging.w?.id ?? null, input, logging.log?.id);
            toast.success('Treino salvo! 💪');
            setLogging(null);
            await reload();
          }} />
      )}
      <Modal open={logging !== null && !(logging.forca || (logging.w && isStrength(logging.w)) || (logging.log?.strength?.length ?? 0) > 0)} title={logging?.log ? 'Editar registro' : logging?.w ? `Registrar: ${logging.w.name}` : 'Registrar treino avulso'} onClose={() => setLogging(null)}>
        {logging && (
          <LogForm key={logging.log?.id ?? logging.w?.id ?? 'avulso'} initial={logging.log} defaultDate={logging.w && logging.w.scheduled_date <= today ? logging.w.scheduled_date : today}
            plannedDistanceM={logging.w?.distance_m} onCancel={() => setLogging(null)}
            onSubmit={async (input) => {
              await saveLog(athlete.professor_id, athlete.id, logging.w?.id ?? null, input, logging.log?.id);
              toast.success('Treino registrado!');
              setLogging(null);
              await reload();
            }} />
        )}
      </Modal>

      <ConfirmDialog open={removing !== null} title="Remover registro" confirmLabel="Remover" message="O treino voltará a aparecer como pendente." onClose={() => setRemoving(null)}
        onConfirm={async () => { try { await deleteLog(removing!.id); setRemoving(null); await reload(); } catch (e) { toast.error(errorMessage(e)); } }} />
    </div>
  );
}
