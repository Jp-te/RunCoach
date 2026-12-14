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

      <div className="card space-y-4 p-4">
        <p className="-mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">1 · Objetivo</p>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="radiogroup" aria-label="Objetivo">
          {GOALS.map((g) => (
            <button key={g.value} ref={(el) => { if (el && goal === g.value) el.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }} type="button" role="radio" aria-checked={goal === g.value} onClick={() => pickGoal(g.value)}
              className={`shrink-0 rounded-[14px] border-2 px-3.5 py-2.5 text-left text-sm ${goal === g.value ? 'border-brand-400 bg-gray-100 font-bold text-brand-700 dark:bg-gray-950 dark:text-brand-400' : 'border-transparent bg-gray-100 dark:bg-gray-950'}`}>
              {g.label}
            </button>
          ))}
        </div>
        <p className="-mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">2 · Ajustes</p>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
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
          <Field label="Semanas" hint={`${info.minWeeks}–${info.maxWeeks}`}>
            <input className="input" type="number" min={info.minWeeks} max={info.maxWeeks} value={opts.weeks} disabled={goal === 'iniciar'} onChange={(e) => setWeeks(Number(e.target.value) || info.defWeeks)} />
          </Field>
          <Field label="Tempo de 5 km (opcional)" hint="Ex.: 28:30">
            <input className="input" value={ref5k} onChange={(e) => setRef5k(e.target.value)} placeholder="28:30" disabled={goal === 'iniciar'} />
          </Field>
        </div>
        <p className="flex items-start gap-2 rounded-[14px] bg-gray-100 p-3 text-[13px] text-gray-600 dark:bg-gray-950 dark:text-gray-400"><Info size={16} className="mt-0.5 shrink-0" /> <span><b>Pré-requisito:</b> {plan.prereq} {PLAN_DISCLAIMER}</span></p>
      </div>

      <Section title={plan.title}>
        <div className="mb-3 grid grid-cols-3 gap-2.5">
          {[[String(plan.weeks.length), 'SEMANAS'], [String(plan.workouts.length), 'TREINOS'], [plan.totalKm > 0 ? `${plan.totalKm}` : '—', 'KM NO TOTAL']].map(([v, l]) => (
            <div key={l} className="rounded-[14px] bg-gray-100 p-3 dark:bg-gray-950"><p className="font-display text-[34px] leading-none">{v}</p><p className="mt-0.5 text-[11px] tracking-[0.06em] text-gray-500 dark:text-gray-400">{l}</p></div>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          {plan.paceNote && <Badge tone="green">{plan.paceNote}</Badge>}
          {ref5kS == null && ref5k.trim() && <Badge tone="red">Tempo inválido (use mm:ss)</Badge>}
        </div>
        <div className="space-y-2">
          {plan.weeks.map((w, i) => (
            <div key={w.week} className="overflow-hidden rounded-[14px] bg-gray-100 dark:bg-gray-950">
              <button type="button" className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left text-sm" onClick={() => setOpenWeek(openWeek === i ? null : i)} aria-expanded={openWeek === i}>
                <span className="min-w-0"><span className="block font-display text-xl leading-tight">Semana {w.week}</span><span className="block truncate text-xs text-gray-500">{w.phase}</span></span>
                <span className="shrink-0 text-right text-xs text-gray-500"><span className="block font-display text-xl text-brand-600 dark:text-brand-400">{w.km > 0 ? `${w.km} km` : `${w.sessions} treinos`}</span>{w.km > 0 ? `${w.sessions} treinos` : null}</span>
              </button>
              {openWeek === i && (
                <ul className="divide-y divide-gray-200 border-t border-gray-200 text-sm dark:divide-gray-800 dark:border-gray-800">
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

      <Section title="3 · Agendar para atletas">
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
