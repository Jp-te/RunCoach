import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertCircle, ArrowDown, Ban, Check, CheckCheck, ClipboardList, Clock, Megaphone, MoreHorizontal, Pencil, SendHorizontal, Trash2, X } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { deleteMessage, editMessage, listMessages, markRead, sendMessage, subscribeConversation } from '../services/communication';
import { errorMessage } from '../services/db';
import type { Message, MessageKind } from '../types';
import { ErrorBox, Spinner } from './ui/Misc';

interface Props {
  athleteId: string;
  professorId: string;
  /** Professor escolhe o tipo; atleta sempre envia "comentário". */
  isProfessor: boolean;
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Hoje';
  if (same(d, y)) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

const URL_RE = /(https?:\/\/[^\s<>]+)/g;
function linkify(text: string, mine: boolean) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className={clsx('break-all underline underline-offset-2', mine ? '' : 'text-brand-600 dark:text-brand-400')}>
        {part}
      </a>
    ) : (
      part
    )
  );
}

const QUICK_ATHLETE = ['Treino feito ✅', 'Não consegui treinar', 'Estou com dor', 'Posso trocar o dia?'];
const QUICK_PROFESSOR = ['Bom treino! 💪', 'Como foi o treino?', 'Descanse hoje', 'Capriche na água e no sono'];

interface Pending { id: string; body: string; kind: MessageKind; failed: boolean }

type Item = { type: 'day'; key: string; label: string } | { type: 'msg'; key: string; m: Message; first: boolean };

function buildItems(messages: Message[]): Item[] {
  const out: Item[] = [];
  let lastDay = '';
  let lastSender = '';
  for (const m of messages) {
    const day = new Date(m.created_at).toDateString();
    if (day !== lastDay) {
      out.push({ type: 'day', key: `d-${day}`, label: dayLabel(m.created_at) });
      lastDay = day;
      lastSender = '';
    }
    out.push({ type: 'msg', key: m.id, m, first: m.sender_id !== lastSender || m.kind === 'notificacao' });
    lastSender = m.kind === 'notificacao' ? '' : m.sender_id;
  }
  return out;
}

const KIND_PILLS: { value: MessageKind; label: string }[] = [
  { value: 'orientacao', label: 'Orientação' },
  { value: 'aviso', label: 'Aviso' },
  { value: 'comentario', label: 'Comentário' },
];

export default function Conversation({ athleteId, professorId, isProfessor }: Props) {
  const { session } = useAuth();
  const toast = useToast();
  const myId = session!.user.id;
  const { data, loading, error, reload } = useAsync(() => listMessages(athleteId), [athleteId]);
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<MessageKind>('orientacao');
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const chan = useRef<ReturnType<typeof subscribeConversation> | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideTyping = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [pending, setPending] = useState<Pending[]>([]);
  const [atBottom, setAtBottom] = useState(true);
  const [newBelow, setNewBelow] = useState(0);
  const firstUnread = useRef<string | null | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // Marca como lidas ao abrir e atualiza a cada 8 s (só com a aba visível) / ao voltar para a aba
  useEffect(() => {
    markRead(athleteId, myId).catch(() => undefined);
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void reload();
      markRead(athleteId, myId).catch(() => undefined);
    }, 8000);
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [athleteId, myId, reload]);

  // tempo real: mensagens novas/editadas/apagadas e "digitando…"
  useEffect(() => {
    const c = subscribeConversation(
      athleteId,
      myId,
      () => {
        void reload();
        markRead(athleteId, myId).catch(() => undefined);
      },
      (t) => {
        setTyping(t);
        clearTimeout(hideTyping.current);
        if (t) hideTyping.current = setTimeout(() => setTyping(false), 5000);
      }
    );
    chan.current = c;
    return () => {
      clearTimeout(hideTyping.current);
      c.close();
      chan.current = null;
    };
  }, [athleteId, myId, reload]);

  function notifyTyping(text: string) {
    setBody(text);
    if (!text) return;
    chan.current?.sendTyping(true);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => chan.current?.sendTyping(false), 3000);
  }

  const messages = [...(data ?? [])].reverse();
  // guarda de onde começam as mensagens novas (não lidas) para mostrar o divisor "Novas mensagens"
  if (firstUnread.current === undefined && data) {
    const unread = [...data].reverse().find((m) => m.sender_id !== myId && !m.read_at && m.kind !== 'notificacao');
    firstUnread.current = unread?.id ?? null;
  }

  const lastId = messages[messages.length - 1]?.id;
  const prevLast = useRef<string | undefined>(undefined);
  useEffect(() => {
    const first = prevLast.current === undefined;
    const mineLast = messages[messages.length - 1]?.sender_id === myId;
    if (first || atBottom || mineLast) {
      endRef.current?.scrollIntoView({ block: 'end', behavior: first ? 'auto' : 'smooth' });
      setNewBelow(0);
    } else if (lastId !== prevLast.current) {
      setNewBelow((n) => n + 1);
    }
    prevLast.current = lastId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, pending.length, loading]);

  const pressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function startPress(e: React.PointerEvent, m: Message) {
    if (e.pointerType === 'mouse') return; // no computador: botão "…" ou clique direito
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => setMenu(m), 450);
  }
  const cancelPress = () => clearTimeout(pressTimer.current);

  function startEdit(m: Message) {
    setMenu(null);
    setEditing(m);
    setBody(m.body);
    setTimeout(() => taRef.current?.focus(), 50);
  }
  async function doDelete(m: Message) {
    setMenu(null);
    try {
      await deleteMessage(m.id);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAtBottom(near);
    if (near) setNewBelow(0);
  }

  // altura do campo cresce com o texto (até 5 linhas)
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [body]);

  async function deliver(p: Pending) {
    setPending((list) => list.map((x) => (x.id === p.id ? { ...x, failed: false } : x)));
    try {
      await sendMessage(professorId, athleteId, myId, p.kind, p.body);
      await reload();
      setPending((list) => list.filter((x) => x.id !== p.id));
    } catch (err) {
      setPending((list) => list.map((x) => (x.id === p.id ? { ...x, failed: true } : x)));
      toast.error(errorMessage(err));
    }
  }

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const text = body.trim();
    if (!text) return;
    if (editing) {
      const target = editing;
      setEditing(null);
      setBody('');
      if (text !== target.body)
        editMessage(target.id, text)
          .then(() => reload())
          .catch((err) => toast.error(errorMessage(err)));
      return;
    }
    chan.current?.sendTyping(false);
    const p: Pending = { id: `p-${Date.now()}`, body: text, kind: isProfessor ? kind : 'comentario', failed: false };
    setBody('');
    setPending((list) => [...list, p]);
    void deliver(p);
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter envia no computador; Shift+Enter quebra a linha. No celular o Enter continua quebrando linha.
    if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(hover: hover)').matches) {
      e.preventDefault();
      submit();
    }
  }

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const items = buildItems(messages);

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div ref={scroller} onScroll={onScroll} className="relative min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-live="polite">
        {messages.length === 0 && (
          <p className="mx-auto max-w-xs py-12 text-center text-sm text-gray-500">
            {isProfessor ? 'Nenhuma mensagem ainda. Escreva a primeira orientação para este atleta.' : 'Nenhuma mensagem ainda. Quando o professor escrever, aparece aqui.'}
          </p>
        )}
        {items.map((it) => {
          if (it.type === 'day')
            return (
              <div key={it.key} className="flex justify-center py-2">
                <span className="rounded-full bg-gray-200/70 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400">{it.label}</span>
              </div>
            );
          const m = it.m;
          const divider = m.id === firstUnread.current && (
            <div className="flex items-center gap-3 py-2" key={`u-${m.id}`}>
              <span className="h-px flex-1 bg-brand-500/40" />
              <span className="text-[11px] font-bold uppercase tracking-wide text-brand-600 dark:text-brand-400">Novas mensagens</span>
              <span className="h-px flex-1 bg-brand-500/40" />
            </div>
          );
          if (m.kind === 'notificacao')
            return (
              <Fragment key={it.key}>
              {divider}
              <div className="flex justify-center py-1">
                <div className="flex max-w-[90%] items-start gap-2 rounded-2xl border border-dashed border-gray-300 px-3 py-2 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300">
                  <ClipboardList size={14} className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden />
                  <span className="whitespace-pre-line break-words">{m.body}</span>
                  <span className="shrink-0 text-[10px] text-gray-400">{hhmm(m.created_at)}</span>
                </div>
              </div>
              </Fragment>
            );
          const mine = m.sender_id === myId;
          const deleted = Boolean(m.deleted_at);
          const canAct = mine && !deleted;
          return (
            <Fragment key={it.key}>
            {divider}
            <div className={clsx('group flex items-center gap-1', mine ? 'justify-end' : 'justify-start', it.first ? 'pt-2' : '')}>
              {canAct && (
                <button type="button" onClick={() => setMenu(m)} className="order-first rounded-full p-1 text-gray-400 opacity-0 transition-opacity hover:bg-gray-200 focus:opacity-100 group-hover:opacity-100 dark:hover:bg-gray-800" aria-label="Opções da mensagem">
                  <MoreHorizontal size={16} />
                </button>
              )}
              <div
                onPointerDown={canAct ? (e) => startPress(e, m) : undefined}
                onPointerUp={cancelPress}
                onPointerLeave={cancelPress}
                onPointerCancel={cancelPress}
                onContextMenu={canAct ? (e) => { e.preventDefault(); setMenu(m); } : undefined}
                className={clsx(
                  'max-w-[82%] select-none px-3.5 py-2 text-[15px] leading-snug sm:select-text',
                  deleted && 'italic opacity-70',
                  mine ? 'bg-brand-500 text-on-brand' : 'bg-white shadow-card dark:bg-gray-800',
                  mine ? (it.first ? 'rounded-[18px] rounded-br-md' : 'rounded-[18px]') : it.first ? 'rounded-[18px] rounded-bl-md' : 'rounded-[18px]'
                )}
              >
                {!deleted && m.kind === 'aviso' && (
                  <p className={clsx('mb-0.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide', mine ? 'opacity-80' : 'text-amber-600 dark:text-amber-400')}>
                    <Megaphone size={12} aria-hidden /> Aviso
                  </p>
                )}
                {!deleted && m.kind === 'orientacao' && (
                  <p className={clsx('mb-0.5 text-[11px] font-bold uppercase tracking-wide', mine ? 'opacity-80' : 'text-brand-600 dark:text-brand-400')}>Orientação</p>
                )}
                {deleted ? (
                  <p className="flex items-center gap-1.5 text-sm"><Ban size={14} aria-hidden /> Mensagem apagada</p>
                ) : (
                  <p className="whitespace-pre-line break-words">{linkify(m.body, mine)}</p>
                )}
                <p className={clsx('mt-0.5 flex items-center justify-end gap-1 text-[10px]', mine ? 'opacity-75' : 'text-gray-400')}>
                  {m.edited_at && !deleted && <span>editada ·</span>}
                  {hhmm(m.created_at)}
                  {mine && !deleted && (m.read_at ? <CheckCheck size={12} aria-label="Lida" /> : <Check size={12} aria-label="Enviada" />)}
                </p>
              </div>
            </div>
            </Fragment>
          );
        })}
        {pending.map((p) => (
          <div key={p.id} className="flex justify-end pt-1">
            <div className={clsx('max-w-[82%] rounded-[18px] rounded-br-md bg-brand-500 px-3.5 py-2 text-[15px] leading-snug text-on-brand', p.failed ? 'opacity-60 ring-2 ring-red-500' : 'opacity-80')}>
              <p className="whitespace-pre-line break-words">{p.body}</p>
              <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px]">
                {p.failed ? (
                  <button type="button" onClick={() => void deliver(p)} className="flex items-center gap-1 font-bold underline">
                    <AlertCircle size={12} aria-hidden /> Falhou — tocar para reenviar
                  </button>
                ) : (
                  <>
                    <Clock size={11} aria-hidden /> enviando…
                  </>
                )}
              </p>
            </div>
          </div>
        ))}
        {typing && (
          <div className="flex justify-start pt-1" aria-live="polite">
            <div className="flex items-center gap-1 rounded-[18px] rounded-bl-md bg-white px-3.5 py-3 shadow-card dark:bg-gray-800" aria-label="digitando">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {menu && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setMenu(null)} role="dialog" aria-label="Opções da mensagem">
          <div className="w-full space-y-1 rounded-t-[24px] bg-white p-3 pb-4 dark:bg-gray-900" onClick={(e) => e.stopPropagation()}>
            <p className="truncate px-3 pb-1 text-xs text-gray-500">{menu.body}</p>
            <button type="button" onClick={() => startEdit(menu)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left font-semibold hover:bg-gray-100 dark:hover:bg-gray-800">
              <Pencil size={18} aria-hidden /> Editar
            </button>
            <button type="button" onClick={() => void doDelete(menu)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30">
              <Trash2 size={18} aria-hidden /> Apagar para todos
            </button>
            <button type="button" onClick={() => setMenu(null)} className="w-full rounded-xl px-3 py-3 text-center text-sm font-semibold text-gray-500">Cancelar</button>
          </div>
        </div>
      )}
      {newBelow > 0 && (
        <div className="pointer-events-none relative">
          <button
            type="button"
            onClick={() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); setNewBelow(0); }}
            className="pointer-events-auto absolute -top-12 right-4 flex items-center gap-1.5 rounded-full bg-brand-500 px-3 py-1.5 text-xs font-bold text-on-brand shadow-lg"
          >
            <ArrowDown size={14} aria-hidden /> {newBelow} nova{newBelow > 1 ? 's' : ''}
          </button>
        </div>
      )}
      <form onSubmit={submit} className="border-t border-gray-200 bg-white/60 px-3 pb-3 pt-2 dark:border-gray-800 dark:bg-gray-950/60">
        {editing && (
          <div className="mb-2 flex items-center gap-2 rounded-xl bg-gray-100 px-3 py-2 text-xs dark:bg-gray-800">
            <Pencil size={13} aria-hidden className="shrink-0 text-brand-600 dark:text-brand-400" />
            <span className="min-w-0 flex-1 truncate"><b>Editando</b> · {editing.body}</span>
            <button type="button" onClick={() => { setEditing(null); setBody(''); }} aria-label="Cancelar edição" className="rounded-full p-1 hover:bg-gray-200 dark:hover:bg-gray-700"><X size={14} /></button>
          </div>
        )}
        {isProfessor && !editing && (
          <div className="mb-2 flex gap-1.5" role="radiogroup" aria-label="Tipo de mensagem">
            {KIND_PILLS.map((k) => (
              <button
                key={k.value}
                type="button"
                role="radio"
                aria-checked={kind === k.value}
                onClick={() => setKind(k.value)}
                className={clsx(
                  'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                  kind === k.value ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-brand-400' : 'border-gray-300 text-gray-500 dark:border-gray-700 dark:text-gray-400'
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
        )}
        {!body && !editing && (
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
            {(isProfessor ? QUICK_PROFESSOR : QUICK_ATHLETE).map((q) => (
              <button key={q} type="button" onClick={() => { setBody(q); taRef.current?.focus(); }} className="shrink-0 rounded-full bg-gray-200/70 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700">
                {q}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={taRef}
            className="input max-h-[120px] min-h-[44px] flex-1 resize-none rounded-[22px] px-4 py-2.5"
            rows={1}
            maxLength={4000}
            value={body}
            onChange={(e) => notifyTyping(e.target.value)}
            onKeyDown={onKey}
            placeholder={isProfessor ? 'Escreva para o atleta…' : 'Escreva para o professor…'}
            aria-label="Mensagem"
          />
          <button
            type="submit"
            disabled={!body.trim()}
            aria-label="Enviar mensagem"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-500 text-on-brand transition-opacity disabled:opacity-40"
          >
            <SendHorizontal size={20} />
          </button>
        </div>
      </form>
    </div>
  );
}
