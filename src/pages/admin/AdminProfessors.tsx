import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync';
import { countByAthlete, lastLogByAthlete } from '../../services/admin';
import { formatDateBR } from '../../utils/format';
import { EmptyState, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
import { fromToday, loadPanel } from './shared';

export default function AdminProfessors() {
  const { data, loading, error, reload } = useAsync(loadPanel, []);
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const last = lastLogByAthlete(data.logs);
  const month = countByAthlete(data.logs, fromToday(-29));
  const rows = data.profiles
    .filter((p) => p.role === 'professor')
    .map((p) => {
      const mine = data.athletes.filter((a) => a.professor_id === p.id && !a.is_demo);
      const act = mine.filter((a) => a.status === 'ativo');
      const trainings = mine.reduce((s, a) => s + (month.get(a.id) ?? 0), 0);
      const lastDate = mine.map((a) => last.get(a.id)).filter(Boolean).sort().pop();
      return { p, total: mine.length, active: act.length, trainings, lastDate };
    });

  return (
    <div className="space-y-5">
      <PageHeader title="Professores" subtitle="Quem acompanha os alunos e como está o movimento de cada um" />
      <Section title={`${rows.length} ${rows.length === 1 ? 'professor' : 'professores'}`}>
        {rows.length === 0 ? (
          <EmptyState title="Nenhum professor" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="th">Professor</th><th className="th">E-mail</th><th className="th">Alunos ativos</th>
                  <th className="th">Treinos (30 dias)</th><th className="th">Último treino de aluno</th><th className="th">Cadastro</th><th className="th" />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ p, total, active, trainings, lastDate }) => (
                  <tr key={p.id} className="border-b border-gray-100 dark:border-gray-800/60">
                    <td className="td font-semibold">{p.full_name || '—'}</td>
                    <td className="td">{p.email}</td>
                    <td className="td">{active} <span className="text-xs text-gray-400">de {total}</span></td>
                    <td className="td">{trainings}</td>
                    <td className="td">{formatDateBR(lastDate)}</td>
                    <td className="td">{formatDateBR(p.created_at)}</td>
                    <td className="td text-right"><Link className="btn btn-secondary btn-sm" to={`/admin/alunos?prof=${p.id}`}>Ver alunos</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
