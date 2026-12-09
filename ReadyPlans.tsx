import { useMemo, useState } from 'react';
import { CalendarPlus, Info } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { expandTargets, listAthletes, listGroupMembers, listGroups } from '../../services/athletes';
import { assignReadyPlan } from '../../services/plans';
import { errorMessage } from '../../services/db';
import { GOALS, LEVELS, PLAN_DISCLAIMER, generatePlan, goalInfo, normalizeOptions, type PlanGoal, type PlanLevel } from '../../utils/plans';
import { formatPaceS } from '../../utils/predict';
import { parseDuration, startOfWeek, todayISO, addDays, WEEKDAYS, formatDateBR } from '../../utils/format';
import { sportOf, workoutTypeLabel } from '../../utils/constants';
import { TargetPicker } from '../../components/TargetPicker';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Badge, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';

export default function ReadyPlans() {
  const { session } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(async () => {
    const [athletes, groups, members] = await Promise.all([listAthletes(), listGroups(), listGroupMembers()]);
    return { athletes, groups, members };
  }, []);
  const [goal, setGoal] = useState<PlanGoal>('10k');
  const [level, setLevel] = useState<PlanLevel>('iniciante');
  const [days, setDays] = useState(4);
  const [weeks, setWeeks] = useState(10);
  const [ref5k, setRef5k] = useState('');
  const [start, setStart] = useState(startOfWeek(todayISO()));
  const [aIds, setAIds] = useState<string[]>([]);
  const [gIds, setGIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [openWeek, setOpenWeek] = useState<number | null>(null);

  const info = goalInfo(goal);
  const ref5kS = ref5k.trim() ? parseDuration(ref5k) : null;
  const opts = normalizeOptions({ goal, level, daysPerWeek: days, weeks, ref5kS });
  const plan = useMemo(() => generatePlan(opts), [opts.goal, opts.level, opts.daysPerWeek, opts.weeks, opts.ref5kS]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickGoal(g: PlanGoal) {
    setGoal(g);
    setWeeks(goalInfo(g).defWeeks);
    if (g === 'iniciar') setDays(3);
    else if (goal === 'iniciar') setDays(4);
  }

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;
  const ids = expandTargets(aIds, gIds, data.members);
  const monday = new Date(start + 'T00:00:00').getDay() === 1;

  async function assign() {
    setBusy(true);
    try {
      const n = await assignReadyPlan(session!.user.id, ids, plan.title, plan.workouts, start);
      toast.success(`${n} treino(s) agendados para ${ids.length} atleta(s) — já aparecem em “Treinos”.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const weekWorkouts = (w: number) => plan.workouts.filter((x) => Math.floor(x.dayOffset / 7) === w).sort((a, b) => a.dayOffset - b.dayOffset);

  return (
    <div className="space-y-5">
      <PageHeader title="Planos prontos" subtitle="Do iniciante à maratona: escolha objetivo, nível e frequência, confira a prévia e agende nos Treinos do atleta." />

      <div className="card space-y-4">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Objetivo">
          {GOALS.map((g) => (
            <button key={g.value} type="button" role="radio" aria-checked={goal === g.value} onClick={() => pickGoal(g.value)}
              className={`rounded-full border px-3 py-1.5 text-sm ${goal === g.value ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'border-gray-300 dark:border-gray-700'}`}>
              {g.label}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Nível">
            <select className="input" value={level} disabled={goal === 'iniciar'} onChange={(e) => setLevel(e.target.value as PlanLevel)}>
              {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </Field>
          <Field label="Dias por semana">
            <select className="input" value={opts.daysPerWeek} disabled={goal === 'iniciar'} onChange={(e) => setDays(Number(e.target.value))}>
              {[3, 4, 5, 6].map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </Field>
          <Field label={`Semanas (${info.minWeeks}–${info.maxWeeks})`}>
            <input className="input" type="number" min={info.minWeeks} max={info.maxWeeks} value={opts.weeks} disabled={goal === 'iniciar'} onChange={(e) => setWeeks(Number(e.target.value) || info.defWeeks)} />
          </Field>
          <Field label="Tempo recente de 5 km (opcional)" hint="Ex.: 28:30 — gera ritmos de referência.">
            <input className="input" value={ref5k} onChange={(e) => setRef5k(e.target.value)} placeholder="28:30" disabled={goal === 'iniciar'} />
          </Field>
        </div>
        <p className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400"><Info size={16} className="mt-0.5 shrink-0" /> <span><b>Pré-requisito:</b> {plan.prereq} {PLAN_DISCLAIMER}</span></p>
      </div>

      <Section title={plan.title}>
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <Badge tone="orange">{plan.workouts.length} treinos</Badge>
          {plan.totalKm > 0 && <Badge tone="blue">≈ {plan.totalKm} km no total</Badge>}
          {plan.paceNote && <Badge tone="green">{plan.paceNote}</Badge>}
          {ref5kS == null && ref5k.trim() && <Badge tone="red">Tempo inválido (use mm:ss)</Badge>}
        </div>
        <div className="space-y-2">
          {plan.weeks.map((w, i) => (
            <div key={w.week} className="rounded-lg border border-gray-200 dark:border-gray-800">
              <button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm" onClick={() => setOpenWeek(openWeek === i ? null : i)} aria-expanded={openWeek === i}>
                <span className="font-semibold">Semana {w.week} <span className="font-normal text-gray-500">· {w.phase}</span></span>
                <span className="text-gray-500">{w.km > 0 ? `${w.km} km · ` : ''}{w.sessions} treinos</span>
              </button>
              {openWeek === i && (
                <ul className="divide-y divide-gray-100 border-t border-gray-100 text-sm dark:divide-gray-800 dark:border-gray-800">
                  {weekWorkouts(i).map((x, j) => (
                    <li key={j} className="px-3 py-2">
                      <p className="font-medium">{WEEKDAYS[x.dayOffset % 7]} · {sportOf(x.fields.sport).emoji} {x.fields.name}</p>
                      <p className="text-gray-600 dark:text-gray-400">
                        {workoutTypeLabel(x.fields.workout_type)}{x.fields.planned_pace_s ? ` · ${formatPaceS(x.fields.planned_pace_s)}/km` : ''}
                        {x.fields.main_part ? ` — ${x.fields.main_part}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Agendar para atletas">
        <div className="space-y-4">
          <Field label="Início (a semana 1 começa na segunda-feira)" hint={monday ? undefined : 'Escolha uma segunda-feira: o plano foi montado a partir dela.'}>
            <input className="input max-w-xs" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <TargetPicker athletes={data.athletes} groups={data.groups} athleteIds={aIds} groupIds={gIds} onChange={(a, g) => { setAIds(a); setGIds(g); }} />
          <p className="text-sm text-gray-500">
            {ids.length} atleta(s) · treinos de {formatDateBR(start)} a {formatDateBR(addDays(start, opts.weeks * 7 - 1))}. Os atletas são notificados.
          </p>
          <Button loading={busy} disabled={ids.length === 0 || !start || !monday} onClick={assign}><CalendarPlus size={16} /> Agendar nos Treinos</Button>
        </div>
      </Section>
    </div>
  );
}
