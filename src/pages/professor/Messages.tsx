import { useMemo, useState } from 'react';
import { ChevronLeft, ExternalLink, MessageCircle, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync } from '../../hooks/useAsync';
import { listAthletes } from '../../services/athletes';
import { listMessages } from '../../services/communication';
import Avatar from '../../components/Avatar';
import Conversation from '../../components/Conversation';
import { EmptyState, ErrorBox, PageHeader, Spinner } from '../../components/ui/Misc';

function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.length <= 11 ? `55${d}` : d;
}
function shortTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const y = new Date();
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export default function Messages() {
  const { session } = useAuth();
  const myId = session!.user.id;
  const { data, loading, error, reload } = useAsync(async () => {
    const [athletes, messages] = await Promise.all([listAthletes(), listMessages()]);
    return { athletes, messages };
  }, []);
  const [selected, setSelected] = useState('');
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    if (!data) return [];
    return data.athletes
      .map((a) => {
        const msgs = data.messages.filter((m) => m.athlete_id === a.id);
        return { a, last: msgs[0], unread: msgs.filter((m) => m.sender_id !== myId && !m.read_at).length };
      })
      .filter((r) => !q.trim() || r.a.full_name.toLowerCase().includes(q.trim().toLowerCase()))
      .sort((x, y) => (y.last?.created_at ?? '').localeCompare(x.last?.created_at ?? '') || x.a.full_name.localeCompare(y.a.full_name));
  }, [data, myId, q]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;
  const current = data.athletes.find((a) => a.id === selected);
  const totalUnread = rows.reduce((s, r) => s + r.unread, 0);

  return (
    <div>
      <div className={clsx(current && 'hidden lg:block')}>
        <PageHeader title="Mensagens" subtitle={totalUnread > 0 ? `${totalUnread} não lida${totalUnread > 1 ? 's' : ''}` : 'Tudo em dia.'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <div className={clsx('card overflow-hidden p-0 lg:block lg:max-h-[70vh] lg:overflow-y-auto', current && 'hidden')}>
          {data.athletes.length > 6 && (
            <div className="relative border-b border-gray-200 p-3 dark:border-gray-800">
              <Search size={16} className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
              <input className="input pl-9" placeholder="Buscar atleta" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar atleta" />
            </div>
          )}
          {rows.length === 0 ? (
            <EmptyState title="Nenhum atleta" text="Cadastre atletas para trocar mensagens." />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {rows.map(({ a, last, unread }) => (
                <li key={a.id}>
                  <button
                    onClick={() => {
                      setSelected(a.id);
                      void reload();
                    }}
                    aria-current={selected === a.id}
                    className={clsx('flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800', selected === a.id && 'bg-brand-500/10')}
                  >
                    <Avatar userId={a.user_id} name={a.full_name} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className={clsx('truncate', unread > 0 ? 'font-bold' : 'font-semibold')}>{a.full_name}</span>
                        {last && <span className={clsx('shrink-0 text-[11px]', unread > 0 ? 'font-bold text-brand-600 dark:text-brand-400' : 'text-gray-400')}>{shortTime(last.created_at)}</span>}
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className={clsx('truncate text-sm', unread > 0 ? 'text-gray-800 dark:text-gray-100' : 'text-gray-500')}>
                          {last ? (last.deleted_at ? 'Mensagem apagada' : `${last.sender_id === myId ? 'Você: ' : ''}${last.body}`) : 'Sem mensagens'}
                        </span>
                        {unread > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand-500 px-1.5 text-[11px] font-bold text-on-brand">{unread}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={clsx('card flex h-[calc(100dvh-9.5rem)] flex-col overflow-hidden p-0 lg:h-[70vh]', !current && 'hidden lg:flex')}>
          {current ? (
            <>
              <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-3 dark:border-gray-800">
                <button onClick={() => { setSelected(''); void reload(); }} className="grid h-9 w-9 place-items-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 lg:hidden" aria-label="Voltar para a lista">
                  <ChevronLeft size={22} />
                </button>
                <Avatar userId={current.user_id} name={current.full_name} size={40} />
                <p className="min-w-0 flex-1 truncate font-display text-2xl leading-none tracking-wide">{current.full_name.toUpperCase()}</p>
                {current.phone && (
                  <a href={`https://wa.me/${waNumber(current.phone)}`} target="_blank" rel="noopener noreferrer" className="grid h-9 w-9 place-items-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Abrir conversa no WhatsApp" title="WhatsApp">
                    <MessageCircle size={19} />
                  </a>
                )}
                <Link to={`/professor/atletas/${current.id}`} className="grid h-9 w-9 place-items-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Ver perfil do atleta" title="Ver perfil do atleta">
                  <ExternalLink size={19} />
                </Link>
              </div>
              <div className="min-h-0 flex-1">
                <Conversation key={current.id} athleteId={current.id} professorId={myId} isProfessor />
              </div>
            </>
          ) : (
            <p className="m-auto px-6 text-center text-sm text-gray-500">Escolha um atleta na lista para ver a conversa.</p>
          )}
        </div>
      </div>
    </div>
  );
}
