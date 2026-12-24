import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, MessageSquare, Plus, Power, Search, Trash2 } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { countByAthlete, lastLogByAthlete, listUserStatus, readConversation, setAthleteStatus, type AdminAthlete } from '../../services/admin';
import { useToast } from '../../contexts/ToastContext';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DeleteAthleteDialog, NewAthleteDialog, TransferDialog } from './AdminDialogs';
import { daysBetween, formatDateBR, formatDateTimeBR, todayISO } from '../../utils/format';
import { errorMessage } from '../../services/db';
import { Badge, EmptyState, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import type { Message } from '../../types';
import { fromToday, loadPanel, ownerOf } from './shared';

export default function AdminAthletes() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(async () => ({ panel: await loadPanel(), status: await listUserStatus().catch(() => new Map()) }), []);
  const [dlg, setDlg] = useState<null | { kind: 'transfer' | 'delete' | 'toggle'; a: AdminAthlete } | { kind: 'new' }>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [chat, setChat] = useState<{ id: string; name: string } | null>(null);
  const prof = params.get('prof') ?? '';
  const orphansOnly = params.get('sem') === '1';

  const rows = useMemo(() => {
    if (!data) return [];
    const panel = data.panel;
    const t = q.trim().toLowerCase();
    return panel.athletes.filter(
      (a) =>
        (!t || a.full_name.toLowerCase().includes(t) || a.email.toLowerCase().includes(t)) &&
        (!status || a.status === status) &&
        (!prof || a.professor_id === prof) &&
        (!orphansOnly || (a.status === 'ativo' && !ownerOf(panel, a.professor_id).active))
    );
  }, [data, q, status, prof, orphansOnly]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const panel = data.panel;
  const today = todayISO();
  const last = lastLogByAthlete(panel.logs);
  const month = countByAthlete(panel.logs, fromToday(-29));
  const professors = panel.profiles.filter((p) => p.role === 'professor');
  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    setParams(n, { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Alunos" subtitle="Todos os alunos de todos os professores" actions={<Button onClick={() => setDlg({ kind: 'new' })}><Plus size={16} /> Novo aluno</Button>} />

      <div className="flex flex-wrap gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-gray-400" aria-hidden />
          <input className="input pl-9" placeholder="Buscar por nome ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar alunos" />
        </div>
        <select className="input w-44" value={prof} onChange={(e) => setParam('prof', e.target.value)} aria-label="Professor">
          <option value="">Todos os professores</option>
          {professors.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
        </select>
        <select className="input w-36" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Situação">
          <option value="">Todos</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option>
        </select>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={orphansOnly} onChange={(e) => setParam('sem', e.target.checked ? '1' : '')} /> Sem professor ativo
        </label>
      </div>

      <Section title={`${rows.length} ${rows.length === 1 ? 'aluno' : 'alunos'}`}>
        {rows.length === 0 ? (
          <EmptyState title="Nenhum aluno encontrado" text="Ajuste a busca ou os filtros." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="th">Aluno</th><th className="th">Professor</th><th className="th">Modalidades</th><th className="th">Situação</th>
                  <th className="th">Conta</th><th className="th">Último treino</th><th className="th">30 dias</th><th className="th" />
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const o = ownerOf(panel, a.professor_id);
                  const lastDate = last.get(a.id);
                  return (
                    <tr key={a.id} className="border-b border-gray-100 dark:border-gray-800/60">
                      <td className="td"><p className="font-semibold">{a.full_name}{a.is_demo && <span className="ml-1.5 text-xs text-gray-400">(demo)</span>}</p><p className="text-xs text-gray-500">{a.email}</p></td>
                      <td className="td">{o.name} {!o.active && <Badge tone="yellow">sem professor ativo</Badge>}</td>
                      <td className="td text-xs">{a.modalities?.join(', ') || '—'}</td>
                      <td className="td"><Badge tone={a.status === 'ativo' ? 'green' : 'gray'}>{a.status === 'ativo' ? 'Ativo' : 'Inativo'}</Badge></td>
                      <td className="td"><Badge tone={a.user_id ? 'green' : 'yellow'}>{a.user_id ? 'Conta ativa' : 'Aguardando 1º acesso'}</Badge>{a.user_id && data.status.get(a.user_id)?.last_sign_in_at && <p className="mt-0.5 text-xs text-gray-500">acesso {formatDateBR(data.status.get(a.user_id)?.last_sign_in_at)}</p>}</td>
                      <td className="td">{lastDate ? `${formatDateBR(lastDate)} · ${daysBetween(lastDate, today)}d` : '—'}</td>
                      <td className="td">{month.get(a.id) ?? 0}</td>
                      <td className="td"><div className="flex justify-end gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => setChat({ id: a.id, name: a.full_name })} aria-label={`Ler conversa de ${a.full_name}`}><MessageSquare size={14} /></Button>
                        <Button variant="secondary" size="sm" onClick={() => setDlg({ kind: 'transfer', a })} aria-label={`Trocar professor de ${a.full_name}`}><ArrowRightLeft size={14} /></Button>
                        <Button variant="secondary" size="sm" onClick={() => setDlg({ kind: 'toggle', a })} aria-label={a.status === 'ativo' ? `Desativar ${a.full_name}` : `Reativar ${a.full_name}`}><Power size={14} /></Button>
                        <Button variant="secondary" size="sm" onClick={() => setDlg({ kind: 'delete', a })} aria-label={`Excluir ${a.full_name}`}><Trash2 size={14} /></Button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {dlg?.kind === 'new' && <NewAthleteDialog professors={professors} defaultProfessor={prof || undefined} onClose={() => setDlg(null)} onDone={() => { setDlg(null); void reload(); }} />}
      {dlg && dlg.kind === 'transfer' && <TransferDialog athlete={dlg.a} professors={professors} onClose={() => setDlg(null)} onDone={() => { setDlg(null); void reload(); }} />}
      {dlg && dlg.kind === 'delete' && <DeleteAthleteDialog athlete={dlg.a} onClose={() => setDlg(null)} onDone={() => { setDlg(null); void reload(); }} />}
      {dlg && dlg.kind === 'toggle' && (
        <ConfirmDialog open title={dlg.a.status === 'ativo' ? 'Desativar aluno' : 'Reativar aluno'}
          message={dlg.a.status === 'ativo' ? `${dlg.a.full_name} perde o acesso aos treinos até ser reativado. O histórico fica guardado.` : `${dlg.a.full_name} volta a ter acesso aos treinos.`}
          confirmLabel={dlg.a.status === 'ativo' ? 'Desativar' : 'Reativar'}
          onClose={() => setDlg(null)}
          onConfirm={async () => {
            try { await setAthleteStatus(dlg.a.id, dlg.a.status === 'ativo' ? 'inativo' : 'ativo'); toast.success('Situação atualizada.'); setDlg(null); void reload(); }
            catch (e) { toast.error(errorMessage(e)); }
          }} />
      )}

      {chat && <ConversationModal id={chat.id} name={chat.name} onClose={() => setChat(null)} />}
    </div>
  );
}

function ConversationModal({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  // Abrir a conversa registra a leitura na auditoria (feito pela função do banco).
  const { data, loading, error } = useAsync<Message[]>(() => readConversation(id).catch((e) => { throw new Error(errorMessage(e)); }), [id]);
  return (
    <Modal open title={`Conversa · ${name}`} onClose={onClose} wide>
      <p className="mb-3 rounded-lg bg-yellow-50 p-2.5 text-xs text-yellow-900 dark:bg-yellow-900/20 dark:text-yellow-200">
        Leitura registrada na auditoria. Só leitura: o admin não envia nem apaga mensagens.
      </p>
      {loading ? <Spinner /> : error ? <ErrorBox message={error} /> : !data || data.length === 0 ? (
        <EmptyState title="Sem mensagens" />
      ) : (
        <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
          {data.map((m) => (
            <li key={m.id} className={`rounded-xl p-3 text-sm ${m.sender_id === m.professor_id ? 'bg-gray-100 dark:bg-gray-800' : 'bg-brand-50 dark:bg-brand-900/20'}`}>
              <p className="mb-1 text-xs text-gray-500">{m.sender_id === m.professor_id ? 'Professor' : 'Aluno'} · {m.kind} · {formatDateTimeBR(m.created_at)}</p>
              <p className="whitespace-pre-wrap break-words">{m.deleted_at ? 'Mensagem apagada' : m.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
