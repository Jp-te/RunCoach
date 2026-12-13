import { useState } from 'react';
import { ChevronDown, Lightbulb, TriangleAlert } from 'lucide-react';
import type { Exercise } from '../types';
import { exerciseEmoji, formatRest } from '../utils/strength';

interface Props {
  exercises: Exercise[];
  restLabel?: string | null;
  /** Linhas que não viraram exercício (orientações do professor). */
  extra?: string[];
  guidance?: string | null;
  original?: string | null;
}

/** Plano de musculação em cartões: toque num exercício para ver detalhes. */
export default function StrengthPlan({ exercises, restLabel, extra = [], guidance, original }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const totalSets = exercises.reduce((n, e) => n + e.sets, 0);
  const lines = (guidance ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const tips = lines.filter((l) => !/^obs/i.test(l));
  const warns = lines.filter((l) => /^obs/i.test(l));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat v={String(exercises.length)} l="exercícios" />
        <Stat v={String(totalSets)} l="séries" />
        <Stat v={restLabel ?? '—'} l="descanso" />
      </div>

      <ol className="space-y-2">
        {exercises.map((e, i) => {
          const detail = !!(e.notes || e.load || e.rest_s != null);
          const isOpen = open === i;
          return (
            <li key={i} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
              <button type="button" className="flex w-full items-center gap-3 p-3 text-left" onClick={() => detail && setOpen(isOpen ? null : i)} aria-expanded={detail ? isOpen : undefined} disabled={!detail}>
                <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-100 to-brand-200 text-xl dark:from-brand-900/50 dark:to-brand-800/40" aria-hidden>
                  {exerciseEmoji(e.name)}
                  <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-on-brand">{i + 1}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{e.name}</span>
                  {e.load && <span className="block text-xs text-gray-500">{e.load}</span>}
                </span>
                <span className="shrink-0 rounded-xl bg-brand-600 px-3 py-1.5 text-center text-on-brand">
                  <span className="block text-lg font-extrabold leading-none">{e.sets}×{e.reps}</span>
                </span>
                {detail && <ChevronDown size={18} className={`shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
              </button>
              {isOpen && detail && (
                <div className="space-y-1 border-t border-gray-100 bg-gray-50 px-3 py-2.5 text-sm dark:border-gray-800 dark:bg-gray-800/40">
                  {e.notes && <p>📝 {e.notes}</p>}
                  {e.rest_s != null && <p>⏱ Descanso: {formatRest(e.rest_s)}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {extra.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-sm text-gray-600 dark:text-gray-300">{extra.map((l, i) => <li key={i}>{l}</li>)}</ul>}

      {tips.length > 0 && (
        <div className="flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
          <Lightbulb size={18} className="mt-0.5 shrink-0" />
          <div className="space-y-0.5">{tips.map((l, i) => <p key={i} className={i === 0 ? 'font-semibold' : ''}>{l}</p>)}</div>
        </div>
      )}
      {warns.length > 0 && (
        <div className="flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" />
          <div className="space-y-0.5">{warns.map((l, i) => <p key={i}>{l}</p>)}</div>
        </div>
      )}

      {original && (
        <details className="text-xs text-gray-500">
          <summary className="cursor-pointer">Ver texto original do professor</summary>
          <p className="mt-1 whitespace-pre-line">{original}</p>
        </details>
      )}
    </div>
  );
}

const Stat = ({ v, l }: { v: string; l: string }) => (
  <div className="rounded-2xl bg-gray-100 px-2 py-2.5 dark:bg-gray-800">
    <p className="text-lg font-extrabold leading-tight">{v}</p>
    <p className="text-[11px] uppercase tracking-wide text-gray-500">{l}</p>
  </div>
);
