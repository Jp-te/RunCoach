import { useAsync } from '../../hooks/useAsync';
import { listAudit } from '../../services/admin';
import { formatDateTimeBR } from '../../utils/format';
import { EmptyState, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
import { loadPanel } from './shared';

const ACTIONS: Record<string, string> = {
  ler_conversa: 'Leu uma conversa',
  transferir_aluno: 'Trocou o professor de um aluno',
  adicionar_professor: 'Autorizou um professor',
  adicionar_aluno: 'Cadastrou um aluno',
  desativar_aluno: 'Desativou um aluno',
  reativar_aluno: 'Reativou um aluno',
  bloquear_professor: 'Bloqueou um professor',
  liberar_professor: 'Liberou um professor',
  ver_como_professor: 'Abriu o app como um professor (somente leitura)',
  excluir_aluno: 'Excluiu um aluno definitivamente',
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
  const target = (e: { target_type: string | null; target_id: string | null; details: Record<string, unknown> }) => {
    const d = e.details ?? {};
    const live = e.target_id
      ? e.target_type === 'athlete'
        ? data.panel.athletes.find((a) => a.id === e.target_id)?.full_name
        : data.panel.profiles.find((p) => p.id === e.target_id)?.email
      : undefined;
    return live ?? (typeof d.aluno === 'string' ? d.aluno : typeof d.email === 'string' ? d.email : '—');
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
                    <td className="td">{target(e)}</td>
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
