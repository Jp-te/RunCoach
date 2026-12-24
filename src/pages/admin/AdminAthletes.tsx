import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessageSquare, Search } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { countByAthlete, lastLogByAthlete, readConversation } from '../../services/admin';
import { daysBetween, formatDateBR, formatDateTimeBR, todayISO } from '../../utils/format';
import { errorMessage } from '../../services/db';
import { Badge, EmptyState, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import type { Message } from '../../types';
import { fromToday, loadPanel, ownerOf } from './shared';

export default function AdminAthletes() {
  const [params, setParams] = useSearchParams();
  const { data, loading, error, reload } = useAsync(loadPanel, []);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [chat, setChat] = useState<{ id: string; name: string } | null>(null);
  const prof = params.get('prof') ?? '';
  const orphansOnly = params.get('sem') === '1';

  const rows = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    return data.athletes.filter(
      (a) =>
        (!t || a.full_name.toLowerCase().includes(t) || a.email.toLowerCase().includes(t)) &&
        (!status || a.status === status) &&
        (!prof || a.professor_id === prof) &&
        (!orphansOnly || (a.status === 'ativo' && !ownerOf(data, a.professor_id).active))
    );
  }, [data, q, status, prof, orphansOnly]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const today = todayISO();
  const last = lastLogByAthlete(data.logs);
  const month = countByAthlete(data.logs, fromToday(-29));
  const professors = data.profiles.filter((p) => p.role === 'professor');
  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    setParams(n, { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Alunos" subtitle="Todos os alunos de todos os professores" />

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
                  const o = ownerOf(data, a.professor_id);
                  const lastDate = last.get(a.id);
                  return (
                    <tr key={a.id} className="border-b border-gray-100 dark:border-gray-800/60">
                      <td className="td"><p className="font-semibold">{a.full_name}{a.is_demo && <span className="ml-1.5 text-xs text-gray-400">(demo)</span>}</p><p className="text-xs text-gray-500">{a.email}</p></td>
                      <td className="td">{o.name} {!o.active && <Badge tone="yellow">sem professor ativo</Badge>}</td>
                      <td className="td text-xs">{a.modalities?.join(', ') || '—'}</td>
                      <td className="td"><Badge tone={a.status === 'ativo' ? 'green' : 'gray'}>{a.status === 'ativo' ? 'Ativo' : 'Inativo'}</Badge></td>
                      <td className="td"><Badge tone={a.user_id ? 'green' : 'yellow'}>{a.user_id ? 'Conta ativa' : 'Aguardando 1º acesso'}</Badge></td>
                      <td className="td">{lastDate ? `${formatDateBR(lastDate)} · ${daysBetween(lastDate, today)}d` : '—'}</td>
                      <td className="td">{month.get(a.id) ?? 0}</td>
                      <td className="td text-right">
                        <Button variant="secondary" size="sm" onClick={() => setChat({ id: a.id, name: a.full_name })}><MessageSquare size={14} /> Conversa</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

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
