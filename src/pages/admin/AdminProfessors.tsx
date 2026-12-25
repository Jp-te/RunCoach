import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Plus, Power } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { countByAthlete, lastLogByAthlete, listUserStatus, setProfessorBlocked, type AdminProfile } from '../../services/admin';
import { useToast } from '../../contexts/ToastContext';
import { errorMessage } from '../../services/db';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Badge } from '../../components/ui/Misc';
import { NewProfessorDialog } from './AdminDialogs';
import { enterViewAs } from '../../utils/viewAs';
import { supabase } from '../../integrations/supabase/client';
import { formatDateBR } from '../../utils/format';
import { EmptyState, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
import { fromToday, loadPanel } from './shared';

export default function AdminProfessors() {
  const toast = useToast();
  const { data: all, loading, error, reload } = useAsync(async () => ({ panel: await loadPanel(), status: await listUserStatus().catch(() => new Map()) }), []);
  const [dlg, setDlg] = useState<null | 'new' | AdminProfile>(null);
  const data = all?.panel;
  const viewAsProfessor = async (p: AdminProfile) => {
    // Entrar na visão fica registrado na auditoria antes de abrir.
    const { error: logErr } = await supabase.rpc('log_admin_action', { p_action: 'ver_como_professor', p_target_type: 'professor', p_target_id: p.id, p_details: { email: p.email } });
    if (logErr) { toast.error(errorMessage(logErr)); return; }
    enterViewAs({ id: p.id, name: p.full_name, email: p.email });
  };
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data || !all) return null;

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
      <PageHeader title="Professores" subtitle="Quem acompanha os alunos e como está o movimento de cada um" actions={<Button onClick={() => setDlg('new')}><Plus size={16} /> Novo professor</Button>} />
      <Section title={`${rows.length} ${rows.length === 1 ? 'professor' : 'professores'}`}>
        {rows.length === 0 ? (
          <EmptyState title="Nenhum professor" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="th">Professor</th><th className="th">E-mail</th><th className="th">Alunos ativos</th>
                  <th className="th">Treinos (30 dias)</th><th className="th">Último treino de aluno</th><th className="th">Último acesso</th><th className="th" />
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
                    <td className="td">{formatDateBR(all.status.get(p.id)?.last_sign_in_at)} {all.status.get(p.id)?.blocked && <Badge tone="red">bloqueado</Badge>}</td>
                    <td className="td"><div className="flex justify-end gap-1.5"><Button variant="secondary" size="sm" onClick={() => void viewAsProfessor(p)} aria-label={`Ver como ${p.full_name || p.email}`}><Eye size={14} /> Ver como</Button><Link className="btn btn-secondary btn-sm" to={`/admin/alunos?prof=${p.id}`}>Ver alunos</Link><Button variant="secondary" size="sm" onClick={() => setDlg(p)} aria-label={all.status.get(p.id)?.blocked ? `Liberar ${p.full_name}` : `Bloquear ${p.full_name}`}><Power size={14} /></Button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
      {dlg === 'new' && <NewProfessorDialog onClose={() => setDlg(null)} onDone={() => { setDlg(null); void reload(); }} />}
      {dlg && dlg !== 'new' && (
        <ConfirmDialog open title={all.status.get(dlg.id)?.blocked ? 'Liberar professor' : 'Bloquear professor'}
          message={all.status.get(dlg.id)?.blocked ? `${dlg.full_name || dlg.email} volta a poder entrar no app.` : `${dlg.full_name || dlg.email} não consegue mais entrar (quem já está logado pode continuar por cerca de 1 hora). Os alunos dele continuam, mas sem acompanhamento até você trocar o professor.`}
          confirmLabel={all.status.get(dlg.id)?.blocked ? 'Liberar' : 'Bloquear'}
          onClose={() => setDlg(null)}
          onConfirm={async () => {
            try { await setProfessorBlocked(dlg.id, !all.status.get(dlg.id)?.blocked); toast.success('Acesso atualizado.'); setDlg(null); void reload(); }
            catch (e) { toast.error(errorMessage(e)); }
          }} />
      )}
    </div>
  );
}
