import { useAsync } from '../../hooks/useAsync';
import { listAudit } from '../../services/admin';
import { formatDateTimeBR } from '../../utils/format';
import { EmptyState, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
import { loadPanel } from './shared';

const ACTIONS: Record<string, string> = {
  ler_conversa: 'Leu uma conversa',
};

export default function AdminAudit() {
  const { data, loading, error, reload } = useAsync(async () => {
    const [entries, panel] = await Promise.all([listAudit(), loadPanel()]);
    return { entries, panel };
  }, []);
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const who = (id: string) => data.panel.profiles.find((p) => p.id === id)?.full_name || 'Admin';
  const target = (type: string | null, id: string | null) => {
    if (!id) return '—';
    if (type === 'athlete') return data.panel.athletes.find((a) => a.id === id)?.full_name ?? 'Aluno removido';
    return id.slice(0, 8);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Auditoria" subtitle="Registro do que o administrador fez (não pode ser editado nem apagado pelo app)" />
      <Section title={`Últimos ${data.entries.length} registros`}>
        {data.entries.length === 0 ? (
          <EmptyState title="Nada registrado ainda" text="Leituras de conversa e mudanças feitas pelo admin aparecem aqui." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead><tr className="border-b border-gray-200 dark:border-gray-800"><th className="th">Quando</th><th className="th">Quem</th><th className="th">Ação</th><th className="th">Alvo</th></tr></thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.id} className="border-b border-gray-100 dark:border-gray-800/60">
                    <td className="td">{formatDateTimeBR(e.created_at)}</td>
                    <td className="td">{who(e.admin_id)}</td>
                    <td className="td">{ACTIONS[e.action] ?? e.action}</td>
                    <td className="td">{target(e.target_type, e.target_id)}</td>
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
