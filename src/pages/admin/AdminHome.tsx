import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, GraduationCap, UserCheck, Users } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { countByAthlete, lastLogByAthlete } from '../../services/admin';
import { daysBetween, formatDateBR, formatDistance, todayISO } from '../../utils/format';
import { logStatusLabel } from '../../utils/constants';
import { Badge, EmptyState, ErrorBox, PageHeader, Section, Spinner, StatCard } from '../../components/ui/Misc';
import { fromToday, loadPanel, ownerOf, WINDOW_DAYS } from './shared';

const STALE_DAYS = 14;

export default function AdminHome() {
  const { data, loading, error, reload } = useAsync(loadPanel, []);
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const today = todayISO();
  const professors = data.profiles.filter((p) => p.role === 'professor');
  const real = data.athletes.filter((a) => !a.is_demo);
  const active = real.filter((a) => a.status === 'ativo');
  const withAccount = active.filter((a) => a.user_id);
  const last = lastLogByAthlete(data.logs);
  const week = countByAthlete(data.logs, fromToday(-6));
  const logsWeek = [...week.values()].reduce((a, b) => a + b, 0);
  const activeThisWeek = [...week.keys()].length;
  const nameOf = (id: string) => data.athletes.find((a) => a.id === id)?.full_name ?? 'Aluno';

  const stale = withAccount
    .map((a) => ({ a, days: last.has(a.id) ? daysBetween(last.get(a.id) as string, today) : null }))
    .filter((x) => x.days === null || x.days >= STALE_DAYS)
    .sort((x, y) => (y.days ?? 9999) - (x.days ?? 9999))
    .slice(0, 10);
  const orphans = active.filter((a) => !ownerOf(data, a.professor_id).active);
  const waiting = active.filter((a) => !a.user_id).length;

  return (
    <div className="space-y-5">
      <PageHeader title="Visão geral" subtitle={`Tudo o que acontece no RunCoach · treinos dos últimos ${WINDOW_DAYS} dias carregados`} />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Professores" value={professors.length} icon={<GraduationCap size={22} />} />
        <StatCard label="Alunos ativos" value={active.length} hint={`${real.length - active.length} inativos · ${waiting} aguardando 1º acesso`} icon={<Users size={22} />} tone="blue" />
        <StatCard label="Treinaram na semana" value={activeThisWeek} hint={`de ${withAccount.length} com conta ativa`} icon={<UserCheck size={22} />} tone="green" />
        <StatCard label="Treinos na semana" value={logsWeek} hint="registrados (GPS ou manual)" icon={<Activity size={22} />} />
      </div>

      {orphans.length > 0 && (
        <div className="card flex flex-wrap items-center gap-3 border-yellow-300 bg-yellow-50 p-4 dark:border-yellow-700 dark:bg-yellow-900/20" role="status">
          <AlertTriangle size={20} className="text-yellow-700 dark:text-yellow-400" aria-hidden />
          <p className="flex-1 text-sm font-medium">
            {orphans.length} {orphans.length === 1 ? 'aluno está' : 'alunos estão'} sem professor ativo. Eles continuam treinando, mas ninguém acompanha.
          </p>
          <Link to="/admin/alunos?sem=1" className="btn btn-secondary btn-sm">Ver alunos</Link>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Atividade recente">
          {data.logs.length === 0 ? (
            <EmptyState title="Sem treinos registrados" text="Quando os alunos registrarem treinos, eles aparecem aqui." />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {data.logs.slice(0, 12).map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{nameOf(l.athlete_id)}</p>
                    <p className="truncate text-xs text-gray-500">
                      {formatDateBR(l.log_date)} · {l.distance_m ? formatDistance(l.distance_m) : l.sport ?? 'treino'} · prof. {ownerOf(data, l.professor_id).name}
                    </p>
                  </div>
                  <Badge tone={l.status === 'concluido' ? 'green' : l.status === 'parcial' ? 'yellow' : 'red'}>{logStatusLabel(l.status as never)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={`Parados há ${STALE_DAYS}+ dias`}>
          {stale.length === 0 ? (
            <EmptyState title="Ninguém parado" text="Todos os alunos com conta treinaram recentemente." />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {stale.map(({ a, days }) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{a.full_name}</p>
                    <p className="truncate text-xs text-gray-500">prof. {ownerOf(data, a.professor_id).name}</p>
                  </div>
                  <Badge tone="red">{days === null ? `sem treino em ${WINDOW_DAYS} dias` : `${days} dias`}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
